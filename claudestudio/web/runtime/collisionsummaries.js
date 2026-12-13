// BasePart:BindToCollisionSummaries (classes/BasePart.yaml): once a frame, after the simulation has stepped, each
// subscribed part's callback gets an array of summaries of the contacts it had that frame: { Time, Part0 (the part),
// Part1 (the other, perhaps Terrain), Point, Normal, RelativeVelocity (Part1's velocity at the point relative to
// Part0's), Area }. The callback lives in Luau (luau/lib_callbacks.h connects it to the part's __CollisionSummaries
// event); a part is subscribed while that event has a connection (Disconnect, or destroying the part, ends it).
// From Havok's contact events (started and continued) between the parts' bodies, recorded only for subscribed parts'
// bodies, as the docs say ("the cost of it scales with the number of subscribed parts"). Parts with CanCollide false
// and sleeping pairs make no contacts there, as in Roblox.
// OURS:
// - One summary per body pair per frame (Havok reports a contact point per pair; the physics steps once a frame), so
//   Time is the frame's simulation time and Area is 0 ("0 for a patch of fewer than three points").
// - RelativeVelocity from the parts' velocities going into the step (before() keeps them), not after it: the contact's
//   response has already turned a falling part back up by then.
// - Normal points out of Part0 toward Part1 (UNSURE: the docs say only "oriented relative to the subscribed part"; each
//   side of a pair gets its own, flipped).
// - In a welded assembly (one Havok body), Part0 and Part1 are the parts nearest the contact point.
import { isA, V3, LuaTable, methodOf } from '../datamodel.js';

const EV = '__CollisionSummaries';

export class CollisionSummaries {
  constructor(dm, world, touches) {
    this.dm = dm; this.world = world; this.touches = touches;
    this.bodies = new Set(); // bodies whose contacts are recorded
    this.events = [];
    const plugin = world && world.scene.getPhysicsEngine() && world.scene.getPhysicsEngine().getPhysicsPlugin();
    if (plugin && plugin.onCollisionObservable) plugin.onCollisionObservable.add(ev => {
      if (ev.type !== 'COLLISION_STARTED' && ev.type !== 'COLLISION_CONTINUED') return;
      if (!this.bodies.size || !(this.bodies.has(ev.collider) || this.bodies.has(ev.collidedAgainst)) || !ev.point || !ev.normal) return;
      // (Havok reuses its vectors: copied now)
      this.events.push({ a: ev.collider, b: ev.collidedAgainst, p: [ev.point.x, ev.point.y, ev.point.z], n: [ev.normal.x, ev.normal.y, ev.normal.z] });
    });
  }
  // Parts with a __CollisionSummaries connection, in the Workspace.
  subscribed() {
    const out = [];
    for (const [inst, evs] of this.dm.connsOf) {
      if (inst.destroyed || !inst.props || !isA(inst.ClassName, 'BasePart') || !(evs.get(EV)?.size)) continue;
      if (this.touches.inWorld(inst)) out.push(inst);
    }
    return out;
  }
  // Before the physics step: the moving parts' velocities (only while something is subscribed).
  before() {
    this.snap = null;
    if (!this.dm.anyHear(EV) || !this.world) return;
    const snap = this.snap = new Map();
    for (const inst of this.world.parts.keys()) { const P = inst.props; if (P && !P.Anchored && P.AssemblyLinearVelocity) snap.set(inst, [P.AssemblyLinearVelocity, P.AssemblyAngularVelocity]); }
  }
  velocityAt(part, pt) {
    if (!part || part.ClassName === 'Terrain' || !part.props.AssemblyLinearVelocity) return [0, 0, 0];
    const s = this.snap && this.snap.get(part);
    if (!s) { const v = methodOf(part.ClassName, 'GetVelocityAtPosition')(part, new V3(pt[0], pt[1], pt[2]))[0]; return part.props.Anchored ? [0, 0, 0] : [v.x, v.y, v.z]; }
    this.dm.readout(part, 'AssemblyCenterOfMass');
    const [v, w] = s, c = part.props.AssemblyCenterOfMass, r = [pt[0] - c.x, pt[1] - c.y, pt[2] - c.z];
    return [v.x + w.y * r[2] - w.z * r[1], v.y + w.z * r[0] - w.x * r[2], v.z + w.x * r[1] - w.y * r[0]];
  }
  update(t) {
    const subs = this.subscribed(), events = this.events;
    this.events = [];
    for (const b of this.bodies) if (b._isDisposed) this.bodies.delete(b);
    if (!subs.length) { this.bodies.clear(); return; }
    const T = this.touches, terrain = this.dm.workspace.children.find(c => c.ClassName === 'Terrain');
    // Record contacts for the subscribed parts' bodies (from the next step on, for a newly subscribed one).
    const want = new Set();
    for (const p of subs) { const b = T.bodyOf(p); if (b) want.add(b); }
    for (const b of want) if (!this.bodies.has(b)) { b.setCollisionCallbackEnabled(true); this.bodies.add(b); }
    for (const b of [...this.bodies]) if (!want.has(b)) this.bodies.delete(b); // (callbacks stay on: PartTouches may use them too)
    T.bodyParts = null;
    const partOf = (body, pt) => body.csTerrain ? terrain || null : T.nearest(T.partsOfBody(body), pt);
    const isSub = new Set(subs), out = new Map(), seen = new Set();
    for (const e of events) {
      for (const [x, y, sign] of [[e.a, e.b, 1], [e.b, e.a, -1]]) {
        if (!this.bodies.has(x)) continue;
        const P0 = partOf(x, e.p), P1 = partOf(y, e.p);
        if (!P0 || !P1 || !isSub.has(P0) || P0.props.CanCollide === false || P1.props.CanCollide === false) continue;
        const key = T.id(x) + '|' + T.id(y) + '|' + (sign > 0 ? 'a' : 'b');
        if (seen.has(key)) continue; // (one a frame for each pair: Havok can report a pair more than once in a step)
        seen.add(key);
        // Havok's normal is collider A's; it points from A into B (UNSURE which way Havok means it: checked by
        // test/scenarios/collisionsummaries.mjs, a block resting on the floor gets (0, -1, 0)).
        const n = [e.n[0] * sign, e.n[1] * sign, e.n[2] * sign], v0 = this.velocityAt(P0, e.p), v1 = this.velocityAt(P1, e.p);
        let list = out.get(P0); if (!list) out.set(P0, list = []);
        list.push({ Time: t, Part0: P0, Part1: P1, Point: new V3(...e.p), Normal: new V3(...n), RelativeVelocity: new V3(v1[0] - v0[0], v1[1] - v0[1], v1[2] - v0[2]), Area: 0 });
      }
    }
    for (const [p, list] of out) this.dm.fire(p, EV, [list.map(s => new LuaTable(Object.entries(s)))]);
  }
}
