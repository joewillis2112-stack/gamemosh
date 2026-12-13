// AvatarRules (classes/AvatarRules.yaml and its categories' pages) from Luau, without the page:
// - a tree is checked whole: a child that isn't a category, a second of one, a category with children, an empty tree; a
//   table with an unknown key or a wrong value; every problem in one error, nothing applied;
// - body: CustomBuild clamps the scales into its ranges, then CustomScale scales the body whole to CustomWorldHeight;
// - accessories: a slot override of 0 empties that slot, -1 keeps it; EnableVFX, EnableSound, EnableEmissives;
//   CustomLimit removes (or with Scale shrinks) a rigid accessory sticking out of the body's box;
// - clothing: the classic overrides remove Shirt, Pants, ShirtGraphic;
// - collision: SingleCollider adds a CollisionPart (its top level with the body's) and the rest stop colliding; which
//   parts touch and are queried; applying nil afterward undoes it;
// - AnimationPacksMode StandardR15 turns StarterPlayer.AllowCustomAnimations off;
// - a table with enums by name or value; R6: no effect; a description with UseAvatarSettings applies its own tree.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { makeBody, describedBody } from '../web/runtime/bodygen.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const pl = new Instance(dm, 'Player'); Object.assign(pl.props, { Name: 'Ann', UserId: 42 });
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
let t = 0, fails = 0;
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setImmediate(r)); t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = async (src, n = 12) => { vm.run('ar', src); await frame(n); };

await run(`
local function part(name, size, y, parent) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = CFrame.new(0, y, 0) p.Anchored = true p.Parent = parent return p end
function _G.char(name, rig)
  local m = Instance.new("Model") m.Name = name
  local h = Instance.new("Humanoid") h.RigType = rig or Enum.HumanoidRigType.R15 h.Parent = m
  local root = part("HumanoidRootPart", Vector3.new(2, 2, 1), 3, m)
  part("UpperTorso", Vector3.new(2, 1.6, 1), 3.6, m) part("LowerTorso", Vector3.new(2, 0.4, 1), 2.6, m)
  part("Head", Vector3.new(1.2, 1.2, 1.2), 5, m) part("LeftFoot", Vector3.new(1, 0.4, 1), 0.2, m)
  local function hat(name, kind, size, y)
    local a = Instance.new("Accessory") a.Name = name a.AccessoryType = kind
    local hd = part("Handle", size, y, a) local at = Instance.new("Attachment") at.Name = "HatAttachment" at.Position = Vector3.new(0, -(y - 5.6), 0) at.Parent = hd
    a.Parent = m return a, hd
  end
  hat("Cap", Enum.AccessoryType.Hat, Vector3.new(1, 0.4, 1), 5.6)
  local hair, hh = hat("Hair", Enum.AccessoryType.Hair, Vector3.new(1.2, 0.4, 1.2), 5.4)
  Instance.new("ParticleEmitter").Parent = hh Instance.new("Beam").Parent = hh Instance.new("Sound").Parent = hh Instance.new("Script").Parent = hh Instance.new("ModuleScript").Parent = hh
  local sa = Instance.new("SurfaceAppearance") sa.EmissiveStrength = 3 sa.Parent = m.Head
  Instance.new("Shirt").Parent = m Instance.new("Pants").Parent = m Instance.new("ShirtGraphic").Parent = m
  local d = Instance.new("HumanoidDescription") d.HeightScale = 1.2 d.WidthScale = 0.5 d.HeadScale = 1 d.Parent = h
  m.Parent = workspace
  return m, h
end
local function try(rules) local ok, err = pcall(function() _G.h0:ApplyAvatarRulesAsync(rules) end) return ok and "ok" or tostring(err) end
_G.m0, _G.h0 = _G.char("Bad")
local r = Instance.new("AvatarRules") print("empty", try(r))
Instance.new("Part").Parent = r Instance.new("AvatarBodyRules").Parent = r Instance.new("AvatarBodyRules").Parent = r
local c = Instance.new("AvatarCollisionRules") Instance.new("Folder").Parent = c c.Parent = r
print("bad", try(r))
print("badtable", try({ AvatarRules = { AvatarBodyRules = { ScaleMode = "Huge", Wobble = 1 }, Hats = {} }, Extra = 1 }))
print("rig", _G.m0.Cap.Parent ~= nil, _G.h0:FindFirstChildOfClass("HumanoidDescription").HeightScale)
`);
const bad = said('bad')[0] || '';
check(/no rules/.test(said('empty')[0] || ''), `an empty tree: an error (${said('empty')[0]})`);
check(/Part.*can't be a child/.test(bad) && /more than one AvatarBodyRules/.test(bad) && /AvatarCollisionRules can't have children/.test(bad), `a bad tree: every problem in one error (${bad})`);
const bt = said('badtable')[0] || '';
check(/Extra/.test(bt) && /Hats/.test(bt) && /ScaleMode/.test(bt) && /Wobble/.test(bt), `a bad table: every problem listed (${bt})`);
check(said('rig')[0] === 'true 1.2', `nothing applied after an error (${said('rig')[0]})`);

