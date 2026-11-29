// GuiObject.AutomaticSize, TextBounds and SizeConstraint (runtime/gui.js): a TextLabel grown on X to its text; a Frame
// grown on X and Y to a child plus its UIPadding; a column (UIListLayout) grown on Y; wrapped text grown on Y; Size
// as the minimum; growth from the AnchorPoint; capped by the parent; SizeConstraint RelativeYY.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('auto', s), src); await t.sim(3); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await t.eval(() => window.studio.gui.fontsReady && window.studio.gui.fontsReady());
  await run(`local g = Instance.new("ScreenGui") g.Name = "Auto" g.Parent = game.Players.LocalPlayer.PlayerGui
    local function make(cls, props, parent) local o = Instance.new(cls) for k, v in pairs(props) do o[k] = v end o.Parent = parent or g return o end
    make("TextLabel", { Name = "Label", Text = "Hello world", TextSize = 20, Font = Enum.Font.SourceSans, Size = UDim2.fromOffset(0, 30), Position = UDim2.fromOffset(10, 10), AutomaticSize = Enum.AutomaticSize.X })
    local box = make("Frame", { Name = "Box", Size = UDim2.fromOffset(0, 0), Position = UDim2.fromOffset(10, 60), AutomaticSize = Enum.AutomaticSize.XY })
    make("UIPadding", { PaddingLeft = UDim.new(0, 10), PaddingRight = UDim.new(0, 10), PaddingTop = UDim.new(0, 10), PaddingBottom = UDim.new(0, 10) }, box)
    make("Frame", { Size = UDim2.fromOffset(100, 50) }, box)
    local col = make("Frame", { Name = "Column", Size = UDim2.fromOffset(80, 0), Position = UDim2.fromOffset(200, 60), AutomaticSize = Enum.AutomaticSize.Y })
    make("UIListLayout", { Padding = UDim.new(0, 5) }, col)
    for i = 1, 3 do make("Frame", { Size = UDim2.new(1, 0, 0, 40) }, col) end
    make("TextLabel", { Name = "Wrapped", Text = "a fairly long sentence that has to wrap over several lines", TextSize = 18, TextWrapped = true, Size = UDim2.fromOffset(100, 0), Position = UDim2.fromOffset(320, 60), AutomaticSize = Enum.AutomaticSize.Y })
    local min = make("Frame", { Name = "Min", Size = UDim2.fromOffset(200, 10), Position = UDim2.fromOffset(10, 200), AutomaticSize = Enum.AutomaticSize.XY })
    make("Frame", { Size = UDim2.fromOffset(50, 50) }, min)
    make("TextLabel", { Name = "Right", Text = "Anchored at its right edge", TextSize = 20, Size = UDim2.fromOffset(0, 30), AnchorPoint = Vector2.new(1, 0), Position = UDim2.fromOffset(600, 300), AutomaticSize = Enum.AutomaticSize.X })
    local narrow = make("Frame", { Name = "Narrow", Size = UDim2.fromOffset(80, 40), Position = UDim2.fromOffset(10, 350) })
    make("TextLabel", { Name = "Capped", Text = "far too long to fit in eighty pixels", TextSize = 20, Size = UDim2.fromOffset(0, 30), AutomaticSize = Enum.AutomaticSize.X }, narrow)
    local wide = make("Frame", { Name = "Wide", Size = UDim2.fromOffset(300, 100), Position = UDim2.fromOffset(10, 420) })
    make("Frame", { Name = "Square", Size = UDim2.fromScale(1, 1), SizeConstraint = Enum.SizeConstraint.RelativeYY }, wide)`);
  await t.sim(3);
  const v = async path => { await run(`local o = game.Players.LocalPlayer.PlayerGui.Auto${path} print("abs", string.format("%.1f %.1f %.1f %.1f", o.AbsoluteSize.X, o.AbsoluteSize.Y, o.AbsolutePosition.X, o.AbsolutePosition.Y), o:IsA("TextLabel") and string.format("%.1f %.1f", o.TextBounds.X, o.TextBounds.Y) or "")`); return said('abs').split(' ').map(Number); };
  const L = await v('.Label');
  check(L[0] > 60 && L[0] < 140 && L[1] === 30 && Math.abs(L[0] - L[4]) < 1.5 && L[5] === 20, `a TextLabel grows on X to its text (TextBounds ${L[4]} x ${L[5]}), Y stays 30 (${L.slice(0, 2)})`);
  const B = await v('.Box');
  check(B[0] === 120 && B[1] === 70, `a Frame grows to a 100 x 50 child plus 10 px padding each side: 120 x 70 (${B.slice(0, 2)})`);
  const C = await v('.Column');
  check(C[0] === 80 && C[1] === 130, `a column of three 40 px frames 5 px apart grows to 130 on Y; X stays 80 (${C.slice(0, 2)})`);
  const W = await v('.Wrapped');
  check(W[0] === 100 && W[1] >= 18 * 3 && W[1] === W[5], `wrapped text grows on Y to its lines (${W[1]} = TextBounds.Y ${W[5]})`);
  const M = await v('.Min');
  check(M[0] === 200 && M[1] === 50, `Size is the minimum: 200 wide though its child is 50; 50 tall though Size says 10 (${M.slice(0, 2)})`);
  const R = await v('.Right');
  check(Math.abs(R[2] + R[0] - 600) < 0.5 && R[0] > 100, `AnchorPoint (1, 0): it grows leftward, its right edge stays at 600 (${R[2]} + ${R[0]})`);
  const K = await v('.Narrow.Capped');
  check(K[0] === 80, `capped by its parent's 80 px (${K[0]})`);
  const S = await v('.Wide.Square');
  check(S[0] === 100 && S[1] === 100, `SizeConstraint RelativeYY: Scale (1, 1) in 300 x 100 is 100 x 100 (${S.slice(0, 2)})`);
  if (t.shot) { await t.frames(2); await t.shot('autosize'); }
  if (fail.length) throw new Error(fail.length + ' failed');
}
