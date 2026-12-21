// PathfindingService's solver (mashup-research/ROBLOX_PATHFINDING_2026-11-25.md). Roblox doesn't publish its own,
// so this one is OURS throughout; the API around it (Path, PathWaypoint, statuses, Blocked) is Roblox's, in
// web/datamodel.js. Pure: parts in, waypoints out (Node tests run it: test/pathfinding.test.mjs).
// - A navigation grid of half-stud columns over the start-finish box plus a margin, evaluated lazily as the search
//   reaches it: a column's floors are the tops of the collidable parts under it (exact ray tests, up to 4 levels)
//   and of the Terrain as drawn (its mesh's triangles, terrain/voxels.js). A floor with water over it (more than a
//   quarter stud) is swum instead: at the water's level, flat, of material Water (so Costs.Water prices it), the
//   level taken from the water's cells, not the mesh, which bevels down where water meets ground (OURS). A floor is walkable if it slopes under
//   60 degrees and a vertical capsule of AgentRadius, from a step above it to AgentHeight, is clear of parts and
//   terrain (exact shape tests). Characters and the parts of humanoid models aren't obstacles. MeshParts and unions
//   are their collision triangles once the renderer has them (dm.hooks.meshTris; CollisionFidelity Box: their box), so
//   a path goes through a union's doorway; else their box, where their mesh sits (MeshOffset).
// - Moves: to a neighbour (8 ways, no corner cutting) within a 1-stud step; a jump up to 7 studs (AgentCanJump)
//   or a drop of up to 20, reaching across the ledge the clearance keeps the agent from; out of water onto land is a
//   jump too (a swimmer gets out with one). With AgentCanClimb, up an upright TrussPart: from a floor beside it to
//   the top of it, at Costs.Climb a stud climbed (Roblox: Label "Climb", cost 1 by default; per stud, and up only,
//   are OURS: Roblox's docs don't say), its waypoints on the truss's face, every WaypointSpacing up, labelled Climb.
// - PathfindingModifiers: a part with one is a region, its Label priced by Costs[Label] (ahead of the floor's material,
//   as Roblox ranks them; math.huge: kept out); with PassThrough the part isn't an obstacle at all. PathfindingLinks:
//   a way from Attachment0 to Attachment1 (and back when IsBidirectional, its default), at Costs[Label] a stud (per
//   stud: OURS). Roblox's reference: a waypoint's Label is "the name of the navigation area that generates" it, so a
//   waypoint in a region carries the region's Label; Custom means "a developer-defined custom action is needed to
//   traverse a PathfindingLink to reach the next waypoint", so the link's start has Action Custom and the link's
//   Label (as a jump's take-off has Jump), and the next waypoint is its far end.
// - A* (Costs multiply the cost of walking on a floor of that material), then the walking runs straightened by line
//   of sight over walkable floor (never across a floor costlier than the segment's ends) and spaced by WaypointSpacing. Waypoints stand on the floor; a jump's take-off is
//   Action Jump, Label "Jump".
import { rayPart, rayTriangles } from './raycast.js';
import { meshSolid, overlapAny, insideMesh, capsuleSolid } from './overlap.js';
import { partShape, capsuleHits, sphereHits } from './runtime/shapes.js';
import { TERRAIN_MATERIALS } from './terrain/voxels.js';
const ATTACHMENT_CLASSES = new Set(['Attachment', 'Bone']); // (a Bone is an Attachment)

// A part's shape: Wedge (a WedgePart, or a Part shaped so), CornerWedge, Ball, Cylinder, or Block.
const shapeOfPart = c => { const s = c.ClassName === 'WedgePart' ? 'Wedge' : c.ClassName === 'CornerWedgePart' ? 'CornerWedge' : c.props.Shape && c.props.Shape.name || c.props.Shape; return ['Wedge', 'CornerWedge', 'Ball', 'Cylinder'].includes(s) ? s : 'Block'; };

export const AGENT = { AgentRadius: 2, AgentHeight: 5, AgentCanJump: true, AgentCanClimb: false, WaypointSpacing: 4, Costs: {} };
const CELL = 0.5, STEP = 1, JUMP = 7, DROP = 20, MARGIN = 32, MAX_SIDE = 768, LEVELS = 4, JUMP_COST = 4, MAX_EXPAND = 400000;
const MIN_UP = Math.cos(60 * Math.PI / 180), BUCKET = 8;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

