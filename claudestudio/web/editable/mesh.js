// EditableMesh's geometry (classes/EditableMesh.yaml): vertices, faces (triangles and quads) and per-corner normal, UV
// and colour ids, with the docs' rules:
// - AddFace(vertices): a corner whose vertex already belongs to a face reuses that face's normal, UV and colour ids;
//   otherwise new ones: an automatic normal, UV (0, 0), white with alpha 1.
// - An automatic normal (AddNormal() with no value, ResetNormal) is worked out from the faces using it (their normals,
//   weighted by area).
// - RemoveFace leaves its vertices and attributes; RemoveUnused removes what no face uses and returns the ids.
// - A fixed-size mesh (FixedSize) can change values but not add or remove vertices, faces or attributes.
// - At most 60,000 vertices.
// - RaycastLocal and FindClosestPointOnSurface: the face, the point, its barycentric coordinates and the three vertices
//   they weigh (a quad: the triangle of it that was hit).
// OURS:
// - IDs are numbers: an index times 8 plus the kind (1 vertex, 2 face, 3 normal, 4 UV, 5 colour, 6 bone); IdDebugString
//   is the kind's letter and the index ("v12", "f3").
// - Triangulate splits a quad along its shorter diagonal.
// - Getting a removed or unknown id is an error naming it.
export const MAX_VERTICES = 60000;
const KIND = { 1: 'v', 2: 'f', 3: 'n', 4: 'u', 5: 'c', 6: 'b' };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];

