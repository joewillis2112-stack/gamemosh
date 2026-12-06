// CanvasGroup drawn (runtime/gui.js; classes/CanvasGroup.yaml): its children clipped to it, GroupTransparency fading the
// whole group at once (a flattened layer), GroupColor3 tinting it; a golden of the look (the black child cut at the
// group's right edge, the group half see-through and reddened).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('cg', s), src); await t.sim(3); };
  await t.sim(30);
  await run(`local sg = Instance.new("ScreenGui") sg.Name = "CG" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local g = Instance.new("CanvasGroup") g.Name = "Group" g.Position = UDim2.fromOffset(40, 120) g.Size = UDim2.fromOffset(160, 100)
    g.BackgroundColor3 = Color3.new(1, 1, 1) g.BorderSizePixel = 0 g.Parent = sg
    local inner = Instance.new("Frame") inner.Name = "Inner" inner.Position = UDim2.fromOffset(120, 20) inner.Size = UDim2.fromOffset(100, 60)
    inner.BackgroundColor3 = Color3.new(0, 0, 0) inner.BorderSizePixel = 0 inner.Parent = g
    print("cg", g.ClipsDescendants, g.GroupTransparency, g.GroupColor3)`);
  await t.frames(2);
  const style = () => t.eval(() => { const el = [...document.querySelectorAll('div')].find(d => d._inst && d._inst.props.Name === 'Group'); const cs = el && getComputedStyle(el); return cs ? { overflow: cs.overflow, opacity: cs.opacity, filter: cs.filter } : null; });
  const s0 = await style();
  check(s0 && s0.overflow === 'hidden' && s0.opacity === '1' && (s0.filter === 'none' || s0.filter === ''), `always clipped; no fade or tint at first (${JSON.stringify(s0)})`);
  await run(`local g = game.Players.LocalPlayer.PlayerGui.CG.Group g.GroupTransparency = 0.5 g.GroupColor3 = Color3.new(1, 0.5, 0.5)`); await t.frames(2);
  const s1 = await style();
  check(s1 && Math.abs(+s1.opacity - 0.5) < 1e-6 && /url\(.*cs-group-tint-/.test(s1.filter), `GroupTransparency fades the group; GroupColor3 tints it (${JSON.stringify(s1)})`);
  if (t.shot) await t.golden('canvasgroup');
  if (fail.length) throw new Error(fail.length + ' failed');
}
