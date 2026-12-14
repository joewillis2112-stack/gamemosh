// GeometryService (classes/GeometryService.yaml; create.roblox.com/docs/parts/solid-modeling, read 2026-12-13), on the
// modeling kernel's booleans as csg.js is (BasePart:UnionAsync's older calls stay there). What differs from those, as
// the docs list it:
// - the result is a list; with SplitApart (default true) each distinct body is its own part (a hollow's inner shell
//   stays with the body around it);
// - every result is "in the coordinate space of the main part": its CFrame is the main part's, its mesh off centre
//   (MeshOffset, datamodel.js TriangleMeshPart), so `newPart.CFrame = mainPart.CFrame` puts it back where it was;
// - MeshParts take part (here those with an editable mesh, MeshData: FragmentAsync's and SweepPartAsync's pieces among
//   them; OURS: a MeshPart drawn from a file has no geometry here and is an error); with any MeshPart among the inputs
//   the results are MeshParts. A MeshPart result is white, its face colours shown through (tinted by its Color);
// - the main part's Color, Material, MaterialVariant, Reflectance, Transparency, AudioCanCollide, CanCollide, Anchored
//   and CustomPhysicalProperties carry over.
// FragmentAsync: the part cut into its Voronoi cells about the sites (an inner list of sites makes one piece of all its
// cells), MeshParts each with { Instance, Index }. GenerateFragmentSites: the docs' "nearly identical" Luau
// replacement, ported. SweepPartAsync: the union of the convex hulls of the part at each adjacent pair of CFrames (one
// CFrame: the part's hull). CalculateConstraintsToPreserve: which part of the results each attachment, constraint,
// WeldConstraint and NoCollisionConstraint of the source should go to.
// OURS: the Names of MeshPart results (the main part's); UNSURE defaults (no source gives them): tolerance 0.1 and
// weldConstraintPreserve All. Not here: NegateAsync, SeparateAsync, BakeToMeshAsync, CreateBasicMeshPart (not in the
// docs read), and the 20,000-triangle simplification.
import { booleanMesh } from './kernel/ops/boolean';
import { BMesh } from './kernel/mesh';
import { splitLooseParts } from './kernel/mesh/serialize';
import { vec3 } from './kernel/math';
import { saveMesh, extent } from './editable.js';
import { partSolid, OPERATIONS, toWorld, toLocal, triangleCount } from './csg.js';
import { V3, C3, isA, boxCFrame, meshOffset } from '../datamodel.js';
import { CF } from '../cframe.js';
import { saveInstance } from '../placefile.js';
import { obbOverlap } from '../overlap.js';

const INHERITED = ['Color', 'Material', 'MaterialVariant', 'Reflectance', 'Transparency', 'AudioCanCollide', 'CanCollide', 'Anchored', 'CustomPhysicalProperties'];
const SHAPED = ['Part', 'WedgePart', 'CornerWedgePart', 'SpawnLocation'];

/** Whether GeometryService can take a part: Parts, unions, and MeshParts with an editable mesh. */
export function canTake(p) { return !!p && (SHAPED.includes(p.ClassName) || OPERATIONS.includes(p.ClassName) || (p.ClassName === 'MeshPart' && !!p.props.MeshData)); }
function check(p, what) {
  if (!p || !isA(p.ClassName, 'BasePart')) throw new Error(`${what}: a BasePart was expected`);
  if (p.ClassName === 'Terrain') throw new Error(`${what}: Terrain is not supported`);
  if (!canTake(p)) throw new Error(`${what}: ${p.ClassName} ${p.Name} has no geometry here (a MeshPart drawn from a file can't take part)`);
}

