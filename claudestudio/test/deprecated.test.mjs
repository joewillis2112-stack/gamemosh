// Roblox's deprecated members that still work, as old scripts and free models use them (web/datamodel.js
// `deprecated(...)`, luau/lib_raycast.h): the lower-case and old names, Instance:Remove, Model:Get/SetPrimaryPartCFrame,
// BreakJoints, PhysicsService's collision groups by ID, FindPartOnRay and FindPartsInRegion3, the old pathfinding;
// also game:GetService's errors and bare services, and the errors a wrong assignment gives.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
vm.run('d', `
local m = Instance.new("Model") m.Name = "M" m.Parent = workspace
local a = Instance.new("Part") a.Name = "A" a.Anchored = true a.CFrame = CFrame.new(0, 5, 0) a.Parent = m
local b = Instance.new("Part") b.Name = "B" b.Anchored = true b.CFrame = CFrame.new(4, 5, 0) b.Parent = m
local kid = Instance.new("Folder", b)
print("names", m:findFirstChild("A") == a, #m:getChildren(), #m:children(), a:isDescendantOf(workspace), a:isA("BasePart"), a.className, a:clone().Name, typeof(m.childAdded))
print("noprimary", (select(2, pcall(function() return m:GetPrimaryPartCFrame() end))))
m.PrimaryPart = a a.PivotOffset = CFrame.new(0, 2, 0) -- (the pivot elsewhere: SetPrimaryPartCFrame places the PrimaryPart itself)
m:SetPrimaryPartCFrame(CFrame.new(10, 5, 0) * CFrame.Angles(0, math.rad(90), 0))
print("primary", a.Position, b.Position, math.round(b.Orientation.Y), m:GetPrimaryPartCFrame().Position)
print("size", m:GetModelSize(), typeof(m:GetModelCFrame()))
local w = Instance.new("Weld") w.Part0 = a w.Part1 = b w.Parent = a
local wc = Instance.new("WeldConstraint") wc.Part0 = a wc.Part1 = b wc.Parent = b
local other = Instance.new("Weld") other.Part0 = Instance.new("Part") other.Parent = workspace
m:BreakJoints()
print("broken", w.Parent, wc.Parent, other.Parent == workspace)
b:Remove()
print("removed", b.Parent, kid.Parent) b.Parent = m print("back", b.Parent == m)
local h = Instance.new("Humanoid", m) h:takeDamage(10)
print("hum", h.maxHealth, h.Health, typeof(h:GetPlayingAnimationTracks()), typeof(h.AnimationPlayed))
local s = Instance.new("Sound") s.Pitch = 2 s.MaxDistance = 50 s.EmitterSize = 3
print("sound", s.PlaybackSpeed, s.RollOffMaxDistance, s.RollOffMinDistance, s.MinDistance, s.isPlaying)
local P = game:GetService("Players")
print("players", P.NumPlayers, typeof(P:getPlayers()), typeof(P:players()), P:playerFromCharacter(m), (select(2, pcall(function() P.NumPlayers = 3 end))):match(":%d+: (.*)"))
print("debris", game:GetService("Debris").MaxItems, pcall(function() game:GetService("Debris"):addItem(Instance.new("Part"), 1) end))
local iv = Instance.new("IntValue") iv.changed:connect(function(v) print("ivchanged", v) end) iv.Value = 3
print("lighting", game.lighting == game:GetService("Lighting"), game.workspace == workspace, game.Lighting:getMinutesAfterMidnight(), game.Lighting.Outlines)
local PS = game:GetService("PhysicsService")
print("groups", PS:CreateCollisionGroup("G1"), PS:GetCollisionGroupId("G1"), PS:GetCollisionGroupName(1), PS:GetCollisionGroupName(5) == "", pcall(PS.GetCollisionGroupId, PS, "Nope"), pcall(PS.GetCollisionGroupName, PS, 40))
PS:SetPartCollisionGroup(a, "G1")
print("groups2", a.CollisionGroup, a.CollisionGroupId, PS:CollisionGroupContainsPart("G1", a), #PS:GetCollisionGroups(), pcall(PS.RemoveCollisionGroup, PS, "Default"), pcall(PS.SetPartCollisionGroup, PS, a, "Nope"))
b.CollisionGroupId = 1 print("groupid", b.CollisionGroup)
print("formfactor", (pcall(function() a.FormFactor = "Custom" a.FormFactor = Enum.FormFactor.Brick end)), a.FormFactor)
print("misc", Instance.new("Team").Score, workspace.CurrentCamera.focus == workspace.CurrentCamera.Focus, typeof(a.StoppedTouching), typeof(Instance.new("ClickDetector").mouseClick))
local floor = Instance.new("Part") floor.Name = "Floor" floor.Anchored = true floor.Size = Vector3.new(50, 1, 50) floor.Parent = workspace
local wall = Instance.new("Part") wall.Name = "Wall" wall.Anchored = true wall.Size = Vector3.new(1, 10, 10) wall.CFrame = CFrame.new(-10, 5, 20) wall.CanCollide = false wall.Parent = workspace
local ghost = Instance.new("Part") ghost.Name = "Ghost" ghost.Anchored = true ghost.Size = Vector3.new(1, 10, 10) ghost.CFrame = CFrame.new(-15, 5, 20) ghost.CanQuery = false ghost.Parent = workspace
local r = Ray.new(Vector3.new(-20, 5, 20), Vector3.new(20, 0, 0))
print("ray", workspace:FindPartOnRay(r))
print("rayignore", workspace:FindPartOnRay(r, wall))
print("raylist", (workspace:FindPartOnRayWithIgnoreList(r, {wall})), (workspace:FindPartOnRayWithWhitelist(r, {floor})), (workspace:FindPartOnRayWithWhitelist(r, {wall})))
print("raydown", workspace:findPartOnRay(Ray.new(Vector3.new(3, 5, 3), Vector3.new(0, -10, 0))))
print("raybad", (select(2, pcall(function() return workspace:FindPartOnRay(Vector3.new()) end))))
local reg = Region3.new(Vector3.new(-12, 1, 18), Vector3.new(-8, 6, 22))
local function names(list) local o = {} for _, p in list do table.insert(o, p.Name) end table.sort(o) return table.concat(o, ",") end
print("region", names(workspace:FindPartsInRegion3(reg)), names(workspace:FindPartsInRegion3(reg, wall)), names(workspace:FindPartsInRegion3WithWhiteList(Region3.new(Vector3.new(-12, -1, 18), Vector3.new(-8, 6, 22)), {wall, floor})), #workspace:FindPartsInRegion3(Region3.new(Vector3.new(-12, -1, 18), Vector3.new(-8, 6, 22)), nil, 1))
print("empty", workspace:IsRegion3Empty(reg), workspace:IsRegion3Empty(Region3.new(Vector3.new(100, 100, 100), Vector3.new(101, 101, 101))), workspace:IsRegion3EmptyWithIgnoreList(reg, {wall}))
print("oldpath", (select(2, pcall(function() return game:GetService("PathfindingService"):ComputeRawPathAsync(Vector3.new(0, 3, 0), Vector3.new(5, 3, 0), 600) end))))
local p = game:GetService("PathfindingService"):ComputeSmoothPathAsync(Vector3.new(-5, 3, -5), Vector3.new(5, 3, -10), 200)
print("oldpath2", p.ClassName, p.Status, #p:GetWaypoints() > 1)
`);
vm.run('e', `
print("svc", game:GetService("InsertService").ClassName, game:FindService("AvatarEditorService"), (select(2, pcall(game.GetService, game, "Nope"))), (select(2, pcall(game.FindService, game, "Nope"))))
print("enumstr", tostring(Enum))
local q = Instance.new("Part")
local function err(f) return ((select(2, pcall(f))):gsub("^.-:%d+: ", "")) end
print("readonly", err(function() q.ClassName = "x" end))
print("typed", err(function() q.Size = 5 end), "|", err(function() q.CFrame = Vector3.new() end), "|", err(function() q.Color = BrickColor.Red() end), "|", err(function() Instance.new("ObjectValue").Value = 5 end))
`);
vm.run('f', `
local c = Instance.new("IntConstrainedValue") c.Changed:Connect(function(v) print("cchanged", v) end)
c.Value = 50 local a1 = c.Value c.MaxValue = 5 local a2 = c.Value c.ConstrainedValue = -3
local d = Instance.new("DoubleConstrainedValue") d.Value = 0.5 d.MinValue = 0.7
print("constrained", a1, a2, c.Value, d.Value, d.MaxValue)
local ok = {} for _, n in {"Message", "Hint", "Glue", "ManualWeld", "ManualGlue", "Backpack", "CharacterMesh"} do table.insert(ok, tostring((pcall(Instance.new, n)))) end
print("legacy", table.concat(ok, ","), Instance.new("Hint"):IsA("Message"), Instance.new("ManualGlue"):IsA("JointInstance"), Instance.new("CharacterMesh").BodyPart)
local m = Instance.new("Model", workspace) m.Name = "Bricks"
local function brick(name, cf, size) local p = Instance.new("Part") p.Name = name p.Size = size or Vector3.new(4, 1, 2) p.CFrame = cf p.Parent = m return p end
local a = brick("a", CFrame.new(0, 100.5, 0)) a.TopSurface = "Studs"
local b = brick("b", CFrame.new(0, 101.5, 0)) b.BottomSurface = "Inlet" b.TopSurface = "Studs"
local cc = brick("c", CFrame.new(0, 102.5, 0)) cc.BottomSurface = "Studs" -- (studs on studs: no joint)
local s = brick("s", CFrame.new(3, 100.5, 0), Vector3.new(2, 1, 2)) s.LeftSurface = "Weld" -- (a weld joins any surface)
local g = brick("g", CFrame.new(0, 100.5, 2) * CFrame.Angles(0, math.rad(90), 0), Vector3.new(2, 1, 2)) g.RightSurface = "Glue" -- (turned: its right face meets a's back)
local far = brick("far", CFrame.new(0, 103.515, 0)) far.BottomSurface = "Weld" -- (a gap of 0.015: no joint)
m:MakeJoints()
local j = {} for _, x in m:GetDescendants() do if x:IsA("JointInstance") then table.insert(j, x.ClassName .. ":" .. x.Part0.Name .. "-" .. x.Part1.Name) end end table.sort(j)
print("joints", table.concat(j, " "))
m:MakeJoints() local n = 0 for _, x in m:GetDescendants() do if x:IsA("JointInstance") then n += 1 end end
local loose = Instance.new("Part") loose.TopSurface = "Weld" loose:MakeJoints()
print("joints2", n, #loose:GetChildren(), b.Position, s.Position)
`);
vm.run('g', `
local CS = game:GetService("CollectionService")
local seen = {}
CS.ItemAdded:Connect(function(i) table.insert(seen, "+" .. i.ClassName) end)
CS.ItemRemoved:Connect(function(i) table.insert(seen, "-" .. i.ClassName) end)
local car = Instance.new("Model")
Instance.new("VehicleSeat").Parent = car Instance.new("Configuration").Parent = car Instance.new("Part").Parent = car
car.Parent = workspace
local n = { #CS:GetCollection("VehicleSeat"), #CS:GetCollection("Configuration"), #CS:GetCollection("Part") }
car.Parent = nil
local cam = Instance.new("Camera") cam.Parent = workspace
cam.CFrame = CFrame.lookAt(Vector3.new(0, 0, 10), Vector3.zero) cam.Focus = CFrame.new()
local function r(v) return string.format("%.2f,%.2f,%.2f", v.X, v.Y, v.Z) end
cam:PanUnits(2)
local pan = r(cam.CFrame.Position) .. " " .. r(cam.CFrame.LookVector)
cam.CFrame = CFrame.lookAt(Vector3.new(0, 0, 10), Vector3.zero)
local t1 = cam:TiltUnits(3) local p1 = string.format("%.2f", math.deg(math.asin(cam.CFrame.LookVector.Y)))
local t2 = cam:TiltUnits(10) local p2 = string.format("%.2f", math.deg(math.asin(cam.CFrame.LookVector.Y)))
print("panunits", pan, t1, p1, t2, p2)
task.defer(function() print("collection", table.concat(n, " "), #CS:GetCollection("VehicleSeat"), table.concat(seen, ",")) end)
`);
frame(10);
const v = said;
check(v('names') === 'true 2 2 true true Part A RBXScriptSignal', `the lower-case Instance names: findFirstChild, getChildren, children, isDescendantOf, isA, className, clone, childAdded (${v('names')})`);
check(/:\d+: Model:GetPrimaryPartCFrame\(\) failed because no PrimaryPart has been set/.test(v('noprimary') || ''), `GetPrimaryPartCFrame without a PrimaryPart errors (${v('noprimary')})`);
check(v('primary') === '10, 5, 0 10, 5, -4 90 10, 5, 0', `SetPrimaryPartCFrame moves the PrimaryPart there and the others with it (${v('primary')})`);
check(v('size') === '8, 1, 2 CFrame', `GetModelSize is the extents; GetModelCFrame a CFrame (${v('size')})`);
check(v('broken') === 'nil nil true', `Model:BreakJoints destroys its parts' Welds and WeldConstraints, not others' (${v('broken')})`);
check(v('removed') === 'nil nil' && v('back') === 'true', `Remove unparents the object and its descendants, and it can be put back (${v('removed')}; ${v('back')})`);
check(v('hum') === '100 90 table RBXScriptSignal', `Humanoid: maxHealth, takeDamage, GetPlayingAnimationTracks, AnimationPlayed (${v('hum')})`);
check(v('sound') === '2 50 3 3 false', `Sound: Pitch, MaxDistance, EmitterSize and MinDistance are the new properties; isPlaying (${v('sound')})`);
check(v('players') === '0 table table nil Unable to assign property NumPlayers. Property is read only', `Players: NumPlayers (read only), getPlayers, players, playerFromCharacter (${v('players')})`);
check(v('debris') === '1000 true', `Debris: MaxItems 1000, addItem (${v('debris')})`);
check(v('ivchanged') === '3', `a value's lower-case changed event (${v('ivchanged')})`);
check(v('lighting') === 'true true 870 false', `game.lighting, game.workspace; getMinutesAfterMidnight; Outlines (${v('lighting')})`);
check(v('groups') === '1 1 G1 true false false GetCollisionGroupName: the ID must be from 0 to 31', `PhysicsService: CreateCollisionGroup returns the ID; GetCollisionGroupId / Name, and their errors (${v('groups')})`);
check(v('groups2') === 'G1 1 true 2 false false PhysicsService:SetPartCollisionGroup: collision group "Nope" does not exist', `SetPartCollisionGroup, CollisionGroupId, CollisionGroupContainsPart, GetCollisionGroups, RemoveCollisionGroup("Default") (${v('groups2')})`);
check(v('groupid') === 'G1', `setting CollisionGroupId puts the part in that group (${v('groupid')})`);
check(v('formfactor') === 'true Enum.FormFactor.Brick', `FormFactor can be set (by name or EnumItem) and does nothing (${v('formfactor')})`);
check(v('misc') === '0 true RBXScriptSignal RBXScriptSignal', `Team.Score, Camera.focus, StoppedTouching, ClickDetector.mouseClick (${v('misc')})`);
check(v('ray') === 'Wall -10.5, 5, 20 -1, 0, 0 Enum.Material.Plastic', `FindPartOnRay: the first part (CanCollide off counts, CanQuery off doesn't), point, normal, material (${v('ray')})`);
check(v('rayignore') === 'nil 0, 5, 20 0, 0, 0 Enum.Material.Air', `nothing hit: nil, the ray's end, a zero normal, Air (${v('rayignore')})`);
check(v('raylist') === 'nil nil Wall', `the ignore list and the whitelist (${v('raylist')})`);
check(v('raydown') === 'Floor 3, 0.5, 3 0, 1, 0 Enum.Material.Plastic', `findPartOnRay (${v('raydown')})`);
check(v('raybad') && v('raybad').endsWith('Unable to cast Vector3 to Ray'), `a ray that isn't a Ray errors (${v('raybad')})`);
check(v('region') === 'Wall  Floor,Wall 1', `FindPartsInRegion3: parts whose boxes meet the region, the ignored one left out, the whitelist, maxParts (${v('region')})`);
check(v('empty') === 'false true true', `IsRegion3Empty and IsRegion3EmptyWithIgnoreList (${v('empty')})`);
check(v('oldpath') && v('oldpath').endsWith('MaxDistance is too large'), `ComputeRawPathAsync over 512 studs errors (${v('oldpath')})`);
check(v('oldpath2') === 'Path Enum.PathStatus.Success true', `ComputeSmoothPathAsync returns a computed Path (${v('oldpath2')})`);
check(v('svc') === "InsertService nil 'Nope' is not a valid Service name 'Nope' is not a valid Service name", `GetService: a real service we have nothing for is a bare one; a name that isn't one errors (${v('svc')})`);
check(v('enumstr') === 'Enums', `tostring(Enum) (${v('enumstr')})`);
check(v('readonly') === 'Unable to assign property ClassName. Property is read only', `ClassName is read only (${v('readonly')})`);
check(v('typed') === 'Unable to assign property Size. Vector3 expected, got number | Unable to assign property CFrame. CFrame expected, got Vector3 | Unable to assign property Color. Color3 expected, got BrickColor | Unable to assign property Value. Instance expected, got number', `a wrong type names what it got, as typeof does (${v('typed')})`);
check(v('constrained') === '10 5 0 0.7 1' && out.filter(l => l.startsWith('cchanged ')).map(l => l.slice(9)).join(',') === '10,5,0', `IntConstrainedValue / DoubleConstrainedValue keep Value within MinValue and MaxValue (moving a bound re-clamps it); ConstrainedValue is Value (${v('constrained')})`);
check(v('legacy') === 'true,true,true,true,true,true,true true true Enum.BodyPart.Head', `Message, Hint, Glue, ManualWeld, ManualGlue, Backpack and CharacterMesh can be made (${v('legacy')})`);
check(v('joints') === 'Glue:g-a Snap:a-b Weld:s-a', `MakeJoints: Studs on Inlet a Snap, Weld with anything a Weld, Glue a Glue (a turned part's face too); studs on studs and a gap none (${v('joints')})`);
check(v('joints2') === '3 0 0, 101.5, 0 3, 100.5, 0', `again it adds none; a part outside the Workspace makes none; nothing moves (${v('joints2')})`);
check(v('panunits') === '10.00,0.00,0.00 -1.00,-0.00,-0.00 false 30.00 true 81.05', `Camera:PanUnits turns the camera about Focus 45 degrees a unit; TiltUnits 10 degrees a unit about its X, stopping at 81.05 (and saying so) (${v('panunits')})`);
check(v('collection') === '1 1 0 0 +VehicleSeat,+Configuration,-VehicleSeat,-Configuration', `CollectionService:GetCollection finds a VehicleSeat and a Configuration in the game (not a Part), and ItemAdded / ItemRemoved fire as they enter and leave (${v('collection')})`);
check(!out.some(l => l.startsWith('ERR')), `no uncaught errors (${out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
