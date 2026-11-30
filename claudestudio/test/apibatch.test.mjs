// Batch of commonly used members (web/datamodel.js, luau/lib_callbacks.h), from Luau, against the creator docs:
// HttpService JSON / GUID / UrlEncode, the Value classes, RunService:BindToRenderStep, Instance:FindFirstDescendant /
// IsAncestorOf, Players:GetPlayerByUserId, Model:GetBoundingBox / GetExtentsSize / MoveTo, ContentProvider:PreloadAsync,
// GuiService:GetGuiInset.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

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
local SP = game:GetService("StarterPlayer")
print("sp", SP.CharacterWalkSpeed, SP.CameraMaxZoomDistance, SP.CameraMode.Name, game.Players.LocalPlayer.CameraMinZoomDistance, game.Players.LocalPlayer.MembershipType.Name)
`);
frame(2);
check(said('groups')[0] === 'false true false true true Default#0 Ghosts#1 Walls#2 32 false', `collision groups: registered (also through Workspace), a pair set not to collide, CanCollideWith follows them; an unknown group fails (${said('groups')[0]})`);
check(said('groups2')[0] === 'Stone Default false true false', `renaming carries its parts; unregistering moves its parts to Default; Default can't go (${said('groups2')[0]})`);
check(said('sp')[0] === '16 400 Classic 0.5 None', `StarterPlayer and Player camera settings with Roblox's defaults (${said('sp')[0]})`);
const errs = out.filter(l => l.startsWith('ERR ') && !/oops/.test(l));
check(errs.length === 0, `no other script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