// ---- meshes
function signedVolume(mesh) {
  let t = 0;
  for (const f of mesh.faces.values()) { const p = mesh.facePoints(f); for (let i = 1; i < p.length - 1; i++) { const [a, b, c] = [p[0], p[i], p[i + 1]]; t += a.x * (b.y * c.z - c.y * b.z) - a.y * (b.x * c.z - c.x * b.z) + a.z * (b.x * c.y - c.x * b.y); } }
  return t / 6;
}
/** One mesh of several (their faces, materials kept). */
function merged(meshes) {
  if (meshes.length === 1) return meshes[0];
  const out = new BMesh();
  for (const m of meshes) {
    const map = new Map();
    for (const v of m.verts.values()) map.set(v.id, out.addVert(v.co));
    for (const f of m.faces.values()) out.addFace(m.faceVerts(f).map(v => map.get(v.id)), { materialIndex: f.materialIndex, smooth: f.smooth });
  }
  return out;
}
/** A mesh's distinct bodies: its loose shells, each inside-out one (a hollow's inside) kept with the smallest body around it. */
export function bodiesOf(mesh) {
  const shells = splitLooseParts(mesh);
  if (shells.length < 2) return [mesh];
  const info = shells.map(m => ({ m, vol: signedVolume(m), box: m.boundingBox(), inner: [] }));
  const outer = info.filter(i => i.vol > 0).sort((a, b) => a.vol - b.vol), inside = info.filter(i => i.vol <= 0);
  if (!outer.length) return shells;
  const within = (a, b) => a.min.x >= b.min.x - 1e-6 && a.min.y >= b.min.y - 1e-6 && a.min.z >= b.min.z - 1e-6 && a.max.x <= b.max.x + 1e-6 && a.max.y <= b.max.y + 1e-6 && a.max.z <= b.max.z + 1e-6;
  for (const h of inside) (outer.find(o => within(h.box, o.box)) || outer[outer.length - 1]).inner.push(h.m);
  return outer.map(o => merged([o.m, ...o.inner]));
}
/** A mesh from convex polygons ([[x, y, z], ...], wound counter-clockwise about their outward normal), points closer than `tol` welded. */
function meshFromPolygons(polys, tol) {
  const out = new BMesh(), grid = new Map(), cell = tol * 4, key = (a, b, c) => a + ',' + b + ',' + c;
  const vert = p => {
    const g = p.map(x => Math.floor(x / cell));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) {
      for (const v of grid.get(key(g[0] + a, g[1] + b, g[2] + c)) || []) if (Math.abs(v.co.x - p[0]) <= tol && Math.abs(v.co.y - p[1]) <= tol && Math.abs(v.co.z - p[2]) <= tol) return v;
    }
    const v = out.addVert(vec3(p[0], p[1], p[2])), k = key(...g);
    (grid.get(k) || grid.set(k, []).get(k)).push(v);
    return v;
  };
  for (const poly of polys) {
    const vs = [];
    for (const p of poly) { const v = vert(p); if (vs[vs.length - 1] !== v) vs.push(v); }
    while (vs.length > 1 && vs[0] === vs[vs.length - 1]) vs.pop();
    if (new Set(vs).size >= 3 && vs.length === new Set(vs).size) out.addFace(vs, { materialIndex: 0 });
  }
  out.computeNormals();
  return out;
}

// ---- results
/** A result part (no Parent) at the main part's CFrame, holding `mesh` (in the main part's space, in studs). */
function resultPart(dm, cls, main, mesh, palette, sources, { CollisionFidelity = 'Default', RenderFidelity = 'Automatic', FluidFidelity = 'Automatic' } = {}) {
  const ex = extent(mesh), c = ex.centre;
  for (const v of mesh.verts.values()) v.co = vec3(v.co.x - c[0], v.co.y - c[1], v.co.z - c[2]);
  mesh.computeNormals();
  const out = dm.create(cls), P = out.props, cf = main.props.CFrame;
  for (const k of INHERITED) if (k in main.props) P[k] = main.props[k];
  P.CollisionFidelity = CollisionFidelity; P.RenderFidelity = RenderFidelity; P.FluidFidelity = FluidFidelity;
  P.MeshData = saveMesh(mesh); P.MeshSize = new V3(...ex.size); P.Size = new V3(...ex.size); P.MeshOffset = new V3(...c);
  P.CFrame = cf; P.Position = new V3(cf.x, cf.y, cf.z); P.Orientation = new V3(...cf.toOrientation());
  P.PartColors = JSON.stringify(palette.map(k => [k.r, k.g, k.b]));
  if (cls === 'MeshPart') { P.Name = main.props.Name; P.Color = new C3(1, 1, 1); }
  else {
    P.Name = cls === 'IntersectOperation' ? 'Intersect' : 'Union';
    P.ChildData = JSON.stringify(sources.map(s => ({ node: saveInstance(s), at: [...cf.inverse().mul(s.props.CFrame).m] })));
    P.TriangleCount = triangleCount(mesh);
  }
  return out;
}
const options = (o = {}) => ({ CollisionFidelity: o.CollisionFidelity || 'Default', RenderFidelity: o.RenderFidelity || 'Automatic', FluidFidelity: o.FluidFidelity || 'Automatic', SplitApart: o.SplitApart !== false });

