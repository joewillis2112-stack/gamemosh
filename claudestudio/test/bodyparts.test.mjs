// Humanoid:ReplaceBodyPartR15 (web/datamodel.js; classes/Humanoid.yaml), from Luau, on a small R15 rig built with
// BuildRigFromAttachments:
// - true; the new part is in the character and the old one gone;
// - the shoulder Motor6D moves into the new part (Part1 the new part, C1 its LeftShoulderRigAttachment); the elbow joint
//   in the lower arm holds it (Part0, C0 its LeftElbowRigAttachment); a WeldConstraint naming the old part names the new;
// - an attachment the new part lacks (an accessory's) moves over; one it has stays its own;
// - false for a body part the character doesn't have, and for Unknown; a non-part is an error.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));

vm.run('rig', `local m = Instance.new("Model") m.Name = "Dummy" m.Parent = workspace
local function part(name, size) local p = Instance.new("Part") p.Name = name p.Size = size p.Parent = m return p end
local function att(p, name, pos) local a = Instance.new("Attachment") a.Name = name a.Position = pos a.Parent = p return a end
local root, torso, upper, lower = part("HumanoidRootPart", Vector3.new(2, 2, 1)), part("UpperTorso", Vector3.new(2, 1.6, 1)), part("LeftUpperArm", Vector3.new(1, 1.2, 1)), part("LeftLowerArm", Vector3.new(1, 1.2, 1))
att(root, "RootRigAttachment", Vector3.new(0, 0, 0)) att(torso, "RootRigAttachment", Vector3.new(0, -0.5, 0))
att(torso, "LeftShoulderRigAttachment", Vector3.new(-1, 0.5, 0)) att(upper, "LeftShoulderRigAttachment", Vector3.new(0, 0.4, 0))
att(upper, "LeftElbowRigAttachment", Vector3.new(0, -0.4, 0)) att(lower, "LeftElbowRigAttachment", Vector3.new(0, 0.4, 0))
att(upper, "LeftShoulderAttachment", Vector3.new(0, 0.6, 0))
local h = Instance.new("Humanoid") h.Parent = m
h:BuildRigFromAttachments()
local wc = Instance.new("WeldConstraint") wc.Name = "Shield" wc.Part0 = upper wc.Part1 = torso wc.Parent = torso
_G.old = upper
local new = Instance.new("Part") new.Name = "LeftUpperArm" new.Size = Vector3.new(1.2, 1.5, 1.2)
att(new, "LeftShoulderRigAttachment", Vector3.new(0, 0.7, 0)) att(new, "LeftElbowRigAttachment", Vector3.new(0, -0.7, 0))
print("ok", h:ReplaceBodyPartR15(Enum.BodyPartR15.LeftUpperArm, new))
local sh = new:FindFirstChild("LeftShoulder")
print("parts", new.Parent == m, _G.old.Parent, m:FindFirstChild("LeftUpperArm") == new)
print("shoulder", sh ~= nil and sh.ClassName, sh and sh.Part0 == torso, sh and sh.Part1 == new, sh and sh.C1.Position, sh and sh.C0.Position)
local el = lower:FindFirstChild("LeftElbow")
print("elbow", el.Part0 == new, el.Part1 == lower, el.C0.Position, el.C1.Position)
print("weld", wc.Part0 == new)
print("atts", new:FindFirstChild("LeftShoulderAttachment") ~= nil, #new:GetChildren(), new.LeftShoulderRigAttachment.Position)
print("part", h:GetBodyPartR15(new))
print("missing", h:ReplaceBodyPartR15(Enum.BodyPartR15.RightFoot, Instance.new("Part")), h:ReplaceBodyPartR15(Enum.BodyPartR15.Unknown, Instance.new("Part")))
print("bad", pcall(function() h:ReplaceBodyPartR15(Enum.BodyPartR15.LeftLowerArm, Instance.new("Folder")) end))`);
frame(2);
check(last('ok') === 'true', `ReplaceBodyPartR15 returns true (${last('ok')})`);
check(last('parts') === 'true nil true', `the new part is in the character, the old one destroyed (${last('parts')})`);
check(last('shoulder') === 'Motor6D true true 0, 0.699999988079071, 0 -1, 0.5, 0', `the shoulder moves into the new part: Part1 the new part, C1 its rig attachment, C0 the torso's (${last('shoulder')})`);
check(last('elbow') === 'true true 0, -0.699999988079071, 0 0, 0.4000000059604645, 0', `the elbow in the lower arm holds the new part: C0 from its rig attachment (${last('elbow')})`);
check(last('weld') === 'true', 'a WeldConstraint naming the old part names the new one');
check(last('atts') === 'true 4 0, 0.699999988079071, 0', `the accessory attachment moved over; the new part's own rig attachments stay (${last('atts')})`);
check(last('part') === 'Enum.BodyPartR15.LeftUpperArm', `GetBodyPartR15 knows the new part (${last('part')})`);
check(last('missing') === 'false false', `no such part, or Unknown: false (${last('missing')})`);
check(/^false/.test(last('bad') || ''), `a part that isn't a BasePart is an error (${last('bad')})`);
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
