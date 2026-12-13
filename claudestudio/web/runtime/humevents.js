// A driven character's Humanoid events and touches, written once for the player's character
// (runtime/players.js) and NPCs (runtime/npcs.js):
// - after each step: the state (robloxState: GetState, StateChanged(old, new)); MoveDirection, FloorMaterial; Jumping(true) on takeoff, Climbing(speed), FreeFalling(true/false)
//   entering and leaving a fall, Running(speed over the floor) whenever it changes (including to 0);
// - Touched / TouchEnded: the body as a capsule from the soles to the top of the head, radius the collision
//   capsule's plus a 0.15-stud skin, tested exactly against each part's shape (box, ball, cylinder, wedge; a MeshPart
//   or union by its collision triangles: World.capsuleMeets);
//   on the part, the root part and the Humanoid, as Roblox fires them. Terrain too: the same capsule against solid
//   terrain as drawn (voxels.capsuleHits; OURS: water doesn't touch).
// - Characters touching characters (their parts aren't the World's): two bodies whose capsules meet touch
//   root part to root part, so `hit.Parent:FindFirstChildOfClass("Humanoid")` finds the other (OURS: Roblox
//   fires it per limb).
import { V3, EnumItem, ENUMS } from '../datamodel.js';

const SKIN = 0.15;

export class HumanoidEvents {
  constructor(dm, world) { Object.assign(this, { dm, world }); this.touching = new Set(); this.lastState = undefined; this.lastSpeed = undefined; }

  // Roblox's state for the body as it is now (Enum.HumanoidStateType): Dead; PlatformStanding while PlatformStand;
  // Climbing; Swimming; in the air Jumping (the jump's first 0.31 s, Animate's jump) then Freefall; touching down,
  // Landed for one step; on the floor, Running (standing still too, as Roblox's Running with speed 0).
  robloxState(c, hum) {
    if (c.dead) return 'Dead';
    if (c.seat) return 'Seated';
    if (hum.props.PlatformStand) return 'PlatformStanding';
    if (c.climbing) return 'Climbing';
    if (c.swimming) return 'Swimming';
    if (!c.grounded) return c.state === 'jump' ? 'Jumping' : 'Freefall';
    const was = hum.humState;
    return was === 'Freefall' || was === 'Jumping' ? 'Landed' : 'Running';
  }

  /** After the character `c` stepped: the Humanoid's movement properties and events. */
  step(c, hum) {
    // EvaluateStateMachine false: no state machine and no floor sensing. The state changes only when a script calls
    // ChangeState (its events still fire); MoveDirection still follows Move (classes/Humanoid.yaml).
    const manual = hum.props.EvaluateStateMachine === false && !c.dead;
    const old = hum.humState || 'None', st = manual ? old : this.robloxState(c, hum);
    if (st !== old) { hum.humState = st; this.dm.fire(hum, 'StateChanged', [new EnumItem('HumanoidStateType', old, ENUMS.HumanoidStateType[old]), new EnumItem('HumanoidStateType', st, ENUMS.HumanoidStateType[st])]); }
    if ((old === 'PlatformStanding') !== (st === 'PlatformStanding')) this.dm.fire(hum, 'PlatformStanding', [st === 'PlatformStanding']);
    const md = c.moveDir, H = hum.props;
    H.MoveDirection = new V3(md.x, 0, md.z);
    if (manual) return;
    H.FloorMaterial = c.swimming ? 'Water' : c.grounded && c.floorPart ? c.floorPart.props.Material : 'Air';
    if (c.state !== this.lastState) {
      if (c.state === 'jump' && this.lastState !== 'jump') this.dm.fire(hum, 'Jumping', [true]);
      if (c.state === 'fall') this.dm.fire(hum, 'FreeFalling', [true]);
      if (this.lastState === 'fall') this.dm.fire(hum, 'FreeFalling', [false]);
      this.lastState = c.state;
    }
    const speed = c.grounded ? Math.hypot(c.velocity.x - c.floorVel.x, c.velocity.z - c.floorVel.z) : 0; // over the floor (ours: Roblox doesn't say)
    if (c.grounded && Math.abs(speed - (this.lastSpeed ?? -1)) > 0.1) { this.lastSpeed = speed; this.dm.fire(hum, 'Running', [speed]); }
    // Climbing(speed) whenever the climbing speed changes (Roblox: "will not always fire with a speed of 0" when it
    // stops; ours does once).
    if (c.climbing) { const cs = Math.abs(c.vy); if (Math.abs(cs - (this.lastClimb ?? -1)) > 0.1) { this.lastClimb = cs; this.dm.fire(hum, 'Climbing', [cs]); } }
    else if (this.lastClimb !== undefined) { if (this.lastClimb > 0) this.dm.fire(hum, 'Climbing', [0]); this.lastClimb = undefined; }
    // Swimming(speed) the same way (its speed through the water, horizontal and vertical).
    if (c.swimming) { const ss = Math.hypot(c.velocity.x, c.vy, c.velocity.z); if (Math.abs(ss - (this.lastSwim ?? -1)) > 0.1) { this.lastSwim = ss; this.dm.fire(hum, 'Swimming', [ss]); } }
    else if (this.lastSwim !== undefined) { if (this.lastSwim > 0) this.dm.fire(hum, 'Swimming', [0]); this.lastSwim = undefined; }
  }

  // The body's touching capsule: [ax, ay, az, by, R] (vertical, from the soles up).
  static capsule(c) { const f = c.holder.position, R = c.p.Radius + SKIN; return [f.x, f.y + R - SKIN, f.z, f.y + c.p.Height - R + SKIN, R]; }

  /** What the body touches now: World parts, and other characters' roots (others: [{ root, char }]). */
  touches(c, hum, root, others = []) {
    const [ax, ay, az, by, R] = HumanoidEvents.capsule(c), now = new Set();
    const own = root && root.parent, mine = p => { for (let a = p.parent; a; a = a.parent) if (a === own) return true; return false; }; // (its held tool, its accessories)
    for (const [inst, e] of this.world.parts) {
      if (inst.isCharacter || inst.props.CanTouch === false || mine(inst)) continue;
      if (this.world.capsuleMeets(inst, e, [ax, ay, az], [ax, by, az], R)) now.add(inst);
    }
    const T = this.world.terrain && this.world.terrain.terrain();
    if (T && T.voxels && T.props.CanTouch !== false && T.voxels.capsuleHits([ax, ay, az], [ax, by, az], R)) now.add(T);
    for (const o of others) {
      if (!o.char || o.root === root || o.root.destroyed) continue;
      const [bx, oy0, bz, oy1, oR] = HumanoidEvents.capsule(o.char);
      if (Math.hypot(ax - bx, az - bz) < R + oR && ay <= oy1 + oR && oy0 <= by + R) now.add(o.root);
    }
    for (const part of now) if (!this.touching.has(part)) {
      this.dm.fire(part, 'Touched', [root]);
      this.dm.fire(root, 'Touched', [part]);
      this.dm.fire(hum, 'Touched', [part, root]);
    }
    for (const part of this.touching) if (!now.has(part) && !part.destroyed) {
      this.dm.fire(part, 'TouchEnded', [root]);
      this.dm.fire(root, 'TouchEnded', [part]);
    }
    this.touching = now;
  }

  /** The body leaves (respawn, removal, death): what it touched gets TouchEnded. */
  endTouches(root) {
    for (const part of this.touching) if (!part.destroyed) {
      this.dm.fire(part, 'TouchEnded', [root]);
      if (root && !root.destroyed) this.dm.fire(root, 'TouchEnded', [part]);
    }
    this.touching = new Set();
  }
}
