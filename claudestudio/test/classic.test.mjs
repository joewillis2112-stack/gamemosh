// Classic-place classes and behaviours (batch 31; web/datamodel.js): a Motor turning toward its DesiredAngle by
// MaxVelocity per physics frame (what the classic R6 Animate script relies on); HopperBin, the Tool before Tools; GuiMain,
// Plane, Skin, CustomEvent and CustomEventReceiver, JointsService's join-after-move, FunctionalTest, the legacy joints
// and Features (data), Flag and FlagStand (data; their touching: test/scenarios/classic.mjs), Dragger.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimations(1 / 60); dm.stepMotors(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('c', src); vm.flush(); };

// Motor: CurrentAngle toward DesiredAngle, MaxVelocity radians a frame; none with MaxVelocity 0 or outside the Workspace.
run(`
local a = Instance.new("Part") a.Name = "A" a.Anchored = true a.Parent = workspace
local b = Instance.new("Part") b.Name = "B" b.Parent = workspace
local m = Instance.new("Motor") m.Name = "M" m.Part0 = a m.Part1 = b m.MaxVelocity = 0.1 m.Parent = a
m:SetDesiredAngle(1)
local m6 = Instance.new("Motor6D") m6.Name = "M6" m6.Part0 = a m6.Part1 = b m6.MaxVelocity = 0.25 m6.DesiredAngle = -1 m6.Parent = a
local still = Instance.new("Motor") still.Name = "Still" still.DesiredAngle = 2 still.Parent = a
local away = Instance.new("Motor") away.Name = "Away" away.MaxVelocity = 0.1 away.DesiredAngle = 2 away.Parent = game:GetService("ReplicatedStorage")
_G.angles = function(tag) print(tag, string.format("%.2f %.2f %.2f %.2f", m.CurrentAngle, m6.CurrentAngle, still.CurrentAngle, away.CurrentAngle)) end`);
frame(1); run(`_G.angles("one")`);
frame(3); run(`_G.angles("four")`);
frame(10); run(`_G.angles("later")`);
run(`workspace.A.M:SetDesiredAngle(0.75) game:GetService("ReplicatedStorage").Away.Parent = workspace.A`);
frame(1); run(`_G.angles("back")`);
check(said('one') === '0.10 -0.25 0.00 0.00', `a frame on: the Motor 0.1 toward 1, the Motor6D 0.25 toward -1; MaxVelocity 0 and outside the Workspace, none (${said('one')})`);
check(said('four') === '0.40 -1.00 0.00 0.00', `four frames on: 0.4, and the Motor6D stopped at its DesiredAngle (${said('four')})`);
check(said('later') === '1.00 -1.00 0.00 0.00', `later: both at their DesiredAngles (${said('later')})`);
check(said('back') === '0.90 -1.00 0.00 0.10', `a lower DesiredAngle turns it back; moved into the Workspace, it turns (${said('back')})`);

// HopperBin: chosen, Active and Selected(mouse) while it stays in the Backpack; another chosen, a Tool taken, Disable,
// leaving the Backpack: Deselected; choosing one puts held Tools away.
{ const P = dm.service('Players'), pl = new Instance(dm, 'Player'); pl.props.Name = 'Tester'; dm.setParent(pl, P); P.props.LocalPlayer = pl;
  const pack = new Instance(dm, 'Backpack'); dm.setParent(pack, pl);
  const ch = new Instance(dm, 'Model'); ch.props.Name = 'Tester'; dm.setParent(new Instance(dm, 'Humanoid'), ch); dm.setParent(ch, dm.workspace); pl.props.Character = ch; }
