// ViewportFrame (runtime/viewports.js, runtime/gui.js viewportImage; classes/ViewportFrame.yaml), read off the screen: a
// 200 x 200 frame with a dark background, a WorldModel inside with a red cube, a Camera in the frame looking down at the
// cube from the front. The cube is drawn in the frame where the camera puts it (and not in the game's world); the
// frame's background shows around it; the light along LightDirection brightens the faces it falls on (the top, then the
// front) over Ambient alone; ImageColor3 multiplies the picture and ImageTransparency fades it; no CurrentCamera,
// nothing drawn; a moved part is drawn where it went.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('vpf', s), src); await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} `), '').trim());
  await t.sim(30);
  await run(`local sg = Instance.new("ScreenGui") sg.Name = "Shop" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local vf = Instance.new("ViewportFrame") vf.Name = "Preview" vf.Position = UDim2.fromOffset(60, 60) vf.Size = UDim2.fromOffset(200, 200)
    vf.BackgroundColor3 = Color3.fromRGB(30, 30, 40) vf.BorderSizePixel = 0 vf.LightDirection = Vector3.new(0, -1, 0) vf.Parent = sg
    local wm = Instance.new("WorldModel") wm.Parent = vf
    local cube = Instance.new("Part") cube.Name = "Cube" cube.Anchored = true cube.Size = Vector3.new(4, 4, 4) cube.Color = Color3.fromRGB(220, 40, 40) cube.Material = Enum.Material.SmoothPlastic cube.CFrame = CFrame.new(0, 0, 0) cube.Parent = wm
    local cam = Instance.new("Camera") cam.FieldOfView = 50 cam.CFrame = CFrame.lookAt(Vector3.new(0, 6, 10), Vector3.zero) cam.Parent = vf vf.CurrentCamera = cam
    for _, p in { Vector3.new(0, 2, 0), Vector3.new(0, 0, 2) } do local v = cam:WorldToViewportPoint(p) print("at", v.X, v.Y) end`, 4);
  await t.frames(3);
  // Where the top face's and the front face's centres are in the (square) frame, as fractions (the Camera's default 1 x 1
  // viewport: the same shape).
  const [top, front] = said('at').map(l => l.split(' ').map(Number));
  const shot = async () => {
    const r = await t.eval(() => { const c = document.querySelector('canvas[data-viewport]'); const b = c && c.getBoundingClientRect(); return b ? { x: b.left, y: b.top, w: b.width, h: b.height, W: innerWidth } : null; });
    if (!r) return null;
    const png = PNG.sync.read(await t.page.screenshot()), k = png.width / r.W;
    const px = (fx, fy) => { const x = Math.round((r.x + fx * r.w) * k), y = Math.round((r.y + fy * r.h) * k), i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
    return { top: px(top[0], top[1]), front: px(front[0], front[1]), corner: px(0.04, 0.04), outside: (() => { const x = Math.round((r.x + r.w + 30) * k), y = Math.round((r.y + r.h / 2) * k), i = (y * png.width + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; })() };
  };
  const red = c => c && c[0] > 70 && c[0] > 2 * c[1] && c[0] > 2 * c[2];
  const bright = c => c[0] + c[1] + c[2];
  const bg = c => c && Math.abs(c[0] - 30) <= 6 && Math.abs(c[1] - 30) <= 6 && Math.abs(c[2] - 40) <= 6;
  let s = await shot();
  check(s && red(s.top) && red(s.front), `the cube drawn in the frame, where its camera puts it (${JSON.stringify(s)})`);
  check(s && bg(s.corner) && !bg(s.outside), `the frame's background around it; the game outside (${JSON.stringify(s && [s.corner, s.outside])})`);
  check(s && bright(s.top) > bright(s.front) * 1.12, `LightDirection down: the top face lit over Ambient, the front by Ambient alone (${JSON.stringify(s && [s.top, s.front])})`);
  const inWorld = await t.eval(() => [...window.studio.world.parts.keys()].some(p => p.props.Name === 'Cube'));
  check(!inWorld, 'the cube is not in the game\'s world');
  if (t.shot) await t.golden('viewportframe');
  await run(`game.Players.LocalPlayer.PlayerGui.Shop.Preview.LightDirection = Vector3.new(0, 0, -1)`); await t.frames(2);
  s = await shot();
  check(s && bright(s.front) > bright(s.top) * 1.12, `LightDirection toward the back: now the front face is the lit one (${JSON.stringify(s && [s.top, s.front])})`);
  await run(`game.Players.LocalPlayer.PlayerGui.Shop.Preview.ImageColor3 = Color3.new(0, 1, 1)`); await t.frames(2);
  s = await shot();
  check(s && s.front[0] < 30 && !bg(s.front), `ImageColor3 (0, 1, 1) takes the red out of the picture (${JSON.stringify(s && s.front)})`);
  await run(`local vf = game.Players.LocalPlayer.PlayerGui.Shop.Preview vf.ImageColor3 = Color3.new(1, 1, 1) vf.ImageTransparency = 1`); await t.frames(2);
  s = await shot();
  check(s && bg(s.front) && bg(s.top), `ImageTransparency 1: the background alone (${JSON.stringify(s && [s.top, s.front])})`);
  await run(`local vf = game.Players.LocalPlayer.PlayerGui.Shop.Preview vf.ImageTransparency = 0 vf.CurrentCamera = nil`); await t.frames(2);
  s = await shot();
  check(s && bg(s.front) && bg(s.top), `no CurrentCamera: nothing drawn (${JSON.stringify(s && [s.top, s.front])})`);
  await run(`local vf = game.Players.LocalPlayer.PlayerGui.Shop.Preview vf.CurrentCamera = vf.Camera vf.WorldModel.Cube.CFrame = CFrame.new(0, 0, -30)`); await t.frames(2);
  s = await shot();
  check(s && !red(s.front) && bg(s.front), `the cube moved away: no longer where it was (${JSON.stringify(s && s.front)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
