// tools/kaykit.mjs's output (assets/characters/kaykit/*.glb): KayKit characters as R15 body files.
//   node test/kaykit.test.mjs
// Each file: R15's 16 part nodes, parented as its joints, each joint's C0/C1 meeting at rest; one skinned mesh
// on those nodes (weights sum to 1, inverse binds = the nodes' rest frames inverted); 5 studs tall, soles at 0;
// normals agreeing with the winding; the arms hanging beside the body, not inside it (KayKit's shoulders sit
// inside its wide chest: checked, an 85-degree drop puts 7-13% of the hand past the torso's sides, ours 77-83%).
import fs from 'node:fs';
import { readGltf } from '../tools/kaykit.mjs';
import { R15_PARTS, R15_JOINTS } from '../web/runtime/bodygen.js';

const fail = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
const near = (a, b, e = 1e-4) => Math.abs(a - b) < e;
const DIR = new URL('../assets/characters/kaykit/', import.meta.url).pathname;
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.glb'));
check(files.includes('rogue.glb'), `the default character's file is there (${files.join(', ')})`);

// Column-major 4x4 helpers.
const trs = (t = [0, 0, 0], q = [0, 0, 0, 1]) => { const [x, y, z, w] = q; return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, t[0], t[1], t[2], 1]; };
const mul = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };

for (const f of files) {
  const name = f.replace('.glb', ''), { j, acc } = readGltf(fs.readFileSync(DIR + f));
  const byName = new Map(j.nodes.map((n, i) => [n.name, i]));
  check(R15_PARTS.every(n => byName.has(n) && j.nodes[byName.get(n)].extras.r15.part === n), `${name}: R15's 16 part nodes, each naming its part`);
  // Parented as the joints; each joint's node at C0 * C1:Inverse() from its Part0 (unturned rest: C0 - C1).
  let worst = 0, parented = true;
  for (const [jn, a, b] of R15_JOINTS) {
    const A = j.nodes[byName.get(a)], B = j.nodes[byName.get(b)], x = B.extras.r15;
    if (!(A.children || []).includes(byName.get(b)) || x.joint !== jn) parented = false;
    for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(B.translation[k] - (x.c0[k] - x.c1[k])));
  }
  check(parented && worst < 1e-5, `${name}: parented as R15's joints, each part where its C0 and C1 meet (worst ${worst.toExponential(1)})`);
  // World rest frames, and the skin's inverse binds against them.
  const world = new Map();
  const walk = (i, M) => { const n = j.nodes[i], W = mul(M, trs(n.translation, n.rotation)); world.set(i, W); for (const c of n.children || []) walk(c, W); };
  for (const r of j.scenes[0].nodes) walk(r, trs());
  const skin = j.skins[0], ibm = acc(skin.inverseBindMatrices);
  let bind = 0; skin.joints.forEach((ji, k) => { const P = mul(world.get(ji), ibm[k]); for (let e = 0; e < 16; e++) bind = Math.max(bind, Math.abs(P[e] - (e % 5 === 0 ? 1 : 0))); });
  check(skin.joints.length === 16 && bind < 1e-4, `${name}: one skin on the 16 part nodes, inverse binds = their rest frames inverted (worst ${bind.toExponential(1)})`);
  const body = j.nodes.find(n => n.skin === 0), prim = j.meshes[body.mesh].primitives[0];
  const P = acc(prim.attributes.POSITION), N = acc(prim.attributes.NORMAL), W = acc(prim.attributes.WEIGHTS_0), J = acc(prim.attributes.JOINTS_0), I = acc(prim.indices).map(v => v[0]);
  const sums = W.map(w => w[0] + w[1] + w[2] + w[3]);
  check(sums.every(s => near(s, 1, 1e-5)) && J.every(q => q.every(v => v < 16)), `${name}: every vertex's weights sum to 1, on the 16 parts (${P.length} vertices)`);
  const ys = P.map(p => p[1]);
  check(near(Math.min(...ys), 0, 1e-4) && near(Math.max(...ys), 5, 1e-4), `${name}: soles at 0, 5 studs tall (${Math.min(...ys).toFixed(4)} to ${Math.max(...ys).toFixed(4)})`);
  // Winding against the normals: the share of triangles whose face normal agrees with its vertices'.
  let agree = 0;
  for (let t = 0; t < I.length; t += 3) {
    const [a, b, c] = [P[I[t]], P[I[t + 1]], P[I[t + 2]]], u = [0, 1, 2].map(k => b[k] - a[k]), v = [0, 1, 2].map(k => c[k] - a[k]);
    const fn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], vn = [0, 1, 2].map(k => N[I[t]][k] + N[I[t + 1]][k] + N[I[t + 2]][k]);
    if (fn[0] * vn[0] + fn[1] * vn[1] + fn[2] * vn[2] > 0) agree++;
  }
  check(agree / (I.length / 3) > 0.97, `${name}: faces wound as their normals point (${(100 * agree / (I.length / 3)).toFixed(1)}%)`);
  // The arms hang beside the body: each hand's vertices below the shoulder and mostly outside the torso's sides.
  const part = n => byName.get(n), torso = j.nodes[part('UpperTorso')].extras.r15.size[0] / 2;
  for (const s of ['Left', 'Right']) {
    const hv = P.filter((_, v) => J[v][0] === part(s + 'Hand') && W[v][0] > 0.5);
    const sh = world.get(part(s + 'UpperArm')), shoulderY = sh[13] + j.nodes[part(s + 'UpperArm')].extras.r15.c1[1];
    const out = hv.filter(p => Math.abs(p[0]) > torso * 0.75).length / Math.max(1, hv.length);
    check(hv.length > 20 && hv.every(p => p[1] < shoulderY) && out > 0.5, `${name}: the ${s.toLowerCase()} hand hangs below the shoulder, beside the body (${(out * 100).toFixed(0)}% of it past the torso's sides)`);
  }
}
if (fail.length) { console.log(fail.length + ' failed'); process.exit(1); }
console.log('PASS');
