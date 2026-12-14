// Spatial queries' geometry, engine-free (WorldRoot:GetPartBoundsInBox, GetPartBoundsInRadius, GetPartsInPart;
// BasePart:GetTouchingParts; web/datamodel.js uses it; node tests run it as is).
// - Bounding-box queries test a part's box (its Size in its CFrame, whatever its shape: "the volume of parts'
//   bounding boxes rather than their actual occupied volume"): oriented box against oriented box by separating axes,
//   a sphere against a box by its closest point.
// - Exact queries test the parts' shapes: Block, Ball (the smallest size axis its diameter), Cylinder (along X, the
//   smaller of Y and Z its diameter), Wedge (sloped face to -Z, rising to the back top edge), CornerWedge (a pyramid on
//   the bottom face, its apex over the front-right corner), as convex solids by GJK
//   on their support functions; MeshParts and unions by their collision geometry once the renderer has their
//   triangles (meshSolid): CollisionFidelity Box their box, Hull the hull of their vertices, Default and
//   PreciseConvexDecomposition the triangles themselves (a solid meets the mesh when it meets one of its triangles or,
//   the mesh closed, lies inside it). OURS: a mesh not loaded yet as its box; a contact counts
//   when the solids overlap by more than `shrink` studs (faces merely touching don't; between two meshes, touching
//   triangles count).
// CFrames: m = [x, y, z, R00, R01, R02, R10, R11, R12, R20, R21, R22] (rows), as web/cframe.js.

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const neg = a => [-a[0], -a[1], -a[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const axis = (m, k) => [m[3 + k], m[6 + k], m[9 + k]]; // the k-th column: right, up, back
const pos = m => [m[0], m[1], m[2]];

/** Do two oriented boxes overlap? (centres, half sizes, CFrame rotation columns). Separating axes. */
export function obbOverlap(mA, hA, mB, hB) {
  const A = [axis(mA, 0), axis(mA, 1), axis(mA, 2)], B = [axis(mB, 0), axis(mB, 1), axis(mB, 2)], t = sub(pos(mB), pos(mA));
  const axes = [...A, ...B];
  for (const a of A) for (const b of B) { const c = cross(a, b); if (len(c) > 1e-9) axes.push(c); }
  for (const L of axes) {
    const ra = Math.abs(dot(A[0], L)) * hA[0] + Math.abs(dot(A[1], L)) * hA[1] + Math.abs(dot(A[2], L)) * hA[2];
    const rb = Math.abs(dot(B[0], L)) * hB[0] + Math.abs(dot(B[1], L)) * hB[1] + Math.abs(dot(B[2], L)) * hB[2];
    if (Math.abs(dot(t, L)) > ra + rb) return false;
  }
  return true;
}
/** Does a sphere (centre c, radius r) meet an oriented box? */
export function sphereObb(c, r, m, h) {
  const d = sub(c, pos(m));
  let q = 0;
  for (let k = 0; k < 3; k++) { const x = dot(d, axis(m, k)), e = Math.max(Math.abs(x) - h[k], 0); q += e * e; }
  return q <= r * r;
}

/** A part's solid for GJK: its world support function. kind: Block, Ball, Cylinder, Wedge, CornerWedge (others: Block). */
export function solid(kind, m, size) {
  const h = [size[0] / 2, size[1] / 2, size[2] / 2], c = pos(m), R = [axis(m, 0), axis(m, 1), axis(m, 2)];
  const toLocal = d => [dot(d, R[0]), dot(d, R[1]), dot(d, R[2])];
  const toWorld = l => [0, 1, 2].map(k => c[k] + R[0][k] * l[0] + R[1][k] * l[1] + R[2][k] * l[2]);
  const sg = v => (v >= 0 ? 1 : -1);
  if (kind === 'Ball') {
    const r = Math.min(h[0], h[1], h[2]);
    return { centre: c, support: d => { const l = len(d) || 1; return [c[0] + d[0] / l * r, c[1] + d[1] / l * r, c[2] + d[2] / l * r]; } };
  }
  if (kind === 'Cylinder') {
    const r = Math.min(h[1], h[2]);
    return { centre: c, support: d => { const l = toLocal(d), q = Math.hypot(l[1], l[2]); return toWorld([sg(l[0]) * h[0], q > 1e-12 ? l[1] / q * r : 0, q > 1e-12 ? l[2] / q * r : 0]); } };
  }
  if (kind === 'Wedge') {
    const V = [[-1, -1, -1], [1, -1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]].map(v => [v[0] * h[0], v[1] * h[1], v[2] * h[2]]);
    return { centre: toWorld([0, -h[1] / 3, h[2] / 3]), support: d => { const l = toLocal(d); let best = V[0], bd = -Infinity; for (const v of V) { const s = dot(v, l); if (s > bd) { bd = s; best = v; } } return toWorld(best); } };
  }
  if (kind === 'CornerWedge') {
    const V = [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1], [1, 1, -1]].map(v => [v[0] * h[0], v[1] * h[1], v[2] * h[2]]);
    return { centre: toWorld([h[0] / 4, -h[1] / 2, -h[2] / 4]), support: d => { const l = toLocal(d); let best = V[0], bd = -Infinity; for (const v of V) { const s = dot(v, l); if (s > bd) { bd = s; best = v; } } return toWorld(best); } };
  }
  return { centre: c, support: d => { const l = toLocal(d); return toWorld([sg(l[0]) * h[0], sg(l[1]) * h[1], sg(l[2]) * h[2]]); } };
}

/** A mesh's solid: tris (flat x, y, z x 3, in the part's space over its Size: the renderer's collision triangles) in the
 *  world, at CFrame m and size; `hull`: as the hull of its vertices (a convex solid); else { mesh, tris, closed, centre,
 *  lo, hi }. */
export function meshSolid(m, size, tris, closed, hull = false) {
  const c = pos(m), R = [axis(m, 0), axis(m, 1), axis(m, 2)], w = new Float64Array(tris.length), lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < tris.length; i += 3) {
    const l = [tris[i] * size[0], tris[i + 1] * size[1], tris[i + 2] * size[2]];
    for (let k = 0; k < 3; k++) { const v = c[k] + R[0][k] * l[0] + R[1][k] * l[1] + R[2][k] * l[2]; w[i + k] = v; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  }
  const centre = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2];
  if (hull) return { centre, support: d => { let b = 0, bd = -Infinity; for (let i = 0; i < w.length; i += 3) { const s = w[i] * d[0] + w[i + 1] * d[1] + w[i + 2] * d[2]; if (s > bd) { bd = s; b = i; } } return [w[b], w[b + 1], w[b + 2]]; } };
  return { mesh: true, tris: w, closed: !!closed, centre, lo, hi };
}
const triSolid = (w, i) => {
  const a = [w[i], w[i + 1], w[i + 2]], b = [w[i + 3], w[i + 4], w[i + 5]], c = [w[i + 6], w[i + 7], w[i + 8]];
  return { centre: [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], support: d => { const x = dot(a, d), y = dot(b, d), z = dot(c, d); return x >= y && x >= z ? a : y >= z ? b : c; } };
};
const triBox = (w, i) => [0, 1, 2].map(k => [Math.min(w[i + k], w[i + 3 + k], w[i + 6 + k]), Math.max(w[i + k], w[i + 3 + k], w[i + 6 + k])]);
/** Is the point inside the closed mesh? (crossings of a ray from it, counted). */
export function insideMesh(p, M) {
  const dir = [0.5773, 0.5775, 0.5771], w = M.tris;
  if (p[0] < M.lo[0] || p[1] < M.lo[1] || p[2] < M.lo[2] || p[0] > M.hi[0] || p[1] > M.hi[1] || p[2] > M.hi[2]) return false;
  let n = 0;
  for (let i = 0; i < w.length; i += 9) {
    const e1 = [w[i + 3] - w[i], w[i + 4] - w[i + 1], w[i + 5] - w[i + 2]], e2 = [w[i + 6] - w[i], w[i + 7] - w[i + 1], w[i + 8] - w[i + 2]];
    const q = cross(dir, e2), det = dot(e1, q);
    if (Math.abs(det) < 1e-12) continue;
    const t0 = [p[0] - w[i], p[1] - w[i + 1], p[2] - w[i + 2]], u = dot(t0, q) / det;
    if (u < 0 || u > 1) continue;
    const r = cross(t0, e1), v = dot(dir, r) / det;
    if (v < 0 || u + v > 1) continue;
    if (dot(e2, r) / det > 0) n++;
  }
  return n % 2 === 1;
}
// A convex solid's world box (its support along the axes).
const boxOf = A => { const lo = [0, 1, 2].map(k => { const d = [0, 0, 0]; d[k] = -1; return A.support(d)[k]; }), hi = [0, 1, 2].map(k => { const d = [0, 0, 0]; d[k] = 1; return A.support(d)[k]; }); return { lo, hi }; };
/** Do two solids (convex, or meshes from meshSolid) overlap by more than `shrink` studs? */
export function overlapAny(A, B, shrink = 1e-3) {
  if (!A.mesh && !B.mesh) return solidsOverlap(A, B, shrink);
  if (A.mesh && !B.mesh) return overlapAny(B, A, shrink);
  if (!A.mesh) { // a convex solid (shrunk) against each triangle; or inside the mesh
    const bx = boxOf(A);
    for (let i = 0; i < B.tris.length; i += 9) {
      const t = triBox(B.tris, i);
      if (t.some(([l, h], k) => h < bx.lo[k] + shrink || l > bx.hi[k] - shrink)) continue;
      if (solidsOverlap(A, triSolid(B.tris, i), shrink)) return true;
    }
    return B.closed && insideMesh(A.centre, B);
  }
  // Two meshes: a triangle of each meeting, or one inside the other (its first vertex).
  if ([0, 1, 2].some(k => A.hi[k] < B.lo[k] || B.hi[k] < A.lo[k])) return false;
  for (let i = 0; i < A.tris.length; i += 9) {
    const ta = triBox(A.tris, i);
    if (ta.some(([l, h], k) => h < B.lo[k] || l > B.hi[k])) continue;
    const SA = triSolid(A.tris, i);
    for (let j = 0; j < B.tris.length; j += 9) {
      const tb = triBox(B.tris, j);
      if (tb.some(([l, h], k) => h < ta[k][0] || l > ta[k][1])) continue;
      if (solidsOverlap(SA, triSolid(B.tris, j), 0)) return true;
    }
  }
  return (B.closed && insideMesh([A.tris[0], A.tris[1], A.tris[2]], B)) || (A.closed && insideMesh([B.tris[0], B.tris[1], B.tris[2]], A));
}