/** GeometryService:UnionAsync / SubtractAsync / IntersectAsync. `op`: 'union' | 'subtract' | 'intersect'. Returns the new parts. */
export function operateAll(dm, op, part, parts, opts = {}) {
  const what = { union: 'UnionAsync', subtract: 'SubtractAsync', intersect: 'IntersectAsync' }[op];
  check(part, what);
  const tools = parts.filter(o => o && o !== part);
  for (const t of tools) check(t, what);
  const o = options(opts), base = partSolid(part), palette = [...base.palette], cf = part.props.CFrame;
  let mesh = base.mesh;
  const run = (kind, t) => {
    const s = partSolid(t), off = palette.length, tcf = t.props.CFrame;
    palette.push(...s.palette);
    mesh = booleanMesh(kind, mesh, s.mesh, q => { const l = toLocal(cf, toWorld(tcf, [q.x, q.y, q.z])); return vec3(l[0], l[1], l[2]); }, f => off + f.materialIndex);
  };
  if (op === 'union') {
    for (const t of tools) if (t.ClassName !== 'NegateOperation') run('union', t);
    for (const t of tools) if (t.ClassName === 'NegateOperation') run('difference', t);
  } else if (op === 'subtract') for (const t of tools) run('difference', t);
  else for (const t of tools) run('intersect', t);
  if (!mesh.faces.size) throw new Error(`${what}: ${op === 'intersect' ? 'the parts do not overlap: the intersection is empty' : 'the operation would leave nothing: the result is empty'}`);
  const cls = [part, ...tools].some(p => p.ClassName === 'MeshPart') ? 'MeshPart' : op === 'intersect' ? 'IntersectOperation' : 'UnionOperation';
  return (o.SplitApart ? bodiesOf(mesh) : [mesh]).map(m => resultPart(dm, cls, part, m, palette, [part, ...tools], o));
}

/** GeometryService:SplitApartAsync: each PartOperation or MeshPart's distinct bodies, as [{ Instance, Index }] (none for a part of one body). */
export function splitApart(dm, parts, opts = {}) {
  const o = options(opts), out = [];
  parts.forEach((p, i) => {
    if (!p || !(OPERATIONS.includes(p.ClassName) || p.ClassName === 'MeshPart')) throw new Error('SplitApartAsync: only PartOperations and MeshParts can be split');
    if (p.ClassName === 'NegateOperation') throw new Error('SplitApartAsync: a NegateOperation is not supported');
    check(p, 'SplitApartAsync');
    const s = partSolid(p), bodies = bodiesOf(s.mesh);
    if (bodies.length < 2) return;
    const cls = p.ClassName === 'MeshPart' ? 'MeshPart' : 'UnionOperation';
    for (const b of bodies) {
      const r = resultPart(dm, cls, p, b, s.palette, [], { ...o, CollisionFidelity: opts.CollisionFidelity || p.props.CollisionFidelity, RenderFidelity: opts.RenderFidelity || p.props.RenderFidelity });
      if (cls === 'UnionOperation') { r.props.ChildData = p.props.ChildData; r.props.UsePartColor = p.props.UsePartColor; }
      if (cls === 'MeshPart') { r.props.Color = p.props.Color; r.props.PartColors = p.props.PartColors; } // (its own face colours, untinted, as it had them)
      out.push({ Instance: r, Index: i + 1 });
    }
  });
  return out;
}