run(`
local me = game.Players.LocalPlayer
local pack = me.Backpack
local log = {}
_G.binlog = log
local function bin(name)
  local b = Instance.new("HopperBin") b.Name = name b.Parent = pack
  b.Selected:Connect(function(mouse) table.insert(log, name .. "+" .. mouse.ClassName) end)
  b.Deselected:Connect(function() table.insert(log, name .. "-") end)
  return b
end
local one, two = bin("One"), bin("Two")
local tool = Instance.new("Tool") tool.Name = "Sword" tool.RequiresHandle = false tool.Parent = pack
print("hb", one.ClassName, one:IsA("BackpackItem"), one.BinType.Name, one.Active)
one:ToggleSelect() print("sel1", one.Active, one.Parent == pack)
two:ToggleSelect() print("sel2", one.Active, two.Active)
tool.Parent = me.Character print("tool", two.Active)
one:ToggleSelect() print("sel3", one.Active, tool.Parent == pack)
one:Disable() print("dis", one.Active)
one:ToggleSelect() one.Parent = workspace print("away", one.Active)`);
frame(1); run(`print("binlog", table.concat(_G.binlog, " "))`);
check(said('hb') === 'HopperBin true Script false', `a HopperBin is a BackpackItem, BinType Script (${said('hb')})`);
check(said('sel1') === 'true true', `ToggleSelect: Active, and still in the Backpack (${said('sel1')})`);
check(said('sel2') === 'false true' && said('tool') === 'false' && said('sel3') === 'true true' && said('dis') === 'false' && said('away') === 'false',
  `another chosen, a Tool taken, Disable, leaving the Backpack: each deselects; choosing one puts the Tool away (${[said('sel2'), said('tool'), said('sel3'), said('dis'), said('away')].join(' / ')})`);
check(said('binlog') === 'One+PlayerMouse One- Two+PlayerMouse Two- One+PlayerMouse One- One+PlayerMouse One-', `Selected passes the player's Mouse; the events in order (${said('binlog')})`);

// Old names and small classes.
run(`
local g = Instance.new("GuiMain") local pl = Instance.new("Plane")
print("names", g:IsA("ScreenGui"), g.ClassName, pl:IsA("PlaneConstraint"), Instance.new("RotateV"):IsA("DynamicRotate"), Instance.new("Rotate"):IsA("JointInstance"), Instance.new("VelocityMotor").MaxVelocity, Instance.new("Hole"):IsA("Feature"), Instance.new("MotorFeature").FaceId.Name, Instance.new("FlagStand"):IsA("Part"), Instance.new("Flag"):IsA("Tool"), Instance.new("FloorWire").StudsBetweenTextures, Instance.new("SelectionPointLasso"):IsA("SelectionLasso"))
-- Skin colours a Humanoid model's body parts and BodyColors.
local m = Instance.new("Model") Instance.new("Humanoid").Parent = m
local head = Instance.new("Part") head.Name = "Head" head.Parent = m
local hat = Instance.new("Part") hat.Name = "Hat" hat.Parent = m
local bc = Instance.new("BodyColors") bc.Parent = m
local sk = Instance.new("Skin") sk.SkinColor = BrickColor.new("Bright red") sk.Parent = m
print("skin", head.BrickColor.Name, hat.BrickColor.Name, bc.TorsoColor.Name, bc.LeftLegColor3 == BrickColor.new("Bright red").Color)
sk.SkinColor = BrickColor.new("Bright blue") print("skin2", head.BrickColor.Name, bc.HeadColor.Name)
-- CustomEvent / CustomEventReceiver.
local ev, ev2, rc = Instance.new("CustomEvent"), Instance.new("CustomEvent"), Instance.new("CustomEventReceiver")
_G.celog = {}
rc.SourceValueChanged:Connect(function(v) table.insert(_G.celog, "v" .. v) end)
rc.EventConnected:Connect(function(e) table.insert(_G.celog, "c" .. e.Name) end)
rc.EventDisconnected:Connect(function(e) table.insert(_G.celog, "d" .. e.Name) end)
ev.ReceiverConnected:Connect(function(r) table.insert(_G.celog, "rc") end)
ev.Name = "A" ev2.Name = "B"
print("ce0", rc:GetCurrentValue(), #ev:GetAttachedReceivers())
rc.Source = ev ev:SetValue(3) print("ce1", rc:GetCurrentValue(), #ev:GetAttachedReceivers())
rc.Source = ev2 ev:SetValue(5) print("ce2", rc:GetCurrentValue(), #ev:GetAttachedReceivers(), #ev2:GetAttachedReceivers())
-- JointsService joins the instance to the target only.
local JS = game:GetService("JointsService")
local base = Instance.new("Part") base.Anchored = true base.Size = Vector3.new(8, 1, 8) base.CFrame = CFrame.new(50, 0.5, 0) base.TopSurface = Enum.SurfaceType.Weld base.Parent = workspace
local other = Instance.new("Part") other.Anchored = true other.Size = Vector3.new(8, 1, 8) other.CFrame = CFrame.new(58, 0.5, 0) other.Parent = workspace
local brick = Instance.new("Part") brick.Size = Vector3.new(4, 1, 2) brick.CFrame = CFrame.new(54, 1.5, 0) brick.BottomSurface = Enum.SurfaceType.Weld brick.Parent = workspace
JS:SetJoinAfterMoveInstance(brick) JS:SetJoinAfterMoveTarget(base) JS:ShowPermissibleJoints() JS:CreateJoinAfterMoveJoints() JS:ClearJoinAfterMoveJoints()
local joins = {} for _, d in workspace:GetDescendants() do if d:IsA("JointInstance") and (d.Part0 == brick or d.Part1 == brick) then table.insert(joins, d.ClassName .. ":" .. (d.Part0 == base or d.Part1 == base and "base" or d.Part0 == other or d.Part1 == other and "other" or "?")) end end
print("js", table.concat(joins, ","))
-- FunctionalTest delegates to TestService.
local ft = Instance.new("FunctionalTest") ft:Passed("all good") ft:Failed("broke") ft:Warn("careful")
local TS = game:GetService("TestService") print("ft", TS.TestCount, TS.ErrorCount, TS.WarnCount)`);
frame(1); run(`print("celog", table.concat(_G.celog, " "))`);
check(said('names') === 'true GuiMain true true true 0 true Right true true 4 true', `GuiMain is a ScreenGui, Plane a PlaneConstraint; the legacy joints, Features, Flag, FlagStand, FloorWire and lassos exist (${said('names')})`);
check(said('skin') === 'Bright red Medium stone grey Bright red true' && said('skin2') === 'Bright blue Bright blue', `Skin colours the body parts and BodyColors, not other parts, and again when SkinColor changes (${said('skin')} / ${said('skin2')})`);
check(said('ce0') === '0 0' && said('ce1') === '3 1' && said('ce2') === '0 0 1', `CustomEventReceiver hears its Source's SetValue; moved to another, it's attached there (${[said('ce0'), said('ce1'), said('ce2')].join(' / ')})`);
check(said('celog') === 'cA rc v3 dA cB', `connected, value, disconnected and connected events in order (${said('celog')})`);
check(said('js') === 'Weld:base', `JointsService joins the moved part to the target only, as its surfaces say (${said('js')})`);
check(said('ft') === '1 1 1' && out.some(l => l.includes('TestService: broke')) && out.some(l => l.includes('Testing Done')), `FunctionalTest: Passed counts a check and ends; Failed and Warn count (${said('ft')})`);