/** Do two convex solids overlap by more than `shrink` studs? GJK on the Minkowski difference A - B, A shrunk. */
export function solidsOverlap(A, B, shrink = 1e-3) {
  const sup = d => { const l = len(d) || 1, a = A.support(d), b = B.support(neg(d)); return [a[0] - d[0] / l * shrink - b[0], a[1] - d[1] / l * shrink - b[1], a[2] - d[2] / l * shrink - b[2]]; };
  let d = sub(B.centre, A.centre);
  if (len(d) < 1e-9) d = [1, 0, 0];
  let s = [sup(d)];
  d = neg(s[0]);
  for (let it = 0; it < 64; it++) {
    if (len(d) < 1e-12) return true; // the origin on the simplex
    const a = sup(d);
    if (dot(a, d) < 0) return false; // past the origin's side: separated
    s = [a, ...s];
    const r = nearest(s);
    if (r === true) return true;
    s = r.s; d = r.d;
  }
  return false;
}
// The simplex's feature nearest the origin: { s (the kept points, newest first), d (the next direction) }, or true
// when the origin is inside the tetrahedron.
function nearest(s) {
  const same = (a, b) => dot(a, b) > 0;
  if (s.length === 2) {
    const [a, b] = s, ab = sub(b, a), ao = neg(a);
    if (same(ab, ao)) return { s, d: cross(cross(ab, ao), ab) };
    return { s: [a], d: ao };
  }
  if (s.length === 3) {
    const [a, b, c] = s, ab = sub(b, a), ac = sub(c, a), ao = neg(a), abc = cross(ab, ac);
    if (same(cross(abc, ac), ao)) return same(ac, ao) ? { s: [a, c], d: cross(cross(ac, ao), ac) } : nearest([a, b]);
    if (same(cross(ab, abc), ao)) return nearest([a, b]);
    return same(abc, ao) ? { s, d: abc } : { s: [a, c, b], d: neg(abc) };
  }
  const [a, b, c, dd] = s, ab = sub(b, a), ac = sub(c, a), ad = sub(dd, a), ao = neg(a);
  const abc = cross(ab, ac), acd = cross(ac, ad), adb = cross(ad, ab);
  if (same(abc, ao)) return nearest([a, b, c]);
  if (same(acd, ao)) return nearest([a, c, dd]);
  if (same(adb, ao)) return nearest([a, dd, b]);
  return true;
}

