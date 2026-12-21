// Batch of commonly used members (web/datamodel.js, luau/lib_callbacks.h), from Luau, against the creator docs:
// HttpService JSON / GUID / UrlEncode, the Value classes, RunService:BindToRenderStep, Instance:FindFirstDescendant /
// IsAncestorOf, Players:GetPlayerByUserId, Model:GetBoundingBox / GetExtentsSize / MoveTo, ContentProvider:PreloadAsync,
// GuiService:GetGuiInset.
import createLuau from '../web/luau.mjs';
import fs from 'node:fs';
import { DataModel, Instance, allClasses, membersOf } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import SETCORE_SCRIPT from '../web/corescripts/setcore.js';
import { currentOrientation, ScreenOrientationSync } from '../web/runtime/orientation.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const run = dm.service('RunService');
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); dm.fire(run, '__RenderStep', [1 / 60]); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));

vm.run('http', `
local H = game:GetService("HttpService")
print("enc", H:JSONEncode({ a = 1, b = { true, false, "x" } }))
print("arr", H:JSONEncode({ 1, 2, 3, k = "ignored" }), H:JSONEncode({}), H:JSONEncode(math.huge), H:JSONEncode("q\\"uote"))
local d = H:JSONDecode('{"name":"Bob","list":[1,2,{"deep":true}],"n":null}')
print("dec", d.name, #d.list, d.list[3].deep, d.n)
print("bad", pcall(function() return H:JSONDecode("{nope") end))
local cyc = {} cyc.self = cyc
print("cyc", pcall(function() return H:JSONEncode(cyc) end))
local g = H:GenerateGUID(); local g2 = H:GenerateGUID(false)
print("guid", #g, g:sub(1, 1), g:sub(-1), #g2, string.match(g2, "^%x+%-%x+%-4%x+%-[89AB]%x+%-%x+$") ~= nil, g ~= H:GenerateGUID())
print("url", H:UrlEncode("https://www.roblox.com/discover#/"))
print("http", pcall(function() return H:GetAsync("https://example.com") end))
`);
check(said('enc')[0] === '{"a":1,"b":[true,false,"x"]}' || said('enc')[0] === '{"b":[true,false,"x"],"a":1}', `JSONEncode: a dictionary as an object, an array as an array (${said('enc')[0]})`);
check(said('arr')[0] === '[1,2,3] [] inf "q\\"uote"', `"an array takes priority (string keys are ignored)"; {} is []; inf allowed; strings escaped (${said('arr')[0]})`);
check(said('dec')[0] === 'Bob 3 true nil', `JSONDecode to tables (${said('dec')[0]})`);
check(/^false/.test(said('bad')[0] || '') && /^false.*cyclic/.test(said('cyc')[0] || ''), 'invalid JSON and cyclic tables error');
check(said('guid')[0] === '38 { } 36 true true', `GenerateGUID: braced by default, a version 4 UUID, different each time (${said('guid')[0]})`);
check(said('url')[0] === 'https%3A%2F%2Fwww%2Eroblox%2Ecom%2Fdiscover%23%2F', `UrlEncode matches the docs' example (${said('url')[0]})`);
check(/^false/.test(said('http')[0] || ''), 'GetAsync errors (no HTTP)');

vm.run('values', `
local v = Instance.new("Vector3Value"); local got
v.Changed:Connect(function(x) got = x end)
v.Value = Vector3.new(1, 2, 3)
local c = Instance.new("CFrameValue"); c.Value = CFrame.new(4, 5, 6)
local col = Instance.new("Color3Value"); col.Value = Color3.new(1, 0, 0)
local b = Instance.new("BrickColorValue"); b.Value = BrickColor.new("Bright blue")
local cfg = Instance.new("Configuration")
task.defer(function() print("values", typeof(got), got and got.Y, c.Value.Y, col.Value.R, b.Value.Name, cfg.ClassName) end)
`);
frame(2);
check(said('values')[0] === 'Vector3 2 5 1 Bright blue Configuration', `Vector3Value (Changed with the new value), CFrameValue, Color3Value, BrickColorValue, Configuration (${said('values')[0]})`);

vm.run('bind', `
local R = game:GetService("RunService")
_G.order = {}
R:BindToRenderStep("late", 300, function(dt) table.insert(_G.order, "late") end)
R:BindToRenderStep("early", Enum.RenderPriority.Input.Value, function(dt) table.insert(_G.order, "early") end)
R:BindToRenderStep("bad", 200, function() error("oops") end)
`);
frame(1);
vm.run('b2', `print("bound", table.concat(_G.order, ",")) game:GetService("RunService"):UnbindFromRenderStep("early") _G.order = {}`);
frame(1);
vm.run('b3', `print("after", table.concat(_G.order, ","))`);
check(said('bound')[0] === 'early,late' && said('after')[0] === 'late', `BindToRenderStep: lower priority first, an erroring one doesn't stop the rest; Unbind removes it (${said('bound')[0]} / ${said('after')[0]})`);
check(out.some(l => l.startsWith('ERR') && /oops/.test(l)), "the bound function's error is reported");

vm.run('tree', `
local m = Instance.new("Model"); m.Name = "M"; m.Parent = workspace
local f = Instance.new("Folder", m); local deep = Instance.new("Part"); deep.Name = "Deep"; deep.Parent = f
print("tree", m:FindFirstDescendant("Deep") == deep, m:IsAncestorOf(deep), deep:IsAncestorOf(m), m:FindFirstDescendant("Nope"))
`);
check(said('tree')[0] === 'true true false nil', `FindFirstDescendant, IsAncestorOf (${said('tree')[0]})`);
const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42; dm.setParent(pl, dm.service('Players'));
vm.run('pid', `print("pid", game.Players:GetPlayerByUserId(42).Name, game.Players:GetPlayerByUserId(7))`);
check(said('pid')[0] === 'Ann nil', 'GetPlayerByUserId');

