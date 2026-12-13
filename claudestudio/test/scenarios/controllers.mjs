// ControllerManager in play (runtime/controllers.js; classes/ControllerManager.yaml and its controllers' pages): a
// 2-stud box driven as a character, each step checked against what the docs say:
// - GroundController: with its GroundSensor (a Floor ControllerPartSensor) sensing the floor, it's Active and hovers the
//   box GroundOffset above the hit; out of the sensor's reach it isn't Active (it falls) and takes over once in reach;
// - it moves at BaseMoveSpeed x MoveSpeedFactor along MovingDirection, turns to FacingDirection, stays upright, and
//   stops over DecelerationTime (linearly: about half speed halfway);
// - AirController: in the air it steers to the same speed within MoveMaxForce; with no input it keeps its momentum, or
//   (MaintainLinearMomentum false) brakes;
// - ClimbController: with a Ladder sensor seeing a TrussPart, it climbs at the move speed facing the truss;
// - AtmosphereSensor: the Workspace's AirDensity, and GlobalWind less the part's velocity.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('controllers', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const nums = p => line(p).split(' ').slice(1).map(Number);
  await t.sim(5);
  await lua(`
    local function bot(name, pos)
      local b = Instance.new("Part") b.Name = name b.Size = Vector3.new(2, 2, 2) b.CFrame = CFrame.new(pos) b.Parent = workspace
      local m = Instance.new("ControllerManager") m.RootPart = b m.Parent = b
      local s = Instance.new("ControllerPartSensor") s.Name = "Floor" s.SearchDistance = 6 s.Parent = b
      m.GroundSensor = s
      local g = Instance.new("GroundController") g.GroundOffset = 3 g.DecelerationTime = 0.5 g.Parent = m
      local a = Instance.new("AirController") a.Parent = m
      return b, m, g, a, s
    end
    _G.b, _G.m, _G.g, _G.a, _G.s = bot("Bot", Vector3.new(0, 12, -20))
    _G.m.ActiveController = _G.g
    function _G.state(tag, p)
      p = p or _G.b
      local v, l, u = p.AssemblyLinearVelocity, p.CFrame.LookVector, p.CFrame.UpVector
      print(tag, p.Position.X, p.Position.Y, p.Position.Z, v.X, v.Y, v.Z, l.X, l.Z, u.Y)
    end
    print("made")
  `);
  // Out of the sensor's reach (12 up, 6 down): not Active, falling; then in reach, Active, hovering at 3.
  await t.sim(2);
  await lua(`print("far", _G.g.Active, _G.s.SensedPart) _G.state("farstate")`);
  await t.sim(118);
  await lua(`print("near", _G.g.Active, _G.s.SensedPart and _G.s.SensedPart.Name, _G.s.HitNormal, _G.s.SensedMaterial == _G.s.SensedPart.Material) _G.state("hover")`);
  check(line('far') === 'far false nil' && nums('farstate')[4] < 0, `out of the ground sensor's reach: not Active, falling (${line('far')}; vy ${nums('farstate')[4]})`);
  const hv = nums('hover');
  check(line('near') === 'near true Baseplate 0, 1, 0 true', `in reach: Active, the floor sensed (${line('near')})`);
  check(Math.abs(hv[1] - 3) < 0.15 && Math.abs(hv[4]) < 0.5, `hovers GroundOffset (3) above the floor (y ${hv[1]}, vy ${hv[4]})`);
  // Moving along +X, facing it.
  await lua(`_G.m.MovingDirection = Vector3.new(1, 0, 0) _G.m.FacingDirection = Vector3.new(1, 0, 0)`);
  await t.sim(60);
  await lua(`_G.state("moving")`);
  const mv = nums('moving');
  check(Math.abs(mv[3] - 16) < 0.6 && Math.abs(mv[5]) < 0.6, `moves at BaseMoveSpeed (16) along MovingDirection (v ${mv[3]}, ${mv[5]})`);
  check(mv[6] > 0.99 && mv[8] > 0.99 && Math.abs(mv[1] - 3) < 0.3, `turned to FacingDirection, upright, still hovering (look ${mv[6]}, ${mv[7]}; up ${mv[8]}; y ${mv[1]})`);
  // Stopping over DecelerationTime 0.5: about half speed after 0.25 s, stopped after 1 s.
  await lua(`_G.m.MovingDirection = Vector3.zero`);
  await t.sim(15);
  await lua(`_G.state("slowing")`);
  await t.sim(45);
  await lua(`_G.state("stopped")`);
  check(nums('slowing')[3] > 5.5 && nums('slowing')[3] < 10.5 && Math.abs(nums('stopped')[3]) < 0.3, `stops over DecelerationTime, linearly (${nums('slowing')[3]} after 0.25 s, ${nums('stopped')[3]} after 1 s)`);
  // Turning: FacingDirection -Z, at BaseTurnSpeed (8 rad/s): a quarter turn well within half a second.
  await lua(`_G.m.FacingDirection = Vector3.new(0, 0, -1)`);
  await t.sim(30);
  await lua(`_G.state("turned")`);
  check(nums('turned')[7] < -0.98, `turns to a new FacingDirection (look z ${nums('turned')[7]})`);
  // In the air: an AirController on a box high up.
  await lua(`
    local b, m, g, a = (function() local b = _G.b:Clone() b.Name = "Flyer" b.CFrame = CFrame.new(60, 400, -20) b.AssemblyLinearVelocity = Vector3.zero b.Parent = workspace return b, b.ControllerManager, b.ControllerManager.GroundController, b.ControllerManager.AirController end)()
    m.RootPart = b m.GroundSensor = b.Floor m.ActiveController = a m.MovingDirection = Vector3.new(0, 0, 1) m.FacingDirection = Vector3.new(0, 0, 1)
    _G.f, _G.fm, _G.fa = b, m, a
  `);
  await t.sim(30);
  await lua(`print("air", _G.fa.Active) _G.state("flying", _G.f)`);
  const fl = nums('flying');
  check(line('air') === 'air true' && Math.abs(fl[5] - 16) < 0.6 && fl[4] < -50, `AirController: Active, steers to the move speed while it falls (vz ${fl[5]}, vy ${fl[4]})`);
  await lua(`_G.fm.MovingDirection = Vector3.zero`);
  await t.sim(12);
  await lua(`_G.state("coast", _G.f) _G.fa.MaintainLinearMomentum = false`);
  await t.sim(12);
  await lua(`_G.state("brake", _G.f)`);
  check(Math.abs(nums('coast')[5] - 16) < 0.6 && Math.abs(nums('brake')[5]) < 0.6, `no input: keeps its momentum; MaintainLinearMomentum false: brakes (vz ${nums('coast')[5]}, then ${nums('brake')[5]})`);
  // Climbing a truss.
  await lua(`
    local tr = Instance.new("TrussPart") tr.Name = "Truss" tr.Size = Vector3.new(2, 40, 2) tr.CFrame = CFrame.new(-40, 20, -20) tr.Anchored = true tr.Parent = workspace
    local b = Instance.new("Part") b.Name = "Climber" b.Size = Vector3.new(2, 2, 2) b.CFrame = CFrame.lookAt(Vector3.new(-40, 4, -17.5), Vector3.new(-40, 4, -20)) b.Parent = workspace
    local m = Instance.new("ControllerManager") m.RootPart = b m.Parent = b
    local s = Instance.new("ControllerPartSensor") s.SensorMode = Enum.SensorMode.Ladder s.SearchDistance = 3 s.Parent = b
    local c = Instance.new("ClimbController") c.Parent = m
    m.ClimbSensor = s m.ActiveController = c m.MovingDirection = Vector3.new(0, 1, 0)
    _G.c, _G.cs, _G.cl = b, s, c
  `);
  await t.sim(30);
  await lua(`print("climb", _G.cl.Active, _G.cs.SensedPart and _G.cs.SensedPart.Name, _G.cs.HitNormal) _G.state("climbing", _G.c)`);
  const cl = nums('climbing');
  check(/^climb true Truss 0, 0, 1/.test(line('climb')) && Math.abs(cl[4] - 16) < 0.8 && cl[7] < -0.98, `ClimbController: the truss sensed, climbs at the move speed facing it (${line('climb')}; vy ${cl[4]}, look z ${cl[7]})`);
  // The air at a part.
  await lua(`
    workspace.GlobalWind = Vector3.new(10, 0, 0)
    local p = Instance.new("Part") p.Name = "Vane" p.Anchored = true p.CFrame = CFrame.new(0, 30, 30) p.Parent = workspace
    local a = Instance.new("AtmosphereSensor") a.Parent = p _G.atmo = a
  `);
  await t.sim(3);
  await lua(`print("atmo", _G.atmo.AirDensity == workspace.AirDensity, _G.atmo.RelativeWindVelocity)`);
  check(line('atmo') === 'atmo true 10, 0, 0', `AtmosphereSensor: the Workspace's AirDensity; GlobalWind less the part's velocity (${line('atmo')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l) || /ControllerManager|sensor /.test(l) && /warn/i.test(l)), 'no script errors or controller warnings');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
