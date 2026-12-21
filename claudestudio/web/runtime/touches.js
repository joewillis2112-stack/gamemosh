// Touched and TouchEnded between parts (classes/BasePart.yaml Touched: "fires when a part comes in contact with another
// part ... only as a result of physical movement ... at least one of the parts involved must not be Anchored"; CanTouch:
// "other touching parts must also have CanTouch set to true"). A character's body against the world is
// runtime/humevents.js's (its HumanoidRootPart's, from its capsule); this is the rest: a thrown part hitting a wall, a
// block landing on a pad, a held tool's part meeting another character's body (a sword's hit) or any part.
// Each frame after physics, every part a script listens on (a Touched or TouchEnded connection) finds what overlaps it,
// grown by a contact skin (OURS: 0.05 studs), and what Havok says its body is in contact with: from a contact's start
// (a fast part that struck and bounced away between frames counts that frame; a welded body's part nearest the contact
// point) to its end (a part resting on another stays touching); a pair begins touching once and ends when neither says
// so (or one leaves the Workspace).
// Pairs left out: both anchored (unless one is a held tool's), parts of one assembly, a character's body against its own
// tool, and a character's body against anything but another character's tool (humevents' pair). With
// Workspace.TouchesUseCollisionGroups, groups that don't collide don't touch.
// Terrain (a BasePart) touches the same way: a part against solid terrain as drawn (voxels.partHits, grown by the skin;
// a terrain chunk's Havok contacts count as Terrain's), Touched(Terrain) on the part and Touched(part) on Terrain when a
// script listens there; a character's body against it is humevents'. OURS: water doesn't touch.
import { isA, boxCFrame, shapeName } from '../datamodel.js';
import { overlapAny } from '../overlap.js';
import { characterOf } from './charforces.js';
const hasInterest = p => p.children.some(c => c.ClassName === 'TouchTransmitter'); // (DataModel.connect makes it)

const SKIN = 0.05;
const shapeOf = shapeName;
// A part's world box (lo, hi), grown by the skin.
function box(p) {
  const m = boxCFrame(p).m, S = p.props.Size, lo = [0, 0, 0], hi = [0, 0, 0]; // (where its mesh sits: MeshOffset)
  for (let r = 0; r < 3; r++) { const e = (Math.abs(m[3 + r * 3]) * S.x + Math.abs(m[4 + r * 3]) * S.y + Math.abs(m[5 + r * 3]) * S.z) / 2 + SKIN; lo[r] = m[r] - e; hi[r] = m[r] + e; }
  return { lo, hi };
}
const meets = (a, b) => a.lo[0] <= b.hi[0] && b.lo[0] <= a.hi[0] && a.lo[1] <= b.hi[1] && b.lo[1] <= a.hi[1] && a.lo[2] <= b.hi[2] && b.lo[2] <= a.hi[2];

export class PartTouches {
  constructor(dm, world) {
    this.dm = dm; this.world = world; this.touching = new Map(); // listening part -> Set of parts it touches
    this.watched = new Set(); this.hits = []; this.ends = []; this.contacts = new Map(); this.ids = new WeakMap(); this.nextId = 1;
    const plugin = world && world.scene.getPhysicsEngine() && world.scene.getPhysicsEngine().getPhysicsPlugin();
    const ours = ev => this.watched.has(ev.collider) || this.watched.has(ev.collidedAgainst);
    if (plugin && plugin.onCollisionObservable) plugin.onCollisionObservable.add(ev => {
      if (ev.type === 'COLLISION_STARTED' && ours(ev)) this.hits.push({ a: ev.collider, b: ev.collidedAgainst, p: ev.point ? [ev.point.x, ev.point.y, ev.point.z] : null });
    });
    if (plugin && plugin.onCollisionEndedObservable) plugin.onCollisionEndedObservable.add(ev => { if (ours(ev)) this.ends.push([ev.collider, ev.collidedAgainst]); });
  }
  id(b) { let i = this.ids.get(b); if (!i) this.ids.set(b, i = this.nextId++); return i; }
  pairKey(a, b) { const x = this.id(a), y = this.id(b); return x < y ? x + '|' + y : y + '|' + x; }
  // The Havok body a part is simulated with (its welded assembly's, or its own), or null.
  bodyOf(p) {
    const W = this.world, e = W && W.parts.get(p);
    if (!e) return null;
    const c = e.asm && W.compounds.get(e.asm.root);
    return c ? c.body : e.agg ? e.agg.body : null;
  }
  // Which parts a body moves (built once per frame that needs it).
  partsOfBody(body) {
    if (!this.bodyParts) {
      const m = this.bodyParts = new Map(), W = this.world;
      for (const [root, c] of W.compounds) { const a = this.dm.assemblies && this.dm.assemblies.assemblyOf(root); m.set(c.body, a ? a.parts : [root]); }
      for (const [inst, e] of W.parts) if (e.agg && !m.has(e.agg.body)) m.set(e.agg.body, [inst]);
    }
    return this.bodyParts.get(body) || [];
  }
  // Of some parts, the one nearest a point (on or in its box).
  nearest(parts, pt) {
    let best = null, bd = Infinity;
    for (const p of parts) {
      if (!p.props || !p.props.CFrame || !p.props.Size) continue;
      const m = boxCFrame(p).m, S = p.props.Size, d = [pt[0] - m[0], pt[1] - m[1], pt[2] - m[2]], h = [S.x / 2, S.y / 2, S.z / 2];
      let q = 0; for (let k = 0; k < 3; k++) { const x = Math.abs(d[0] * m[3 + k] + d[1] * m[6 + k] + d[2] * m[9 + k]) - h[k]; if (x > 0) q += x * x; }
      if (q < bd) { bd = q; best = p; }
    }
    return best;
  }

