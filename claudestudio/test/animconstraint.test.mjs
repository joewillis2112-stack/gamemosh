// AnimationConstraint (classes/AnimationConstraint.yaml; devforum.roblox.com/t/4298561) from Luau, without physics:
// - defaults (robloxapi.github.io: IsKinematic false outside avatar rigs; strengths and dampings 1; MaxForce and
//   MaxTorque 10000); not a Motor6D, a Constraint;
// - C0, C1, Part0, Part1: read-only aliases of Attachment0.CFrame, Attachment1.CFrame and their parts; setting one errors;
// - IsKinematic: Attachment1 held exactly at Attachment0 * Transform, the parts one assembly (Active); a Transform set by
//   a script moves the part; not kinematic: the parts come apart into their own assemblies (the force drive is physics:
//   test/scenarios/animconstraint.mjs);
// - an AnimationController's Animator writes its Transform as a Motor6D's (by Attachment1's part's name);
// - an Explosion breaks joints, not constraints ("Constraints will not be broken by an explosion").
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const pl = new Instance(dm, 'Player'); Object.assign(pl.props, { Name: 'Ann', UserId: 42 });
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimations(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = (src, n = 4) => { vm.run('ac', src); frame(n); };

run(`local c = Instance.new("AnimationConstraint")
print("defaults", c.IsKinematic, c.AngularStrength, c.AngularDamping, c.LinearStrength, c.LinearDamping, c.MaxForce, c.MaxTorque, c.Transform == CFrame.identity, c.Enabled)
print("isa", c:IsA("Motor6D"), c:IsA("Constraint"), c:IsA("JointInstance"))
print("alias0", c.C0 == CFrame.identity, c.Part0, c.Part1)`);
check(said('defaults')[0] === 'false 1 1 1 1 10000 10000 true true', `defaults (${said('defaults')[0]})`);
check(said('isa')[0] === 'false true false', `IsA: not a Motor6D or a JointInstance, a Constraint (${said('isa')[0]})`);
check(said('alias0')[0] === 'true nil nil', `with no attachments, C0 is the identity and Part0, Part1 nil (${said('alias0')[0]})`);

// An anchored shoulder and an arm, joined kinematically: the arm's attachment sits at the shoulder's turned by Transform.
run(`local s = Instance.new("Part") s.Name = "Shoulder" s.Anchored = true s.Size = Vector3.new(2, 2, 2) s.CFrame = CFrame.new(0, 10, 0) s.Parent = workspace
local arm = Instance.new("Part") arm.Name = "Arm" arm.Size = Vector3.new(1, 4, 1) arm.CFrame = CFrame.new(20, 0, 0) arm.Parent = workspace
local a0 = Instance.new("Attachment") a0.Name = "ShoulderRigAttachment" a0.Position = Vector3.new(1.5, 0, 0) a0.Parent = s
local a1 = Instance.new("Attachment") a1.Name = "ShoulderRigAttachment" a1.Position = Vector3.new(0, 2, 0) a1.Parent = arm
local c = Instance.new("AnimationConstraint") c.Name = "RightShoulder" c.IsKinematic = true c.Attachment0 = a0 c.Attachment1 = a1 c.Parent = arm
task.wait()
local function at() return string.format("%.2f %.2f %.2f", arm.Position.X, arm.Position.Y, arm.Position.Z) end
print("kin", at(), c.Active, arm.AssemblyRootPart == s)
print("alias", c.C0 == a0.CFrame, c.C1 == a1.CFrame, c.Part0 == s, c.Part1 == arm)
local ok, err = pcall(function() c.C0 = CFrame.new(1, 2, 3) end)
local ok2 = pcall(function() c.Part1 = s end)
print("ro", ok, ok2, err)
c.Transform = CFrame.Angles(0, 0, math.rad(90))
task.wait()
print("turned", at())
c.IsKinematic = false
task.wait()
print("loose", c.Active, arm.AssemblyRootPart == arm)
_G.ac = c`);
check(said('kin')[0] === '1.50 8.00 0.00 true true', `kinematic: the arm's attachment meets the shoulder's; one assembly, Active (${said('kin')[0]})`);
check(said('alias')[0] === 'true true true true', `C0, C1, Part0, Part1 follow the attachments (${said('alias')[0]})`);
check(/^false false .*C0/.test(said('ro')[0] || ''), `setting C0 or Part1 errors (${said('ro')[0]})`);
check(said('turned')[0] === '3.50 10.00 0.00', `a script's Transform (90° about Z) swings the arm up and out about the joint (${said('turned')[0]})`);
check(said('loose')[0] === 'false true', `IsKinematic false: no longer one assembly here (physics drives it) (${said('loose')[0]})`);

// An AnimationController's Animator: a lid on a chest, hinged by a kinematic AnimationConstraint, opened by a sequence.
run(`local m = Instance.new("Model") m.Name = "Chest"
local base = Instance.new("Part") base.Name = "Base" base.Anchored = true base.Size = Vector3.new(4, 2, 2) base.CFrame = CFrame.new(0, 1, 50) base.Parent = m
local lid = Instance.new("Part") lid.Name = "Lid" lid.Size = Vector3.new(4, 0.5, 2) lid.CFrame = CFrame.new(0, 2.25, 50) lid.Parent = m
local h0 = Instance.new("Attachment") h0.Position = Vector3.new(0, 1, -1) h0.Parent = base
local h1 = Instance.new("Attachment") h1.Position = Vector3.new(0, -0.25, -1) h1.Parent = lid
local j = Instance.new("AnimationConstraint") j.IsKinematic = true j.Attachment0 = h0 j.Attachment1 = h1 j.Parent = lid
local ac = Instance.new("AnimationController") ac.Parent = m
local animator = Instance.new("Animator") animator.Parent = ac
m.Parent = workspace
local ks = Instance.new("KeyframeSequence") ks.Name = "Open" ks.Loop = false ks.Parent = game:GetService("ReplicatedStorage")
local function kf(time, deg)
  local k = Instance.new("Keyframe") k.Time = time
  local root = Instance.new("Pose") root.Name = "Base" root.Weight = 0 root.Parent = k
  local p = Instance.new("Pose") p.Name = "Lid" p.CFrame = CFrame.Angles(math.rad(deg), 0, 0) p.Parent = root
  k.Parent = ks
end
kf(0, -90) kf(1, -90)
local anim = Instance.new("Animation") anim.AnimationId = "studio://ReplicatedStorage.Open"
animator:LoadAnimation(anim):Play(0)
_G.lid = lid _G.j = j`, 30);
run(`print("lid", string.format("%.2f %.2f %.2f", _G.lid.Position.X, _G.lid.Position.Y, _G.lid.Position.Z), select(1, _G.j.Transform:ToEulerAnglesXYZ()) < -1.5)`, 1);
// The hinge (0, 2, 49); turned -90° about X the lid's centre, (0, 0.25, 1) from it, goes to (0, 1, -0.25) from it.
check(said('lid')[0] === '0.00 3.00 48.75 true', `the Animator sets its Transform and the lid stands up about its hinge (${said('lid')[0]})`);

// Explosion: the weld breaks; the RigidConstraint and AnimationConstraint beside it don't.
run(`local function part(name, pos) local p = Instance.new("Part") p.Name = name p.Anchored = true p.CFrame = CFrame.new(pos) p.Parent = workspace return p end
local a, b = part("XA", Vector3.new(0, 0, 100)), part("XB", Vector3.new(0, 2, 100))
local w = Instance.new("Weld") w.Part0 = a w.Part1 = b w.Parent = a
local a0 = Instance.new("Attachment") a0.Parent = a local a1 = Instance.new("Attachment") a1.Parent = b
local r = Instance.new("RigidConstraint") r.Attachment0 = a0 r.Attachment1 = a1 r.Parent = a
local k = Instance.new("AnimationConstraint") k.Attachment0 = a0 k.Attachment1 = a1 k.Parent = a
local e = Instance.new("Explosion") e.Position = Vector3.new(0, 1, 100) e.BlastRadius = 6 e.BlastPressure = 1000 e.Parent = workspace
task.wait() task.wait()
print("boom", a:FindFirstChildOfClass("Weld") ~= nil, a:FindFirstChildOfClass("RigidConstraint") ~= nil, a:FindFirstChildOfClass("AnimationConstraint") ~= nil)`, 6);
check(said('boom')[0] === 'false true true', `an Explosion breaks the weld, not the constraints (${said('boom')[0]})`);

check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).slice(0, 2).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