vm.run('model', `
local m = Instance.new("Model"); m.Name = "Car"; m.Parent = workspace
local a = Instance.new("Part"); a.Anchored = true; a.Size = Vector3.new(4, 2, 2); a.CFrame = CFrame.new(0, 10, 0); a.Parent = m
local b = Instance.new("Part"); b.Anchored = true; b.Size = Vector3.new(2, 2, 2); b.CFrame = CFrame.new(5, 10, 0); b.Parent = m
m.PrimaryPart = a
local cf, size = m:GetBoundingBox()
print("box", cf.X, cf.Y, size.X, size.Y, size.Z, m:GetExtentsSize().X)
local floor = Instance.new("Part"); floor.Anchored = true; floor.Size = Vector3.new(20, 1, 20); floor.CFrame = CFrame.new(0, 0, 30); floor.Parent = workspace
m:MoveTo(Vector3.new(0, 0, 30))  -- (into the floor: it rises until clear)
print("moved", a.Position.X, a.Position.Y, a.Position.Z, b.Position.X - a.Position.X)
m:MoveTo(Vector3.new(0, 50, -30))
print("moved2", a.Position.Y)
`);
check(said('box')[0] === '2 10 8 2 2 8', `GetBoundingBox: centre and size of both parts (x -2 to 6) in the PrimaryPart's frame; GetExtentsSize (${said('box')[0]})`);
check(said('moved')[0] === '0 1.5 30 5' && said('moved2')[0] === '50', `MoveTo: the PrimaryPart to the point, raised clear of the floor (bottom on its top), rigid; in the open it stays put (${said('moved')[0]} / ${said('moved2')[0]})`);

