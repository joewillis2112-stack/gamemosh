// Physics-based character controllers (classes/ControllerManager.yaml, ControllerBase, GroundController, AirController,
// ClimbController, SwimController, ControllerPartSensor, AtmosphereSensor; the classes are in datamodel.js). Run each
// physics substep from runtime/constraints.js, whose force path (push, twist: impulses split around the step, scaled by
// each body's measured response) moves the RootPart's body: its loose assembly's, or a character's stand-in.
// Each substep:
// - every ControllerPartSensor and AtmosphereSensor in the Workspace whose UpdateType is OnRead senses (OURS: always
//   current, as BuoyancySensor; Manual ones are left to their scripts);
// - every ControllerManager with a RootPart in the Workspace activates its ActiveController (a controller among its
//   children; a GroundController only while its GroundSensor senses a part, a ClimbController only while its
//   ClimbSensor does) and sets each controller's Active;
// - the active controller pushes the RootPart toward MovingDirection x BaseMoveSpeed x MoveSpeedFactor and turns it
//   toward FacingDirection at up to BaseTurnSpeed x its turn factor (radians a second), keeping it upright to
//   UpDirection.
// Documented: GroundController hovers the RootPart GroundOffset above the ground sensor's hit (pushing only when below
// it), ramps its speed by AccelerationTime and DecelerationTime (linear; 0: as fast as friction allows), and its push
// is limited by friction: the controller's Friction and the floor's, weighed by FrictionWeight (as two parts' frictions
// combine), times the weight. AirController's push is at most MoveMaxForce and its turn at most TurnMaxTorque; with no
// input (MovingDirection zero) it keeps its momentum unless MaintainLinearMomentum / MaintainAngularMomentum is false,
// when it brakes. ClimbController moves along the climbed surface (across the climb sensor's HitNormal), facing it and
// holding against gravity, at most MoveMaxForce (AccelerationTime has no effect, as documented). SwimController drives
// toward the target velocity in all three directions and pitches and rolls with its own speeds and torques.
// BalanceRigidityEnabled holds the orientation rigidly.
// OURS (Roblox doesn't publish its controllers): turning and uprighting approach their goal at a rate of RESPONSE per
// second (critically damped), within the speed and torque caps; a GroundController's turn uses BalanceMaxTorque, and a
// SwimController's yaw its pitch limits; ground moves are across UpDirection, relative to the floor's own velocity
// where it was hit; the stand force rises at up to StandSpeed within StandForce; no AccelerationLean.
import { isA, V3, CF, physicalOf, enumItem } from '../datamodel.js';

const RESPONSE = 10; // per second (OURS)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), unit = a => { const l = len(a); return l > 1e-9 ? scale(a, 1 / l) : null; };
const clampLen = (a, m) => { const l = len(a); return l > m && l > 0 ? scale(a, m / l) : a; };
const across = (v, n) => sub(v, scale(n, dot(v, n))); // v with its part along the unit n taken out
const arr = v => [v.x, v.y, v.z];
const en = v => v && v.name || v;
const axesOf = cf => ({ x: [cf.m[3], cf.m[6], cf.m[9]], y: [cf.m[4], cf.m[7], cf.m[10]], z: [cf.m[5], cf.m[8], cf.m[11]], p: [cf.x, cf.y, cf.z] });

