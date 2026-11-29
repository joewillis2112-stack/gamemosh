// web/overlap.js against brute force: random pairs of Blocks, Balls, Cylinders and Wedges at random sizes, places and
// turns; GJK's verdict must match a dense point-sampling of their overlap wherever the sampling is decisive (a clear
// overlap or a clear gap; near-touching pairs are skipped). Also the separating-axis box test and sphere-box test against
// the same sampling, and fixed cases.
import { obbOverlap, sphereObb, solid, solidsOverlap, solidsDistance, castSolid, moved } from '../web/overlap.js';

let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function rot() { // a random rotation matrix (rows) from a random unit quaternion
  let [x, y, z, w] = [rnd() - .5, rnd() - .5, rnd() - .5, rnd() - .5]; const l = Math.hypot(x, y, z, w); x /= l; y /= l; z /= l; w /= l;
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)];
}
const KINDS = ['Block', 'Ball', 'Cylinder', 'Wedge'], I0 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
// Is a world point inside a part of this kind? (its local coordinates against its shape)
function inside(kind, m, s, p, eps = 0) {
  const d = [p[0] - m[0], p[1] - m[1], p[2] - m[2]], l = [0, 1, 2].map(k => d[0] * m[3 + k] + d[1] * m[6 + k] + d[2] * m[9 + k]), h = s.map(v => v / 2);
  if (kind === 'Ball') { const r = Math.min(...h); return Math.hypot(...l) <= r + eps; }
  if (Math.abs(l[0]) > h[0] + eps || Math.abs(l[1]) > h[1] + eps || Math.abs(l[2]) > h[2] + eps) return false;
  if (kind === 'Cylinder') return Math.hypot(l[1], l[2]) <= Math.min(h[1], h[2]) + eps;
  if (kind === 'Wedge') return (l[1] + h[1]) / (2 * h[1]) <= (l[2] + h[2]) / (2 * h[2]) + eps; // under the slope from the front bottom to the back top
  return true;
}
// Points of a part: a grid through its box, kept where inside.
function samples(kind, m, s, n = 9) {
  const out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) for (let k = 0; k < n; k++) {
    const l = [(i / (n - 1) - .5) * s[0], (j / (n - 1) - .5) * s[1], (k / (n - 1) - .5) * s[2]];
    const p = [0, 1, 2].map(r => m[r] + m[3 + r * 3] * l[0] + m[4 + r * 3] * l[1] + m[5 + r * 3] * l[2]);
    if (inside(kind, m, s, p)) out.push(p);
  }
  return out;
}
let fails = 0, decided = 0, skipped = 0;
const check = (ok, what) => { if (!ok) { fails++; console.log('FAIL ' + what); } };
for (let n = 0; n < 1500; n++) {
  const ka = KINDS[n % 4], kb = KINDS[Math.floor(rnd() * 4)];
  const sa = [1 + rnd() * 4, 1 + rnd() * 4, 1 + rnd() * 4], sb = [1 + rnd() * 4, 1 + rnd() * 4, 1 + rnd() * 4];
  const ma = [0, 0, 0, ...rot()], mb = [(rnd() - .5) * 7, (rnd() - .5) * 7, (rnd() - .5) * 7, ...rot()];
  // Sampled overlap: points of A inside B or of B inside A; and how near (inflated / shrunk copies decide).
  const hit = samples(ka, ma, sa).some(p => inside(kb, mb, sb, p)) || samples(kb, mb, sb).some(p => inside(ka, ma, sa, p));
  const small = sa.map(v => v * 0.92);
  const hitSmall = samples(ka, ma, small).some(p => inside(kb, mb, sb, p)) || samples(kb, mb, sb).some(p => inside(ka, ma, small, p));
  const A = solid(ka, ma, sa), B = solid(kb, mb, sb), g = solidsOverlap(A, B, 0);
  // Apart for certain: some direction separates them by a margin (their support functions, checked below).
  const dirs = [];
  for (let i = 0; i < 600; i++) { const v = [rnd() - .5, rnd() - .5, rnd() - .5], l = Math.hypot(...v); dirs.push(v.map(x => x / l)); }
  for (const m of [ma, mb]) for (let k = 0; k < 3; k++) dirs.push([m[3 + k], m[6 + k], m[9 + k]], [-m[3 + k], -m[6 + k], -m[9 + k]]);
  const gap = Math.max(...dirs.map(d => { const a = A.support(d), b = B.support(d.map(x => -x)); return (b[0] * d[0] + b[1] * d[1] + b[2] * d[2]) - (a[0] * d[0] + a[1] * d[1] + a[2] * d[2]); }));
  if (hitSmall) { decided++; check(g, `#${n} ${ka}/${kb}: overlapping (sampled, even shrunk) but GJK says apart`); }
  else if (gap > 0.05) { decided++; check(!g, `#${n} ${ka}/${kb}: separated by ${gap.toFixed(3)} along a direction but GJK says overlapping`); }
  else skipped++;
  // The support functions themselves: the point is in the solid and no sample of it reaches further along d.
  if (n % 5 === 0) for (const [k, m, sz, S] of [[ka, ma, sa, A], [kb, mb, sb, B]]) {
    const pts = samples(k, m, sz, 7);
    for (const d of dirs.slice(0, 20)) {
      const p = S.support(d), far = Math.max(...pts.map(q => q[0] * d[0] + q[1] * d[1] + q[2] * d[2]));
      const grownIn = inside(k, m, sz, p, 1e-6);
      check(grownIn && p[0] * d[0] + p[1] * d[1] + p[2] * d[2] >= far - 1e-9, `#${n} ${k} support point wrong`);
    }
  }
  // The box tests against the same sampling of boxes.
  if (n % 3 === 0) {
    const ha = sa.map(v => v / 2), hb = sb.map(v => v / 2), boxHit = samples('Block', ma, sa).some(p => inside('Block', mb, sb, p)) || samples('Block', mb, sb).some(p => inside('Block', ma, sa, p));
    // (apart for certain: GJK, checked above, on the same boxes)
    if (boxHit) check(obbOverlap(ma, ha, mb, hb), `#${n} boxes overlap but the separating-axis test says apart`);
    check(obbOverlap(ma, ha, mb, hb) === solidsOverlap(solid('Block', ma, sa), solid('Block', mb, sb), 0) || boxHit, `#${n} the separating-axis test and GJK disagree on two boxes`);
    const c = [(rnd() - .5) * 6, (rnd() - .5) * 6, (rnd() - .5) * 6], r = .5 + rnd() * 2;
    const sphHit = samples('Block', mb, sb, 13).some(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) <= r * 0.95);
    const sphFar = !solidsOverlap(solid('Ball', [c[0], c[1], c[2], ...I0], [2.2 * r, 2.2 * r, 2.2 * r]), solid('Block', mb, sb), 0); // (apart even 10% bigger)
    if (sphHit) check(sphereObb(c, r, mb, hb), `#${n} sphere meets the box but sphereObb says no`);
    else if (sphFar) check(!sphereObb(c, r, mb, hb), `#${n} sphere misses the box but sphereObb says yes`);
  }
}
// Fixed cases: two 2-stud cubes side by side, touching (not overlapping by the 1e-3 shrink), and overlapping by 0.1.
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], cube = x => solid('Block', [x, 0, 0, ...I], [2, 2, 2]);
check(!solidsOverlap(cube(0), cube(2)), 'cubes face to face: touching is not overlapping');
check(solidsOverlap(cube(0), cube(1.9)), 'cubes 0.1 into each other overlap');
check(solidsOverlap(solid('Ball', [0, 0, 0, ...I], [2, 2, 2]), cube(1.95)) && !solidsOverlap(solid('Ball', [0, 0, 0, ...I], [2, 2, 2]), cube(2.05)), 'a ball of radius 1 against a 2-stud cube centred 1.95 / 2.05 away');
check(!solidsOverlap(solid('Wedge', [0, 0, 0, ...I], [2, 2, 2]), solid('Block', [0, 1.6, -1.6, ...I], [1, 1, 1])) && solidsOverlap(solid('Wedge', [0, 0, 0, ...I], [2, 2, 2]), solid('Block', [0, 1.4, 1.4, ...I], [1, 1, 1])), 'a cube over the wedge\'s low front edge misses it; at its high back top edge it overlaps');
// Distance: GJK's distance against the gap found by separating directions (equal when apart); casts: at the returned
// t the moved shape touches (overlaps a hair further on, not a hair before); a miss never overlaps along the way.
let casts = 0, hits = 0;
for (let n = 0; n < 400; n++) {
  const ka = KINDS[n % 4], kb = KINDS[Math.floor(rnd() * 4)];
  const sa = [0.5 + rnd() * 3, 0.5 + rnd() * 3, 0.5 + rnd() * 3], sb = [0.5 + rnd() * 3, 0.5 + rnd() * 3, 0.5 + rnd() * 3];
  const A = solid(ka, [0, 0, 0, ...rot()], sa), B = solid(kb, [(rnd() - .5) * 12, (rnd() - .5) * 12, (rnd() - .5) * 12, ...rot()], sb);
  if (solidsOverlap(A, B, 0)) continue;
  const r = solidsDistance(A, B);
  check(r.d > 0 && Math.abs(Math.hypot(r.pb[0] - r.pa[0], r.pb[1] - r.pa[1], r.pb[2] - r.pa[2]) - r.d) < 1e-6, `#${n} distance's witness points are that far apart`);
  check(!solidsOverlap(moved(A, [(r.pb[0] - r.pa[0]) / r.d, (r.pb[1] - r.pa[1]) / r.d, (r.pb[2] - r.pa[2]) / r.d], r.d - 1e-3), B, 0), `#${n} moving A ${r.d.toFixed(3)} - 0.001 toward B along the witness line still doesn't overlap (the distance isn't overstated)`);
  // Aim roughly at B.
  const to = [B.centre[0] + (rnd() - .5) * 3, B.centre[1] + (rnd() - .5) * 3, B.centre[2] + (rnd() - .5) * 3], l = Math.hypot(...to), u = to.map(x => x / l);
  const c = castSolid(A, u, 30, B); casts++;
  if (c) {
    hits++;
    check(solidsOverlap(moved(A, u, c.t + 2e-3), B, 0) && !solidsOverlap(moved(A, u, Math.max(0, c.t - 2e-3)), B, 0), `#${n} ${ka} cast at ${kb}: touches at t ${c.t.toFixed(4)} (overlap just after, not just before)`);
    check(Math.abs(Math.hypot(...c.normal) - 1) < 1e-6 && c.normal[0] * u[0] + c.normal[1] * u[1] + c.normal[2] * u[2] < 1e-6, `#${n} the normal is a unit vector facing back along the cast`);
  } else {
    let hitAny = false;
    for (let t = 0; t <= 30 && !hitAny; t += 0.05) hitAny = solidsOverlap(moved(A, u, t), B, 1e-3);
    check(!hitAny, `#${n} ${ka} cast at ${kb}: reported a miss but the path overlaps it`);
  }
}
console.log(`casts ${casts}, hits ${hits}`);
console.log(`decided ${decided}, skipped ${skipped} near-touching pairs`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