// ---- Shapecasts (WorldRoot:Blockcast, Spherecast, Shapecast): GJK distance with witness points, and conservative
// advancement along the cast. A solid moving along a unit direction u hits B at the first t where they touch; at
// each step the distance d between them and the closing speed s = u . n (n from A's nearest point to B's) give a safe
// advance d / s; s <= 0 means it never gets closer. Parts the shape starts inside are skipped ("does not detect
// BaseParts that initially intersect the shape").

// The point of the simplex (points with their A and B witnesses) nearest the origin: { v, keep, wa, wb }
// (Ericson, Real-Time Collision Detection 5.1: segment, triangle, tetrahedron by Voronoi regions).
function closest(S) {
  const P = S.map(x => x.p);
  if (S.length === 1) return { v: P[0], keep: S, lam: [1] };
  if (S.length === 2) {
    const [a, b] = P, ab = sub(b, a), t = Math.max(0, Math.min(1, -dot(a, ab) / (dot(ab, ab) || 1)));
    if (t <= 0) return { v: a, keep: [S[0]], lam: [1] };
    if (t >= 1) return { v: b, keep: [S[1]], lam: [1] };
    return { v: [a[0] + ab[0] * t, a[1] + ab[1] * t, a[2] + ab[2] * t], keep: S, lam: [1 - t, t] };
  }
  if (S.length === 3) return closestTri(S);
  // Tetrahedron: inside (all faces see the origin from within) or the nearest of its faces.
  const [a, b, c, d] = P, o = [0, 0, 0];
  const outside = (p, q, r, s) => { const n = cross(sub(q, p), sub(r, p)), ds = dot(sub(s, p), n), dp = dot(sub(o, p), n); return ds * dp < 0; };
  let best = null;
  for (const [i, j, k, l] of [[0, 1, 2, 3], [0, 2, 3, 1], [0, 3, 1, 2], [1, 3, 2, 0]]) {
    if (!outside(P[i], P[j], P[k], P[l])) continue;
    const r = closestTri([S[i], S[j], S[k]]);
    if (!best || dot(r.v, r.v) < dot(best.v, best.v)) best = r;
  }
  void a; void b; void c; void d;
  return best || { v: [0, 0, 0], keep: S, lam: null, inside: true };
}
function closestTri(S) {
  const [a, b, c] = S.map(x => x.p), ab = sub(b, a), ac = sub(c, a), ap = neg(a);
  const d1 = dot(ab, ap), d2 = dot(ac, ap);
  if (d1 <= 0 && d2 <= 0) return { v: a, keep: [S[0]], lam: [1] };
  const bp = neg(b), d3 = dot(ab, bp), d4 = dot(ac, bp);
  if (d3 >= 0 && d4 <= d3) return { v: b, keep: [S[1]], lam: [1] };
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); return { v: [a[0] + ab[0] * v, a[1] + ab[1] * v, a[2] + ab[2] * v], keep: [S[0], S[1]], lam: [1 - v, v] }; }
  const cp = neg(c), d5 = dot(ab, cp), d6 = dot(ac, cp);
  if (d6 >= 0 && d5 <= d6) return { v: c, keep: [S[2]], lam: [1] };
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); return { v: [a[0] + ac[0] * w, a[1] + ac[1] * w, a[2] + ac[2] * w], keep: [S[0], S[2]], lam: [1 - w, w] }; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); const bc = sub(c, b); return { v: [b[0] + bc[0] * w, b[1] + bc[1] * w, b[2] + bc[2] * w], keep: [S[1], S[2]], lam: [1 - w, w] }; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  return { v: [a[0] + ab[0] * v + ac[0] * w, a[1] + ab[1] * v + ac[1] * w, a[2] + ab[2] * v + ac[2] * w], keep: S, lam: [1 - v - w, v, w] };
}
/** The distance between two convex solids and their nearest points: { d, pa, pb }, or { d: 0 } when they overlap. */
export function solidsDistance(A, B) {
  const pt = dir => { const a = A.support(dir), b = B.support(neg(dir)); return { p: sub(a, b), a, b }; };
  let S = [pt(sub(B.centre, A.centre))], v = S[0].p, lam = [1];
  for (let it = 0; it < 64; it++) {
    const vv = dot(v, v);
    if (vv < 1e-14) return { d: 0 };
    const w = pt(neg(v));
    if (vv - dot(v, w.p) <= 1e-10 * Math.max(1, vv)) break; // no nearer point: converged
    const r = closest([...S, w]);
    if (r.inside) return { d: 0 };
    S = r.keep; v = r.v; lam = r.lam;
  }
  const pa = [0, 0, 0], pb = [0, 0, 0];
  S.forEach((s, i) => { for (let k = 0; k < 3; k++) { pa[k] += lam[i] * s.a[k]; pb[k] += lam[i] * s.b[k]; } });
  return { d: Math.sqrt(dot(v, v)), pa, pb };
}
/** A solid moved by t along u (a unit vector). */
export function moved(A, u, t) {
  return { centre: [A.centre[0] + u[0] * t, A.centre[1] + u[1] * t, A.centre[2] + u[2] * t], support: d => { const p = A.support(d); return [p[0] + u[0] * t, p[1] + u[1] * t, p[2] + u[2] * t]; } };
}
/** Cast A along u (unit) up to `max` studs against B: { t, point, normal } at first contact, or null (missed, or A
 *  starts inside B). The normal is B's surface's, facing back toward A. */