/** The turn (a world vector: axis x angle, at most pi) that takes the frame with axes x, y, z to the one with axes gx, gy, gz. */
export function turnBetween(cur, goal) {
  // R = G C^T (columns: each frame's axes).
  const C = [cur.x, cur.y, cur.z], G = [goal.x, goal.y, goal.z];
  const R = [0, 1, 2].map(i => [0, 1, 2].map(j => G[0][i] * C[0][j] + G[1][i] * C[1][j] + G[2][i] * C[2][j]));
  // Its quaternion (Shepperd), then axis x angle.
  const tr = R[0][0] + R[1][1] + R[2][2];
  let w, x, y, z;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (R[2][1] - R[1][2]) / s; y = (R[0][2] - R[2][0]) / s; z = (R[1][0] - R[0][1]) / s; }
  else if (R[0][0] > R[1][1] && R[0][0] > R[2][2]) { const s = Math.sqrt(1 + R[0][0] - R[1][1] - R[2][2]) * 2; w = (R[2][1] - R[1][2]) / s; x = s / 4; y = (R[0][1] + R[1][0]) / s; z = (R[0][2] + R[2][0]) / s; }
  else if (R[1][1] > R[2][2]) { const s = Math.sqrt(1 + R[1][1] - R[0][0] - R[2][2]) * 2; w = (R[0][2] - R[2][0]) / s; x = (R[0][1] + R[1][0]) / s; y = s / 4; z = (R[1][2] + R[2][1]) / s; }
  else { const s = Math.sqrt(1 + R[2][2] - R[0][0] - R[1][1]) * 2; w = (R[1][0] - R[0][1]) / s; x = (R[0][2] + R[2][0]) / s; y = (R[1][2] + R[2][1]) / s; z = s / 4; }
  if (w < 0) { w = -w; x = -x; y = -y; z = -z; }
  const s = Math.hypot(x, y, z);
  return s > 1e-12 ? scale([x, y, z], 2 * Math.atan2(s, w) / s) : [0, 0, 0];
}
/** A frame looking along `look` (its -Z) with its Y as near `up` as it can be; null if look is along up. */
export function frameLooking(look, up) {
  const z = unit(scale(look, -1)); if (!z) return null;
  const x = unit(cross(up, z)); if (!x) return null;
  return { x, y: cross(z, x), z };
}
/** Two frictions combined by their weights, as two parts' are (Roblox: PhysicalProperties' FrictionWeight). */
export const combineFriction = (f1, w1, f2, w2) => (w1 + w2 > 0 ? (f1 * w1 + f2 * w2) / (w1 + w2) : (f1 + f2) / 2);

export class Controllers {
  constructor(C) { this.C = C; this.dm = C.dm; this.list = null; C.dm.watch((inst, key) => { if (key === 'Parent') this.list = null; }); }

  found() {
    if (this.list) return this.list;
    const out = { managers: [], sensors: [] }, walk = i => { for (const c of i.children) { if (c.ClassName === 'ControllerManager') out.managers.push(c); else if (c.ClassName === 'ControllerPartSensor' || c.ClassName === 'AtmosphereSensor') out.sensors.push(c); walk(c); } };
    walk(this.dm.workspace);
    return (this.list = out);
  }

  step(dt) {
    const { managers, sensors } = this.found();
    for (const s of sensors) if (!s.destroyed && en(s.props.UpdateType) !== 'Manual' && s.parent && isA(s.parent.ClassName, 'BasePart')) { try { this.sense(s); } catch (err) { console.warn('sensor', s.props.Name, err); } }
    for (const m of managers) { if (!m.destroyed) try { this.manage(m, dt); } catch (err) { console.warn('ControllerManager', m.props.Name, err); } }
  }