// ---- Voronoi cells
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** The box lo..hi as faces { pts, tag } (tags -1..-6), each counter-clockwise about its outward normal. */
function boxFaces(lo, hi) {
  const c = (x, y, z) => [x ? hi[0] : lo[0], y ? hi[1] : lo[1], z ? hi[2] : lo[2]];
  return [
    [c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)], [c(0, 0, 0), c(0, 0, 1), c(0, 1, 1), c(0, 1, 0)],
    [c(0, 1, 0), c(0, 1, 1), c(1, 1, 1), c(1, 1, 0)], [c(0, 0, 0), c(1, 0, 0), c(1, 0, 1), c(0, 0, 1)],
    [c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], [c(0, 0, 0), c(0, 1, 0), c(1, 1, 0), c(1, 0, 0)],
  ].map((pts, i) => ({ pts, tag: -1 - i }));
}
/** A convex polyhedron (faces) cut by the plane n.x = w, keeping n.x <= w; the cut's face takes `tag`. */
function clip(faces, n, w, tag, eps) {
  const out = [], cap = [];
  for (const f of faces) {
    const res = [], P = f.pts;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], da = dot(n, a) - w, db = dot(n, b) - w;
      if (da <= eps) { res.push(a); if (da >= -eps) cap.push(a); }
      if ((da < -eps && db > eps) || (da > eps && db < -eps)) { const t = da / (da - db), p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; res.push(p); cap.push(p); }
    }
    if (res.length >= 3) out.push({ pts: res, tag: f.tag });
  }
  const pts = [];
  for (const p of cap) if (!pts.some(q => Math.abs(q[0] - p[0]) <= eps && Math.abs(q[1] - p[1]) <= eps && Math.abs(q[2] - p[2]) <= eps)) pts.push(p);
  if (pts.length >= 3) {
    const ctr = [0, 1, 2].map(k => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    const u = norm(Math.abs(n[0]) < 0.9 ? cross(n, [1, 0, 0]) : cross(n, [0, 1, 0])), v = cross(norm(n), u);
    pts.sort((p, q) => Math.atan2(dot(sub(p, ctr), v), dot(sub(p, ctr), u)) - Math.atan2(dot(sub(q, ctr), v), dot(sub(q, ctr), u)));
    out.push({ pts, tag });
  }
  return out.length >= 4 ? out : [];
}
/** Site i's Voronoi cell among `sites`, inside the box lo..hi: faces { pts, tag } (tag: the other site's index, or a box face's negative). */
function voronoiCell(i, sites, lo, hi, eps) {
  let faces = boxFaces(lo, hi);
  const s = sites[i], far = () => { let r = 0; for (const f of faces) for (const p of f.pts) r = Math.max(r, dot(sub(p, s), sub(p, s))); return Math.sqrt(r); };
  const order = sites.map((q, j) => [j, dot(sub(q, s), sub(q, s))]).filter(([j]) => j !== i).sort((a, b) => a[1] - b[1]);
  let R = far();
  for (const [j, d2] of order) {
    const d = Math.sqrt(d2);
    if (d / 2 > R + eps) break; // (this plane and every later one lie beyond the cell)
    if (d <= eps) { if (j < i) return []; continue; } // (a repeated site: its first one has the cell)
    const q = sites[j], n = sub(q, s), w = dot(n, [(s[0] + q[0]) / 2, (s[1] + q[1]) / 2, (s[2] + q[2]) / 2]);
    faces = clip(faces, n, w, j, eps * d);
    if (!faces.length) return [];
    R = far();
  }
  return faces;
}

/** GeometryService:FragmentAsync. `sites`: world Vector3s, or lists of them (one piece of all their cells). Returns [{ Instance, Index }]. */
export function fragment(dm, part, sites, opts = {}) {
  check(part, 'FragmentAsync');
  const o = options(opts), cf = part.props.CFrame, base = partSolid(part), ex = extent(base.mesh);
  const pts = [], group = [], nested = sites.some(s => Array.isArray(s));
  sites.forEach((s, g) => { for (const v of Array.isArray(s) ? s : [s]) { if (!(v instanceof V3)) throw new Error('FragmentAsync: sites must be Vector3s'); pts.push(toLocal(cf, [v.x, v.y, v.z])); group.push(g); } });
  if (!pts.length) return [];
  // A block's cells inside its box are its pieces; any other shape's are cut from it, the cells' box a little bigger
  // than its (so their faces don't lie on its).
  const block = (part.ClassName === 'Part' || part.ClassName === 'SpawnLocation') && (part.props.Shape || 'Block') === 'Block';
  const scale = Math.hypot(...ex.size), eps = scale * 1e-9, pad = block ? 0 : scale * 0.01;
  const lo = ex.centre.map((c, k) => c - ex.size[k] / 2 - pad), hi = ex.centre.map((c, k) => c + ex.size[k] / 2 + pad);
  const cells = pts.map((_, i) => voronoiCell(i, pts, lo, hi, eps)), out = [];
  for (let g = 0; g < sites.length; g++) {
    const polys = [];
    pts.forEach((_, i) => { if (group[i] === g) for (const f of cells[i]) if (f.tag < 0 || group[f.tag] !== g) polys.push(f.pts); });
    if (!polys.length) continue;
    let mesh = meshFromPolygons(polys, scale * 1e-7);
    if (!block) {
      mesh = booleanMesh('intersect', partSolid(part).mesh, mesh, q => q, () => 0);
      if (!mesh.faces.size) continue;
    }
    const fid = nested && (Array.isArray(sites[g]) ? sites[g].length : 1) < 2 ? 'Hull' : o.CollisionFidelity;
    for (const b of o.SplitApart ? bodiesOf(mesh) : [mesh]) out.push({ Instance: resultPart(dm, 'MeshPart', part, b, base.palette, [], { ...o, CollisionFidelity: fid }), Index: g + 1 });
  }
  return out;
}