// Dragger: no move inside half the grid; then onto the surface the ray hits, on whole studs, clear of other parts;
// AxisRotate turns it 90 degrees; MouseUp ends; the errors.
run(`
local floor = Instance.new("Part") floor.Name = "DFloor" floor.Anchored = true floor.Size = Vector3.new(40, 2, 40) floor.CFrame = CFrame.new(0, 99, 200) floor.Parent = workspace
local wall = Instance.new("Part") wall.Name = "DWall" wall.Anchored = true wall.Size = Vector3.new(2, 6, 2) wall.CFrame = CFrame.new(6, 103, 200) wall.Parent = workspace
local p = Instance.new("Part") p.Name = "DPart" p.Anchored = true p.Size = Vector3.new(4, 1, 2) p.CFrame = CFrame.new(0, 100.5, 200) p.Parent = workspace
local d = Instance.new("Dragger")
local function r(v) return string.format("%.2f,%.2f,%.2f", v.X, v.Y, v.Z) end
print("derr0", (select(2, pcall(function() d:MouseUp() end))):match("Dragger.*") ~= nil, (select(2, pcall(function() d:MouseDown(floor, Vector3.zero, {p}) end))):match("Dragger.*") ~= nil)
d:MouseDown(p, Vector3.new(0, 0.5, 0), {p})
print("derr1", (select(2, pcall(function() d:MouseDown(p, Vector3.zero, {p}) end))):match("Dragger.*") ~= nil, (select(2, pcall(function() d:AxisRotate(Enum.Axis.Y) end))):match("Dragger.*") ~= nil)
local function down(x, z) return Ray.new(Vector3.new(x, 150, z), Vector3.new(0, -100, 0)) end
d:MouseMove(down(0.3, 200)) print("dstay", r(p.Position))
d:MouseMove(down(-3.4, 203.6)) print("dmove", r(p.Position))
d:MouseMove(down(4.4, 200)) print("dclear", r(p.Position))
d:AxisRotate(Enum.Axis.Y) print("drot", r(p.Size), string.format("%.2f", math.abs(p.CFrame.LookVector.X)))
d:MouseUp() print("dup", (pcall(function() d:MouseMove(down(0, 200)) end)))`);
check(said('derr0') === 'true true' && said('derr1') === 'true true', `Dragger's errors: MouseUp before MouseDown, a mousePart not among the parts, MouseDown twice, AxisRotate before it moves (${said('derr0')} / ${said('derr1')})`);
check(said('dstay') === '0.00,100.50,200.00', `within half a stud of where it was grabbed, it doesn't move (${said('dstay')})`);
check(said('dmove') === '-3.00,100.50,204.00', `moved: on the floor the ray hits, on whole studs (${said('dmove')})`);
check(said('dclear') === '4.00,106.50,200.00', `onto the floor where it would overlap the wall: lifted clear of it, a stud at a time (${said('dclear')})`);
check(said('drot') === '4.00,1.00,2.00 1.00', `AxisRotate(Y) turns it 90 degrees (${said('drot')})`);
check(said('dup') === 'false', `after MouseUp, MouseMove errors (${said('dup')})`);

