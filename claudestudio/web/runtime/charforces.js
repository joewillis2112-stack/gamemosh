// A character as one assembly to the physics around it. In Roblox a character is its parts, welded and jointed into
// one assembly that the Humanoid moves; here the controller (runtime/character.js) moves one capsule and the parts
// follow it (runtime/charbody.js). This is the capsule's stand-in, so that what moves an assembly moves a character:
// - its parts report the assembly's velocity (AssemblyLinearVelocity, AssemblyAngularVelocity), as physics writes them;
// - a script setting AssemblyLinearVelocity on one of them sets the character's (a launch pad, a dash);
// - impulses on its parts (BasePart:ApplyImpulse and the rest, an Explosion's BlastPressure) change its velocity;
// - the movers on its parts (VectorForce, LinearVelocity, AlignPosition, AlignOrientation, LineForce, the legacy
//   BodyVelocity, BodyPosition, BodyGyro and the rest: runtime/constraints.js) act on it through `proxy()`, a body
//   with the calls they make on a Havok one.
// - links (runtime/constraints.js characterLink): a PlaneConstraint whose Attachment1 is on one of its parts holds that
//   attachment on the plane through Attachment0, perpendicular to its Axis (physics/2d-physics.md); a rope, rod or
//   spring's limits keep its attachment within a distance range of the other's. The controller moves only as they let
//   it and is put back within them after its step.
// The controller takes what was pushed at its next step. OURS: about the vertical only for turning (the Humanoid keeps
// it upright), the centre of mass at the root part, and the inertia of a 2 x 5 x 1 box of its mass. Not yet: the
// other joints (HingeConstraint, RopeConstraint and the rest are Havok joints, which need a body of their own); a plane
// whose Attachment0 is the character's.
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { V3, isA, partMass } from '../datamodel.js';

/** The character assembly a part is in (it, or a model above it, a character's), or null. */
export function characterOf(part) {
  for (let p = part; p; p = p.parent) if (p.charAsm && !p.charAsm.gone) return p.charAsm;
  return null;
}

export class CharacterAssembly {
  constructor(dm, scene, char, model, root) {
    Object.assign(this, { dm, scene, char, model, root });
    this.dv = new Vector3(0, 0, 0); this.dyaw = 0; this.set = null;
    this.yaw = char.yaw; this.w = 0;
    model.charAsm = this;
    char.external = () => this.take();
    this.links = new Map(); // constraint -> { plane: [a0, a1] } or { within: [mine, other, min, max] }, since the last step
    char.links = () => this.takeLinks();
    // Gravity as a Havok body feels it, a substep at a time (the controller takes a frame's at once): in the air, each
    // physics substep lowers the velocity the movers see by g dt, so one that holds a speed (LinearVelocity) holds it as
    // it would a part's, rather than sagging by a frame's worth.
    this.g = 0;
    this.obs = scene.onAfterPhysicsObservable.add(() => {
      if (!this.dynamic() || char.grounded) return;
      const eng = scene.getPhysicsEngine(), dt = eng && eng.getSubTimeStep ? eng.getSubTimeStep() / 1000 || 1 / 60 : 1 / 60;
      this.g += (+dm.workspace.props.Gravity || 0) * dt;
    });
    const me = this;
    // The calls runtime/constraints.js makes on a body, answered from the character (velocities include what was pushed
    // since the last step; setting one is a push by the difference, so a test impulse and its undo cancel).
    this.body = {
      _isDisposed: false,
      getLinearVelocity: () => me.velocity(),
      setLinearVelocity: v => { const c = me.velocity(); me.dv.addInPlace(new Vector3(v.x - c.x, v.y - c.y, v.z - c.z)); },
      getAngularVelocity: () => new Vector3(0, me.w + me.dyaw, 0),
      setAngularVelocity: w => { me.dyaw += w.y - (me.w + me.dyaw); },
      applyImpulse: (J, at) => me.impulse(J, at),
      applyAngularImpulse: J => { me.dyaw += J.y / me.inertiaY(); },
      getMassProperties: () => { const m = me.mass(); return { mass: m, centerOfMass: Vector3.Zero(), inertia: new Vector3(26 / 12, 5 / 12, 29 / 12), inertiaOrientation: Quaternion.Identity() }; },
    };
  }

  // Its parts: the root's assembly (the body's parts, a held tool, worn accessories).
  parts() {
    const a = this.dm.assemblies && this.dm.assemblies.assemblyOf(this.root);
    return a ? a.parts : [this.root];
  }
  // Roblox's AssemblyMass: its parts' masses, Massless ones aside.
  mass() {
    let m = 0;
    for (const p of this.parts()) if (isA(p.ClassName, 'BasePart') && !p.props.Massless) m += partMass(p);
    return m || 1;
  }
  inertiaY() { return this.mass() * 5 / 12; }
  velocity() { const v = this.char.velocity, s = this.set, g = this.g; return s ? new Vector3(s.x + this.dv.x, s.y + this.dv.y - g, s.z + this.dv.z) : new Vector3(v.x + this.dv.x, this.char.vy + this.dv.y - g, v.z + this.dv.z); }
  // Not moved by forces while dead, seated (its seat carries it) or with an anchored root part.
  dynamic() { return !this.char.dead && !this.char.seat && !this.root.props.Anchored && !this.gone; }