  // ---- sensors
  out(s, vals) {
    let changed = false;
    for (const [k, v] of Object.entries(vals)) {
      const old = s.props[k];
      const same = old === v || (old instanceof V3 && v instanceof V3 && old.x === v.x && old.y === v.y && old.z === v.z) || (old instanceof CF && old.equals(v));
      if (same) continue;
      s.props[k] = v; changed = true; this.dm.notify(s, k); this.dm.fire(s, 'Changed', [k]);
    }
    if (changed) this.dm.fire(s, 'OnSensorOutputChanged', []);
  }
  // What a sensor's ray mustn't see: its own part's assembly (a character's whole body), and the part itself.
  ownParts(part) { const a = this.dm.assemblies && this.dm.assemblies.assemblyOf(part); return a ? [...a.parts] : [part]; }
  sense(s) {
    const part = s.parent, P = s.props;
    if (s.ClassName === 'AtmosphereSensor') {
      const W = this.dm.workspace.props, A = this.C.bodyOf(part), pos = [part.props.CFrame.x, part.props.CFrame.y, part.props.CFrame.z];
      const v = A && A.dynamic ? this.C.velAt(A, pos, this.C.mass(A).com) : arr(part.props.AssemblyLinearVelocity || new V3(0, 0, 0));
      const wind = W.GlobalWind || new V3(0, 0, 0);
      return this.out(s, { AirDensity: +W.AirDensity || 0, RelativeWindVelocity: new V3(wind.x - v[0], wind.y - v[1], wind.z - v[2]) });
    }
    const mode = en(P.SensorMode), dist = Math.max(0, +P.SearchDistance || 0), cf = part.props.CFrame, filter = this.ownParts(part);
    let hit = null;
    if (dist > 0 && (mode === 'Floor' || mode === 'ClassicFloor')) {
      const r = this.dm.raycast(new V3(cf.x, cf.y, cf.z), new V3(0, -dist, 0), { filter, respectCanCollide: true });
      if (r.length) hit = r;
    } else if (dist > 0) {
      // Ladders: rays along the part's LookVector at each stud from LadderSearchHeight - LadderSearchOffset down to
      // -LadderSearchOffset about it, along its up; the nearest TrussPart.
      const X = axesOf(cf), look = scale(X.z, -1), top = Math.max(0, +P.LadderSearchHeight || 0) - Math.max(0, +P.LadderSearchOffset || 0), bottom = -Math.max(0, +P.LadderSearchOffset || 0);
      for (let h = top; h >= bottom - 1e-9; h -= 1) {
        const o = add(X.p, scale(X.y, h)), r = this.dm.raycast(new V3(...o), new V3(...scale(look, dist)), { filter, respectCanCollide: true });
        if (r.length && r[0].ClassName === 'TrussPart' && (!hit || r[4] < hit[4])) hit = r;
      }
    }
    if (!hit) return this.out(s, { SensedPart: null, SensedMaterial: enumItem('Material', 'Air') });
    const [inst, pos, normal, material] = hit;
    this.out(s, { SensedPart: inst, HitFrame: new CF([pos.x, pos.y, pos.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]), HitNormal: normal, SensedMaterial: material });
  }

  // ---- managers
  inWorkspace(i) { for (let a = i.parent; a; a = a.parent) if (a === this.dm.workspace) return true; return false; }
  sensed(sensor) { return sensor && !sensor.destroyed && isA(sensor.ClassName, 'ControllerSensor') && sensor.props.SensedPart && !sensor.props.SensedPart.destroyed ? sensor : null; }
  manage(m, dt) {
    const P = m.props, root = P.RootPart, ac = P.ActiveController;
    const inWorld = root && !root.destroyed && isA(root.ClassName, 'BasePart') && this.inWorkspace(root);
    const valid = ac && !ac.destroyed && ac.parent === m && isA(ac.ClassName, 'ControllerBase');
    let A = inWorld && valid ? this.C.bodyOf(root) : null;
    if (A && !A.dynamic) A = null;
    const ok = !!A && (ac.ClassName === 'GroundController' ? !!this.sensed(P.GroundSensor) : ac.ClassName === 'ClimbController' ? !!this.sensed(P.ClimbSensor) : true);
    for (const c of m.children) if (isA(c.ClassName, 'ControllerBase')) {
      const on = ok && c === ac;
      if (c.props.Active !== on) { c.props.Active = on; this.dm.notify(c, 'Active'); this.dm.fire(c, 'Changed', ['Active']); }
    }
    if (!ok) return;
    const M = this.C.mass(A), cf = root.props.CFrame, X = axesOf(cf);
    const ctx = {
      A, M, X, dt, m: M.m, G: +this.dm.workspace.props.Gravity || 0,
      v: [...arr(A.body.getLinearVelocity())], w: [...arr(A.body.getAngularVelocity())],
      up: arr(P.UpDirection), facing: arr(P.FacingDirection),
      move: clampLen(arr(P.MovingDirection), 1), speed: (+P.BaseMoveSpeed || 0) * (+ac.props.MoveSpeedFactor || 0), turn: +P.BaseTurnSpeed || 0,
    };
    ({ GroundController: this.ground, AirController: this.air, ClimbController: this.climb, SwimController: this.swim })[ac.ClassName].call(this, ac.props, P, ctx);
  }

