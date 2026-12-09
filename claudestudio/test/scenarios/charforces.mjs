// What moves an assembly moves a character (runtime/charforces.js; classes/BasePart.yaml AssemblyLinearVelocity and
// ApplyImpulse, VectorForce.yaml, LinearVelocity.yaml, BodyVelocity.yaml, AlignOrientation.yaml, Explosion.yaml,
// Humanoid.yaml PlatformStand and EvaluateStateMachine), on places/npc-lab.luau, measured from the root part:
// - its parts report its velocity: walking at WalkSpeed, falling at g t (the root's and the head's AssemblyLinearVelocity);
// - a script's AssemblyLinearVelocity (0, 100, 0) launches it 100² / 2g; ApplyImpulse (0, 60 x AssemblyMass, 0) 60² / 2g;
// - a VectorForce of 1.5 times its weight lifts it at g / 2; half its weight leaves it standing;
// - LinearVelocity and BodyVelocity (0, 20, 0) carry it up at 20 studs/s;
// - an AlignOrientation (AutoRotate off) turns it to face +X;
// - an Explosion's pressure pushes it away (joints kept: DestroyJointRadiusPercent 0);
// - PlatformStand: MoveTo doesn't walk it; pushed, it slides to a stop;
// - EvaluateStateMachine false: a state set with ChangeState stays while it flies (no state machine);
// - an NPC (Walker) takes an impulse as the player does.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('cf', s), src); if (n) await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(/^.*\[luau\] [^ ]+ /, ''));
  for (let i = 0; i < 60; i++) { if (await t.eval(() => { const s = window.studio, m = s.dm.workspace.children.find(c => c.props.Name === 'Walker'), e = m && s.npcs.npcs.get(m); return !!(e && e.char); })) break; await t.sim(5); }
  await t.sim(30);
  const me = 'local pl = game.Players.LocalPlayer local c = pl.Character local r = c.HumanoidRootPart local h = c.Humanoid';
  const at = () => t.eval(() => { const S = window.studio, m = S.dm.service('Players').props.LocalPlayer.props.Character, r = m.children.find(c => c.props.Name === 'HumanoidRootPart'), cf = r.props.CFrame, v = r.props.AssemblyLinearVelocity, hd = m.children.find(c => c.props.Name === 'Head').props.AssemblyLinearVelocity; return { p: [cf.x, cf.y, cf.z], v: [v.x, v.y, v.z], head: [hd.x, hd.y, hd.z], look: [-cf.m[5], -cf.m[8], -cf.m[11]] }; });
  // A fresh spot, standing, its forces gone.
  let spot = 0;
  const fresh = async () => {
    spot++;
    await run(`${me} for _, d in c:GetDescendants() do if d:IsA("Constraint") or d:IsA("BodyMover") or (d:IsA("Attachment") and d.Name == "Push") then d:Destroy() end end
      h.PlatformStand = false h.EvaluateStateMachine = true h.AutoRotate = true r.CFrame = CFrame.new(${-120 + spot * 25}, r.Position.Y + 1, -120)`, 45);
  };
  const apex = async (frames = 150) => { const y0 = (await at()).p[1]; let top = y0; for (let i = 0; i < frames; i++) { await t.sim(1); top = Math.max(top, (await at()).p[1]); } return top - y0; };
  const f2 = v => v.map(x => x.toFixed(2)).join(', ');

  // Its velocity, walking and falling.
  await fresh();
  await run(`${me} h:MoveTo(r.Position + Vector3.new(200, 0, 0))`, 60);
  const w = await at();
  check(Math.abs(Math.hypot(w.v[0], w.v[2]) - 16) < 0.6 && Math.abs(w.v[1]) < 0.5 && Math.hypot(...w.head.map((x, i) => x - w.v[i])) < 1e-6, `walking: the root's AssemblyLinearVelocity is WalkSpeed, and the head's the same (${f2(w.v)}; ${f2(w.head)})`);
  await fresh();
  await run(`${me} r.CFrame = r.CFrame + Vector3.new(0, 150, 0)`, 30);
  const fl = await at();
  check(Math.abs(fl.v[1] + 196.2 * 0.5) < 6, `falling for 0.5 s: its Y velocity -g t (${fl.v[1].toFixed(2)}, want ${(-98.1).toFixed(2)})`);

  // A launch pad, and an impulse.
  await fresh();
  await run(`${me} r.AssemblyLinearVelocity = Vector3.new(0, 100, 0)`, 0);
  const up100 = await apex();
  check(Math.abs(up100 - 1e4 / 392.4) < 1.5, `AssemblyLinearVelocity (0, 100, 0): up 100² / 2g (${up100.toFixed(2)}, want ${(1e4 / 392.4).toFixed(2)})`);
  await fresh();
  await run(`${me} print("mass", r.AssemblyMass > 1) r:ApplyImpulse(Vector3.new(0, 60 * r.AssemblyMass, 0))`, 0);
  const up60 = await apex();
  check(said('mass')[0] === 'true' && Math.abs(up60 - 3600 / 392.4) < 0.8, `ApplyImpulse (0, 60 x AssemblyMass, 0): up 60² / 2g (${up60.toFixed(2)}, want ${(3600 / 392.4).toFixed(2)})`);

  // Forces: a VectorForce over and under its weight, LinearVelocity, BodyVelocity.
  const force = k => `${me} local a = Instance.new("Attachment") a.Name = "Push" a.Parent = r local f = Instance.new("VectorForce") f.Attachment0 = a f.RelativeTo = Enum.ActuatorRelativeTo.World f.ApplyAtCenterOfMass = true f.Force = Vector3.new(0, ${k} * r.AssemblyMass * workspace.Gravity, 0) f.Parent = r`;
  await fresh(); let y0 = (await at()).p[1];
  await run(force(1.5), 60);
  const vf = (await at()).p[1] - y0;
  check(Math.abs(vf - 0.25 * 196.2) < 5, `VectorForce 1.5 x its weight: up g t² / 4 in a second (${vf.toFixed(2)}, want ${(0.25 * 196.2).toFixed(2)})`);
  await fresh(); y0 = (await at()).p[1];
  await run(force(0.5), 60);
  const vh = (await at()).p[1] - y0;
  check(Math.abs(vh) < 0.2, `VectorForce half its weight: it stays standing (${vh.toFixed(3)})`);
  await fresh(); y0 = (await at()).p[1];
  await run(`${me} local a = Instance.new("Attachment") a.Name = "Push" a.Parent = r local l = Instance.new("LinearVelocity") l.Attachment0 = a l.MaxForce = math.huge l.VectorVelocity = Vector3.new(0, 20, 0) l.Parent = r`, 60);
  const lv = await at();
  check(Math.abs(lv.v[1] - 20) < 1.5 && Math.abs(lv.p[1] - y0 - 20) < 3, `LinearVelocity (0, 20, 0): up at 20 studs/s (vy ${lv.v[1].toFixed(2)}; ${(lv.p[1] - y0).toFixed(2)} up in a second)`);
  await fresh(); y0 = (await at()).p[1];
  await run(`${me} local b = Instance.new("BodyVelocity") b.MaxForce = Vector3.new(1e9, 1e9, 1e9) b.Velocity = Vector3.new(0, 20, 0) b.Parent = r`, 60);
  const bv = await at();
  check(Math.abs(bv.v[1] - 20) < 1.5 && Math.abs(bv.p[1] - y0 - 20) < 3, `BodyVelocity (0, 20, 0): up at 20 studs/s (vy ${bv.v[1].toFixed(2)}; ${(bv.p[1] - y0).toFixed(2)} up in a second)`);

  // Turning: an AlignOrientation to face +X.
  await fresh();
  await run(`${me} h.AutoRotate = false r.CFrame = CFrame.new(r.Position) local a = Instance.new("Attachment") a.Name = "Push" a.Parent = r local o = Instance.new("AlignOrientation") o.Mode = Enum.OrientationAlignmentMode.OneAttachment o.Attachment0 = a o.CFrame = CFrame.lookAt(Vector3.zero, Vector3.xAxis) o.Responsiveness = 30 o.Parent = r`, 90);
  const ao = await at();
  check(ao.look[0] > 0.98, `AlignOrientation: it turns to face +X (look ${f2(ao.look)})`);

  // An explosion beside it.
  await fresh();
  const p0 = (await at()).p;
  await run(`${me} local e = Instance.new("Explosion") e.Position = r.Position + Vector3.new(-6, -2, 0) e.BlastRadius = 12 e.BlastPressure = 200000 e.DestroyJointRadiusPercent = 0 e.Parent = workspace`, 40);
  const ex = await at();
  await run(`${me} print("hp", h.Health)`, 0);
  check(ex.p[0] - p0[0] > 2 && said('hp').pop() === '100', `an Explosion beside it pushes it away (${(ex.p[0] - p0[0]).toFixed(2)} studs in +X) and, joints kept, it lives (${said('hp').pop()})`);

  // PlatformStand: no walking; pushed, it slides to a stop.
  await fresh(); let q0 = (await at()).p;
  await run(`${me} h.PlatformStand = true h:MoveTo(r.Position + Vector3.new(0, 0, 100))`, 60);
  let q1 = (await at()).p;
  const walked = Math.hypot(q1[0] - q0[0], q1[2] - q0[2]);
  await run(`${me} r.AssemblyLinearVelocity = Vector3.new(20, 0, 0)`, 90);
  const q2 = (await at()).p, slid = q2[0] - q1[0], still = Math.hypot(...(await at()).v);
  await run(`${me} print("ps", h:GetState().Name)`, 0);
  check(walked < 0.3 && slid > 1 && slid < 6 && still < 0.1 && said('ps').pop() === 'PlatformStanding', `PlatformStand: MoveTo doesn't walk it (${walked.toFixed(2)}); pushed at 20 it slides ${slid.toFixed(2)} studs and stops (${still.toFixed(3)}); state ${said('ps').pop()}`);

  // EvaluateStateMachine false: ChangeState's state stays while it flies.
  await fresh();
  await run(`${me} h.EvaluateStateMachine = false h:ChangeState(Enum.HumanoidStateType.Physics) r.AssemblyLinearVelocity = Vector3.new(0, 60, 0)`, 20);
  await run(`${me} print("esm", h:GetState().Name)`, 0);
  await run(`${me} h.EvaluateStateMachine = true`, 5);
  await run(`${me} print("esm", h:GetState().Name)`, 0);
  const esm = said('esm');
  check(esm[0] === 'Physics' && esm[1] === 'Freefall', `EvaluateStateMachine false: ChangeState(Physics) stays in the air (${esm[0]}); back on, the state machine says Freefall (${esm[1]})`);

  // An NPC takes an impulse too.
  const ny = () => t.eval(() => window.studio.dm.workspace.children.find(c => c.props.Name === 'Walker').children.find(c => c.props.Name === 'HumanoidRootPart').props.CFrame.y);
  const n0 = await ny();
  await run(`local r = workspace.Walker.HumanoidRootPart r:ApplyImpulse(Vector3.new(0, 60 * r.AssemblyMass, 0))`, 0);
  let ntop = n0; for (let i = 0; i < 60; i++) { await t.sim(1); ntop = Math.max(ntop, await ny()); }
  check(Math.abs(ntop - n0 - 3600 / 392.4) < 0.8, `an NPC's ApplyImpulse lifts it as the player's does (${(ntop - n0).toFixed(2)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
