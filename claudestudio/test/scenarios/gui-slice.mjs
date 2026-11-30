// ScaleType Slice and GetGuiObjectsAtPosition (runtime/gui.js):
// - a 30 x 30 image, red 10 px border round a blue centre, sliced at SliceCenter (10, 10, 20, 20) into a 200 x 100
//   ImageLabel: the corners and edges stay 10 px red, the centre stretches blue; SliceScale 2 draws the edges 20 px;
//   ImageColor3 tints it (red times green-ish);
// - GetGuiObjectsAtPosition: the objects at a point, topmost first (a child over its parent, a higher ZIndex sibling
//   over a lower), a hidden one left out; PlayerGui and the ScreenGui give the same.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  const url = await t.eval(() => { const c = document.createElement('canvas'); c.width = c.height = 30; const g = c.getContext('2d'); g.fillStyle = '#ff0000'; g.fillRect(0, 0, 30, 30); g.fillStyle = '#0000ff'; g.fillRect(10, 10, 10, 10); return c.toDataURL(); });
  await t.eval(([s, u]) => window.studio.vm.run('slice', s.replace('URL', u)), [`
local pg = game.Players.LocalPlayer:WaitForChild("PlayerGui")
local sg = Instance.new("ScreenGui") sg.Name = "Slice" sg.Parent = pg
local function img(name, x, scale, tint)
  local i = Instance.new("ImageLabel") i.Name = name i.Position = UDim2.fromOffset(x, 20) i.Size = UDim2.fromOffset(200, 100) i.BackgroundTransparency = 1
  i.Image = "URL" i.ScaleType = Enum.ScaleType.Slice i.SliceCenter = Rect.new(10, 10, 20, 20) i.SliceScale = scale
  if tint then i.ImageColor3 = tint end
  i.Parent = sg
end
img("S1", 20, 1) img("S2", 240, 2) img("S3", 460, 1, Color3.new(0.5, 1, 1))
local a = Instance.new("Frame") a.Name = "A" a.Position = UDim2.fromOffset(20, 200) a.Size = UDim2.fromOffset(200, 100) a.Parent = sg
local b = Instance.new("Frame") b.Name = "B" b.Position = UDim2.fromOffset(50, 20) b.Size = UDim2.fromOffset(60, 60) b.Parent = a
local c = Instance.new("Frame") c.Name = "C" c.Position = UDim2.fromOffset(60, 200) c.Size = UDim2.fromOffset(60, 60) c.ZIndex = 5 c.Parent = sg
local h = Instance.new("Frame") h.Name = "H" h.Position = UDim2.fromOffset(60, 200) h.Size = UDim2.fromOffset(60, 60) h.Visible = false h.Parent = sg
local function names(list) local o = {} for _, x in ipairs(list) do table.insert(o, x.Name) end return table.concat(o, ",") end
print("at", names(pg:GetGuiObjectsAtPosition(80, 230)), names(sg:GetGuiObjectsAtPosition(30, 210)), names(pg:GetGuiObjectsAtPosition(5, 5)), names(game:GetService("StarterGui"):GetGuiObjectsAtPosition(80, 230)))
`, url]);
  await t.sim(3); await t.frames(2); await t.page.waitForTimeout(200); await t.frames(1);
  // Pixels of the drawn page (CSS px; the GUI under the 58 px inset).
  const shot = await t.page.screenshot();
  const px = await t.eval(async ([b64, pts]) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const k = im.width / innerWidth;
    return pts.map(([x, y]) => [...g.getImageData(Math.round(x * k), Math.round((y + 58) * k), 1, 1).data].slice(0, 3));
  }, [shot.toString('base64'), [[25, 25], [120, 70], [215, 115], [120, 25], [25, 70], [240 + 15, 70], [240 + 25, 70], [470, 25], [560, 70]]]);
  const red = p => p[0] > 200 && p[1] < 50 && p[2] < 50, blue = p => p[2] > 200 && p[0] < 50 && p[1] < 50;
  check(red(px[0]) && blue(px[1]) && red(px[2]) && red(px[3]) && red(px[4]), `Slice: corners and edges 10 px red, the centre stretched blue (${JSON.stringify(px.slice(0, 5))})`);
  check(red(px[5]) && blue(px[6]), `SliceScale 2: edges 20 px (at 15 px in red, at 25 px blue) (${JSON.stringify(px.slice(5, 7))})`);
  check(px[7][0] > 100 && px[7][0] < 160 && px[7][1] < 50 && blue(px[8]), `ImageColor3 (0.5, 1, 1) multiplies the red edge to half red, keeps the blue (${JSON.stringify(px.slice(7))})`);
  check(said('at') === 'C,B,A A  C,B,A', `GetGuiObjectsAtPosition: topmost first (C over B over A), the hidden one left out; a ScreenGui's own; none at an empty point; StarterGui gives the PlayerGui's (${said('at')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