  // Turn the body by the world turn e (axis x angle), only about the directions `dirs` (orthonormal): its angular
  // velocity in them goes to e x RESPONSE (at most maxSpeed) within maxTorque, or rigidly.
  align(ctx, e, dirs, maxSpeed, maxTorque, rigid) {
    const { A, M, w, dt } = ctx, only = v => dirs.reduce((s, d) => add(s, scale(d, dot(v, d))), [0, 0, 0]);
    const ep = only(e), wp = only(w);
    const want = rigid ? scale(ep, 1 / dt) : clampLen(scale(ep, RESPONSE), Math.max(0, maxSpeed));
    const gain = rigid ? 1 / dt : 4 * RESPONSE; // (4 x: critically damped with the RESPONSE approach)
    let t = only(M.inertia(scale(sub(want, wp), gain)));
    if (!rigid) t = clampLen(t, Math.max(0, maxTorque));
    this.C.twist(A, t, dt);
  }
  // Upright to `up`, turned to look along `look` (across up; none: as it looks now): the tilt by the balance limits, the
  // turn about up by the turn's.
  upright(ctx, look, B, turnSpeed, turnTorque, turnOn = true) {
    const { X, up } = ctx;
    const cur = scale(X.z, -1), l = unit(across(look || cur, up)) || unit(across(cur, up)) || unit(across(X.y, up));
    const goal = l && frameLooking(l, up);
    if (!goal) return;
    const e = turnBetween(X, goal), tilt = [unit(across(X.x, up)) || [1, 0, 0]];
    tilt.push(unit(cross(up, tilt[0])) || [0, 0, 1]);
    this.align(ctx, e, tilt, B.BalanceSpeed, B.BalanceMaxTorque, !!B.BalanceRigidityEnabled);
    if (turnOn) this.align(ctx, e, [up], turnSpeed, turnTorque, !!B.BalanceRigidityEnabled);
  }

  ground(B, P, ctx) {
    const { A, M, m, G, up, dt } = ctx, S = P.GroundSensor.props, floor = S.SensedPart, hit = arr(S.HitFrame);
    // Standing: below GroundOffset over the hit, rise toward it at up to StandSpeed, within StandForce (with gravity's
    // pull held); above it, nothing.
    const h = dot(sub(ctx.X.p, hit), up), off = +B.GroundOffset || 0;
    const fv = this.floorVelocity(floor, hit), vrel = sub(ctx.v, fv), vup = dot(vrel, up);
    if (h < off) {
      const want = Math.min(Math.max(0, +B.StandSpeed || 0), (off - h) * RESPONSE);
      const f = Math.min(Math.max(0, +B.StandForce || 0), Math.max(0, m * G * Math.max(0, up[1]) + m * 4 * RESPONSE * (want - vup)));
      this.C.push(A, scale(up, f), M.com, dt);
    }
    // Moving: across up, relative to the floor, ramped, within friction x the weight.
    const target = scale(across(ctx.move, up), ctx.speed), vh = across(vrel, up), going = len(target) > 1e-6;
    const ramp = going ? +B.AccelerationTime || 0 : +B.DecelerationTime || 0, amax = ramp > 0 ? ctx.speed / ramp : Infinity;
    const dv = clampLen(sub(target, vh), amax * dt);
    const [, , , ff, fw] = physicalOf(floor), mu = combineFriction(+B.Friction || 0, Math.max(0, +B.FrictionWeight || 0), ff, fw ?? 1);
    this.C.push(A, clampLen(scale(dv, m / dt), Math.max(0, mu) * m * G), M.com, dt);
    this.upright(ctx, ctx.facing, B, ctx.turn * (+B.TurnSpeedFactor || 0), B.BalanceMaxTorque);
  }
  // The floor's velocity where it was hit (its assembly's, as physics or a script set it).
  floorVelocity(floor, at) {
    const v = floor.props.AssemblyLinearVelocity, w = floor.props.AssemblyAngularVelocity;
    if (!v) return [0, 0, 0];
    const c = floor.props.CFrame ? [floor.props.CFrame.x, floor.props.CFrame.y, floor.props.CFrame.z] : at;
    return add(arr(v), w ? cross(arr(w), sub(at, c)) : [0, 0, 0]);
  }