// A part's box's CFrame: its CFrame, moved by MeshOffset (a mesh off its centre: GeometryService's results), as
// datamodel.js boxCFrame.
function boxCF(c) {
  const o = c.props.MeshOffset, cf = c.props.CFrame;
  if (!o || (!o.x && !o.y && !o.z)) return cf;
  const S = c.props.Size, M = c.props.MeshSize, k = (a, b) => (b ? a / b : 1);
  return cf.mul(new cf.constructor([o.x * k(S.x, M && M.x), o.y * k(S.y, M && M.y), o.z * k(S.z, M && M.z), 1, 0, 0, 0, 1, 0, 0, 0, 1]));
}
/** The obstacles in a DataModel's Workspace: collidable parts that aren't a character's or a humanoid model's. */
export function collectObstacles(dm, isA) {
  const out = [];
  const walk = inst => {
    for (const c of inst.children) {
      if (c.isCharacter) continue;
      if (c.ClassName === 'Model' && c.children.some(k => k.ClassName === 'Humanoid')) continue; // characters move: not the map
      const passThrough = c.children.some(k => k.ClassName === 'PathfindingModifier' && k.props.PassThrough);
      if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame && c.props.CanCollide && !passThrough) {
        const shape = shapeOfPart(c);
        const fid = c.props.CollisionFidelity && (c.props.CollisionFidelity.name || c.props.CollisionFidelity);
        const mesh = isA(c.ClassName, 'TriangleMeshPart') && fid !== 'Box' && dm.hooks && dm.hooks.meshTris ? dm.hooks.meshTris(c) : null;
        out.push({ inst: c, cf: boxCF(c), pcf: c.props.CFrame, mesh, size: c.props.Size, shape, material: c.props.Material || 'Plastic', truss: c.ClassName === 'TrussPart' });
      }
      walk(c);
    }
  };
  walk(dm.workspace);
  return out;
}

/** Everything the solver reads from a DataModel's Workspace: obstacles, the Terrain, modifier regions ({ cf, size,
 *  shape, label }) and links ({ a, b: [x, y, z], bi, label }). */
export function collectWorld(dm, isA) {
  const regions = [], links = [];
  const walk = inst => {
    for (const c of inst.children) {
      if (c.isCharacter) continue;
      if (isA(c.ClassName, 'BasePart') && c.ClassName !== 'Terrain' && c.props.CFrame) {
        const m = c.children.find(k => k.ClassName === 'PathfindingModifier' && k.props.Label);
        if (m) regions.push({ cf: c.props.CFrame, size: c.props.Size, shape: shapeOfPart(c), label: m.props.Label });
      }
      if (c.ClassName === 'PathfindingLink') {
        const at = a => { if (!a || !ATTACHMENT_CLASSES.has(a.ClassName) || !a.parent) return null; const w = dm.attachmentWorld(a).WorldPosition; return [w.x, w.y, w.z]; };
        const a = at(c.props.Attachment0), b = at(c.props.Attachment1);
        if (a && b) links.push({ a, b, bi: c.props.IsBidirectional, label: c.props.Label || '' });
      }
      walk(c);
    }
  };
  walk(dm.workspace);
  return { parts: collectObstacles(dm, isA), terrain: terrainOf(dm), regions, links };
}
/** A NavWorld of a DataModel's Workspace for an agent. */
export const navOf = (dm, isA, agent) => { const W = collectWorld(dm, isA); return new NavWorld(W.parts, agent, W.terrain, W); };

/** The Terrain's voxels in a DataModel's Workspace, if it has any. */
export function terrainOf(dm) {
  const T = dm.workspace.children.find(c => c.ClassName === 'Terrain');
  return T && T.voxels && T.voxels.bounds() ? T.voxels : null;
}

/** The world as the agent sees it: obstacles with a broad phase, the Terrain (voxels, or null), columns' floors,
 *  clearance. */