/**
 * GeometryService:GenerateFragmentSites: the docs' Luau replacement ("nearly identical"), ported: a jittered grid in the
 * part's extents (SiteSpacing, else (volume / 5)^(1/3)); with Origin and Radius, a grid about the Origin (spacing Radius / 2),
 * the sites beyond the Radius gathered into a first inner list. `warn` takes the docs' warning (Origin without Radius).
 */
export function fragmentSites(part, { SiteSpacing = null, Origin = null, Radius = null } = {}, random = Math.random, warn = () => {}) {
  check(part, 'GenerateFragmentSites');
  const RANDOMNESS_MULTIPLIER = 1.0;
  if ((Origin && Radius == null) || (Radius != null && !Origin)) { warn('Either both origin and radius should be provided, or neither.'); return []; }
  const isLocalized = Radius != null, pcf = boxCFrame(part), S = part.props.Size;
  const spacing = SiteSpacing != null ? SiteSpacing : isLocalized ? Radius * 0.5 : Math.pow(S.x * S.y * S.z / 5, 1 / 3);
  let dims, centre;
  if (isLocalized) { const g = Math.ceil(Radius * 2 / spacing) + 3; dims = [g, g, g]; centre = toLocal(pcf, [Origin.x, Origin.y, Origin.z]); }
  else { dims = [Math.ceil(S.x / spacing), Math.ceil(S.y / spacing), Math.ceil(S.z / spacing)]; centre = [0, 0, 0]; }
  const start = [0, 1, 2].map(k => centre[k] - dims[k] * spacing * 0.5 + spacing * 0.5);
  const innerJitter = spacing * 0.5 * RANDOMNESS_MULTIPLIER, outerJitter = Math.min(spacing * 0.5 * 0.866, innerJitter);
  const flat = [];
  for (let x = 0; x <= dims[0] - 1; x++) for (let y = 0; y <= dims[1] - 1; y++) for (let z = 0; z <= dims[2] - 1; z++) {
    const outer = x === 0 || x === dims[0] - 1 || y === 0 || y === dims[1] - 1 || z === 0 || z === dims[2] - 1;
    const j = outer && isLocalized ? outerJitter : innerJitter;
    const jit = [(random() - 0.5) * 2 * j, (random() - 0.5) * 2 * j, (random() - 0.5) * 2 * j];
    flat.push([start[0] + x * spacing + jit[0], start[1] + y * spacing + jit[1], start[2] + z * spacing + jit[2]]);
  }
  const world = l => new V3(...toWorld(pcf, l));
  if (!isLocalized) return flat.map(world);
  const inside = [], rest = [];
  for (const l of flat) { const w = world(l); (Math.hypot(w.x - Origin.x, w.y - Origin.y, w.z - Origin.z) < Radius ? inside : rest).push(w); }
  return [rest, ...inside];
}

