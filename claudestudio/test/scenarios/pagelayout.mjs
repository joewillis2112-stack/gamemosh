// UIPageLayout (runtime/gui.js pageLayout; web/datamodel.js; classes/UIPageLayout.yaml): three pages in a 300 x 200
// frame, the first shown and centred; Next eases to the second over TweenTime (PageEnter, PageLeave, Stopped), the
// others not drawn; Previous on the first does nothing unless Circular, which wraps; JumpToIndex wraps its index; the
// wheel over the frame turns the page; not Animated: an instant jump with no Stopped.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('pl', s), src); await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} `), ''));
  await t.sim(30);
  await run(`local sg = Instance.new("ScreenGui") sg.Name = "Pages" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local f = Instance.new("Frame") f.Name = "View" f.Position = UDim2.fromOffset(100, 100) f.Size = UDim2.fromOffset(300, 200) f.ClipsDescendants = true f.Parent = sg
    local L = Instance.new("UIPageLayout") L.TweenTime = 0.5 L.Parent = f
    for i, name in { "A", "B", "C" } do
      local p = Instance.new("Frame") p.Name = name p.Size = UDim2.fromScale(1, 1) p.BackgroundColor3 = Color3.fromHSV(i / 3, 0.6, 0.9) p.Parent = f
    end
    L.PageEnter:Connect(function(p) print("enter", p.Name) end)
    L.PageLeave:Connect(function(p) print("leave", p.Name) end)
    L.Stopped:Connect(function(p) print("stopped", p.Name) end)`, 4);
  await t.frames(2);
  const st = () => t.eval(() => { const pg = window.studio.dm.service('Players').props.LocalPlayer.children.find(c => c.ClassName === 'PlayerGui'); const f = pg.children.find(c => c.props.Name === 'Pages').children[0]; const L = f.children.find(c => c.ClassName === 'UIPageLayout'); const out = { current: L.props.CurrentPage && L.props.CurrentPage.props.Name }; for (const p of f.children) if (p.ClassName === 'Frame') { const el = [...document.querySelectorAll('div')].find(d => d._inst === p); out[p.props.Name] = [Math.round(p.props.AbsolutePosition.x), el && el.style.display !== 'none']; } return out; });
  let s = await st();
  check(s.current === 'A' && s.A[0] === 100 && s.A[1] && !s.B[1] && !s.C[1], `the first page by name, centred in the frame; the others not drawn (${JSON.stringify(s)})`);
  await run(`game.Players.LocalPlayer.PlayerGui.Pages.View.UIPageLayout:Next()`, 1);
  await t.sim(3); // (0.05 s in: EasingStyle Back, Out, has it about a third of the way, before its overshoot)
  const mid = await st();
  check(mid.current === 'B' && mid.A[0] < 0 && mid.A[0] > -200 && mid.A[1] && mid.B[1], `Next: CurrentPage is the target at once; early in the move both pages show, A sliding out left (${JSON.stringify(mid)})`);
  await t.sim(42);
  s = await st();
  check(s.B[0] === 100 && !s.A[1] && s.B[1], `after TweenTime B sits where A was; A no longer drawn (${JSON.stringify(s)})`);
  check(said('enter').includes('B') && said('leave').includes('A') && said('stopped').join() === 'B', `PageEnter B, PageLeave A, Stopped B (${said('enter')}; ${said('leave')}; ${said('stopped')})`);
  await run(`local L = game.Players.LocalPlayer.PlayerGui.Pages.View.UIPageLayout L.Animated = false L:JumpToIndex(-1) print("jump", L.CurrentPage.Name) L:Next() print("end", L.CurrentPage.Name)
    L:JumpToIndex(0) L:Previous() print("first", L.CurrentPage.Name) L.Circular = true L:Previous() print("wrap", L.CurrentPage.Name)`);
  check(said('jump')[0] === 'C' && said('end')[0] === 'C' && said('first')[0] === 'A' && said('wrap')[0] === 'C', `JumpToIndex(-1) wraps to the last; Next at the end stays; Previous at the first stays unless Circular (${said('jump')} ${said('end')} ${said('first')} ${said('wrap')})`);
  await t.frames(2);
  s = await st();
  check(s.C[0] === 100 && s.C[1] && said('stopped').length === 1, `not Animated: an instant jump, no Stopped (${JSON.stringify(s)})`);
  // The wheel over the frame: down, the next page (Circular: C -> A).
  await t.page.mouse.move(250, 200); await t.page.mouse.wheel(0, 120); await t.sim(3);
  s = await st();
  check(s.current === 'A', `the wheel over the frame turns the page (${JSON.stringify(s)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
