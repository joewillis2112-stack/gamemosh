// Beams and Trails (runtime/ribbons.js). Beam: Segments + 1 cross-sections between its attachments, Width0 to Width1
// wide, Color along it; CurveSize0 bends it out along Attachment0's X; FaceCamera turns it square to the camera;
// TextureSpeed moves its texture; no Attachment1 or Enabled false draws nothing; it shows on screen. Trail: laid
// behind a moving part for Lifetime seconds (so 10 studs/s x 0.5 s = ~5 studs long), WidthScale over its age,
// MaxLength cuts it, Clear empties it, Enabled false lays no more.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('rib', s), src); await t.sim(2); };
  await t.sim(10);
  await run(`local function anchor(name, pos, cf) local p = Instance.new("Part") p.Name = name p.Anchored = true p.CanCollide = false p.Transparency = 1 p.Size = Vector3.new(1, 1, 1) p.CFrame = CFrame.new(pos) p.Parent = workspace
      local a = Instance.new("Attachment") a.Name = "A" a.CFrame = cf or CFrame.new() a.Parent = p return a end
    local a0, a1 = anchor("B0", Vector3.new(-5, 5, -20)), anchor("B1", Vector3.new(5, 5, -20))
    local b = Instance.new("Beam") b.Name = "Beam" b.Attachment0 = a0 b.Attachment1 = a1 b.Width0 = 2 b.Width1 = 4 b.Segments = 10 b.Transparency = NumberSequence.new(0)
    b.Color = ColorSequence.new(Color3.new(1, 0, 0), Color3.new(0, 0, 1)) b.Parent = workspace.B0
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 14, 0), Vector3.new(0, 5, -20))`);
  const beam = () => t.eval(() => {
    const S = window.studio, inst = S.dm.workspace.children.find(c => c.props.Name === 'B0').children.find(c => c.ClassName === 'Beam'), s = S.ribbons.items.get(inst);
    if (!s) return null;
    const n = s.mesh.subMeshes[0].verticesCount / 2, P = s.pos, sec = i => ({ a: [P[i * 6], P[i * 6 + 1], P[i * 6 + 2]], b: [P[i * 6 + 3], P[i * 6 + 4], P[i * 6 + 5]] });
    const w = i => { const q = sec(i); return Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1], q.a[2] - q.b[2]); };
    const c = i => { const q = sec(i); return q.a.map((v, k) => +((v + q.b[k]) / 2).toFixed(3)); };
    const d = i => { const q = sec(i), l = w(i) || 1; return q.b.map((v, k) => +((v - q.a[k]) / l).toFixed(3)); };
    const eye = S.cam.globalPosition, mid = c(Math.floor(n / 2)), toCam = [eye.x - mid[0], eye.y - mid[1], eye.z - mid[2]], tl = Math.hypot(...toCam);
    return { on: s.mesh.isEnabled(), n, w0: +w(0).toFixed(3), w1: +w(n - 1).toFixed(3), c0: c(0), cn: c(n - 1), mid, dir: d(Math.floor(n / 2)), facing: +Math.abs(d(Math.floor(n / 2)).reduce((a, v, k) => a + v * toCam[k] / tl, 0)).toFixed(3),
      col0: [...s.col.slice(0, 3)].map(v => +v.toFixed(3)), coln: [...s.col.slice((n - 1) * 8, (n - 1) * 8 + 3)].map(v => +v.toFixed(3)), u0: +s.uv[0].toFixed(3) };
  });
  const b1 = await beam();
  check(b1 && b1.on && b1.n === 11, `Segments 10: 11 cross-sections (${b1 && b1.n})`);
  check(b1 && Math.abs(b1.w0 - 2) < 1e-3 && Math.abs(b1.w1 - 4) < 1e-3 && b1.c0[0] === -5 && b1.cn[0] === 5, `Width0 2 at Attachment0, Width1 4 at Attachment1 (${b1 && [b1.w0, b1.w1, b1.c0, b1.cn]})`);
  check(b1 && Math.abs(Math.abs(b1.dir[2]) - 1) < 1e-3, `without FaceCamera its width runs along the attachments' Z (${b1 && b1.dir})`);
  check(b1 && b1.col0[0] > 0.9 && b1.col0[2] < 0.05 && b1.coln[2] > 0.9 && b1.coln[0] < 0.05, `Color red at Attachment0 to blue at Attachment1 (${b1 && [b1.col0, b1.coln]})`);
  // Screen: the beam's middle shows (a grab compared with one where it's disabled).
  const grab = () => t.eval(async () => {
    const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(1);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, cam = S.cam, V = cam.position.constructor, M = S.scene.getTransformMatrix();
    const p = V.Project(new V(0, 5, -20), M.constructor.Identity(), M, cam.viewport.toGlobal(c.width, c.height)), px = new Uint8Array(4);
    g.readPixels(Math.round(p.x), Math.round(c.height - 1 - p.y), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    return [...px.slice(0, 3)];
  });
  const on = await grab();
  if (t.shot) await t.shot('beam');
  await run(`workspace.B0.Beam.Enabled = false`);
  const off = await grab(), b2 = await beam();
  check(!b2.on && Math.hypot(on[0] - off[0], on[1] - off[1], on[2] - off[2]) > 40, `it shows on screen, and Enabled false hides it (${on} vs ${off})`);
  await run(`local b = workspace.B0.Beam b.Enabled = true b.FaceCamera = true workspace.B0.A.CFrame = CFrame.Angles(0, 0, math.pi / 2) b.CurveSize0 = 6`);
  const b3 = await beam();
  check(b3.mid[1] > 6.5, `CurveSize0 6 along Attachment0's X (turned to point up) bends it up (middle at y ${b3.mid[1]})`);
  check(b3.facing < 0.01, `FaceCamera: its width square to the camera (${b3.facing})`);
  const u1 = b3.u0; await t.sim(30); const u2 = (await beam()).u0;
  check(Math.abs((u1 - u2) - 0.5) < 0.02, `TextureSpeed 1: the texture moves half a cycle in 0.5 s (${u1} -> ${u2})`);
  await run(`workspace.B0.Beam.Attachment1 = nil`);
  check(!(await beam()).on, 'no Attachment1: nothing drawn');
  // Trail behind a part moving +X at 10 studs/s, attachments 2 studs apart in Y.
  await run(`local p = Instance.new("Part") p.Name = "Runner" p.Anchored = true p.CanCollide = false p.Size = Vector3.new(1, 1, 1) p.CFrame = CFrame.new(-10, 5, -15) p.Parent = workspace
    local a0, a1 = Instance.new("Attachment"), Instance.new("Attachment") a0.Position = Vector3.new(0, 1, 0) a1.Position = Vector3.new(0, -1, 0) a0.Parent = p a1.Parent = p
    local tr = Instance.new("Trail") tr.Attachment0 = a0 tr.Attachment1 = a1 tr.Lifetime = 0.5 tr.WidthScale = NumberSequence.new(1, 0) tr.Transparency = NumberSequence.new(0) tr.Parent = p
    _G.run = game:GetService("RunService").Heartbeat:Connect(function(dt) p.CFrame = p.CFrame + Vector3.new(10 * dt, 0, 0) end)`);
  const trail = () => t.eval(() => {
    const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'Runner'), inst = p && p.children.find(c => c.ClassName === 'Trail'), s = S.ribbons.items.get(inst);
    if (!s) return null;
    const pts = s.pts, mid = q => (q.c0[0] + q.c1[0]) / 2, n = s.mesh.subMeshes[0].verticesCount / 2, P = s.pos;
    const w = i => Math.hypot(P[i * 6] - P[i * 6 + 3], P[i * 6 + 1] - P[i * 6 + 4], P[i * 6 + 2] - P[i * 6 + 5]);
    return { pts: pts.length, len: pts.length ? +(mid(pts[pts.length - 1]) - mid(pts[0])).toFixed(2) : 0, on: s.mesh.isEnabled(), wNew: n ? +w(n - 1).toFixed(2) : null, wOld: n ? +w(0).toFixed(2) : null, x: +p.props.CFrame.x.toFixed(2) };
  });
  await t.sim(60);
  const t1 = await trail();
  check(t1 && t1.on && t1.pts > 10 && Math.abs(t1.len - 5) < 0.6, `a trail ~5 studs long behind a part at 10 studs/s with Lifetime 0.5 (${JSON.stringify(t1)})`);
  check(t1 && Math.abs(t1.wNew - 2) < 0.1 && t1.wOld < 0.4, `WidthScale 1 -> 0: 2 studs wide at the part, thin at its tail (${t1 && [t1.wNew, t1.wOld]})`);
  if (t.shot) { await t.frames(1); await t.shot('trail'); }
  await run(`workspace.Runner.Trail.MaxLength = 2`); await t.sim(10);
  const t2 = await trail();
  check(t2.len <= 2.3, `MaxLength 2 cuts it (${t2.len})`);
  await run(`workspace.Runner.Trail:Clear() workspace.Runner.Trail.Enabled = false`);
  const t3 = await trail(); await t.sim(30); const t4 = await trail();
  check(t3.pts === 0 && t4.pts === 0 && !t4.on, `Clear empties it; Enabled false lays no more (${t3.pts}, ${t4.pts})`);
  await run(`_G.run:Disconnect()`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
