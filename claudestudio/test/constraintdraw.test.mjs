// Drawn constraints (web/runtime/constraintdraw.js): a rope's points are its length long, end on its attachments,
// straight when taut, and slack it's a catenary (y'' = sqrt(1 + y'^2) / k with one k all along: checked from the
// points themselves, not the solver); one end above the other, it folds at the right depth. A spring's helix has
// its coils' count and radius about the line between its ends.
import { ropePoints, coilPoints } from '../web/runtime/constraintdraw.js';

const fail = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const len = p => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1], q[2] - p[i][2]), 0);
const near = (p, q, e = 1e-9) => p.every((v, i) => Math.abs(v - q[i]) < e);

for (const [a, b, L] of [[[0, 0, 0], [10, 0, 0], 14], [[1, 2, 3], [9, 5, -3], 20], [[0, 0, 0], [3, -6, 4], 9]]) {
  const p = ropePoints(a, b, L, 2001);
  // Its own frame: x along the ground from a, y up.
  const dx = b[0] - a[0], dz = b[2] - a[2], h = Math.hypot(dx, dz), xs = p.map(q => ((q[0] - a[0]) * dx + (q[2] - a[2]) * dz) / h), ys = p.map(q => q[1] - a[1]);
  const off = Math.max(...p.map(q => Math.abs((q[0] - a[0]) * dz - (q[2] - a[2]) * dx) / h));
  const ks = [];
  for (let i = 50; i < p.length - 50; i += 50) { const y1 = (ys[i + 1] - ys[i - 1]) / (xs[i + 1] - xs[i - 1]), y2 = (ys[i + 1] - 2 * ys[i] + ys[i - 1]) / ((xs[i + 1] - xs[i]) ** 2); ks.push(Math.sqrt(1 + y1 * y1) / y2); }
  const spread = (Math.max(...ks) - Math.min(...ks)) / ks[0];
  check(Math.abs(len(p) - L) < 1e-3 && near(p[0], a) && near(p[p.length - 1], b, 1e-6) && off < 1e-9 && spread < 0.01, `a slack rope (Length ${L}, ends ${Math.hypot(dx, b[1] - a[1], dz).toFixed(2)} apart): ${len(p).toFixed(4)} long, on its ends, upright, a catenary (k ${ks[0].toFixed(3)}, varying ${(spread * 100).toFixed(2)}%)`);
}
const t = ropePoints([0, 0, 0], [10, 2, 0], 8, 11);
check(t.every((q, i) => near(q, [i, i * 0.2, 0], 1e-9)), 'a rope shorter than the gap (taut): straight between its ends');
const v = ropePoints([0, 5, 0], [0, 0, 0], 9, 901), low = Math.min(...v.map(q => q[1]));
check(Math.abs(low + 2) < 0.02 && Math.abs(len(v) - 9) < 0.02, `one end 5 above the other, Length 9: folds 2 below the lower (${low.toFixed(3)}), ${len(v).toFixed(3)} long`);
const c = coilPoints([0, 0, 0], [0, 0, 10], 5, 0.6), r = c.map(q => Math.hypot(q[0], q[1])), turns = c.slice(1).reduce((s, q, i) => s + Math.atan2(c[i][0] * q[1] - c[i][1] * q[0], c[i][0] * q[0] + c[i][1] * q[1]), 0) / (2 * Math.PI);
check(r.every(x => Math.abs(x - 0.6) < 1e-9) && Math.abs(Math.abs(turns) - 5) < 1e-6 && Math.abs(c[c.length - 1][2] - 10) < 1e-9, `a spring: ${Math.abs(turns).toFixed(3)} turns of radius 0.6 from one end to the other`);

if (fail.length) { console.log(fail.length + ' failed'); process.exit(1); }
console.log('PASS');