// The body: CustomBuild clamps, then CustomScale fits 5.5 studs.
await run(`_G.m1, _G.h1 = _G.char("Body")
local r = Instance.new("AvatarRules") local b = Instance.new("AvatarBodyRules") b.BuildMode = Enum.AvatarSettingsBuildMode.CustomBuild b.Parent = r
_G.h1:ApplyAvatarRulesAsync(r)
local d = _G.h1:FindFirstChildOfClass("HumanoidDescription")
print("build", d.HeightScale, d.WidthScale, d.HeadScale)
b.ScaleMode = Enum.AvatarSettingsScaleMode.CustomScale
_G.h1:ApplyAvatarRulesAsync(r)
local e = _G.h1:FindFirstChildOfClass("HumanoidDescription") _G.e = e
print("scaled", e.HeightScale, e.WidthScale, e.HeadScale, e.DepthScale)`);
const [bh, bw, bhd] = (said('build')[0] || '').split(' ').map(Number);
check(Math.abs(bh - 1.05) < 1e-6 && Math.abs(bw - 0.7) < 1e-6 && bhd === 1, `CustomBuild: HeightScale 1.2 clamped to 1.05, WidthScale 0.5 to 0.7, HeadScale 1 kept (${said('build')[0]})`);
const e = dm.workspace.children.find(c => c.props.Name === 'Body').children.find(c => c.ClassName === 'Humanoid').children.find(c => c.ClassName === 'HumanoidDescription');
const H = makeBody(describedBody(e.props)).height, [sh, sw, shd, sd] = (said('scaled')[0] || '').split(' ').map(Number);
check(Math.abs(H - 5.5) < 1e-3 && Math.abs(sh / sw - 1.05 / 0.7) < 1e-6 && Math.abs(shd - sd) < 1e-6, `CustomScale: scaled whole (its proportions kept) to 5.5 studs tall (${H.toFixed(4)}; ${said('scaled')[0]})`);

// Accessories, clothing, collision, animations; by a table with enums by name and value.
await run(`_G.m2, _G.h2 = _G.char("Rules")
_G.h2:ApplyAvatarRulesAsync({ AvatarRules = {
  AvatarAccessoryRules = { HeadAccessoryOverride = 0, EnableVFX = false, EnableSound = false, EnableEmissives = false },
  AvatarClothingRules = { ClassicShirtOverride = 0, ClassicTShirtOverride = 0 },
  AvatarCollisionRules = { CollisionMode = "SingleCollider", TouchAndQueryDetectionMode = 1 },
  AvatarAnimationRules = { AnimationPacksMode = Enum.AvatarSettingsAnimationPacksMode.StandardR15 },
} })
local m = _G.m2 local hh = m.Hair.Handle
print("acc", m:FindFirstChild("Cap") ~= nil, m:FindFirstChild("Hair") ~= nil, hh:FindFirstChildOfClass("ParticleEmitter") ~= nil, hh:FindFirstChildOfClass("Beam") ~= nil, hh:FindFirstChildOfClass("Sound") ~= nil, hh:FindFirstChildOfClass("Script") ~= nil, hh:FindFirstChildOfClass("ModuleScript") ~= nil, m.Head.SurfaceAppearance.EmissiveStrength)
print("cloth", m:FindFirstChildOfClass("Shirt") ~= nil, m:FindFirstChildOfClass("Pants") ~= nil, m:FindFirstChildOfClass("ShirtGraphic") ~= nil)
local cp = m:FindFirstChild("CollisionPart")
print("coll", cp ~= nil, cp and cp.Size, cp and math.round((cp.Position.Y + cp.Size.Y / 2) * 100) / 100, cp and cp.Transparency, cp and cp.CanCollide, cp and cp.CanTouch, m.Head.CanCollide, m.Head.CanTouch, m.Head.CanQuery, hh.CanCollide)
print("anim", game:GetService("StarterPlayer").AllowCustomAnimations, pcall(function() game:GetService("StarterPlayer").AllowCustomAnimations = true end))
_G.h2:ApplyAvatarRulesAsync()
print("undo", m:FindFirstChild("CollisionPart") ~= nil, m.Head.CanCollide, m.Head.CanTouch, hh.CanCollide, game:GetService("StarterPlayer").AllowCustomAnimations)`);
check(said('acc')[0] === 'false true false true false false true 0', `accessories: the hat slot emptied, hair kept; VFX and sounds and scripts gone, a Beam and a ModuleScript kept; emissives 0 (${said('acc')[0]})`);
check(said('cloth')[0] === 'false true false', `classic shirt and T-shirt removed, pants kept (${said('cloth')[0]})`);
// The body's top: the head's, 5.6; the collider 3 tall, top there.
check(said('coll')[0] === 'true 2, 3, 1 5.6 1 true true false false false false', `SingleCollider (UseCollider): an invisible CollisionPart 2x3x1, its top level with the body's, colliding and touching; the rest neither (${said('coll')[0]})`);
check(/^false false /.test(said('anim')[0] || ''), `StandardR15: AllowCustomAnimations off, read-only to scripts (${said('anim')[0]})`);
check(said('undo')[0] === 'false true true true true', `applying nil (the defaults) undoes the collider and its flags (${said('undo')[0]})`);