  // Parts with a Touched or TouchEnded connection, in the Workspace.
  listeners() {
    const out = [];
    for (const [inst, evs] of this.dm.connsOf) {
      if (inst.destroyed || !inst.props || !isA(inst.ClassName, 'BasePart') || inst.ClassName === 'Terrain' || inst.props.CanTouch === false) continue;
      if ((evs.get('Touched')?.size || 0) + (evs.get('TouchEnded')?.size || 0) === 0) continue;
      if (!hasInterest(inst)) continue; // its TouchInterest removed: no touches (classes/TouchTransmitter.yaml)
      if (this.inWorld(inst)) out.push(inst);
    }
    // Parts the engine itself reacts to touching (DataModel.engineTouch: a SpawnLocation that changes teams, a FlagStand,
    // a Flag's Handle), touched whether or not a script listens (runtime/players.js acts on them).
    for (const inst of this.dm.engineTouch) {
      if (inst.destroyed) { this.dm.engineTouch.delete(inst); continue; }
      const part = isA(inst.ClassName, 'Flag') ? inst.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart')) : inst;
      if (!part || part.props.CanTouch === false || (inst.ClassName === 'SpawnLocation' && !inst.props.AllowTeamChangeOnTouch) || !this.inWorld(part) || out.includes(part)) continue;
      out.push(part);
    }
    return out;
  }
  inWorld(p) { for (let a = p.parent; a; a = a.parent) if (a === this.dm.workspace) return true; return false; }

  // What a part is to touching: a character's body part, a character's held tool part, or neither (and its character).
  role(p) {
    const ch = characterOf(p);
    if (!ch) return { ch: null, tool: false };
    for (let a = p.parent; a && a !== ch.model; a = a.parent) if (isA(a.ClassName, 'Tool')) return { ch, tool: true };
    return { ch, tool: false };
  }

  // The Workspace's Terrain, when it can be touched; does a script listen on it?
  terrain() { const T = this.dm.workspace.children.find(c => c.ClassName === 'Terrain'); return T && T.voxels && T.props.CanTouch !== false ? T : null; }
  listens(i) { const evs = this.dm.connsOf.get(i); return !!evs && (evs.get('Touched')?.size || 0) + (evs.get('TouchEnded')?.size || 0) > 0 && hasInterest(i); }