// CharacterMesh's Content views of its asset ids (classes/CharacterMesh.yaml: "the two stay in sync").
run(`local m = Instance.new("CharacterMesh") m.MeshId = 123 local a = m.MeshContent.Uri
m.BaseTextureContent = Content.fromUri("rbxassetid://456") m.OverlayTextureId = 9 m.OverlayTextureContent = Content.none
print("cm", a, m.BaseTextureId, m.BaseTextureContent.Uri, m.OverlayTextureId, m.MeshContent.SourceType.Name)`);
check(said('cm') === 'rbxassetid://123 456 rbxassetid://456 0 Uri', `CharacterMesh's ...Content and ...Id stay in step (${said('cm')})`);

const errs = out.filter(l => l.startsWith('ERR') && !l.startsWith('ERR TestService: broke')); // (FunctionalTest:Failed's own red line)
check(!errs.length, 'no script errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
// SkateboardPlatform and its controllers (riding: test/scenarios/classic.mjs).
run(`local b = Instance.new("SkateboardPlatform") b.Parent = workspace
print("board", b:IsA("Part"), b.StickyWheels, b.Throttle, b.Steer, b.ControllingHumanoid, b.Controller)
b.AssemblyLinearVelocity = Vector3.new(1, 0, 0) b:ApplySpecificImpulse(Vector3.new(0, 0, 4))
print("impulse", tostring(b.AssemblyLinearVelocity))
print("ro", (pcall(function() b.ControllingHumanoid = Instance.new("Humanoid") end)))
local c = Instance.new("SkateboardController")
c:BindButton(Enum.Button.Jump, "Hop") c:bindButton(Enum.Button.Dismount, "Off")
print("ctl", c:IsA("Controller"), c.Throttle, c.Steer, c:GetButton(Enum.Button.Jump), c:getButton(Enum.Button.Dismount), (pcall(function() c.Throttle = 1 end)), Instance.new("VehicleController"):IsA("Controller"))`);
frame(2);
check(said('board') === 'true true 0 0 nil nil', `SkateboardPlatform: a Part; StickyWheels on, Throttle and Steer 0, no rider (${said('board')})`);
check(said('impulse') === '1, 0, 4', `ApplySpecificImpulse adds to its velocity (${said('impulse')})`);
check(said('ro') === 'false', `ControllingHumanoid is read only (${said('ro')})`);
check(said('ctl') === 'true 0 0 false false false true', `SkateboardController: a Controller; its axes read only; GetButton (and getButton) false with no rider; VehicleController (${said('ctl')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
