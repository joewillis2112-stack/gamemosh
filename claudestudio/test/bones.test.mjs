// Classes the API dump documents that Studio lacked, found by listing the dump's classes against ours: Bone (an
// Attachment that animations pose by name, chained under other bones), TouchTransmitter (the "TouchInterest" connecting
// Touched or TouchEnded makes), NumberPose, SurfaceSelection, ViewportCamera and UIBlur; HumanoidRigDescription. (web/datamodel.js; the drawing: runtime/adornments.js,
// runtime/touches.js, checked in test/scenarios/humevents.mjs and adornments.mjs.)
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimations(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
vm.run('b', `
local function r(cf) return string.format("%.2f,%.2f,%.2f", cf.X, cf.Y, cf.Z) end
local p = Instance.new("Part") p.Anchored = true p.CFrame = CFrame.new(10, 0, 0) p.Parent = workspace
local b1 = Instance.new("Bone") b1.Name = "Upper" b1.CFrame = CFrame.new(0, 2, 0) b1.Parent = p
local b2 = Instance.new("Bone") b2.Name = "Lower" b2.CFrame = CFrame.new(0, 3, 0) b2.Parent = b1
print("isa", b1:IsA("Attachment"), b1.ClassName, b1.Transform == CFrame.new())
print("world", r(b1.WorldCFrame), r(b2.WorldCFrame), r(b2.WorldPosition))
b1.Transform = CFrame.Angles(0, 0, math.pi / 2)
print("transformed", r(b1.TransformedCFrame), r(b1.TransformedWorldCFrame), r(b2.TransformedWorldCFrame), r(b2.WorldCFrame), string.format("%.2f", b1.TransformedCFrame.RightVector.Y))
print("readonly", (select(2, pcall(function() b1.TransformedWorldCFrame = CFrame.new() end))):match(":%d+: (.*)"))
local a = Instance.new("Attachment") a.Parent = p
local rope = Instance.new("RopeConstraint") rope.Attachment0 = a rope.Attachment1 = b2 rope.Parent = p
print("constraint", #b2:GetConstraints(), rope.Attachment1 == b2)
-- An AnimationController's Animator poses a bone by its own name.
local m = Instance.new("Model") m.Parent = workspace p.Parent = m
local ac = Instance.new("AnimationController") ac.Parent = m
local an = Instance.new("Animator") an.Parent = ac
local ks = Instance.new("KeyframeSequence") ks.Loop = true
for _, t in { 0, 1 } do
  local kf = Instance.new("Keyframe") kf.Time = t kf.Parent = ks
  local root = Instance.new("Pose") root.Name = "Root" root.Weight = 0 root.Parent = kf
  local pose = Instance.new("Pose") pose.Name = "Lower" pose.CFrame = CFrame.new(0, 5, 0) pose.Parent = root
  local face = Instance.new("NumberPose") face.Name = "JawDrop" face.Value = 0.5 face.Parent = kf
end
local track = an:LoadAnimation((function() local x = Instance.new("Animation") x.AnimationId = game:GetService("KeyframeSequenceProvider"):RegisterKeyframeSequence(ks) return x end)())
track:Play(0)
task.delay(0.2, function()
  print("posed", r(b2.Transform), r(b2.TransformedWorldCFrame))
  track:Stop(0)
  task.delay(0.1, function() print("unposed", r(b2.Transform)) end)
end)
local np = Instance.new("NumberPose")
print("numberpose", np:IsA("PoseBase"), np.Value, np.Weight)
-- TouchTransmitter: connecting Touched or TouchEnded makes one TouchInterest; it can't be made by a script.
local q = Instance.new("Part") q.Anchored = true q.CanCollide = false q.Parent = workspace
local other = Instance.new("Part") other.Anchored = true other.Parent = workspace
local before, touching = q:FindFirstChild("TouchInterest"), #q:GetTouchingParts()
local c = q.Touched:Connect(function() end)
q.TouchEnded:Connect(function() end)
local ti = q:FindFirstChild("TouchInterest")
print("touchinterest", before, touching, ti and ti.ClassName, #q:GetChildren(), #q:GetTouchingParts())
c:Disconnect()
print("kept", q:FindFirstChild("TouchInterest") ~= nil)
ti:Destroy()
print("removed", #q:GetTouchingParts(), (select(2, pcall(Instance.new, "TouchTransmitter"))))
local m2 = Instance.new("Model") m2.ChildAdded:Connect(function() end)
print("notpart", #m2:GetChildren())
local ss = Instance.new("SurfaceSelection")
print("surfacesel", ss.TargetSurface, ss:IsA("PartAdornment"), ss.Adornee)
local vc = Instance.new("ViewportCamera") vc.FieldOfView = 500
local vf = Instance.new("ViewportFrame") vf.CurrentCamera = vc
print("viewportcam", vc:IsA("Camera"), vc.FieldOfView, vf.CurrentCamera == vc)
local ub = Instance.new("UIBlur")
print("uiblur", ub.Strength, ub.Color, ub.Transparency, ub.Enabled, ub:IsA("UIComponent"))
`);
frame(40);
const v = said;
check(v('isa') === 'true Bone true', `a Bone is an Attachment; Transform starts as identity (${v('isa')})`);
check(v('world') === '10.00,2.00,0.00 10.00,5.00,0.00 10.00,5.00,0.00', `a bone under a bone: its world frame is its parent bone's times its own (${v('world')})`);
check(v('transformed') === '0.00,2.00,0.00 10.00,2.00,0.00 7.00,2.00,0.00 10.00,5.00,0.00 1.00', `TransformedCFrame is CFrame * Transform; TransformedWorldCFrame chains through the parent bone's; WorldCFrame stays untransformed (${v('transformed')})`);
check(v('readonly') === 'Unable to assign property TransformedWorldCFrame. Property is read only', `TransformedWorldCFrame is read only (${v('readonly')})`);
check(v('constraint') === '1 true', `a constraint takes a Bone as an attachment (${v('constraint')})`);
check(v('posed') === '0.00,5.00,0.00 2.00,2.00,0.00' && v('unposed') === '0.00,0.00,0.00', `an AnimationController's track poses a bone by its name (Transform), and stopping puts it back (${v('posed')} / ${v('unposed')})`);
check(v('numberpose') === 'true 0 1', `NumberPose: a PoseBase with a Value (${v('numberpose')})`);
check(v('touchinterest') === 'nil 0 TouchTransmitter 1 1', `connecting Touched and TouchEnded makes one TouchInterest; with it, a CanCollide false part's GetTouchingParts finds what it overlaps (${v('touchinterest')})`);
check(v('kept') === 'true', 'disconnecting keeps it');
check(v('removed') === '0 Unable to create an Instance of type "TouchTransmitter"', `removing it ends GetTouchingParts' exception; a script can't make one (${v('removed')})`);
check(v('notpart') === '0', 'a Model listening for ChildAdded gets none');
check(v('surfacesel') === 'Enum.NormalId.Right true nil', `SurfaceSelection: TargetSurface Right by default, a PartAdornment (${v('surfacesel')})`);
check(v('viewportcam') === 'true 120 true', `ViewportCamera: a Camera (FieldOfView clamped as a Camera's) a ViewportFrame can use (${v('viewportcam')})`);
check(v('uiblur') === 'Enum.UIBlurStrength.Heavy 1, 1, 1 0 true true', `UIBlur: Heavy, white, opaque tint, on (${v('uiblur')})`);
// HumanoidRigDescription: AutoRig from an R15 rig's Motor6Ds (and a Bone named Spine), then from an R6 one's; the lookups.
vm.run('rig', `
local function rig(names)
  local m = Instance.new("Model")
  local torso = Instance.new("Part") torso.Name = "Torso0" torso.Parent = m
  for _, pair in names do
    local p = Instance.new("Part") p.Name = pair[2] p.Parent = m
    local j = Instance.new("Motor6D") j.Name = pair[1] j.Part0 = torso j.Part1 = p j.Parent = p
  end
  return m
end
local r15 = rig({ { "Root", "LowerTorso" }, { "Waist", "UpperTorso" }, { "Neck", "Head" }, { "LeftShoulder", "LeftUpperArm" }, { "LeftElbow", "LeftLowerArm" } })
local spine = Instance.new("Bone") spine.Name = "Spine" spine.Parent = r15.UpperTorso
local d = Instance.new("HumanoidRigDescription")
d:AutoRig(r15)
local function nm(j) return j and (j.Name .. "@" .. (j:IsA("Bone") and j.Parent.Name or j.Part1.Name)) or "nil" end
local labels = {} for _, l in d:GetContainedJointLabels("leftupperarm") do table.insert(labels, l.Name) end
d:SetJointRangeMax(Enum.RigLabel.Neck, Vector3.new(30, 60, 10))
print("rig15", nm(d.Waist), nm(d:GetJointFromName("leftlowerarm")), nm(d:GetJointFromName("NECK")), nm(d:GetJoint(Enum.RigLabel.Spine)), nm(d.RightShoulder), table.concat(labels, ","), tostring(d:GetJointRangeMax(Enum.RigLabel.Neck)), d.NeckRangeMax == Vector3.new(30, 60, 10))
local r6 = rig({ { "RootJoint", "Torso" }, { "Left Shoulder", "Left Arm" }, { "Right Hip", "Right Leg" } })
d:AutoRig(r6)
print("rig6", nm(d.Root), nm(d.LeftShoulder), nm(d.RightHip), nm(d.Waist), #d:GetJointNames(), #d:GetR15JointNames(), table.concat(d:GetR6JointNames(), ","), d:GetR6JointLabels()[2].Name)
print("rigerr", (pcall(function() d:GetJoint(Enum.RigLabel.Thumb1) end)))`); vm.flush();
check(v('rig15') === 'Waist@UpperTorso LeftElbow@LeftLowerArm Neck@Head Spine@UpperTorso nil LeftShoulder 30, 60, 10 true', `HumanoidRigDescription: AutoRig takes an R15 rig's joints by name (a Bone named Spine too); GetJointFromName by joint or body part, any case; ranges set and read (${v('rig15')})`);
check(v('rig6') === 'RootJoint@Torso Left Shoulder@Left Arm Right Hip@Right Leg nil 22 15 Root,Neck,LeftShoulder,RightShoulder,LeftHip,RightHip Neck', `AutoRig on an R6 rig: its joint names; the name lists in the page's orders (${v('rig6')})`);
check(v('rigerr') === 'false', `a finger label has no joint here: an error (${v('rigerr')})`);
check(!out.some(l => l.startsWith('ERR')), `no uncaught errors (${out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