export class NavWorld {
  constructor(parts, agent = AGENT, terrain = null, extra = {}) {
    this.agent = { ...AGENT, ...agent };
    this.terrain = terrain;
    this.links = extra.links || [];
    this.regions = (extra.regions || []).map(r => { const m = r.cf.m, h = [r.size.x / 2, r.size.y / 2, r.size.z / 2], [x, y, z, w] = r.cf.toQuat();
      const ext = [0, 1, 2].map(a => Math.abs(m[3 + a * 3]) * h[0] + Math.abs(m[4 + a * 3]) * h[1] + Math.abs(m[5 + a * 3]) * h[2]);
      return { label: r.label, lo: [m[0] - ext[0], m[1] - ext[1], m[2] - ext[2]], hi: [m[0] + ext[0], m[1] + ext[1], m[2] + ext[2]], S: partShape({ ClassName: r.shape === 'Wedge' ? 'WedgePart' : 'Part', props: { Size: r.size, Position: { x: m[0], y: m[1], z: m[2] }, Shape: r.shape === 'Block' || r.shape === 'Wedge' ? 'Block' : r.shape } }, { x, y, z, w }) }; });
    this.buckets = new Map();
    this.parts = parts.map(p => {
      const m = p.cf.m, h = [p.size.x / 2, p.size.y / 2, p.size.z / 2];
      const ext = [0, 1, 2].map(r => Math.abs(m[3 + r * 3]) * h[0] + Math.abs(m[4 + r * 3]) * h[1] + Math.abs(m[5 + r * 3]) * h[2]);
      const [x, y, z, w] = p.cf.toQuat();
      const rec = { ...p, lo: [m[0] - ext[0], m[1] - ext[1], m[2] - ext[2]], hi: [m[0] + ext[0], m[1] + ext[1], m[2] + ext[2]], S: partShape({ ClassName: p.shape === 'Wedge' ? 'WedgePart' : 'Part', props: { Size: p.size, Position: { x: m[0], y: m[1], z: m[2] }, Shape: p.shape === 'Block' || p.shape === 'Wedge' ? 'Block' : p.shape } }, { x, y, z, w }) };
      if (p.mesh) rec.M = meshSolid((p.pcf || p.cf).m, [p.size.x, p.size.y, p.size.z], p.mesh.tris, p.mesh.closed);
      for (let bx = Math.floor(rec.lo[0] / BUCKET); bx <= Math.floor(rec.hi[0] / BUCKET); bx++)
        for (let bz = Math.floor(rec.lo[2] / BUCKET); bz <= Math.floor(rec.hi[2] / BUCKET); bz++) {
          const k = bx + ',' + bz; if (!this.buckets.has(k)) this.buckets.set(k, []); this.buckets.get(k).push(rec);
        }
      return rec;
    });
    // Upright trusses (climbable): one axis vertical, at least 4 long, the other two its 2-stud cross-section.
    this.trusses = this.parts.filter(p => {
      if (!p.truss) return false;
      const m = p.cf.m, sz = [p.size.x, p.size.y, p.size.z], c = [0, 1, 2].find(a => Math.abs(m[6 + a]) > 0.99);
      return c !== undefined && sz[c] >= 4 && sz.every((v, a) => a === c || v <= 2.5);
    });
    this.top = Math.max(0, ...this.parts.map(p => p.hi[1]), terrain ? terrain.bounds()[1][1] : 0) + 1;
    this.bottom = Math.min(0, ...this.parts.map(p => p.lo[1]), terrain ? terrain.bounds()[0][1] : 0) - 1;
  }
  near(x0, z0, x1, z1) {
    const out = new Set();
    for (let bx = Math.floor(x0 / BUCKET); bx <= Math.floor(x1 / BUCKET); bx++)
      for (let bz = Math.floor(z0 / BUCKET); bz <= Math.floor(z1 / BUCKET); bz++) for (const p of this.buckets.get(bx + ',' + bz) || []) out.add(p);
    return out;
  }
  // The floors under (x, z): [{ h, up, material }] from the top down (the top of each part there).
  floors(x, z) {
    const out = [];
    for (const p of this.near(x, z, x, z)) {
      if (x < p.lo[0] || x > p.hi[0] || z < p.lo[2] || z > p.hi[2]) continue;
      if (p.M) { // a mesh: every face looking up down the column (a union's roof, and the floor inside it)
        let from = this.top;
        for (let k = 0; k < LEVELS + 2; k++) {
          const hit = rayTriangles([x, from, z], [0, -1, 0], from - p.lo[1] + 1, p.pcf || p.cf, p.size, p.mesh.tris, p.mesh.closed);
          if (!hit) break;
          if (hit.normal[1] > 0) out.push({ h: from - hit.t, up: hit.normal[1], material: p.material });
          from -= hit.t + 0.01;
        }
        continue;
      }
      const hit = rayPart([x, this.top, z], [0, -1, 0], this.top - p.lo[1] + 1, p);
      if (hit) out.push({ h: this.top - hit.t, up: hit.normal[1], material: p.material });
    }
    const T = this.terrain;
    if (T) {
      for (const c of T.columnHits(x, z)) if (c.g > 0) out.push({ h: c.h, up: c.up, material: TERRAIN_MATERIALS[c.mat] }); // (the Terrain's faces looking up)
      for (let n = 0; n < out.length; n++) { // under water: swum at its level
        const f = out[n];
        if (T.waterAt(x, f.h + 0.25, z) <= 0.01) continue;
        const L = T.waterLevel(x, f.h + 0.25, z);
        if (L !== null && L - f.h > 0.25) out[n] = { h: L, up: 1, material: 'Water' };
      }
    }
    out.sort((a, b) => b.h - a.h);
    const kept = [];
    for (const f of out) if ((!kept.length || kept[kept.length - 1].h - f.h > 0.05) && !this.solid(x, f.h + 0.05, z)) kept.push(f); // (a top inside another part, or under the Terrain, is covered: no floor)
    if (this.regions.length) for (const f of kept) { const a = this.area(x, f.h + 0.25, z) ?? this.area(x, f.h - 0.05, z); if (a !== undefined) f.area = a; } // (standing in a region, or on its part)
    return kept.slice(0, LEVELS);
  }
  /** The Label of the modifier region a point is in, if any. */
  area(x, y, z) {
    for (const r of this.regions) if (x >= r.lo[0] && x <= r.hi[0] && y >= r.lo[1] && y <= r.hi[1] && z >= r.lo[2] && z <= r.hi[2] && sphereHits(x, y, z, 0.01, r.S)) return r.label;
    return undefined;
  }
  // Room for the agent standing on a floor at height h (sloping: the capsule starts higher, so the slope itself
  // doesn't count).
  clear(x, h, z, up = 1) {
    const r = this.agent.AgentRadius, slope = up < 1 ? Math.sqrt(Math.max(0, 1 - up * up)) / Math.max(up, 1e-3) : 0;
    const y0 = h + STEP + r + r * slope, y1 = Math.max(y0, h + this.agent.AgentHeight - r);
    for (const p of this.near(x - r, z - r, x + r, z + r)) {
      if (p.hi[1] < y0 - r || p.lo[1] > y1 + r || p.hi[0] < x - r || p.lo[0] > x + r || p.hi[2] < z - r || p.lo[2] > z + r) continue;
      if (p.M ? overlapAny(capsuleSolid([x, y0, z], [x, y1, z], r), p.M, 0) : capsuleHits(x, y0, z, x, y1, z, r, p.S)) return false;
    }
    return !this.terrain || !this.terrain.capsuleHits([x, y0, z], [x, y1, z], r);
  }
  /** Is the point inside a part? */
  solid(x, y, z) {
    for (const p of this.near(x, z, x, z)) if (y >= p.lo[1] && y <= p.hi[1] && (p.M ? p.M.closed && insideMesh([x, y, z], p.M) : sphereHits(x, y, z, 0.01, p.S))) return true;
    return !!this.terrain && this.terrain.inside(x, y, z);
  }
}

