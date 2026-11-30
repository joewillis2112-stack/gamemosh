// UIListLayout flex and wrap, and UIFlexItem (runtime/gui.js listLayout), measured through AbsolutePosition and
// AbsoluteSize (current when read):
// - HorizontalFlex Fill: three 100 px items share a 400 px row (133.3 each);
// - SpaceBetween, SpaceAround, SpaceEvenly: where three 50 px items go in a 400 px row;
// - Wraps: five 100 px items, Padding 10, in a 250 px row: two a line, three lines 50 apart; AbsoluteContentSize;
// - UIFlexItem Grow takes a row's free length; two Shrink items take its overflow half each; Custom ratios 1:3;
// - ItemLineAlignment Stretch, Center, and a UIFlexItem's End across a 100 px row;
// - UICorner's per-corner radii, UIStroke's BorderStrokePosition, BorderOffset and ScaledSize.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await t.eval(s => window.studio.vm.run('flex', s), `
local pg = game.Players.LocalPlayer:WaitForChild("PlayerGui")
local sg = Instance.new("ScreenGui") sg.Name = "Flex" sg.Parent = pg
local function row(name, y, w, h, props)
  local f = Instance.new("Frame") f.Name = name f.Position = UDim2.fromOffset(10, y) f.Size = UDim2.fromOffset(w, h) f.Parent = sg
  local l = Instance.new("UIListLayout") l.FillDirection = Enum.FillDirection.Horizontal l.SortOrder = Enum.SortOrder.LayoutOrder
  for k, v in pairs(props) do l[k] = v end
  l.Parent = f
  return f, l
end
local function item(f, i, w, h, mode, ratios, align)
  local c = Instance.new("Frame") c.Name = "I" .. i c.LayoutOrder = i c.Size = UDim2.fromOffset(w, h) c.Parent = f
  if mode then local fi = Instance.new("UIFlexItem") fi.FlexMode = mode if ratios then fi.GrowRatio = ratios[1] fi.ShrinkRatio = ratios[2] end if align then fi.ItemLineAlignment = align end fi.Parent = c end
  return c
end
local function xs(f) local o = {} for i = 1, 10 do local c = f:FindFirstChild("I" .. i) if c then table.insert(o, string.format("%.1f/%.1f", c.AbsolutePosition.X - f.AbsolutePosition.X, c.AbsoluteSize.X)) end end return table.concat(o, " ") end
local function ys(f) local o = {} for i = 1, 10 do local c = f:FindFirstChild("I" .. i) if c then table.insert(o, string.format("%.1f/%.1f", c.AbsolutePosition.Y - f.AbsolutePosition.Y, c.AbsoluteSize.Y)) end end return table.concat(o, " ") end
local a = row("Fill", 10, 400, 30, { HorizontalFlex = Enum.UIFlexAlignment.Fill }) for i = 1, 3 do item(a, i, 100, 30) end
local b = row("Between", 50, 400, 30, { HorizontalFlex = Enum.UIFlexAlignment.SpaceBetween }) for i = 1, 3 do item(b, i, 50, 30) end
local c = row("Around", 90, 400, 30, { HorizontalFlex = Enum.UIFlexAlignment.SpaceAround }) for i = 1, 3 do item(c, i, 50, 30) end
local d = row("Evenly", 130, 400, 30, { HorizontalFlex = Enum.UIFlexAlignment.SpaceEvenly }) for i = 1, 3 do item(d, i, 40, 30) end
local e, el = row("Wrap", 170, 250, 200, { Wraps = true, Padding = UDim.new(0, 10) }) for i = 1, 5 do item(e, i, 100, 40) end
local g = row("Grow", 380, 400, 30, {}) item(g, 1, 50, 30) item(g, 2, 50, 30, Enum.UIFlexMode.Grow) item(g, 3, 50, 30)
local s = row("Shrink", 420, 200, 30, {}) item(s, 1, 100, 30, Enum.UIFlexMode.Shrink) item(s, 2, 100, 30, Enum.UIFlexMode.Shrink) item(s, 3, 100, 30)
local cu = row("Custom", 460, 400, 30, {}) item(cu, 1, 100, 30, Enum.UIFlexMode.Custom, { 1, 0 }) item(cu, 2, 100, 30, Enum.UIFlexMode.Custom, { 3, 0 })
local st = row("Stretch", 500, 400, 100, { ItemLineAlignment = Enum.ItemLineAlignment.Stretch }) item(st, 1, 50, 30) item(st, 2, 50, 30, Enum.UIFlexMode.None, nil, Enum.ItemLineAlignment.End)
local ce = row("Center", 610, 400, 100, { ItemLineAlignment = Enum.ItemLineAlignment.Center }) item(ce, 1, 50, 30)
print("fill", xs(a)) print("between", xs(b)) print("around", xs(c)) print("evenly", xs(d))
print("wrap", xs(e), "|", ys(e), "|", string.format("%d,%d", el.AbsoluteContentSize.X, el.AbsoluteContentSize.Y))
print("grow", xs(g)) print("shrink", xs(s)) print("custom", xs(cu)) print("stretch", ys(st)) print("center", ys(ce))
`);
  await t.sim(2);
  const want = {
    fill: '0.0/133.3 133.3/133.3 266.7/133.3',
    between: '0.0/50.0 175.0/50.0 350.0/50.0',
    around: '41.7/50.0 175.0/50.0 308.3/50.0',
    evenly: '70.0/40.0 180.0/40.0 290.0/40.0',
    wrap: '0.0/100.0 110.0/100.0 0.0/100.0 110.0/100.0 0.0/100.0 | 0.0/40.0 0.0/40.0 50.0/40.0 50.0/40.0 100.0/40.0 | 210,140',
    grow: '0.0/50.0 50.0/300.0 350.0/50.0',
    shrink: '0.0/50.0 50.0/50.0 100.0/100.0',
    custom: '0.0/150.0 150.0/250.0',
    stretch: '0.0/100.0 70.0/30.0',
    center: '35.0/30.0',
  };
  for (const [k, v] of Object.entries(want)) check(said(k) === v, `${k}: ${said(k)}${said(k) === v ? '' : ' (want ' + v + ')'}`);
  // UICorner's own corners and CornerRadius; UIStroke's position, offset and scaled thickness (the styles drawn).
  await t.eval(s => window.studio.vm.run('corners', s), `
