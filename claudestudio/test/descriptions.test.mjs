// AccessoryDescription, BodyPartDescription and MakeupDescription under a HumanoidDescription (web/datamodel.js
// applyDescription, wearDescribed; classes/*.yaml), on a small character made here (a Head with a HatAttachment):
// - ApplyDescriptionAsync wears a copy of an AccessoryDescription's Instance (welded at the hat attachment, Position and
//   Rotation moving it there, Scale sizing it); GetAppliedInstance gives that copy, nil for a description not applied;
// - IsLayered is corrected (a WrapLayer in the Handle: layered);
// - a BodyPartDescription's Color stands for its part's in the applied description;
// - a MakeupDescription's Decal goes on the Head's front, a higher Order on top;
// - applying another description takes off what the last one put on, and leaves a script's own accessory on.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 0)); t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('d', src); vm.flush(); };
run(`
local ch = Instance.new("Model") ch.Name = "Dummy"
local head = Instance.new("Part") head.Name = "Head" head.Size = Vector3.new(2, 1, 1) head.CFrame = CFrame.new(0, 10, 0) head.Anchored = true head.Parent = ch
local ha = Instance.new("Attachment") ha.Name = "HatAttachment" ha.Position = Vector3.new(0, 0.5, 0) ha.Parent = head
local hum = Instance.new("Humanoid") hum.Parent = ch
ch.Parent = workspace
local function hat(name, layered)
  local a = Instance.new("Accessory") a.Name = name a.AccessoryType = Enum.AccessoryType.Hat
  local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(2, 1, 2) h.Parent = a
  local at = Instance.new("Attachment") at.Name = "HatAttachment" at.Position = Vector3.new(0, -0.5, 0) at.Parent = h
  if layered then Instance.new("WrapLayer").Parent = h end
  return a
end
local template, coat = hat("Topper"), hat("Coat", true)
local mine = hat("Mine") hum:AddAccessory(mine)
local desc = Instance.new("HumanoidDescription") desc.HeadColor = Color3.new(1, 1, 1)
local ad = Instance.new("AccessoryDescription") ad.Instance = template ad.AccessoryType = Enum.AccessoryType.Hat ad.Position = Vector3.new(0, 1, 0) ad.Scale = Vector3.new(2, 2, 2) ad.IsLayered = true ad.Parent = desc
local lay = Instance.new("AccessoryDescription") lay.Instance = coat lay.Parent = desc
local bp = Instance.new("BodyPartDescription") bp.BodyPart = Enum.BodyPart.Head bp.Color = Color3.fromRGB(227, 107, 69) bp.Parent = desc
local function decal(tex) local d = Instance.new("Decal") d.Texture = tex return d end
local m1 = Instance.new("MakeupDescription") m1.Instance = decal("lips.png") m1.MakeupType = Enum.MakeupType.Lip m1.Order = 2 m1.Parent = desc
local m2 = Instance.new("MakeupDescription") m2.Instance = decal("face.png") m2.Order = 1 m2.Parent = desc
print("before", ad:GetAppliedInstance())
task.spawn(function()
  hum:ApplyDescriptionAsync(desc)
  local applied = hum:FindFirstChildOfClass("HumanoidDescription")
  local aad = applied:FindFirstChildOfClass("AccessoryDescription")
  local worn = aad:GetAppliedInstance()
  local h = worn and worn:FindFirstChild("Handle")
  print("worn", worn and worn.Name, worn and worn.Parent == ch, worn ~= template, h and string.format("%.2f %.2f", h.Position.Y, h.Size.X))
  print("orig", ad:GetAppliedInstance(), template.Parent)
  local layd = applied:GetChildren()[2]
  print("layered", aad.IsLayered, layd.IsLayered, layd:GetAppliedInstance() and layd:GetAppliedInstance().Name)
  print("color", applied.HeadColor:ToHex())
  local decals = {} for _, d in head:GetChildren() do if d:IsA("Decal") then table.insert(decals, d.Texture .. ":" .. d.ZIndex .. ":" .. d.Face.Name) end end table.sort(decals)
  local first for _, m in applied:GetChildren() do if m:IsA("MakeupDescription") and m.Order == 1 then first = m end end
  print("makeup", table.concat(decals, ","), first:GetAppliedInstance().Texture)
  local d2 = Instance.new("HumanoidDescription")
  hum:ApplyDescriptionAsync(d2)
  local hats = {} for _, c in ch:GetChildren() do if c:IsA("Accessory") then table.insert(hats, c.Name) end end table.sort(hats)
  local left = 0 for _, d in head:GetChildren() do if d:IsA("Decal") then left += 1 end end
  print("again", table.concat(hats, ","), worn.Parent, left)
end)`);
await frame(10);
check(said('before') === 'nil', `GetAppliedInstance before any apply: nil (${said('before')})`);
// The Handle: HatAttachment at the head top (y 10.5), moved up 1, the Handle's attachment (scaled 2x: -1) under it: y 12.5; Size 4.
check(said('worn') === 'Topper true true 12.50 4.00', `an AccessoryDescription's Instance is worn as a copy, moved by Position and sized by Scale (${said('worn')})`);
check(said('orig') === 'nil nil', `the description not applied gives nil; the template stays where it was (${said('orig')})`);
check(said('layered') === 'false true Coat', `IsLayered corrected from the Handle's WrapLayer (${said('layered')})`);
check(said('color') === 'e36b45', `a BodyPartDescription's Color stands for its part's (${said('color')})`);
check(said('makeup') === 'face.png:1:Front,lips.png:2:Front face.png', `MakeupDescriptions' Decals on the Head's front, a higher Order on top (${said('makeup')})`);
check(said('again') === 'Mine nil 0', `another description takes off what the last put on, and leaves a script's own accessory (${said('again')})`);
check(!out.some(l => l.startsWith('ERR')), 'no script errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join(' | ') : ''));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