// The grid over a region: columns evaluated as the search reaches them.
class Grid {
  constructor(nav, x0, z0, nx, nz) { Object.assign(this, { nav, x0, z0, nx, nz }); this.cols = new Map(); }
  cx(i) { return this.x0 + (i + 0.5) * CELL; }
  cz(k) { return this.z0 + (k + 0.5) * CELL; }
  col(i, k) {
    if (i < 0 || k < 0 || i >= this.nx || k >= this.nz) return null;
    const key = k * this.nx + i;
    let c = this.cols.get(key);
    if (!c) {
      const x = this.cx(i), z = this.cz(k);
      c = this.nav.floors(x, z).map(f => ({ ...f, ok: f.up >= MIN_UP && this.nav.clear(x, f.h, z, f.up) }));
      this.cols.set(key, c);
    }
    return c;
  }
  // The walkable level in column (i, k) within `tol` of height h (the nearest), or -1.
  level(i, k, h, tol = STEP) {
    const c = this.col(i, k); if (!c) return -1;
    let best = -1, bd = Infinity;
    c.forEach((f, l) => { const d = Math.abs(f.h - h); if (f.ok && d <= tol && d < bd) { bd = d; best = l; } });
    return best;
  }
}

const key = (g, i, k, l) => (k * g.nx + i) * LEVELS + l;