  // An impulse J (at a point, or its centre): its velocity changes by J / mass; off centre it also turns it.
  impulse(J, at) {
    if (!this.dynamic()) return;
    const m = this.mass();
    this.dv.addInPlace(new Vector3(J.x / m, J.y / m, J.z / m));
    if (at) { const c = this.root.props.CFrame, rx = at.x - c.x, rz = at.z - c.z; this.dyaw += (rz * J.x - rx * J.z) / this.inertiaY(); } // ((r x J).y)
  }
  angularImpulse(J) { if (this.dynamic()) this.dyaw += J.y / this.inertiaY(); }
  // A script set AssemblyLinearVelocity (or AssemblyAngularVelocity) on one of its parts.
  setVelocity(v) { if (this.dynamic()) { this.set = new Vector3(v.x, v.y, v.z); this.dv.setAll(0); } }
  setAngular(w) { if (this.dynamic()) this.dyaw = w.y - this.w; }

  // For the controller's step: what was pushed since the last one, then cleared.
  take() {
    this.g = 0;
    if (!this.set && !this.dyaw && this.dv.lengthSquared() === 0) return null;
    const out = { set: this.set, dv: this.dv.clone(), dyaw: this.dyaw };
    this.set = null; this.dv.setAll(0); this.dyaw = 0;
    return this.dynamic() ? out : null;
  }

  // A link (runtime/constraints.js, each physics substep). takeLinks, for the controller's step, in world space as
  // Babylon vectors: a plane's { n, d } (its normal, and how far off it the held attachment is now); a range's
  // { anchor, at, min, max } (the other attachment, the character's).
  link(c, l) { this.links.set(c, l); }
  takeLinks() {
    if (!this.links.size) return null;
    const out = [], world = a => { const w = this.dm.attachmentWorld(a).WorldCFrame; return w; };
    for (const l of this.links.values()) {
      const atts = l.plane || l.within.slice(0, 2);
      if (atts.some(a => !a || a.destroyed)) continue;
      if (l.plane) {
        const P = world(l.plane[0]), Q = world(l.plane[1]), m = P.m;
        const n = new Vector3(m[3], m[6], m[9]); // (its Axis: the attachment's X)
        if (n.lengthSquared() < 1e-9) continue;
        n.normalize();
        out.push({ n, d: (Q.x - P.x) * n.x + (Q.y - P.y) * n.y + (Q.z - P.z) * n.z });
      } else {
        const [mine, other, min, max] = l.within, M = world(mine), O = world(other);
        out.push({ at: new Vector3(M.x, M.y, M.z), anchor: new Vector3(O.x, O.y, O.z), min, max });
      }
    }
    this.links.clear();
    return out.length ? out : null;
  }

  // For runtime/constraints.js: the body a mover on one of its parts acts on ({ body, cf, dynamic, node }).
  proxy() {
    const cf = this.root.props.CFrame;
    if (!this.node) this.node = new TransformNode('character/assembly', this.scene);
    const [x, y, z, w] = cf.toQuat();
    this.node.position.set(cf.x, cf.y, cf.z);
    this.node.rotationQuaternion = new Quaternion(x, y, z, w);
    return { body: this.body, cf, dynamic: this.dynamic(), node: this.node };
  }

  // After the controller's step: every part of the assembly reports its velocity (physics-written: no Changed). Seated,
  // it is the vehicle's assembly: its own parts report the seat's (the vehicle's parts are physics' to write).
  sync(dt) {
    const c = this.char;
    let d = c.yaw - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.w = dt > 0 ? d / dt : 0; this.yaw = c.yaw;
    const hum = this.model.children.find(k => k.ClassName === 'Humanoid'), seat = c.seat && hum ? hum.props.SeatPart : null;
    if (seat && !seat.destroyed) {
      const V = seat.props.AssemblyLinearVelocity, W = seat.props.AssemblyAngularVelocity;
      const walk = i => { for (const k of i.children) { if (isA(k.ClassName, 'BasePart')) { k.props.AssemblyLinearVelocity = V; k.props.AssemblyAngularVelocity = W; } walk(k); } };
      return walk(this.model);
    }
    const v = new V3(c.velocity.x, c.vy, c.velocity.z), w = new V3(0, this.w, 0);
    for (const p of this.parts()) if (p.props && 'AssemblyLinearVelocity' in p.props) { p.props.AssemblyLinearVelocity = v; p.props.AssemblyAngularVelocity = w; }
  }

  dispose() {
    this.gone = true;
    if (this.model.charAsm === this) this.model.charAsm = null;
    if (this.char.external) this.char.external = null;
    if (this.char.links) this.char.links = null;
    if (this.node) { this.node.dispose(); this.node = null; }
    if (this.obs) { this.scene.onAfterPhysicsObservable.remove(this.obs); this.obs = null; }
  }
}