vm.run('misc', `
local inset1, inset2 = game:GetService("GuiService"):GetGuiInset()
game:GetService("ContentProvider"):PreloadAsync({ workspace })
print("misc", inset1.Y, inset2.Y)
`);
frame(2);
check(said('misc')[0] === '58 0', `PreloadAsync yields and comes back; GetGuiInset (0, 58) and (0, 0) (${said('misc')[0]})`);
{ const P = dm.service('Players'); if (!P.props.LocalPlayer) { const pl = new Instance(dm, 'Player'); pl.props.Name = 'Tester'; pl.props.UserId = 77; dm.setParent(pl, P); P.props.LocalPlayer = pl; } }
// Core gaps (tools/api-gaps.mjs): BasePart's physics readouts, network ownership, pivots; Model pivot and scale;
// BodyColors' BrickColor views; Humanoid helpers; Workspace and Players members.
vm.run('core', `
local function fmt(v) return string.format("%.3f,%.3f,%.3f", v.X, v.Y, v.Z) end
local a = Instance.new("Part") a.Size = Vector3.new(4, 1, 2) a.CFrame = CFrame.new(0, 10, 0) a.Parent = workspace
local w = Instance.new("WedgePart") w.Size = Vector3.new(2, 3, 6) w.CFrame = CFrame.new(10, 0, 0) w.Anchored = true w.Parent = workspace
local b = Instance.new("Part") b.Size = Vector3.new(4, 1, 2) b.CFrame = CFrame.new(4, 10, 0) b.Parent = workspace
local wc = Instance.new("WeldConstraint") wc.Part0 = a wc.Part1 = b wc.Parent = a
print("mass", string.format("%.2f", a.Mass), fmt(a.CenterOfMass), fmt(w.CenterOfMass), fmt(a.AssemblyCenterOfMass), pcall(function() a.Mass = 3 end))
print("own", pcall(function() a:SetNetworkOwner(nil) end), a:GetNetworkOwner(), (pcall(function() w:SetNetworkOwner(nil) end)), a:IsGrounded(), w:IsGrounded(), w:CanSetNetworkOwnership())
local nc = Instance.new("NoCollisionConstraint") nc.Part0 = a nc.Part1 = w nc.Parent = workspace
print("nocol", #a:GetNoCollisionConstraints(), #b:GetNoCollisionConstraints())
local r = Instance.new("Part") r.Anchored = true r.Size = Vector3.new(2, 2, 2) r.CFrame = CFrame.new(0, 0, 50) r.Parent = workspace
print("resize", r:Resize(Enum.NormalId.Top, 2), fmt(r.Size), fmt(r.Position), r:Resize(Enum.NormalId.Left, -5))
r.PivotOffset = CFrame.new(0, 2, 0)
local pv = r:GetPivot() r:PivotTo(CFrame.new(5, 5, 5))
print("pivot", fmt(pv.Position), fmt(r.Position))
local m = Instance.new("Model") m.Parent = workspace
local p1 = Instance.new("Part") p1.Anchored = true p1.Size = Vector3.new(2, 2, 2) p1.CFrame = CFrame.new(10, 0, 0) p1.Parent = m
local p2 = Instance.new("Part") p2.Anchored = true p2.Size = Vector3.new(2, 2, 2) p2.CFrame = CFrame.new(20, 0, 0) p2.Parent = m
local wp0 = m.WorldPivot
m:TranslateBy(Vector3.new(0, 5, 0))
m.WorldPivot = CFrame.new(10, 5, 0)
m:ScaleTo(2)
print("model", fmt(wp0.Position), fmt(p1.Position), fmt(p2.Position), fmt(p2.Size), m:GetScale(), fmt(m:GetPivot().Position))
local bc = Instance.new("BodyColors") bc.HeadColor = BrickColor.new("Bright red")
print("bc", bc.HeadColor3 == BrickColor.new("Bright red").Color, bc.HeadColor.Name)
local ch = Instance.new("Model") ch.Parent = workspace
local root = Instance.new("Part") root.Name = "HumanoidRootPart" root.Parent = ch
local arm = Instance.new("Part") arm.Name = "Left Arm" arm.Parent = ch
local lua = Instance.new("Part") lua.Name = "LeftUpperArm" lua.Parent = ch
local hum = Instance.new("Humanoid") hum.Parent = ch
print("hum", hum.RootPart == root, hum:GetLimb(arm).Name, hum:GetLimb(root).Name, hum:GetBodyPartR15(lua).Name, hum:GetBodyPartR15(root).Name, fmt(hum:GetMoveVelocity()), #hum:GetAccessories())
local t = workspace:GetServerTimeNow()
print("ws", math.abs(t - os.time()) < 5, workspace:GetRealPhysicsFPS(), workspace.StreamingEnabled)
local me = game.Players.LocalPlayer
print("names", game.Players:GetNameFromUserIdAsync(me.UserId) == me.Name, game.Players:GetUserIdFromNameAsync(me.Name) == me.UserId, (pcall(function() return game.Players:GetNameFromUserIdAsync(987654) end)), (game.Players:GetUserThumbnailAsync(me.UserId, Enum.ThumbnailType.HeadShot, Enum.ThumbnailSize.Size420x420)))
`);
frame(2);
check(/^5\.60 0\.000,0\.000,0\.000 0\.000,-0\.500,1\.000 2\.000,10\.000,0\.000 false .*Unable to assign property Mass\. Property is read only$/.test(said('mass')[0] || ''), `Mass (Plastic 0.7 x 8), CenterOfMass (a block 0, a wedge its centroid), AssemblyCenterOfMass of two welded parts; Mass read-only (${said('mass')[0]})`);
check(said('own')[0] === 'true nil false false true false Cannot change network ownership of anchored part.', `network ownership: kept for loose parts, refused for anchored ones; IsGrounded (${said('own')[0]})`);
check(said('nocol')[0] === '1 0', `GetNoCollisionConstraints (${said('nocol')[0]})`);
check(said('resize')[0] === 'true 2.000,4.000,2.000 0.000,1.000,50.000 false', `Resize(Top, 2) grows it upward, the bottom kept; too small: false (${said('resize')[0]})`);
check(said('pivot')[0] === '0.000,3.000,50.000 5.000,3.000,5.000', `PivotOffset: GetPivot is CFrame * PivotOffset, PivotTo places the pivot (${said('pivot')[0]})`);
check(said('model')[0] === '15.000,0.000,0.000 10.000,5.000,0.000 30.000,5.000,0.000 4.000,4.000,4.000 2 10.000,5.000,0.000', `WorldPivot: the box's centre until set; TranslateBy; ScaleTo(2) about the set pivot doubles sizes and offsets; GetScale (${said('model')[0]})`);
check(said('bc')[0] === 'true Bright red', `BodyColors.HeadColor sets HeadColor3 (${said('bc')[0]})`);
check(said('hum')[0] === 'true LeftArm Unknown LeftUpperArm RootPart 0.000,0.000,0.000 0', `Humanoid RootPart, GetLimb, GetBodyPartR15, GetMoveVelocity, GetAccessories (${said('hum')[0]})`);
check(said('ws')[0] === 'true 60 false', `Workspace:GetServerTimeNow is the Unix time; GetRealPhysicsFPS; StreamingEnabled (${said('ws')[0]})`);
check(/^true true false rbxthumb:\/\/type=AvatarHeadShot&id=\d+&w=420&h=420$/.test(said('names')[0] || ''), `Players: names and ids of players here; an unknown id fails; a thumbnail address (${said('names')[0]})`);
// Collision groups (PhysicsService, and Workspace's copies of the calls).
vm.run('groups', `
local PS = game:GetService("PhysicsService")
PS:RegisterCollisionGroup("Ghosts") workspace:RegisterCollisionGroup("Walls")
PS:CollisionGroupSetCollidable("Ghosts", "Walls", false)
local g = Instance.new("Part") g.CollisionGroup = "Ghosts" g.Parent = workspace
local w = Instance.new("Part") w.CollisionGroup = "Walls" w.Parent = workspace
local d = Instance.new("Part") d.Parent = workspace
local names = {} for _, x in ipairs(PS:GetRegisteredCollisionGroups()) do table.insert(names, x.name .. "#" .. x.id) end
print("groups", PS:CollisionGroupsAreCollidable("Ghosts", "Walls"), workspace:CollisionGroupsAreCollidable("Ghosts", "Default"), g:CanCollideWith(w), g:CanCollideWith(d), PS:IsCollisionGroupRegistered("Walls"), table.concat(names, " "), PS:GetMaxCollisionGroups(), (pcall(function() PS:CollisionGroupSetCollidable("Nope", "Walls", true) end)))
PS:RenameCollisionGroup("Walls", "Stone")
PS:UnregisterCollisionGroup("Ghosts")
print("groups2", w.CollisionGroup, g.CollisionGroup, PS:IsCollisionGroupRegistered("Ghosts"), g:CanCollideWith(w), (pcall(function() PS:UnregisterCollisionGroup("Default") end)))
-- Queries take the params' CollisionGroup ("Default" unless set): parts in a group set not to collide with it are skipped.
PS:RegisterCollisionGroup("Glass") PS:CollisionGroupSetCollidable("Glass", "Default", false)
local pane = Instance.new("Part") pane.Name = "Pane" pane.Anchored = true pane.Size = Vector3.new(10, 10, 1) pane.CFrame = CFrame.new(0, 500, -10) pane.CollisionGroup = "Glass" pane.Parent = workspace
local back = Instance.new("Part") back.Name = "Back" back.Anchored = true back.Size = Vector3.new(10, 10, 1) back.CFrame = CFrame.new(0, 500, -20) back.Parent = workspace
local rp = RaycastParams.new() rp.CollisionGroup = "Glass"
local op = OverlapParams.new() op.CollisionGroup = "Glass"
local function names(list) local t = {} for _, x in ipairs(list) do table.insert(t, x.Name) end table.sort(t) return table.concat(t, ",") end
local o, dir = Vector3.new(0, 500, 0), Vector3.new(0, 0, -40)
print("qgroups", workspace:Raycast(o, dir).Instance.Name, workspace:Raycast(o, dir, rp).Instance.Name, workspace:Spherecast(o, 1, dir).Instance.Name, workspace:Spherecast(o, 1, dir, rp).Instance.Name,
  names(workspace:GetPartBoundsInRadius(Vector3.new(0, 500, -15), 8)), names(workspace:GetPartBoundsInRadius(Vector3.new(0, 500, -15), 8, op)))
-- Accessories: AddAccessory welds the Handle where its attachment meets the character's namesake; GetAccessories lists it;
-- its parts add no mass; with no match it stays in the character, unattached.
local ch = Instance.new("Model") ch.Name = "Dummy"
local head = Instance.new("Part") head.Name = "Head" head.Size = Vector3.new(2, 1, 1) head.CFrame = CFrame.new(100, 10, 0) head.Parent = ch
local hat = Instance.new("Attachment") hat.Name = "HatAttachment" hat.Position = Vector3.new(0, 0.6, 0) hat.Parent = head
local hum = Instance.new("Humanoid") hum.Parent = ch
ch.Parent = workspace
local acc = Instance.new("Accessory") acc.Name = "Cap"
local hd = Instance.new("Part") hd.Name = "Handle" hd.Size = Vector3.new(1, 1, 1) hd.CFrame = CFrame.new(0, 0, 50) hd.Parent = acc
local ha = Instance.new("Attachment") ha.Name = "HatAttachment" ha.Position = Vector3.new(0, -0.5, 0) ha.Parent = hd
local acc2 = Instance.new("Accessory") acc2.Name = "Belt"
local hd2 = Instance.new("Part") hd2.Name = "Handle" hd2.Parent = acc2
local ba = Instance.new("Attachment") ba.Name = "WaistBackAttachment" ba.Parent = hd2
hum:AddAccessory(acc) hum:AddAccessory(acc2)
local w = hd:FindFirstChild("AccessoryWeld")
print("acc", acc.Parent == ch, w and w.Part0 == hd and w.Part1 == head, string.format("%.2f,%.2f,%.2f", hd.Position.X, hd.Position.Y, hd.Position.Z), #hum:GetAccessories(), acc2.Parent == ch, hd2:FindFirstChild("AccessoryWeld") == nil, string.format("%.3f", head.AssemblyMass - head.Mass), acc.AccessoryType.Name, (pcall(function() hum:AddAccessory(head) end)))
-- PhysicalProperties: the material's, numbers clamped, CustomPhysicalProperties sets Mass and CurrentPhysicalProperties.
local pp = PhysicalProperties.new(Enum.Material.Ice)
local cp = PhysicalProperties.new(5, 3, -1)
local blk = Instance.new("Part") blk.Size = Vector3.new(2, 2, 2) blk.Material = Enum.Material.Wood
local m0 = blk.Mass
blk.CustomPhysicalProperties = PhysicalProperties.new(2, 0.5, 0.5, 4, 2)
print("pp", pp.Density, pp.Friction, pp.FrictionWeight, typeof(pp), cp.Friction, cp.Elasticity, cp.FrictionWeight, string.format("%.3f %.3f", m0, blk.Mass), blk.CurrentPhysicalProperties.FrictionWeight, blk.CustomPhysicalProperties == PhysicalProperties.new(2, 0.5, 0.5, 4, 2), tostring(cp), (pcall(function() blk.CustomPhysicalProperties = 5 end)))
blk.CustomPhysicalProperties = nil
print("pp2", blk.CustomPhysicalProperties, blk.CurrentPhysicalProperties.Density)
-- BuildRigFromAttachments: Motor6Ds from the RootPart along matching *RigAttachments; the parts placed by them.
local rig = Instance.new("Model")
local function part(name, y) local p = Instance.new("Part") p.Name = name p.Size = Vector3.new(1, 1, 1) p.CFrame = CFrame.new(200, y, 0) p.Parent = rig return p end
local function att(p, name, y) local a = Instance.new("Attachment") a.Name = name a.Position = Vector3.new(0, y, 0) a.Parent = p end
local hrp, torso, head = part("HumanoidRootPart", 3), part("UpperTorso", 50), part("Head", 80)
att(hrp, "RootRigAttachment", 0) att(torso, "RootRigAttachment", -0.5) att(torso, "NeckRigAttachment", 0.5) att(head, "NeckRigAttachment", -0.5) att(head, "HatAttachment", 0.5)
local h2 = Instance.new("Humanoid") h2.Parent = rig rig.Parent = workspace
h2:BuildRigFromAttachments()
print("rig", torso:FindFirstChild("Root") and torso.Root.Part0 == hrp, head:FindFirstChild("Neck") and head.Neck.Part0 == torso, string.format("%.2f %.2f", torso.Position.Y, head.Position.Y), #head:GetChildren())
-- Camera: field-of-view views, SetRoll (Scriptable only) and GetRenderCFrame, GetPartsObscuringTarget, ZoomToExtents.
local cam = workspace.CurrentCamera or Instance.new("Camera")
cam.CFrame = CFrame.new(0, 300, 0) cam.FieldOfView = 70
local d0, m0 = cam.DiagonalFieldOfView, cam.MaxAxisFieldOfView
cam.MaxAxisFieldOfView = 70
local fv = cam.FieldOfView
cam.FieldOfView = 70
cam.CameraType = Enum.CameraType.Custom cam:SetRoll(1) local r0 = cam:GetRoll()
cam.CameraType = Enum.CameraType.Scriptable cam:SetRoll(math.pi / 2)
local rc = cam:GetRenderCFrame()
local r1 = cam:GetRoll()
cam.CameraType = Enum.CameraType.Custom
local wall = Instance.new("Part") wall.Name = "Wall" wall.Anchored = true wall.Size = Vector3.new(20, 1, 20) wall.CFrame = CFrame.new(0, 290, 0) wall.Parent = workspace
local wall2 = Instance.new("Part") wall2.Name = "Wall2" wall2.Anchored = true wall2.Size = Vector3.new(20, 1, 20) wall2.CFrame = CFrame.new(0, 280, 0) wall2.Parent = workspace
local obs = cam:GetPartsObscuringTarget({ Vector3.new(0, 270, 0) }, {})
local obs2 = cam:GetPartsObscuringTarget({ Vector3.new(0, 270, 0) }, { wall })
cam.CFrame = CFrame.new(0, 500, 0) * CFrame.Angles(-math.pi / 2, 0, 0)
cam:ZoomToExtents(CFrame.new(10, 0, 0), Vector3.new(4, 4, 4))
print("cam", string.format("%.2f %.2f %.2f", d0, m0, fv), r0, string.format("%.3f %.2f", r1, rc.UpVector.X), #obs, #obs2, obs2[1] and obs2[1].Name, string.format("%.2f %.2f %.2f", cam.CFrame.X, cam.CFrame.Y, cam.CFrame.Z), cam:GetRoll())
-- GetClosestPointOnSurface: a block's nearest face point, a point inside as it is, a ball's sphere, a cylinder's side.
local blk2 = Instance.new("Part") blk2.Size = Vector3.new(4, 2, 2) blk2.CFrame = CFrame.new(0, 600, 0) * CFrame.Angles(0, math.pi / 2, 0)
local ball = Instance.new("Part") ball.Shape = Enum.PartType.Ball ball.Size = Vector3.new(4, 4, 4) ball.CFrame = CFrame.new(0, 600, 0)
local cyl = Instance.new("Part") cyl.Shape = Enum.PartType.Cylinder cyl.Size = Vector3.new(6, 2, 2) cyl.CFrame = CFrame.new(0, 600, 0)
local function v(p) return string.format("%.2f,%.2f,%.2f", p.X, p.Y, p.Z) end
print("closest", v(blk2:GetClosestPointOnSurface(Vector3.new(10, 600, 0.5))), v(blk2:GetClosestPointOnSurface(Vector3.new(0.5, 600, 5))), v(blk2:GetClosestPointOnSurface(Vector3.new(0.2, 600.3, 0))),
  v(ball:GetClosestPointOnSurface(Vector3.new(0, 610, 0))), v(cyl:GetClosestPointOnSurface(Vector3.new(1, 600, 5))), v(cyl:GetClosestPointOnSurface(Vector3.new(9, 600, 0))))
local rr = Rect.new(10, 20, 4, 2) local img = Instance.new("ImageLabel") img.SliceCenter = rr
print("rect", tostring(img.SliceCenter), img.SliceCenter == Rect.new(4, 2, 10, 20), (pcall(function() img.SliceCenter = 3 end)))
local SP = game:GetService("StarterPlayer")
print("sp", SP.CharacterWalkSpeed, SP.CameraMaxZoomDistance, SP.CameraMode.Name, game.Players.LocalPlayer.CameraMinZoomDistance, game.Players.LocalPlayer.MembershipType.Name)
`);
frame(2);
check(said('groups')[0] === 'false true false true true Default#0 Ghosts#1 Walls#2 32 false', `collision groups: registered (also through Workspace), a pair set not to collide, CanCollideWith follows them; an unknown group fails (${said('groups')[0]})`);
check(said('groups2')[0] === 'Stone Default false true false', `renaming carries its parts; unregistering moves its parts to Default; Default can't go (${said('groups2')[0]})`);
check(said('qgroups')[0] === 'Back Pane Back Pane Back Pane', `Raycast, Spherecast and GetPartBoundsInRadius skip parts in a group set not to collide with the params' CollisionGroup (Default unless set) (${said('qgroups')[0]})`);
check(said('acc')[0] === 'true true 100.00,11.10,0.00 2 true true 0.000 Unknown false', `AddAccessory: in the character, an AccessoryWeld from the Handle to the Head, the hat 0.6 + 0.5 over the head's centre; GetAccessories; no match: unattached; worn parts massless; not an accessory: an error (${said('acc')[0]})`);
check(said('pp')[0] === '0.919 0.02 3 PhysicalProperties 2 0 1 2.800 16.000 4 true 5, 2, 0, 1, 1, 0 false', `PhysicalProperties: a material's; numbers clamped, weights 1; CustomPhysicalProperties sets Mass, CurrentPhysicalProperties; equality; a number isn't one (${said('pp')[0]})`);
check(said('pp2')[0] === 'nil 0.35', `CustomPhysicalProperties nil: the Material's again (${said('pp2')[0]})`);
check(said('rig')[0] === 'true true 3.50 4.50 3', `BuildRigFromAttachments: Root and Neck Motor6Ds from the matching RigAttachments, the parts placed by them (${said('rig')[0]})`);
check(/^89\.44 70\.00 \d+\.\d\d 0 1\.571 -1\.00 2 1 Wall2 10\.00 \d+\.\d\d 0\.00 0$/.test(said('cam')[0] || ''), `Camera: DiagonalFieldOfView 89.44 at 1x1; MaxAxis sets FieldOfView; SetRoll only Scriptable, GetRenderCFrame turned, lost on leaving Scriptable; GetPartsObscuringTarget with an ignore list; ZoomToExtents backs off along the view (${said('cam')[0]})`);
check(said('closest')[0] === '1.00,600.00,0.50 0.50,600.00,2.00 0.20,600.30,0.00 0.00,602.00,0.00 1.00,600.00,1.00 3.00,600.00,0.00', `GetClosestPointOnSurface: a turned block's face, a point inside as it is, a ball, a cylinder's side and end (${said('closest')[0]})`);
check(said('rect')[0] === '4, 2, 10, 20 true false', `Rect crosses to the engine and back (ImageLabel.SliceCenter), normalised; a number isn't one (${said('rect')[0]})`);
check(said('sp')[0] === '16 400 Classic 0.5 None', `StarterPlayer and Player camera settings with Roblox's defaults (${said('sp')[0]})`);
// StarterGui:SetCore / GetCore: the engine's entries (web/corescripts/setcore.js), an unregistered name, and the
// SendNotification handing the engine a notification (not one whose Title isn't a string).
const notes = []; dm.hooks.notify = n => notes.push(n); // (runtime/notifications.js draws them on a page)
vm.run('SetCore', SETCORE_SCRIPT);
frame(2);
vm.run('once', `
local be = Instance.new("BindableEvent") local n = 0
local c = be.Event:Once(function(x) n += x end)
local c2 = be.Event:connect(function() end)
be:Fire(1) be:Fire(2)
task.wait()
print("once", n, c.Connected, c2.Connected, typeof(c2.disconnect))
`);
frame(3);
check(said('once')[0] === '1 false true function', `RBXScriptSignal:Once runs once and lets go; connect / disconnect (deprecated names) work (${said('once')[0]})`);
vm.run('setcore', `
local SG = game:GetService("StarterGui")
local t0 = SG:GetCore("TopbarEnabled")
SG:SetCore("TopbarEnabled", false)
local ok1, e1 = pcall(function() SG:SetCore("NoSuchThing", 1) end)
local ok2 = pcall(function() SG:SetCore("TopbarEnabled", "yes") end)
SG:SetCore("SendNotification", { Title = "Hello", Text = "A notification", Duration = 1 })
SG:SetCore("SendNotification", { Title = 5, Text = "not sent" })
print("setcore", t0, SG:GetCore("TopbarEnabled"), ok1, e1, ok2, SG:GetCore("PointsNotificationsActive"))
`);
frame(30);
check(said('setcore')[0] === "true false false SetCore: NoSuchThing has not been registered by the CoreScripts false true", `SetCore / GetCore: TopbarEnabled; an unregistered name is an error; a wrong type too; PointsNotificationsActive (${said('setcore')[0]})`);
check(notes.length === 1 && notes[0].title === 'Hello' && notes[0].text === 'A notification' && notes[0].duration === 1, `SendNotification hands the engine its title, text and duration (${JSON.stringify(notes)})`);
// Members found missing on 2026-12-12: Animator.PreferLodEnabled / EvaluationThrottled, Humanoid:GetCanCollideOnDeath,
// Humanoid:ApplyDescriptionResetAsync.
vm.run('lod', `local hum = Instance.new("Humanoid"); local an = Instance.new("Animator"); an.Parent = hum
local ok = pcall(function() an.EvaluationThrottled = true end)
local p = Instance.new("Part")
print("lod", an.PreferLodEnabled, an.EvaluationThrottled, ok, hum:GetCanCollideOnDeath(p, true), hum:GetCanCollideOnDeath(p, false), (pcall(function() hum:GetCanCollideOnDeath(nil, true) end)))
local d = Instance.new("HumanoidDescription"); d.HeadColor = Color3.new(1, 0, 0)
task.spawn(function() hum:ApplyDescriptionResetAsync(d) print("reset", hum:FindFirstChildOfClass("HumanoidDescription") ~= nil, hum:GetAppliedDescription().HeadColor == Color3.new(1, 0, 0)) end)`);
frame(2); await new Promise(r => setTimeout(r, 10)); frame(5); // (the apply resolves on a promise)
check(said('lod')[0] === 'true false false true false false', `Animator: PreferLodEnabled true, EvaluationThrottled false and read-only; GetCanCollideOnDeath gives fallback (no Avatar Settings rules), nil is an error (${said('lod')[0]})`);
check(said('reset')[0] === 'true true', `ApplyDescriptionResetAsync applies and keeps the description (${said('reset')[0]})`);
// LogService:GetLogger and Logger (classes/Logger.yaml): one logger per path; Name and FullPath; MessageOut on the logger
// and each above it; Logger:Error doesn't throw; the output, LogService.MessageOut and GetLogHistory get the line.
vm.run('logger', `local LS = game:GetService("LogService")
local combat = LS:GetLogger("Combat"); local dmg = combat:GetLogger("Damage")
_G.heard = {}; _G.lsn = 0
combat.MessageOut:Connect(function(m, t, c) table.insert(_G.heard, "combat:" .. m .. ":" .. t.Name .. ":" .. tostring(c and c.amount)) end)
dmg.MessageOut:Connect(function(m) table.insert(_G.heard, "dmg:" .. m) end)
LS:GetLogger("Other").MessageOut:Connect(function(m) table.insert(_G.heard, "other:" .. m) end)
LS.MessageOut:Connect(function(m) if m == "Hit for 10" then _G.lsn += 1 end end)
dmg:Info("Hit for {amount}", {amount = 10})
dmg:Error("Missed {who}", {who = "Bo"})
print("logger", dmg.Name, dmg.FullPath, LS:GetLogger("Combat") == combat, combat:GetLogger("Damage") == dmg, (pcall(function() LS:GetLogger("a.b") end)), (pcall(function() LS:GetLogger("") end)), (pcall(function() dmg.FullPath = "x" end)))`);
frame(2);
vm.run('logger2', `local h = game:GetService("LogService"):GetLogHistory(); local m = {} for _, e in ipairs(h) do if e.message == "Hit for 10" or e.message == "Missed Bo" then table.insert(m, e.message .. "/" .. e.messageType.Name .. "/" .. tostring(e.context and (e.context.amount or e.context.who))) end end
print("logger2", table.concat(_G.heard, " | "), "#", _G.lsn, "#", table.concat(m, ","))`);
frame(2);
check(said('logger')[0] === 'Damage Combat.Damage true true false false false', `GetLogger: Name, the dot-joined FullPath, the same logger each time; "." or an empty name is an error; FullPath is read-only (${said('logger')[0]})`);
check(said('logger2')[0] === 'dmg:Hit for 10 | combat:Hit for 10:MessageInfo:10 | dmg:Missed Bo | combat:Missed Bo:MessageError:nil # 1 # Hit for 10/MessageInfo/10,Missed Bo/MessageError/Bo', `MessageOut on the logger then each above it (not a sibling), with the type and context; Error doesn't throw; LogService.MessageOut and GetLogHistory get the lines (${said('logger2')[0]})`);
check(out.includes('Missed Bo') || out.some(l => l === 'ERR Missed Bo'), 'Logger:Error writes an error line to the output');
// PlayerGui.ScreenOrientation / CurrentScreenOrientation (runtime/orientation.js) against stand-in windows.
{
  const o = [currentOrientation({ innerWidth: 800, innerHeight: 400 }), currentOrientation({ innerWidth: 400, innerHeight: 800 }), currentOrientation({ screen: { orientation: { type: 'landscape-secondary' } } }), currentOrientation({ screen: { orientation: { type: 'portrait-primary' } } })];
  const dm2 = new DataModel(), locks = [], win = { innerWidth: 400, innerHeight: 900, screen: { orientation: { lock: w => { locks.push(w); return Promise.reject(new Error('refused')); } } } };
  const sync = new ScreenOrientationSync(dm2, win), P = dm2.service('Players'), pl = new Instance(dm2, 'Player'); dm2.setParent(pl, P); P.props.LocalPlayer = pl;
  const pg = new Instance(dm2, 'PlayerGui'); dm2.setParent(pg, pl);
  sync.update(); const shown = pg.props.CurrentScreenOrientation;
  win.innerWidth = 900; win.innerHeight = 400; sync.update(); const turned = pg.props.CurrentScreenOrientation;
  dm2.set(pg, 'ScreenOrientation', 'Portrait'); dm2.set(pg, 'ScreenOrientation', 'Sensor');
  check(o.join(' ') === 'LandscapeRight Portrait LandscapeLeft Portrait' && shown === 'Portrait' && turned === 'LandscapeRight' && locks.join(',') === 'portrait,any' && pg.props.ScreenOrientation === 'Sensor',
    `CurrentScreenOrientation follows the window (or screen.orientation); setting ScreenOrientation asks the browser to lock, a refusal ignored (${o.join(' ')} ${shown} ${turned} ${locks})`);
}
// Player members found missing on 2026-12-12 (no account or friends here).
{
  const pl = new Instance(dm, 'Player'); pl.props.Name = 'Cy'; pl.props.UserId = 77; dm.setParent(pl, dm.service('Players'));
  vm.run('plm', `local p = game.Players.Cy
  task.spawn(function() print("plm", p.HasRobloxSubscription, #p:GetFriendsInServerAsync(), #p:GetFriendsWhoPlayedAsync(), (pcall(function() p.HasRobloxSubscription = true end)), (pcall(function() p:ClearCachedAvatarAppearance() end)), (pcall(function() p:LoadCharacterWithHumanoidDescriptionAsync(5) end))) end)`);
  frame(5);
  check(said('plm')[0] === 'false 0 0 false true false', `Player: HasRobloxSubscription false (read-only); no friends in the server or who played; ClearCachedAvatarAppearance; LoadCharacterWithHumanoidDescriptionAsync needs a HumanoidDescription (${said('plm')[0]})`);
}
// Batch 14: MeshPart:ApplyMesh, TextService:GetFamilyInfoAsync, RunService.RunState, TriangleMeshPart's CollisionPrecision
// and FluidFidelity, CollisionFidelity.Tunable.
vm.run('b14', `local a, b = Instance.new("MeshPart"), Instance.new("MeshPart")
a.MeshId = "rbxassetid://111" a.TextureID = "rbxassetid://222" a.RenderFidelity = Enum.RenderFidelity.Precise a.CollisionFidelity = Enum.CollisionFidelity.Hull
a.FluidFidelity = Enum.FluidFidelity.UsePreciseGeometry b.Size = Vector3.new(3, 4, 5)
b:ApplyMesh(a)
print("apply", b.MeshId, b.TextureID, b.RenderFidelity.Name, b.CollisionFidelity.Name, b.FluidFidelity.Name, b.Size, (pcall(function() b:ApplyMesh(Instance.new("Part")) end)))
local info = game:GetService("TextService"):GetFamilyInfoAsync("rbxasset://fonts/families/SourceSansPro.json")
local names = {} for _, f in info.Faces do table.insert(names, f.Name .. ":" .. f.Weight.Name .. ":" .. f.Style.Name) end
print("family", info.Name, #info.Faces > 1, table.find(names, "Bold:Bold:Normal") ~= nil, (pcall(function() game:GetService("TextService"):GetFamilyInfoAsync("rbxasset://fonts/families/Nope.json") end)))
local rs = game:GetService("RunService")
print("runstate", rs.RunState.Name, (pcall(function() rs.RunState = Enum.RunState.Paused end)))
print("precision", a.CollisionPrecision, (pcall(function() a.CollisionPrecision = 1 end)), Enum.CollisionFidelity.Tunable.Value)`);
frame(2);
check(said('apply')[0] === 'rbxassetid://111 rbxassetid://222 Precise Hull UsePreciseGeometry 3, 4, 5 false', `ApplyMesh copies the mesh, texture and fidelities; the part keeps its Size; the source must be a MeshPart (${said('apply')[0]})`);
check(said('family')[0] === 'Source Sans Pro true true false', `GetFamilyInfoAsync: Name and Faces (Name, Weight, Style); an unknown family is an error (${said('family')[0]})`);
check(said('runstate')[0] === 'Running false', `RunService.RunState: Running, written only by Studio (${said('runstate')[0]})`);
check(said('precision')[0] === '0.5 false 4', `CollisionPrecision 0.5, written only by Studio; CollisionFidelity.Tunable (${said('precision')[0]})`);
// Workspace:JoinToOutsiders / UnjoinFromOutsiders and its kept settings.
vm.run('join', `local function part(n, pos, size) local p = Instance.new("Part") p.Name = n p.Anchored = true p.Size = size or Vector3.new(4, 1, 4) p.Position = pos p.Parent = workspace return p end
local floor = part("JFloor", Vector3.new(200, 0, 0), Vector3.new(40, 1, 20))
local a = part("JA", Vector3.new(200, 1, 0)) local far = part("JFar", Vector3.new(260, 1, 0))
workspace:JoinToOutsiders({ a }, Enum.JointCreationMode.All)
local w = a:FindFirstChildOfClass("WeldConstraint")
local b = part("JB", Vector3.new(206, 1, 0)) local c = part("JC", Vector3.new(212, 1, 0)) c.BottomSurface = Enum.SurfaceType.Weld
workspace:JoinToOutsiders({ b, c }, Enum.JointCreationMode.Surface)
local m = Instance.new("Model") m.Parent = workspace local d = part("JD", Vector3.new(218, 1, 0)) d.Parent = m
workspace:JoinToOutsiders({ m }, Enum.JointCreationMode.None)
print("join", w and w.Part1.Name, #a:GetChildren(), b:FindFirstChildOfClass("WeldConstraint") == nil, c:FindFirstChildOfClass("WeldConstraint") ~= nil, #d:GetChildren(), #far:GetChildren())
workspace:UnjoinFromOutsiders({ a, c })
print("unjoin", a:FindFirstChildOfClass("WeldConstraint") == nil, c:FindFirstChildOfClass("WeldConstraint") == nil)
print("settings", workspace.AirTurbulenceIntensity, workspace.Retargeting.Name, workspace.StreamingIntegrityMode.Name, typeof(workspace.PersistentLoaded))`);
frame(2);
check(said('join')[0] === 'JFloor 1 true true 0 0', `JoinToOutsiders: All welds a touching part; Surface only where a surface joins (Weld on the bottom); None nothing; not to parts it doesn't touch (${said('join')[0]})`);
check(said('unjoin')[0] === 'true true', `UnjoinFromOutsiders breaks the joints to outside parts (${said('unjoin')[0]})`);
check(said('settings')[0] === '0 Default Default RBXScriptSignal', `Workspace's kept settings and PersistentLoaded (${said('settings')[0]})`);
// RunService's prediction: one machine, nothing predicted.
vm.run('pred', `local rs, p = game:GetService("RunService"), Instance.new("Part")
local before = rs:GetPredictionStatus(p).Name rs:SetPredictionMode(p, Enum.PredictionMode.Off)
print("pred", before, rs:GetPredictionStatus(p).Name, rs:IsResimulating(), typeof(rs.Misprediction), typeof(rs.Rollback), (pcall(function() rs:SetPredictionMode(p, Enum.FontStyle.Normal) end)))`);
frame(1);
check(said('pred')[0] === 'Authoritative None false RBXScriptSignal RBXScriptSignal false', `RunService prediction: Authoritative, None when Off, never resimulating; the events exist (${said('pred')[0]})`);
// A method written in Luau (lib.methods) stands in for every class's method of that name (luau/binding.cpp): a name two
// engine classes both have needs handling there. Known: UpdateAsync (one Luau method serves all three), SetPosition, and DragDetector's and UIDragDetector's SetDragStyleFunction and AddConstraintFunction, the curves' InsertKey, GetKeyAtIndex, GetKeys and SetKeys, and GetButton (ContextActionService's and a skateboard's Controller's) (each branches on the class).
{
  const src = ['lib_callbacks.h', 'lib_chat.h'].map(f => fs.readFileSync(new URL('../luau/' + f, import.meta.url), 'utf8')).join('\n');
  const names = new Set([...src.matchAll(/lib\.methods\.([A-Za-z_]+)/g)].map(m => m[1])), owners = new Map();
  for (const c of allClasses()) for (const m of membersOf(c.name).methods) if (m.owner === c.name && names.has(m.name)) owners.set(m.name, [...(owners.get(m.name) || []), c.name]);
  const clash = [...owners].filter(([n, cs]) => cs.length > 1 && !['UpdateAsync', 'SetPosition', 'SetDragStyleFunction', 'AddConstraintFunction', 'InsertKey', 'GetKeyAtIndex', 'GetKeys', 'SetKeys', 'GetButton'].includes(n)).map(([n, cs]) => n + ': ' + cs.join(', '));
  check(!clash.length, `no Luau-written method shares its name with another class's engine method (${clash.join('; ')})`);
}
const errs = out.filter(l => l.startsWith('ERR ') && !/oops|^ERR Missed Bo$/.test(l));
check(errs.length === 0, `no other script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