/** A path from start to finish ({ x, y, z }): { status, waypoints: [{ pos: [x, y, z], action, label }] }. */
export function computePath(nav, start, finish) {
  const A = nav.agent;
  if (nav.solid(start.x, start.y, start.z)) return { status: 'FailStartNotEmpty', waypoints: [] };
  if (nav.solid(finish.x, finish.y, finish.z)) return { status: 'FailFinishNotEmpty', waypoints: [] };
  let x0 = Math.min(start.x, finish.x) - MARGIN, x1 = Math.max(start.x, finish.x) + MARGIN, z0 = Math.min(start.z, finish.z) - MARGIN, z1 = Math.max(start.z, finish.z) + MARGIN;
  if (x1 - x0 > MAX_SIDE || z1 - z0 > MAX_SIDE) return { status: 'NoPath', waypoints: [] }; // (OURS: too far to search)
  x0 = Math.floor(x0); z0 = Math.floor(z0);
  const g = new Grid(nav, x0, z0, Math.ceil((x1 - x0) / CELL), Math.ceil((z1 - z0) / CELL));
  // A point's node: the floor under it (the highest at or below it, a little slack), or the nearest walkable one
  // within the agent's reach of it.
  const anchor = p => {
    const i = Math.floor((p.x - x0) / CELL), k = Math.floor((p.z - z0) / CELL), c = g.col(i, k) || [];
    // (in water, under its surface: the surface it swims at)
    const fl = c.find(f => f.h <= p.y + 0.5) || (nav.terrain && nav.terrain.waterAt(p.x, p.y, p.z) >= 0.5 ? c.filter(f => f.material === 'Water' && f.h > p.y).pop() : null);
    if (!fl) return null;
    const R = Math.ceil((A.AgentRadius + 2) / CELL);
    let best = null, bd = Infinity;
    for (let dk = -R; dk <= R; dk++) for (let di = -R; di <= R; di++) {
      const l = g.level(i + di, k + dk, fl.h); if (l < 0) continue;
      const d = di * di + dk * dk; if (d < bd) { bd = d; best = { i: i + di, k: k + dk, l }; }
    }
    return best;
  };
  const s = anchor(start), f = anchor(finish);
  if (!s || !f) return { status: 'NoPath', waypoints: [] };
  const hOf = n => g.col(n.i, n.k)[n.l].h;
  const goalKey = key(g, f.i, f.k, f.l), fx = g.cx(f.i), fz = g.cz(f.k), fh = hOf(f);
  const heur = n => Math.hypot(g.cx(n.i) - fx, g.cz(n.k) - fz, (hOf(n) - fh) * 0.5);
  const costOf = material => { const c = A.Costs && A.Costs[material]; return typeof c === 'number' ? Math.max(0, c) : 1; };
  const floorCost = f => costOf(f.area !== undefined ? f.area : f.material); // (a region's label ahead of the material)
  // A binary heap of [f, node].
  const heap = [], push = (fv, n) => { heap.push([fv, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  // Climbs (AgentCanClimb): from a floor beside an upright truss, within its height, to the floor over its middle.
  const climbs = new Map();
  if (A.AgentCanClimb) for (const T of nav.trusses) {
    if (T.hi[0] < x0 || T.lo[0] > x1 || T.hi[2] < z0 || T.lo[2] > z1) continue;
    const cx = (T.lo[0] + T.hi[0]) / 2, cz = (T.lo[2] + T.hi[2]) / 2, half = Math.max(T.hi[0] - T.lo[0], T.hi[2] - T.lo[2]) / 2;
    const ti = Math.floor((cx - x0) / CELL), tk = Math.floor((cz - z0) / CELL), tl = g.level(ti, tk, T.hi[1], 0.1);
    if (tl < 0) continue;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const si = Math.floor((cx + dx * (half + A.AgentRadius + CELL) - x0) / CELL), sk = Math.floor((cz + dz * (half + A.AgentRadius + CELL) - z0) / CELL), c = g.col(si, sk);
      if (!c) continue;
      const sl = c.findIndex(f => f.ok && f.h >= T.lo[1] - STEP && f.h <= T.hi[1] - STEP);
      if (sl < 0) continue;
      const k0 = key(g, si, sk, sl);
      if (!climbs.has(k0)) climbs.set(k0, []);
      climbs.get(k0).push({ to: { i: ti, k: tk, l: tl }, face: [cx + dx * half, cz + dz * half] });
    }
  }
  // Links: from the floor at one end to the floor at the other (both ways when bidirectional).
  for (const L of nav.links) for (const [p, q] of L.bi ? [[L.a, L.b], [L.b, L.a]] : [[L.a, L.b]]) {
    const na = anchor({ x: p[0], y: p[1], z: p[2] }), nb = anchor({ x: q[0], y: q[1], z: q[2] });
    if (!na || !nb) continue;
    const k0 = key(g, na.i, na.k, na.l);
    if (!climbs.has(k0)) climbs.set(k0, []);
    climbs.get(k0).push({ to: nb, link: L, end: q, cost: Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) * costOf(L.label) });
  }
  const gScore = new Map(), from = new Map(), sk = key(g, s.i, s.k, s.l);
  gScore.set(sk, 0); push(heur(s), s);
  let found = false, expanded = 0;
  while (heap.length && expanded < MAX_EXPAND) {
    const [, n] = pop(), nk = key(g, n.i, n.k, n.l);
    if (nk === goalKey) { found = true; break; }
    expanded++;
    const h = hOf(n), gn = gScore.get(nk);
    for (const L of climbs.get(nk) || []) { // climbs and links
      const m = L.to, mk = key(g, m.i, m.k, m.l), t = gn + (L.link ? L.cost : (hOf(m) - h) * costOf('Climb') + A.AgentRadius + 1);
      if (t < (gScore.get(mk) ?? Infinity)) { gScore.set(mk, t); from.set(mk, L.link ? { prev: nk, node: n, kind: 'link', link: L.link, end: L.end } : { prev: nk, node: n, kind: 'climb', face: L.face }); push(t + heur(m), m); }
    }
    for (const [di, dk] of DIRS) {
      const diag = di && dk;
      // A step to the neighbour.
      const l = g.level(n.i + di, n.k + dk, h);
      if (l >= 0 && (!diag || (g.level(n.i + di, n.k, h) >= 0 && g.level(n.i, n.k + dk, h) >= 0))) {
        const m = { i: n.i + di, k: n.k + dk, l }, mk = key(g, m.i, m.k, l), c = g.col(m.i, m.k)[l];
        const t = gn + (diag ? Math.SQRT2 : 1) * CELL * floorCost(c) + Math.abs(c.h - h) * 0.5;
        const out = c.material !== 'Water' && g.col(n.i, n.k)[n.l].material === 'Water'; // (out of water onto land: a swimmer climbs out with a jump, OURS)
        if (t < (gScore.get(mk) ?? Infinity)) { gScore.set(mk, t); from.set(mk, { prev: nk, node: n, kind: out ? 'jump' : 'walk' }); push(t + heur(m), m); }
        continue;
      }
      if (diag) continue; // jumps and drops go straight
      // A jump up or a drop down, across the ledge: the first column along this way with a walkable floor in reach.
      const reach = Math.ceil((2 * A.AgentRadius + 2) / CELL);
      for (let d = 1; d <= reach; d++) {
        const ci = n.i + di * d, ck = n.k + dk * d, c = g.col(ci, ck);
        if (!c) break;
        if (c.length && c[0].h > h + JUMP) break; // a wall too high to jump
        let pick = -1, kind = null;
        c.forEach((fl, li) => {
          if (pick >= 0 || !fl.ok) return;
          const dh = fl.h - h;
          if (dh > STEP && dh <= JUMP && A.AgentCanJump) { pick = li; kind = 'jump'; }
          else if (dh < -STEP && dh >= -DROP) { pick = li; kind = 'drop'; }
          else if (Math.abs(dh) <= STEP && d > 1) { pick = -2; } // level ground again: walking covers it
        });
        if (pick === -2) break;
        if (pick >= 0) {
          const m = { i: ci, k: ck, l: pick }, mk = key(g, ci, ck, pick), cf = c[pick];
          const t = gn + d * CELL * floorCost(cf) + (kind === 'jump' ? JUMP_COST : 1);
          if (t < (gScore.get(mk) ?? Infinity)) { gScore.set(mk, t); from.set(mk, { prev: nk, node: n, kind }); push(t + heur(m), m); }
          break;
        }
      }
    }
  }
  if (!found) return { status: 'NoPath', waypoints: [] };
  // The nodes from start to goal, each with how it was reached.
  const chain = [{ node: f, kind: 'walk' }];
  for (let k = goalKey; from.has(k); ) { const e = from.get(k); chain[0].kind = e.kind; chain[0].face = e.face; chain[0].link = e.link; chain[0].end = e.end; chain.unshift({ node: e.node, kind: 'walk' }); k = e.prev; }
  const P = n => [g.cx(n.i), hOf(n), g.cz(n.k)];
  // Straight walking between a and b (line of sight over walkable floor, each sample within a step of the last).
  // (Not across a floor costlier than its ends': the search went round it.)
  const straight = (a, b) => {
    const pa = P(a), pb = P(b), L = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]), n = Math.max(1, Math.ceil(L / 0.25));
    const most = Math.max(floorCost(g.col(a.i, a.k)[a.l]), floorCost(g.col(b.i, b.k)[b.l]));
    let h = pa[1];
    for (let j = 1; j <= n; j++) {
      const x = pa[0] + (pb[0] - pa[0]) * j / n, z = pa[2] + (pb[2] - pa[2]) * j / n, i = Math.floor((x - x0) / CELL), k = Math.floor((z - z0) / CELL);
      const l = g.level(i, k, h); if (l < 0) return false;
      h = g.col(i, k)[l].h;
      if (floorCost(g.col(i, k)[l]) > most) return false;
      // (the agent's width: the columns beside the line are walkable too)
      for (const [oi, ok] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (g.level(i + oi, k + ok, h) < 0 && Math.hypot(g.cx(i + oi) - x, g.cz(k + ok) - z) < 0.75 * CELL) return false;
    }
    return true;
  };
  // Corners: walking runs straightened; a jump or drop keeps both its ends.
  const corners = [{ node: chain[0].node, kind: 'walk' }];
  let a = 0;
  for (let j = 1; j < chain.length; j++) {
    if (chain[j].kind !== 'walk') { if (corners[corners.length - 1].node !== chain[j - 1].node) corners.push({ node: chain[j - 1].node, kind: 'walk' }); corners.push({ node: chain[j].node, kind: chain[j].kind, face: chain[j].face, link: chain[j].link, end: chain[j].end }); a = j; continue; }
    if (j + 1 < chain.length && chain[j + 1].kind === 'walk' && straight(chain[a].node, chain[j + 1].node)) continue;
    corners.push({ node: chain[j].node, kind: 'walk' }); a = j;
  }
  // Waypoints: the start, the corners with WaypointSpacing between, the finish; a jump's take-off says so.
  const sp = Math.max(0.5, A.WaypointSpacing || 4), wps = [];
  const add = (pos, action = 'Walk', label = '') => wps.push({ pos, action, label });
  // (the floor at the point itself, the nearest within a step to h: a column's floor is at its middle)
  const floorAt = (x, z, h) => { let best = h, bd = STEP + 0.5; for (const fl of nav.floors(x, z)) { const d = Math.abs(fl.h - h); if (d <= bd) { bd = d; best = fl.h; } } return best; };
  add([start.x, floorAt(start.x, start.z, hOf(s)), start.z]);
  for (let j = 1; j < corners.length; j++) {
    const pa = j === 1 ? wps[0].pos : P(corners[j - 1].node), pb = j === corners.length - 1 ? [finish.x, floorAt(finish.x, finish.z, hOf(f)), finish.z] : P(corners[j].node);
    if (corners[j].kind === 'jump') { wps[wps.length - 1].action = 'Jump'; wps[wps.length - 1].label = 'Jump'; add(pb); continue; }
    if (corners[j].kind === 'link') { const e = corners[j].end; wps[wps.length - 1].action = 'Custom'; wps[wps.length - 1].label = corners[j].link.label; add([e[0], floorAt(e[0], e[2], pb[1]), e[2]]); continue; } // (the script gets to its far end its own way)
    if (corners[j].kind === 'climb') { // up the truss's face, then its top
      const fc = corners[j].face, n = Math.max(1, Math.ceil((pb[1] - pa[1]) / sp - 1e-9));
      for (let q = 1; q < n; q++) add([fc[0], pa[1] + (pb[1] - pa[1]) * q / n, fc[1]], 'Walk', 'Climb');
      add(pb, 'Walk', 'Climb'); continue;
    }
    if (corners[j].kind === 'drop') { add(pb); continue; }
    const L = Math.hypot(pb[0] - pa[0], pb[2] - pa[2]), n = Math.max(1, Math.ceil(L / sp - 1e-9));
    // (the height followed along the way as straight() did, column by column, so a slope or a bump is kept)
    const m = Math.max(1, Math.ceil(L / 0.25));
    let h = pa[1], q = 1;
    for (let j = 1; j <= m && q < n; j++) {
      const i = Math.floor((pa[0] + (pb[0] - pa[0]) * j / m - x0) / CELL), k = Math.floor((pa[2] + (pb[2] - pa[2]) * j / m - z0) / CELL), l = g.level(i, k, h);
      if (l >= 0) h = g.col(i, k)[l].h;
      for (; q < n && q / n <= j / m + 1e-9; q++) { const x = pa[0] + (pb[0] - pa[0]) * q / n, z = pa[2] + (pb[2] - pa[2]) * q / n; add([x, floorAt(x, z, h), z]); }
    }
    add(pb);
  }
  if (corners.length === 1) add([finish.x, floorAt(finish.x, finish.z, hOf(f)), finish.z]);
  if (nav.regions.length) for (const w of wps) if (!w.label) { const fl = nav.floors(w.pos[0], w.pos[2]).find(q => Math.abs(q.h - w.pos[1]) < 0.1); if (fl && fl.area !== undefined) w.label = fl.area; } // (in a region: its Label)
  return { status: 'Success', waypoints: wps };
}