export class EditMesh {
  constructor({ fixed = false } = {}) {
    this.fixed = fixed;
    this.next = 1;
    this.verts = new Map(); this.faces = new Map(); this.normals = new Map(); this.uvs = new Map(); this.colors = new Map(); this.bones = new Map();
    this.vfaces = new Map(); // vertex id -> Set of face ids
    this.version = 0;
  }
  id(kind) { return this.next++ * 8 + kind; }
  kind(id) { return typeof id === 'number' ? id % 8 : 0; }
  debug(id) { return KIND[this.kind(id)] ? KIND[this.kind(id)] + Math.floor(id / 8) : 'invalid'; }
  growable(what) { if (this.fixed) throw new Error(`${what}: this EditableMesh is fixed-size (its vertices and faces can change, not be added or removed)`); }
  touch() { this.version++; }
  // ---- elements
  need(map, id, what, name) { const v = map.get(id); if (v === undefined) throw new Error(`${what}: ${this.debug(id)} is not a ${name} of this mesh`); return v; }
  addVertex(p) {
    this.growable('AddVertex');
    if (this.verts.size >= MAX_VERTICES) throw new Error(`AddVertex: the mesh already has ${MAX_VERTICES} vertices`);
    const id = this.id(1); this.verts.set(id, { p: [...p] }); this.touch(); return id;
  }
  addNormal(n) { this.growable('AddNormal'); const id = this.id(3); this.normals.set(id, { n: n ? [...n] : null }); this.touch(); return id; }
  addUV(uv) { this.growable('AddUV'); const id = this.id(4); this.uvs.set(id, [...uv]); this.touch(); return id; }
  addColor(c, a = 1) { this.growable('AddColor'); const id = this.id(5); this.colors.set(id, { c: [...c], a }); this.touch(); return id; }
  // A new face: the attributes each corner takes (the docs' automatic assignment).
  corner(v) {
    for (const f of this.vfaces.get(v) || []) { const F = this.faces.get(f), k = F.v.indexOf(v); if (k >= 0) return [F.n[k], F.u[k], F.c[k]]; }
    const n = this.id(3), u = this.id(4), c = this.id(5);
    this.normals.set(n, { n: null }); this.uvs.set(u, [0, 0]); this.colors.set(c, { c: [1, 1, 1], a: 1 });
    return [n, u, c];
  }
  addFace(vids, what = 'AddFace') {
    this.growable(what);
    if (vids.length !== 3 && vids.length !== 4) throw new Error(`${what}: a face has 3 or 4 vertices, not ${vids.length}`);
    for (const v of vids) this.need(this.verts, v, what, 'vertex');
    const F = { v: [...vids], n: [], u: [], c: [] };
    for (const v of vids) { const [n, u, c] = this.corner(v); F.n.push(n); F.u.push(u); F.c.push(c); }
    const id = this.id(2); this.faces.set(id, F);
    for (const v of vids) { let s = this.vfaces.get(v); if (!s) this.vfaces.set(v, s = new Set()); s.add(id); }
    this.touch(); return id;
  }
  removeFace(f) { this.growable('RemoveFace'); const F = this.need(this.faces, f, 'RemoveFace', 'face'); for (const v of F.v) this.vfaces.get(v)?.delete(f); this.faces.delete(f); this.touch(); }
  setFaceVertices(f, vids) {
    const F = this.need(this.faces, f, 'SetFaceVertices', 'face');
    if (vids.length !== 3 && vids.length !== 4) throw new Error(`SetFaceVertices: a face has 3 or 4 vertices, not ${vids.length}`);
    if (vids.length !== F.v.length) this.growable('SetFaceVertices');
    for (const v of vids) this.need(this.verts, v, 'SetFaceVertices', 'vertex');
    for (const v of F.v) this.vfaces.get(v)?.delete(f);
    const n = [], u = [], c = [];
    vids.forEach((v, k) => { if (k < F.v.length) { n.push(F.n[k]); u.push(F.u[k]); c.push(F.c[k]); } else { const [a, b, d] = this.corner(v); n.push(a); u.push(b); c.push(d); } });
    Object.assign(F, { v: [...vids], n, u, c });
    for (const v of vids) { let s = this.vfaces.get(v); if (!s) this.vfaces.set(v, s = new Set()); s.add(f); }
    this.touch();
  }
  setFaceAttr(f, which, ids, map, name) {
    const F = this.need(this.faces, f, 'SetFace' + name + 's', 'face');
    if (ids.length !== F.v.length) throw new Error(`SetFace${name}s: the face has ${F.v.length} corners, not ${ids.length}`);
    for (const id of ids) this.need(map, id, 'SetFace' + name + 's', name.toLowerCase());
    F[which] = [...ids]; this.touch();
  }
  vertexFace(v, f, which, what) { const F = this.need(this.faces, f, what, 'face'), k = F.v.indexOf(v); if (k < 0) throw new Error(`${what}: ${this.debug(v)} isn't a corner of ${this.debug(f)}`); return [F, k]; }
  // ---- normals
  faceNormal(F) { // area-weighted (Newell's method: works for quads)
    let n = [0, 0, 0];
    for (let k = 0; k < F.v.length; k++) { const a = this.verts.get(F.v[k]).p, b = this.verts.get(F.v[(k + 1) % F.v.length]).p; n = add(n, [(a[1] - b[1]) * (a[2] + b[2]), (a[2] - b[2]) * (a[0] + b[0]), (a[0] - b[0]) * (a[1] + b[1])]); }
    return scale(n, 0.5);
  }
  normalOf(id) {
    const N = this.normals.get(id);
    if (!N) return null;
    if (N.n) return N.n;
    let s = [0, 0, 0];
    for (const F of this.faces.values()) if (F.n.includes(id)) s = add(s, this.faceNormal(F));
    const l = len(s); return l > 0 ? scale(s, 1 / l) : [0, 1, 0];
  }
  // ---- queries
  bounds() {
    if (!this.verts.size) return { min: [0, 0, 0], max: [0, 0, 0] };
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const { p } of this.verts.values()) for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], p[k]); max[k] = Math.max(max[k], p[k]); }
    return { min, max };
  }
  // Each face's triangles: [faceId, [v0, v1, v2], [corner indexes]].
  *triangles() {
    for (const [f, F] of this.faces) {
      yield [f, [F.v[0], F.v[1], F.v[2]], [0, 1, 2]];
      if (F.v.length === 4) yield [f, [F.v[0], F.v[2], F.v[3]], [0, 2, 3]];
    }
  }
  raycast(o, d) {
    let best = null;
    for (const [f, vs] of this.triangles()) {
      const [a, b, c] = vs.map(v => this.verts.get(v).p), e1 = sub(b, a), e2 = sub(c, a), p = cross(d, e2), det = dot(e1, p);
      if (Math.abs(det) < 1e-12) continue;
      const inv = 1 / det, s = sub(o, a), u = dot(s, p) * inv; if (u < 0 || u > 1) continue;
      const q = cross(s, e1), v = dot(d, q) * inv; if (v < 0 || u + v > 1) continue;
      const t = dot(e2, q) * inv; if (t < 0 || (best && t >= best.t)) continue;
      best = { t, f, point: add(o, scale(d, t)), bary: [1 - u - v, u, v], vs };
    }
    return best;
  }
  closestOnSurface(pt) {
    let best = null;
    for (const [f, vs] of this.triangles()) {
      const [a, b, c] = vs.map(v => this.verts.get(v).p), [q, bary] = closestOnTriangle(pt, a, b, c), d = len(sub(pt, q));
      if (!best || d < best.d) best = { d, f, point: q, bary, vs };
    }
    return best;
  }
  closestVertex(pt) { let best = 0, bd = Infinity; for (const [id, { p }] of this.verts) { const d = len(sub(pt, p)); if (d < bd) { bd = d; best = id; } } return best; }
  within(c, r) { const out = []; for (const [id, { p }] of this.verts) if (len(sub(c, p)) <= r) out.push(id); return out; }
  adjacentVertices(v) { const out = new Set(); for (const f of this.vfaces.get(v) || []) { const V = this.faces.get(f).v, k = V.indexOf(v); out.add(V[(k + 1) % V.length]); out.add(V[(k + V.length - 1) % V.length]); } out.delete(v); return [...out]; }
  adjacentFaces(f) {
    const F = this.need(this.faces, f, 'GetAdjacentFaces', 'face'), out = new Set();
    for (let k = 0; k < F.v.length; k++) { const a = F.v[k], b = F.v[(k + 1) % F.v.length]; for (const g of this.vfaces.get(a) || []) if (g !== f && this.vfaces.get(b)?.has(g)) out.add(g); }
    return [...out];
  }
  // ---- whole-mesh edits
  mergeVertices(tol) {
    const ids = [...this.verts.keys()], map = new Map();
    for (let i = 0; i < ids.length; i++) {
      if (map.has(ids[i])) continue;
      const p = this.verts.get(ids[i]).p;
      for (let j = i + 1; j < ids.length; j++) if (!map.has(ids[j]) && len(sub(p, this.verts.get(ids[j]).p)) <= tol) map.set(ids[j], ids[i]);
    }
    for (const [from, to] of map) {
      for (const f of this.vfaces.get(from) || []) { const F = this.faces.get(f); F.v = F.v.map(v => v === from ? to : v); let s = this.vfaces.get(to); if (!s) this.vfaces.set(to, s = new Set()); s.add(f); }
      this.vfaces.delete(from); this.verts.delete(from);
    }
    if (map.size) this.touch();
    return map;
  }
  removeUnused() {
    this.growable('RemoveUnused');
    const used = new Set();
    for (const F of this.faces.values()) for (const k of ['v', 'n', 'u', 'c']) F[k].forEach(i => used.add(i));
    const gone = [];
    for (const m of [this.verts, this.normals, this.uvs, this.colors]) for (const id of [...m.keys()]) if (!used.has(id)) { m.delete(id); this.vfaces.delete(id); gone.push(id); }
    if (gone.length) this.touch();
    return gone;
  }
  triangulate() {
    for (const [f, F] of [...this.faces]) {
      if (F.v.length !== 4) continue;
      const P = F.v.map(v => this.verts.get(v).p), diag02 = len(sub(P[0], P[2])) <= len(sub(P[1], P[3]));
      const [A, B] = diag02 ? [[0, 1, 2], [0, 2, 3]] : [[0, 1, 3], [1, 2, 3]];
      const part = ks => ({ v: ks.map(k => F.v[k]), n: ks.map(k => F.n[k]), u: ks.map(k => F.u[k]), c: ks.map(k => F.c[k]) });
      const all = [...F.v], G = part(B), g = this.id(2);
      Object.assign(F, part(A));
      this.faces.set(g, G);
      for (const v of G.v) { let s = this.vfaces.get(v); if (!s) this.vfaces.set(v, s = new Set()); s.add(g); }
      for (const v of all) if (!F.v.includes(v)) this.vfaces.get(v)?.delete(f); // (the corner the first half lost)
    }
    this.touch();
  }
  clear() { this.growable('Clear'); for (const m of [this.verts, this.faces, this.normals, this.uvs, this.colors, this.vfaces]) m.clear(); this.touch(); }
  clone(fixed = this.fixed) {
    const m = new EditMesh({ fixed });
    m.next = this.next;
    for (const [k, v] of this.verts) m.verts.set(k, { p: [...v.p] });
    for (const [k, F] of this.faces) m.faces.set(k, { v: [...F.v], n: [...F.n], u: [...F.u], c: [...F.c] });
    for (const [k, v] of this.normals) m.normals.set(k, { n: v.n ? [...v.n] : null });
    for (const [k, v] of this.uvs) m.uvs.set(k, [...v]);
    for (const [k, v] of this.colors) m.colors.set(k, { c: [...v.c], a: v.a });
    for (const [k, s] of this.vfaces) m.vfaces.set(k, new Set(s));
    return m;
  }
  // The triangles to draw: per corner positions, normals, UVs (v flipped for the renderer's textures) and colours.
  // UNSURE: which way Roblox's EditableMesh v runs. Ours runs up (UV (0, 0) is the picture's bottom-left, as Blender and
  // OBJ files have it); Roblox's docs don't say, and two DevForum threads read 2026-12-13 don't settle it. A plane with
  // a marked EditableImage pixel, looked at in Roblox Studio, would.
  renderArrays() {
    const positions = [], normals = [], uvs = [], colors = [];
    const cache = new Map(), nrm = id => { if (!cache.has(id)) cache.set(id, this.normalOf(id) || [0, 1, 0]); return cache.get(id); };
    for (const [f, vs, ks] of this.triangles()) {
      const F = this.faces.get(f);
      for (let i = 0; i < 3; i++) {
        const k = ks[i]; positions.push(...this.verts.get(vs[i]).p); normals.push(...nrm(F.n[k]));
        const uv = this.uvs.get(F.u[k]) || [0, 0]; uvs.push(uv[0], 1 - uv[1]);
        const c = this.colors.get(F.c[k]) || { c: [1, 1, 1], a: 1 }; colors.push(c.c[0], c.c[1], c.c[2], c.a);
      }
    }
    return { positions, normals, uvs, colors };
  }
}

// The point of triangle abc nearest p, and its barycentric coordinates (Ericson, Real-Time Collision Detection 5.1.5).
function closestOnTriangle(p, a, b, c) {
  const ab = sub(b, a), ac = sub(c, a), ap = sub(p, a), d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return [a, [1, 0, 0]];
  const bp = sub(p, b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return [b, [0, 1, 0]];
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return [add(a, scale(ab, v)), [1 - v, v, 0]]; }
  const cp = sub(p, c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return [c, [0, 0, 1]];
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return [add(a, scale(ac, w)), [1 - w, 0, w]]; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); return [add(b, scale(sub(c, b), w)), [0, 1 - w, w]]; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return [add(a, add(scale(ab, v), scale(ac, w))), [1 - v - w, v, w]];
}