/** A capsule (the segment a to b swept by a ball of radius r) as a convex solid. */
export const capsuleSolid = (a, b, r) => ({ centre: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], support: d => { const l = Math.hypot(d[0], d[1], d[2]) || 1, e = (b[0] - a[0]) * d[0] + (b[1] - a[1]) * d[1] + (b[2] - a[2]) * d[2] > 0 ? b : a; return [e[0] + d[0] / l * r, e[1] + d[1] / l * r, e[2] + d[2] / l * r]; } });
/** castSolid against a convex solid or a mesh (meshSolid): a mesh is met at its nearest triangle; one A starts
 *  inside or against is skipped, as a convex one is. */
export function castAny(A, u, max, B) {
  if (!B.mesh) return castSolid(A, u, max, B);
  if (overlapAny(A, B, 1e-4)) return null;
  const bx = boxOf(A), lo = bx.lo.map((l, k) => Math.min(l, l + u[k] * max)), hi = bx.hi.map((h, k) => Math.max(h, h + u[k] * max));
  let best = null;
  for (let i = 0; i < B.tris.length; i += 9) {
    const t = triBox(B.tris, i);
    if (t.some(([l, h], k) => h < lo[k] || l > hi[k])) continue;
    const r = castSolid(A, u, best ? best.t : max, triSolid(B.tris, i));
    if (r && r.point && (!best || r.t < best.t)) best = r;
  }
  return best;
}
export function castSolid(A, u, max, B) {
  let t = 0;
  for (let it = 0; it < 64; it++) {
    const r = solidsDistance(moved(A, u, t), B);
    if (r.d === 0) return it === 0 ? null : { t, point: null, normal: null }; // (overlapping at the start: skipped)
    const n = sub(r.pb, r.pa), d = r.d, nn = [n[0] / d, n[1] / d, n[2] / d], s = dot(u, nn);
    if (d < 2e-4) return { t: t + d / Math.max(s, 1e-9) * (s > 1e-9 ? 1 : 0), point: r.pb, normal: neg(nn) };
    if (s <= 1e-9) return null; // moving away or along: it never gets nearer
    t += (d - 1e-4) / s; // (stopping 1e-4 short: at exact contact the distance is 0 and the nearest points are lost)
    if (t > max) return null;
  }
  return null;
}