  update() {
    const L = this.listeners(), hits = this.hits, ends = this.ends, T = this.terrain(), tl = !!T && this.listens(T);
    this.hits = []; this.ends = []; this.bodyParts = null;
    this.last = { hits: hits.length, ends: ends.length }; // (for tests)
    const isL = new Set(L); if (tl) isL.add(T);
    for (const [p] of this.touching) if (!isL.has(p)) this.touching.delete(p);
    for (const b of this.watched) if (b._isDisposed) this.watched.delete(b);
    if (!isL.size) return;
    // Havok's hits this step, as listening part -> parts it struck.
    const struck = new Map();
    for (const A of L) { const b = this.bodyOf(A); if (b && !this.watched.has(b)) { b.setCollisionCallbackEnabled(true); this.watched.add(b); } }
    if (tl && this.world && this.world.terrain) for (const e of this.world.terrain.chunks.values()) { const b = e.agg && e.agg.body; if (b && !this.watched.has(b)) { b.setCollisionCallbackEnabled(true); this.watched.add(b); } }
    const strike = (A, B) => { let s = struck.get(A); if (!s) struck.set(A, s = new Set()); s.add(B); };
    const side = (body, pt) => body.csTerrain ? (body.csTerrain === T ? T : null) : this.nearest(this.partsOfBody(body), pt);
    // Contacts begun this step are kept (body pair -> part pairs) until Havok ends them; those ended this step still count once.
    for (const h of hits) {
      if (!h.p) continue;
      const key = this.pairKey(h.a, h.b);
      for (const [x, y] of [[h.a, h.b], [h.b, h.a]]) {
        const A = side(x, h.p), B = side(y, h.p);
        if (A && B) { let c = this.contacts.get(key); if (!c) { this.contacts.set(key, c = []); c.bodies = [h.a, h.b]; } if (!c.some(([p, q]) => p === A && q === B)) c.push([A, B]); if (isL.has(A)) strike(A, B); }
      }
    }
    for (const [, c] of this.contacts) for (const [A, B] of c) if (isL.has(A) && !A.destroyed && !B.destroyed) strike(A, B);
    for (const [a, b] of ends) this.contacts.delete(this.pairKey(a, b));
    // (and those a rebuilt body, a part gone, or both parts now anchored can't end: Havok won't say)
    for (const [k, c] of this.contacts) if (c.bodies.some(b => b._isDisposed) || c.some(([A, B]) => A.destroyed || B.destroyed || (A.props.Anchored && B.props.Anchored))) this.contacts.delete(k);
    // Every touchable part this frame, its box and role.
    const all = [];
    const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame && c.props.Size && c.props.CanTouch !== false) all.push({ p: c, box: box(c), role: this.role(c) }); walk(c); } };
    walk(this.dm.workspace);
    const byPart = new Map(all.map(x => [x.p, x]));
    const W = this.dm.workspace.props, groups = W.TouchesUseCollisionGroups && this.dm.groups;
    const asm = p => this.dm.assemblies ? this.dm.assemblies.assemblyOf(p) : null;
    // A part against Terrain: not a character's body (humevents'), not an anchored part (Terrain is anchored) unless a
    // held tool's, its group colliding with Terrain's; Havok's contact, or its shape meeting the drawn surface.
    const onTerrain = (x, struckT) => {
      const P = x.p, r = x.role;
      if ((r.ch && !r.tool) || (P.props.Anchored && !r.tool)) return false;
      if (groups && !groups.collides(P.props.CollisionGroup || 'Default', T.props.CollisionGroup || 'Default')) return false;
      return struckT || T.voxels.partHits(shapeOf(P), boxCFrame(P).m, P.props.Size, SKIN);
    };
    for (const A of L) {
      const a = byPart.get(A);
      if (!a) continue;
      const now = new Set(), S = this.dm.exactSolid(A), aAsm = asm(A), hit = struck.get(A);
      for (const b of all) {
        const B = b.p, struckB = !!(hit && hit.has(B));
        if (B === A || (!struckB && !meets(a.box, b.box))) continue;
        const ra = a.role, rb = b.role;
        if (ra.ch && ra.ch === rb.ch) continue; // (its own character)
        if ((ra.ch && !ra.tool && !(rb.ch && rb.tool)) || (rb.ch && !rb.tool && !(ra.ch && ra.tool))) continue; // (a body against the world: humevents')
        if (A.props.Anchored && B.props.Anchored && !ra.tool && !rb.tool) continue; // (no physical movement)
        if (!ra.ch && !rb.ch && aAsm && aAsm === asm(B)) continue; // (one rigid assembly)
        if (groups && !groups.collides(A.props.CollisionGroup || 'Default', B.props.CollisionGroup || 'Default')) continue;
        if (struckB || overlapAny(S, this.dm.exactSolid(B), -SKIN)) now.add(B); // (a MeshPart or union by its triangles: DataModel.exactSolid)
      }
      if (T && onTerrain(a, !!(hit && hit.has(T)))) now.add(T);
      const was = this.touching.get(A) || new Set();
      this.touching.set(A, now);
      for (const B of now) if (!was.has(B)) this.dm.fire(A, 'Touched', [B]);
      for (const B of was) if (!now.has(B) && !A.destroyed) this.dm.fire(A, 'TouchEnded', [B]);
    }
    // Terrain listening: every part touching it (only those near its box are tested).
    if (tl) {
      const now = new Set(), hit = struck.get(T), TB = T.voxels.bounds();
      if (TB) for (const x of all) {
        const struckX = !!(hit && hit.has(x.p));
        if (!struckX && !meets(x.box, { lo: TB[0], hi: TB[1] })) continue;
        if (onTerrain(x, struckX)) now.add(x.p);
      }
      const was = this.touching.get(T) || new Set();
      this.touching.set(T, now);
      for (const B of now) if (!was.has(B)) this.dm.fire(T, 'Touched', [B]);
      for (const B of was) if (!now.has(B) && !T.destroyed) this.dm.fire(T, 'TouchEnded', [B]);
    }
  }
}
