// The orthographic camera and ViewStretch, drawn and picked (runtime/camera.js lens; web/datamodel.js cameraLens;
// classes/Camera.yaml): two 4-stud parts, one 10 studs out and one 60, side by side. Perspective: the far one is smaller.
// Orthographic: both are the same size on the screen, the size OrthographicSize gives, where WorldToViewportPoint says;
// the mouse over the far one hits it (rays parallel to LookVector), and Mouse.UnitRay is that ray. ViewStretch 2 (perspective): twice as wide, as tall.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('ortho', s), src); await t.sim(3); };
  await t.sim(30);
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable
    cam.CFrame = CFrame.lookAt(Vector3.new(0, 60, 20), Vector3.new(0, 60, 0))
    local function part(name, x, z, color) local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(4, 4, 1)
      p.CFrame = CFrame.new(x, 60, z) p.Color = color p.Material = Enum.Material.SmoothPlastic p.Parent = workspace end
    part("Near", -2, 10, Color3.new(1, 0, 0)) part("Far", 5, -40, Color3.new(0, 1, 0))`);
  await t.frames(3);
  // Each part's width and height on the screen, in CSS pixels, from the screenshot: the runs of its colour through the
  // middle of where WorldToViewportPoint puts it.
  const measure = async () => {
    await run(`local cam = workspace.CurrentCamera for _, n in { "Near", "Far" } do local p = workspace[n]
      local c = cam:WorldToViewportPoint(p.Position) local l = cam:WorldToViewportPoint(p.Position - cam.CFrame.RightVector * 2)
      local r = cam:WorldToViewportPoint(p.Position + cam.CFrame.RightVector * 2) print("where", n, c.X, c.Y, r.X - l.X) end`);
    const lines = t.logs.filter(l => l.includes('[luau] where ')).slice(-2).map(l => l.replace(/^.*\[luau\] where /, '').trim().split(' '));
    const W = await t.eval(() => innerWidth), buf = await t.page.screenshot(), png = PNG.sync.read(buf), k = png.width / W;
    const colour = (x, y) => { const i = (y * png.width + x) * 4, r = png.data[i], g = png.data[i + 1], b = png.data[i + 2]; return r > 60 && r > 2.5 * Math.max(g, b) ? 'Near' : g > 60 && g > 2.5 * Math.max(r, b) ? 'Far' : ''; }; // (by the strongest channel: the faces are lit by the sky)
    const out = {};
    for (const [n, cx, cy, predicted] of lines) {
      const X = Math.round(+cx * k), Y = Math.round(+cy * k);
      let l = X, r = X, u = Y, d = Y;
      while (l > 0 && colour(l - 1, Y) === n) l--; while (r < png.width - 1 && colour(r + 1, Y) === n) r++;
      while (u > 0 && colour(X, u - 1) === n) u--; while (d < png.height - 1 && colour(X, d + 1) === n) d++;
      out[n] = { at: [Math.round(+cx), Math.round(+cy)], hit: colour(X, Y) === n, w: Math.round((r - l + 1) / k), h: Math.round((d - u + 1) / k), predicted: Math.round(+predicted) };
    }
    return out;
  };
  let s = await measure();
  check(s.Near.hit && s.Far.hit && s.Far.w < s.Near.w * 0.5, `perspective: the far part is drawn much smaller (${JSON.stringify(s)})`);
  await run(`local cam = workspace.CurrentCamera cam.ProjectionType = Enum.ProjectionType.Orthographic cam.OrthographicSize = 30`);
  await t.frames(2);
  s = await measure();
  const H = await t.eval(() => window.studio.dm.workspace.props.CurrentCamera.props.ViewportSize.y), want = 4 / 30 * H;
  check(s.Near.hit && s.Far.hit && Math.abs(s.Near.w - s.Far.w) <= 2 && Math.abs(s.Near.h - s.Far.h) <= 2, `orthographic: near and far drawn the same size (${JSON.stringify(s)})`);
  check(Math.abs(s.Far.w - want) <= 3 && Math.abs(s.Far.h - want) <= 3 && Math.abs(s.Far.predicted - want) <= 1, `4 studs of OrthographicSize 30's height: ${want.toFixed(1)} px, as drawn and as WorldToViewportPoint says (${JSON.stringify(s.Far)})`);
  // The mouse over the far part: its ray runs along LookVector from that pixel, so it hits Far (a perspective ray from
  // the camera through the same pixel would miss it).
  await t.eval(([x, y]) => document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove', { pointerType: 'mouse', clientX: x, clientY: y, bubbles: true })), s.Far.at); await t.sim(2); // (as tools.mjs moves it)
  await run(`local m = game.Players.LocalPlayer:GetMouse() print("target", m.Target and m.Target.Name, math.floor(m.Hit.Position.Z + 0.5))
    local r = m.UnitRay print("unitray", typeof(r), string.format("%.2f %.2f %.2f %.3f %.3f %.3f", r.Origin.X, r.Origin.Y, r.Origin.Z, r.Direction.X, r.Direction.Y, r.Direction.Z))`);
  const ur = (t.logs.filter(l => l.includes('[luau] unitray ')).pop() || '').replace(/^.*\[luau\] unitray /, '').trim();
  const un = ur.split(' ').slice(1).map(Number), uwant = [5, 60, 20, 0, 0, -1];
  check(ur.startsWith('Ray ') && un.length === 6 && un.every((v, i) => Math.abs(v - uwant[i]) < 0.02), `Mouse.UnitRay: from the pixel's point on the camera's plane, along LookVector (${ur})`);
  const target = t.logs.filter(l => l.includes('[luau] target ')).pop() || '';
  check(/target Far -40$/.test(target.trim()) || /target Far -39$/.test(target.trim()), `the mouse over the far part hits it, on its face (${target.replace(/^.*\[luau\] /, '')})`);
  if (t.shot) await t.golden('orthographic');
  // ViewStretch on a perspective camera: the width doubles, the height stays.
  await run(`local cam = workspace.CurrentCamera cam.ProjectionType = Enum.ProjectionType.Perspective`);
  await t.frames(2);
  const before = (await measure()).Near;
  await run(`workspace.CurrentCamera.ViewStretch = 2`);
  await t.frames(2);
  const after = (await measure()).Near;
  check(Math.abs(after.w - 2 * before.w) <= 3 && Math.abs(after.h - before.h) <= 2 && Math.abs(after.predicted - 2 * before.predicted) <= 1, `ViewStretch 2: twice as wide, as tall, drawn and projected (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
  await run(`workspace.CurrentCamera.ViewStretch = 1`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
