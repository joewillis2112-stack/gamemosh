// ControllerManager and its controllers and sensors (web/datamodel.js classes; web/runtime/controllers.js's maths), from
// Luau and against hand-worked answers. The forces themselves are checked in the browser (test/scenarios/controllers.mjs).
// - the defaults (robloxapi.github.io: BaseMoveSpeed 16, BaseTurnSpeed 8, FacingDirection (0, 0, 1), GroundOffset 1,
//   Friction 2, MoveMaxForce 1000, SearchDistance 0, SensorMode Floor, LadderSearchHeight 6, LadderSearchOffset 5...);
// - FacingDirection and UpDirection unitized when set, a zero one ignored (ControllerManager.yaml);
// - ControllerBase isn't creatable and its Active is read-only; AtmosphereSensor's outputs are read-only;
// - a ControllerPartSensor's outputs can be set (UpdateType Manual: scripts drive them) and setting one fires
//   OnSensorOutputChanged; Enum.SensorMode;
// - turnBetween (a frame to another as axis x angle), frameLooking and combineFriction.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { turnBetween, frameLooking, combineFriction } from '../web/runtime/controllers.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const last = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1)).pop();
vm.run('t', `
  local m = Instance.new("ControllerManager")
  print("cm", m.BaseMoveSpeed, m.BaseTurnSpeed, m.FacingDirection, m.MovingDirection, m.UpDirection, m.ActiveController, m.RootPart, m.GroundSensor, m.ClimbSensor)
  local g = Instance.new("GroundController")
  print("ground", g.Active, g.BalanceRigidityEnabled, g.MoveSpeedFactor, g.AccelerationTime, g.DecelerationTime, g.BalanceMaxTorque, g.BalanceSpeed, g.Friction, g.FrictionWeight, g.GroundOffset, g.StandForce, g.StandSpeed, g.TurnSpeedFactor, g.AccelerationLean)
  local a = Instance.new("AirController")
  print("air", a.BalanceMaxTorque, a.BalanceSpeed, a.MaintainAngularMomentum, a.MaintainLinearMomentum, a.MoveMaxForce, a.TurnMaxTorque, a.TurnSpeedFactor)
  local c = Instance.new("ClimbController") local w = Instance.new("SwimController")
  print("climbswim", c.AccelerationTime, c.BalanceMaxTorque, c.BalanceSpeed, c.MoveMaxForce, w.AccelerationTime, w.PitchMaxTorque, w.PitchSpeedFactor, w.RollMaxTorque, w.RollSpeedFactor)
  local s = Instance.new("ControllerPartSensor")
  print("sensor", s.SearchDistance, s.SensorMode, s.LadderSearchHeight, s.LadderSearchOffset, s.SensedPart, s.SensedMaterial, s.HitNormal, s.HitFrame == CFrame.new(), s.UpdateType, s:IsA("ControllerSensor"), s:IsA("SensorBase"))
  local at = Instance.new("AtmosphereSensor")
  print("atmo", at.AirDensity, at.RelativeWindVelocity)
  m.FacingDirection = Vector3.new(3, 0, 4) m.UpDirection = Vector3.new(0, 2, 0)
  m.FacingDirection = Vector3.zero m.UpDirection = Vector3.new(0 / 0, 0, 0)
  print("unit", m.FacingDirection, m.UpDirection)
  print("base", pcall(function() return Instance.new("ControllerBase") end), pcall(function() return Instance.new("ControllerSensor") end))
  print("ro", pcall(function() g.Active = true end), g.Active, pcall(function() at.AirDensity = 1 end))
  g.Parent = m m.ActiveController = g print("set", m.ActiveController == g)
  s.UpdateType = Enum.SensorUpdateType.Manual
  local n = 0 s.OnSensorOutputChanged:Connect(function() n += 1 end)
  local floor = Instance.new("Part")
  s.SensedPart = floor s.HitNormal = Vector3.new(0, 0, 1) s.SensedMaterial = Enum.Material.Grass s.HitNormal = Vector3.new(0, 0, 1)
  task.defer(function() print("outs", n, s.SensedPart == floor, s.HitNormal, s.SensedMaterial) end)
  print("enum", Enum.SensorMode.Floor.Value, Enum.SensorMode.Ladder.Value, Enum.SensorMode.ClassicFloor.Value, Enum.SensorMode.ClassicLadder.Value)
`);
frame(3);
check(last('cm') === '16 8 0, 0, 1 0, 0, 0 0, 1, 0 nil nil nil nil', `ControllerManager's defaults (${last('cm')})`);
check(last('ground') === 'false false 1 0 0 10000 100 2 1 1 10000 100 1 1', `GroundController's defaults (${last('ground')})`);
check(last('air') === '10000 100 true true 1000 10000 1', `AirController's defaults (${last('air')})`);
check(last('climbswim') === '0 10000 100 10000 0 10000 1 10000 1', `ClimbController's and SwimController's defaults (${last('climbswim')})`);
check(last('sensor') === '0 Enum.SensorMode.Floor 6 5 nil Enum.Material.Air 0, 1, 0 true Enum.SensorUpdateType.OnRead true true', `ControllerPartSensor's defaults; a ControllerSensor, a SensorBase (${last('sensor')})`);
check(last('atmo') === '0 0, 0, 0', `AtmosphereSensor's defaults (${last('atmo')})`);
check(last('unit') === '0.6000000238418579, 0, 0.800000011920929 0, 1, 0', `FacingDirection and UpDirection are unitized; a zero or NaN one is ignored (${last('unit')})`);
check(/^false false /.test(last('base') || ''), `ControllerBase and ControllerSensor can't be created (${last('base')})`);
check(/^false false false /.test(last('ro') || ''), `Active and AirDensity are read-only (${last('ro')})`);
check(last('set') === 'true', 'ActiveController takes a controller');
check(last('outs') === '3 true 0, 0, 1 Enum.Material.Grass', `a Manual sensor's outputs are set by scripts; each change (not a repeat) fires OnSensorOutputChanged (${last('outs')})`);
check(last('enum') === '0 1 2 3', `Enum.SensorMode (${last('enum')})`);
check(!out.some(l => l.startsWith('ERR')), 'no errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join('; ') : ''));

// The maths.
const near = (a, b, e = 1e-9) => a.every((v, i) => Math.abs(v - b[i]) < e);
const I = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };
const yawed = a => ({ x: [Math.cos(a), 0, -Math.sin(a)], y: [0, 1, 0], z: [Math.sin(a), 0, Math.cos(a)] }); // (turned a about +Y)
check(near(turnBetween(I, yawed(0.5)), [0, 0.5, 0]), 'turnBetween: a half-radian yaw about +Y');
check(near(turnBetween(yawed(0.5), I), [0, -0.5, 0]), 'turnBetween: and back');
const half = turnBetween(I, { x: [-1, 0, 0], y: [0, 1, 0], z: [0, 0, -1] });
check(Math.abs(Math.hypot(...half) - Math.PI) < 1e-9 && Math.abs(half[1]) > 3, 'turnBetween: right round about Y is pi about Y');
const tilt = turnBetween(I, { x: [1, 0, 0], y: [0, Math.cos(0.3), Math.sin(0.3)], z: [0, -Math.sin(0.3), Math.cos(0.3)] });
check(near(tilt, [0.3, 0, 0]), 'turnBetween: a pitch about +X');
const f = frameLooking([1, 0, 0], [0, 1, 0]);
check(near(f.z, [-1, 0, 0]) && near(f.y, [0, 1, 0]) && near(f.x, [0, 0, 1]), 'frameLooking: looking along +X, upright (its -Z along the look)');
check(frameLooking([0, 1, 0], [0, 1, 0]) === null, 'frameLooking: no frame looks straight along up');
check(Math.abs(combineFriction(2, 1, 0.3, 1) - 1.15) < 1e-12 && Math.abs(combineFriction(2, 3, 0.4, 1) - 1.6) < 1e-12, 'combineFriction: weighted as two parts\' frictions');

console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