// ---- convex hulls and sweeps
/** The convex hull of points ([x, y, z]) as triangles [a, b, c] (indices into the returned points), wound outward. */
export function convexHull(points, tol) {
  const P = [];
  for (const p of points) if (!P.some(q => Math.abs(q[0] - p[0]) <= tol && Math.abs(q[1] - p[1]) <= tol && Math.abs(q[2] - p[2]) <= tol)) P.push(p);
  if (P.length < 4) throw new Error('the shape is flat: it has no hull');
  const far = (from, f) => P.reduce((b, p, i) => f(p) > f(P[b]) ? i : b, from);
  const i0 = 0, i1 = far(0, p => dot(sub(p, P[i0]), sub(p, P[i0])));
  const lineD = p => { const c = cross(sub(P[i1], P[i0]), sub(p, P[i0])); return dot(c, c); };
  const i2 = far(0, lineD);
  const pn = cross(sub(P[i1], P[i0]), sub(P[i2], P[i0])), planeD = p => Math.abs(dot(pn, sub(p, P[i0])));
  const i3 = far(0, planeD);
  if (lineD(P[i2]) <= tol * tol || planeD(P[i3]) <= tol * Math.hypot(...pn)) throw new Error('the shape is flat: it has no hull');
  const inside = [0, 1, 2].map(k => (P[i0][k] + P[i1][k] + P[i2][k] + P[i3][k]) / 4);
  const face = (a, b, c) => { let n = cross(sub(P[b], P[a]), sub(P[c], P[a])); if (dot(n, sub(inside, P[a])) > 0) { [b, c] = [c, b]; n = n.map(x => -x); } const nn = norm(n); return { v: [a, b, c], n: nn, d: dot(nn, P[a]) }; };
  let faces = [face(i0, i1, i2), face(i0, i1, i3), face(i0, i2, i3), face(i1, i2, i3)];
  for (let i = 0; i < P.length; i++) {
    if (i === i0 || i === i1 || i === i2 || i === i3) continue;
    const vis = faces.filter(f => dot(f.n, P[i]) - f.d > tol);
    if (!vis.length) continue;
    const edges = new Set(vis.flatMap(f => [[0, 1], [1, 2], [2, 0]].map(([a, b]) => f.v[a] + ',' + f.v[b])));
    const horizon = [...edges].filter(e => { const [a, b] = e.split(','); return !edges.has(b + ',' + a); });
    faces = faces.filter(f => !vis.includes(f));
    for (const e of horizon) {
      const [a, b] = e.split(',').map(Number), n = norm(cross(sub(P[b], P[a]), sub(P[i], P[a])));
      faces.push({ v: [a, b, i], n, d: dot(n, P[a]) });
    }
  }
  return { points: P, triangles: faces.map(f => f.v) };
}
function hullMesh(points, tol) {
  const { points: P, triangles } = convexHull(points, tol), m = new BMesh(), used = new Map();
  const vert = i => used.get(i) || used.set(i, m.addVert(vec3(...P[i]))).get(i);
  for (const t of triangles) m.addFace(t.map(vert), { materialIndex: 0 });
  m.computeNormals();
  return m;
}
/** GeometryService:SweepPartAsync: one MeshPart, at the part's CFrame. */
export function sweep(dm, part, cframes, opts = {}) {
  check(part, 'SweepPartAsync');
  if (!cframes.length || !cframes.every(c => c instanceof CF)) throw new Error('SweepPartAsync: a list of CFrames was expected');
  const o = options(opts), s = partSolid(part), cf = part.props.CFrame, own = [...s.mesh.verts.values()].map(v => [v.co.x, v.co.y, v.co.z]);
  const at = c => own.map(p => toLocal(cf, toWorld(c, p))), ex = extent(s.mesh), tol = Math.hypot(...ex.size) * 1e-7;
  let mesh;
  if (cframes.length === 1) mesh = hullMesh(at(cframes[0]), tol);
  else for (let k = 0; k < cframes.length - 1; k++) {
    const h = hullMesh([...at(cframes[k]), ...at(cframes[k + 1])], tol);
    mesh = mesh ? booleanMesh('union', mesh, h, q => q, () => 0) : h;
  }
  return resultPart(dm, 'MeshPart', part, mesh, [s.palette[0]], [], o);
}