/** The first waypoint (1-based) from `from` whose way there is now blocked, or -1. */
export function occlusion(nav, waypoints, from = 1) {
  for (let j = Math.max(1, from); j < waypoints.length; j++) {
    const a = waypoints[j - 1], b = waypoints[j];
    if (b.label === 'Climb' && j + 1 < waypoints.length && waypoints[j + 1].label === 'Climb') continue; // (on the truss's face: its top is checked)
    if (a.action === 'Custom') continue; // (a link: not walked)
    if (a.action === 'Jump' || Math.abs(b.pos[1] - a.pos[1]) > STEP) { // a jump, a drop or a climb: both ends still stand
      const fb = nav.floors(b.pos[0], b.pos[2]).find(f => Math.abs(f.h - b.pos[1]) < 0.5);
      if (!fb || !nav.clear(b.pos[0], fb.h, b.pos[2], fb.up)) return j + 1;
      continue;
    }
    const L = Math.hypot(b.pos[0] - a.pos[0], b.pos[2] - a.pos[2]), n = Math.max(1, Math.ceil(L / 0.5));
    let h = a.pos[1];
    for (let q = 1; q <= n; q++) {
      const x = a.pos[0] + (b.pos[0] - a.pos[0]) * q / n, z = a.pos[2] + (b.pos[2] - a.pos[2]) * q / n;
      const fl = nav.floors(x, z).find(f => Math.abs(f.h - h) <= STEP + 0.25);
      if (!fl || fl.up < MIN_UP || !nav.clear(x, fl.h, z, fl.up)) return j + 1;
      h = fl.h;
    }
  }
  return -1;
}
