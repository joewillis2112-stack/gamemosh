// Rigs with a body of their own (web/datamodel.js ownBody, poseModel; runtime/rigs.js, runtime/npcs.js), without the page:
// - ownBody: a Humanoid model with parts besides its HumanoidRootPart has one; one with only the root (the editor's
//   Insert Rig, Players:CreateHumanoidModelFromDescriptionAsync) hasn't; an accessory's Handle or a tool's part doesn't
//   count; parts a generated body made (isCharacter) don't either;
// - its Humanoid's Animator poses its own parts through their Motor6Ds, as an AnimationController's does: an R6 dummy
//   built of parts raises its right arm; the track stopped, the arm comes back.
import createLuau from '../web/luau.mjs';
import { DataModel, ownBody } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimations(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = (src, n = 4) => { vm.run('ob', src); frame(n); };
run(`
local function part(m, name, size, cf) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = cf p.Anchored = false p.Parent = m return p end
local m = Instance.new("Model") m.Name = "Dummy"
local root = part(m, "HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(0, 3, 20)) root.Anchored = true root.Transparency = 1
local torso = part(m, "Torso", Vector3.new(2, 2, 1), CFrame.new(0, 3, 20))
local arm = part(m, "Right Arm", Vector3.new(1, 2, 1), CFrame.new(1.5, 3, 20))
local function motor(name, p0, p1, c0, c1) local j = Instance.new("Motor6D") j.Name = name j.Part0 = p0 j.Part1 = p1 j.C0 = c0 j.C1 = c1 j.Parent = p0 return j end
motor("RootJoint", root, torso, CFrame.new(), CFrame.new())
motor("Right Shoulder", torso, arm, CFrame.new(1, 0.5, 0), CFrame.new(-0.5, 0.5, 0))
local hum = Instance.new("Humanoid") hum.Parent = m
local animator = Instance.new("Animator") animator.Parent = hum
m.Parent = workspace
local ks = Instance.new("KeyframeSequence") ks.Name = "Raise" ks.Loop = true ks.Parent = game:GetService("ReplicatedStorage")
local function kf(time)
  local k = Instance.new("Keyframe") k.Time = time
  local r = Instance.new("Pose") r.Name = "HumanoidRootPart" r.Weight = 0 r.Parent = k
  local tp = Instance.new("Pose") tp.Name = "Torso" tp.Weight = 0 tp.Parent = r
  local p = Instance.new("Pose") p.Name = "Right Arm" p.CFrame = CFrame.Angles(0, 0, math.rad(90)) p.Parent = tp
  k.Parent = ks
end
kf(0) kf(1)
local anim = Instance.new("Animation") anim.AnimationId = "studio://ReplicatedStorage.Raise"
_G.track = animator:LoadAnimation(anim) _G.track:Play(0)
_G.arm = arm
-- Others: only a root; a root and an accessory; a root and a tool's part.
local bare = Instance.new("Model") Instance.new("Humanoid").Parent = bare part(bare, "HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(10, 3, 0))
local hat = Instance.new("Model") Instance.new("Humanoid").Parent = hat part(hat, "HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(14, 3, 0))
local acc = Instance.new("Accessory") part(acc, "Handle", Vector3.new(1, 1, 1), CFrame.new(14, 5, 0)) acc.Parent = hat
local held = Instance.new("Model") Instance.new("Humanoid").Parent = held part(held, "HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(18, 3, 0))
local tool = Instance.new("Tool") part(tool, "Handle", Vector3.new(1, 1, 1), CFrame.new(18, 3, 1)) tool.Parent = held
for _, x in { bare, hat, held } do x.Parent = workspace end
_G.models = { m, bare, hat, held }`, 30);
const models = [...dm.workspace.children].filter(c => c.ClassName === 'Model');
const byName = n => models.find(m => m.props.Name === n);
const flags = models.map(m => ownBody(m));
check(JSON.stringify(flags) === '[true,false,false,false]', `ownBody: parts besides the root count; only a root, an accessory's Handle or a tool's part don't (${JSON.stringify(flags)})`);
const gen = byName('Dummy'); // a generated body's parts are isCharacter: they don't count
for (const p of gen.children) if (p.ClassName === 'Part' && p.props.Name !== 'HumanoidRootPart') p.isCharacter = true;
const genFlag = ownBody(gen);
for (const p of gen.children) if (p.ClassName === 'Part') delete p.isCharacter;
check(genFlag === false, `a generated body's own parts (isCharacter) don't count (${genFlag})`);
run(`local a = _G.arm print("raised", string.format("%.2f %.2f %.2f", a.Position.X, a.Position.Y, a.CFrame.UpVector.X))`, 1);
// The shoulder at (1, 3.5); C1:Inverse() puts the arm's centre (0.5, -0.5) from it, turned 90° about Z: (0.5, 0.5), so
// (1.5, 4); its up vector (-1, 0, 0).
check(said('raised') === '1.50 4.00 -1.00', `the Humanoid's Animator poses the dummy's own arm through its Motor6D (${said('raised')})`);
run(`_G.track:Stop(0)`, 3);
run(`local a = _G.arm print("down", string.format("%.2f %.2f %.2f", a.Position.X, a.Position.Y, a.CFrame.UpVector.Y))`, 1);
check(said('down') === '1.50 3.00 1.00', `the track stopped: the arm back (${said('down')})`);
check(!out.some(l => l.startsWith('ERR')), 'no script errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join(' | ') : ''));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