local sg = game.Players.LocalPlayer.PlayerGui.Flex
local function box(name, x) local f = Instance.new("Frame") f.Name = name f.Position = UDim2.fromOffset(x, 620) f.Size = UDim2.fromOffset(100, 60) f.Parent = sg return f end
local a = box("Corners", 450) local c = Instance.new("UICorner") c.CornerRadius = UDim.new(0, 10) c.TopRightRadius = UDim.new(0, 20) c.BottomLeftRadius = UDim.new(0.5, 0) c.Parent = a
print("cr", c.CornerRadius.Offset, c.TopLeftRadius.Offset, c.TopRightRadius.Offset)
local function stroke(f, props) local s = Instance.new("UIStroke") s.ApplyStrokeMode = Enum.ApplyStrokeMode.Border s.Thickness = 4 for k, v in pairs(props) do s[k] = v end s.Parent = f end
stroke(box("SInner", 560), { BorderStrokePosition = Enum.BorderStrokePosition.Inner })
stroke(box("SCenter", 670), { BorderStrokePosition = Enum.BorderStrokePosition.Center })
stroke(box("SOffset", 780), { BorderOffset = UDim.new(0, 6) })
stroke(box("SScaled", 890), { StrokeSizingMode = Enum.StrokeSizingMode.ScaledSize, Thickness = 0.1 })
`);
  await t.sim(2);
  const st = await t.eval(() => {
    const S = window.studio, sg = S.players.player.children.find(c => c.ClassName === 'PlayerGui').children.find(c => c.props.Name === 'Flex');
    const cs = n => getComputedStyle(S.gui.els.get(sg.children.find(c => c.props.Name === n)).el);
    return { radius: cs('Corners').borderRadius, inner: cs('SInner').boxShadow, center: cs('SCenter').boxShadow, offset: [cs('SOffset').outlineWidth, cs('SOffset').outlineOffset], scaled: cs('SScaled').boxShadow };
  });
  check(said('cr') === '10 10 20' && st.radius === '10px 20px 10px 30px', `UICorner: CornerRadius sets all four and reads TopLeftRadius; each corner drawn (${said('cr')}; ${st.radius})`);
  check(/0px 0px 0px 4px inset/.test(st.inner) && /0px 0px 0px 2px, .*0px 0px 0px 2px inset/.test(st.center) && st.offset[0] === '4px' && st.offset[1] === '6px' && /0px 0px 0px 6px/.test(st.scaled),
    `UIStroke: Inner, Center, BorderOffset 6, ScaledSize 0.1 of 60 px (${JSON.stringify(st)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