// ---- constraints
/** The nearest distance from point q to a mesh's surface (its triangles). */
function surfaceDistance(mesh, q) {
  let best = Infinity;
  for (const f of mesh.faces.values()) {
    const p = mesh.facePoints(f).map(v => [v.x, v.y, v.z]);
    for (let i = 1; i < p.length - 1; i++) best = Math.min(best, triangleDistance(q, p[0], p[i], p[i + 1]));
  }
  return best;
}
// Ericson, Real-Time Collision Detection 5.1.5: the closest point of a triangle.
function triangleDistance(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  const at = (u, v) => { const q = [a[0] + ab[0] * u + ac[0] * v, a[1] + ab[1] * u + ac[1] * v, a[2] + ab[2] * u + ac[2] * v]; return Math.hypot(...sub(p, q)); };
  if (d1 <= 0 && d2 <= 0) return at(0, 0);
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return at(1, 0);
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0);
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return at(0, 1);
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6));
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return at(1 - w, w); }
  const den = 1 / (va + vb + vc);
  return at(vb * den, vc * den);
}
function descendants(root) { const out = [], walk = i => { for (const c of i.children) { out.push(c); walk(c); } }; walk(root); return out; }
const half = p => [p.props.Size.x / 2, p.props.Size.y / 2, p.props.Size.z / 2];
/**
 * GeometryService:CalculateConstraintsToPreserve: recommendations, as the docs' tables give them. An attachment of the
 * source goes to the result whose surface is nearest it, unless that surface is more than `tolerance` farther from it
 * than the source's was (then its Parent, and its constraints', is nil); constraints parented to the source follow it.
 * WeldConstraints and NoCollisionConstraints joining the source: one each for every result (weldConstraintPreserve All),
 * none (None), or the results touching the other part (Touching). (The NoCollision keys come under both the reference's
 * names, NoCollisionConstraintParent/Part0/Part1, and the guide's sample's, NoCollisionParent/Part0/Part1.)
 */
export function constraintsToPreserve(dm, source, dest, { tolerance = 0.1, weldConstraintPreserve = 'All', dropAttachmentsWithoutConstraints = true } = {}) {
  if (!source || !isA(source.ClassName, 'BasePart')) throw new Error('CalculateConstraintsToPreserve: source must be a BasePart');
  const results = dest.filter(d => d && isA(d.ClassName, 'BasePart')), all = descendants(dm.game), out = [];
  const solids = new Map(), solidOf = p => solids.get(p) || solids.set(p, canTake(p) ? partSolid(p).mesh : null).get(p);
  const distance = (p, w) => { const m = solidOf(p); if (!m) return Infinity; const l = toLocal(p.props.CFrame, w); return surfaceDistance(m, l); };
  for (const att of source.children.filter(c => c.ClassName === 'Attachment')) {
    const cf = source.props.CFrame.mul(att.props.CFrame), w = [cf.x, cf.y, cf.z], d0 = distance(source, w);
    let best = null, bd = Infinity;
    for (const r of results) { const d = distance(r, w); if (d < bd) { bd = d; best = r; } }
    const parent = best && Math.abs(bd - d0) <= tolerance ? best : null;
    const users = all.filter(c => isA(c.ClassName, 'Constraint') && (c.props.Attachment0 === att || c.props.Attachment1 === att));
    if (!users.length) { out.push({ Attachment: att, AttachmentParent: dropAttachmentsWithoutConstraints ? null : parent }); continue; }
    for (const c of users) out.push({ Attachment: att, Constraint: c, AttachmentParent: parent, ConstraintParent: parent && (c.parent === source ? parent : c.parent) });
  }
  const touching = (a, b) => obbOverlap(boxCFrame(a).m, half(a).map(h => h + 0.01), boxCFrame(b).m, half(b));
  const pair = (c, keys, mode) => {
    const [p0, p1] = [c.props.Part0, c.props.Part1], other = p0 === source ? p1 : p0;
    const swap = r => [p0 === source ? r : p0, p1 === source ? r : p1];
    if (mode === 'None' || !results.length) { out.push(Object.fromEntries([[keys[0], c], [keys[1], null], [keys[2], p0], [keys[3], p1]])); return; }
    for (const r of results) {
      const keep = mode === 'All' || (other && touching(r, other)), [a, b] = swap(r), item = Object.fromEntries([[keys[0], c], [keys[1], keep ? r : null], [keys[2], a], [keys[3], b]]);
      if (keys[0] === 'NoCollisionConstraint') Object.assign(item, { NoCollisionParent: item.NoCollisionConstraintParent, NoCollisionPart0: a, NoCollisionPart1: b });
      out.push(item);
    }
  };
  for (const c of all) {
    if (c.ClassName === 'WeldConstraint' && (c.props.Part0 === source || c.props.Part1 === source)) pair(c, ['WeldConstraint', 'WeldConstraintParent', 'WeldConstraintPart0', 'WeldConstraintPart1'], weldConstraintPreserve);
    else if (c.ClassName === 'NoCollisionConstraint' && (c.props.Part0 === source || c.props.Part1 === source)) pair(c, ['NoCollisionConstraint', 'NoCollisionConstraintParent', 'NoCollisionConstraintPart0', 'NoCollisionConstraintPart1'], 'All');
  }
  return out;
}