// CustomLimit: a big hat removed (Remove), or shrunk to fit (Scale).
await run(`_G.m3, _G.h3 = _G.char("Limit")
local function big(m, name, size) local a = Instance.new("Accessory") a.Name = name a.AccessoryType = Enum.AccessoryType.Face
  local hd = Instance.new("Part") hd.Name = "Handle" hd.Size = size hd.CFrame = CFrame.new(0, 5, -0.4) hd.Anchored = true hd.Parent = a
  local at = Instance.new("Attachment") at.Name = "FaceFrontAttachment" at.Position = Vector3.new(0, 0, 0) at.Parent = hd a.Parent = m return hd end
local h1 = big(_G.m3, "Mask", Vector3.new(4, 1, 0.2))
_G.h3:ApplyAvatarRulesAsync({ AvatarRules = { AvatarAccessoryRules = { AccessoryMode = "CustomLimit", LimitMethod = "Scale" } } })
print("scale", _G.m3:FindFirstChild("Mask") ~= nil, h1.Size.X)
big(_G.m3, "Mask2", Vector3.new(4, 1, 0.2))
_G.h3:ApplyAvatarRulesAsync({ AvatarRules = { AvatarAccessoryRules = { AccessoryMode = "CustomLimit" } } })
print("remove", _G.m3:FindFirstChild("Mask2") ~= nil, _G.m3:FindFirstChild("Hair") ~= nil)`);
check(said('scale')[0] === 'true 2', `Scale: a 4-wide mask on a 2-wide body shrunk about its attachment to 2 (${said('scale')[0]})`);
check(/^false /.test(said('remove')[0] || ''), `Remove (the default): it's removed (${said('remove')[0]})`);

// R6: nothing; a description's own tree with UseAvatarSettings.
await run(`_G.m4, _G.h4 = _G.char("Old", Enum.HumanoidRigType.R6)
_G.h4:ApplyAvatarRulesAsync({ AvatarRules = { AvatarAccessoryRules = { HeadAccessoryOverride = 0 } } })
print("r6", _G.m4:FindFirstChild("Cap") ~= nil)
_G.m5, _G.h5 = _G.char("Desc")
local d = Instance.new("HumanoidDescription") d.UseAvatarSettings = true
local r = Instance.new("AvatarRules") local a = Instance.new("AvatarAccessoryRules") a.HairAccessoryOverride = 0 a.Parent = r r.Parent = d
_G.h5:ApplyDescriptionAsync(d)
print("desc", _G.m5:FindFirstChild("Hair") ~= nil, _G.m5:FindFirstChild("Cap") ~= nil)
print("loadnil", pcall(function() game.Players.LocalPlayer:LoadCharacterWithAvatarRulesAsync() end))`);
check(said('r6')[0] === 'true', `R6: no effect (${said('r6')[0]})`);
check(said('desc')[0] === 'false true', `ApplyDescriptionAsync with UseAvatarSettings applies its own tree (${said('desc')[0]})`);
check(/^false /.test(said('loadnil')[0] || ''), `LoadCharacterWithAvatarRulesAsync needs rules (${said('loadnil')[0]})`);
// CreateHumanoidModelFromDescriptionAsync with UseAvatarSettings: its tree's body rules shape the model's body.
await run(`local d = Instance.new("HumanoidDescription") d.UseAvatarSettings = true d.HeightScale = 1.3
local r = Instance.new("AvatarRules") local b = Instance.new("AvatarBodyRules") b.ScaleMode = Enum.AvatarSettingsScaleMode.CustomScale b.CustomWorldHeight = NumberRange.new(5, 5) b.Parent = r r.Parent = d
local m = game:GetService("Players"):CreateHumanoidModelFromDescriptionAsync(d, Enum.HumanoidRigType.R15)
m.Name = "Made" m.Parent = workspace print("model", m.Humanoid:FindFirstChildOfClass("HumanoidDescription").HeightScale < 1.3)`);
const made = dm.workspace.children.find(c => c.props.Name === 'Made'), md = made && made.children.find(c => c.ClassName === 'Humanoid').children.find(c => c.ClassName === 'HumanoidDescription');
const mh = md ? makeBody(describedBody(md.props)).height : 0;
check(said('model')[0] === 'true' && Math.abs(mh - 5) < 1e-3, `CreateHumanoidModelFromDescriptionAsync: its own tree's CustomScale makes the body 5 studs tall (${mh.toFixed(4)})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).slice(0, 3).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