  air(B, P, ctx) {
    const { A, M, m, up, dt } = ctx, going = len(ctx.move) > 1e-6;
    if (going || !B.MaintainLinearMomentum) {
      const target = going ? scale(across(ctx.move, up), ctx.speed) : [0, 0, 0], vh = across(ctx.v, up);
      this.C.push(A, clampLen(scale(sub(target, vh), m / dt), Math.max(0, +B.MoveMaxForce || 0)), M.com, dt);
    }
    if (going) this.upright(ctx, ctx.facing, B, ctx.turn * (+B.TurnSpeedFactor || 0), B.TurnMaxTorque);
    else {
      this.upright(ctx, null, B, 0, 0, false);
      if (!B.MaintainAngularMomentum) this.align(ctx, [0, 0, 0], [up], Infinity, B.TurnMaxTorque, false); // (brakes the spin)
    }
  }

  climb(B, P, ctx) {
    const { A, M, m, G, up, dt } = ctx, S = P.ClimbSensor.props, n = unit(arr(S.HitNormal)) || scale(ctx.X.z, 1);
    const wall = S.SensedPart, vrel = sub(ctx.v, this.floorVelocity(wall, arr(S.HitFrame)));
    const target = scale(across(ctx.move, n), ctx.speed);
    const f = add(scale(sub(target, vrel), m / dt), [0, m * G, 0]); // (the motor holds it against gravity)
    this.C.push(A, clampLen(f, Math.max(0, +B.MoveMaxForce || 0)), M.com, dt);
    // Facing the surface, upright.
    const goal = frameLooking(unit(across(scale(n, -1), up)) || scale(n, -1), up);
    if (goal) this.align(ctx, turnBetween(ctx.X, goal), [[1, 0, 0], [0, 1, 0], [0, 0, 1]], B.BalanceSpeed, B.BalanceMaxTorque, !!B.BalanceRigidityEnabled);
  }

  swim(B, P, ctx) {
    const { A, M, m, G, up, dt, X } = ctx;
    const target = scale(ctx.move, ctx.speed), ramp = +B.AccelerationTime || 0, amax = ramp > 0 ? ctx.speed / ramp : Infinity;
    const dv = clampLen(sub(target, ctx.v), amax * dt);
    this.C.push(A, add(scale(dv, m / dt), [0, m * G, 0]), M.com, dt); // (the swim holds against gravity: buoyancy, if any, is corrected the next step)
    const look = unit(ctx.facing) || scale(X.z, -1), goal = frameLooking(look, up) || frameLooking(look, X.y);
    if (!goal) return;
    const e = turnBetween(X, goal), rigid = !!B.BalanceRigidityEnabled, t = ctx.turn;
    this.align(ctx, e, [X.x], t * (+B.PitchSpeedFactor || 0), B.PitchMaxTorque, rigid); // pitch: about its X
    this.align(ctx, e, [X.z], t * (+B.RollSpeedFactor || 0), B.RollMaxTorque, rigid); // roll: about its Z
    this.align(ctx, e, [X.y], t * (+B.PitchSpeedFactor || 0), B.PitchMaxTorque, rigid); // yaw (OURS: by the pitch's limits)
  }
}
