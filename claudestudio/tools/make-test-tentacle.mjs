// Write assets/models/TestTentacle.glb: a skinned column for testing Bones (ours, CC0). A square column 2 studs wide
// and 8 tall (0.56 m by 2.24 m), standing on its origin, in 8 rings; two joints, "Base" at its foot and "Tip" at its
// middle (Base's child); the lower half follows Base, the upper half Tip (the ring at the middle half and half).
// Usage: node tools/make-test-tentacle.mjs
import { writeGlb } from './glbwrite.mjs';

const W = 0.28, H = 2.24, RINGS = 8, MID = H / 2;
const positions = [], normals = [], indices = [], joints = [], weights = [];
const vert = (x, y, z, n) => {
  positions.push(x, y, z); normals.push(...n);
  const t = y < MID - 1e-6 ? 0 : y > MID + 1e-6 ? 1 : 0.5; // (the weight on Tip)
  joints.push(0, 1, 0, 0); weights.push(1 - t, t, 0, 0);
  return positions.length / 3 - 1;
};
// Four sides, each a strip of RINGS quads, counter-clockwise from outside.
const sides = [[[1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [-1, 0, 0]]];
for (const [n, u] of sides) {
  const col = [];
  for (let i = 0; i <= RINGS; i++) {
    const y = H * i / RINGS, c = [n[0] * W, 0, n[2] * W];
    col.push([vert(c[0] - u[0] * W, y, c[2] - u[2] * W, n), vert(c[0] + u[0] * W, y, c[2] + u[2] * W, n)]);
  }
  for (let i = 0; i < RINGS; i++) { const [a, b] = col[i], [c, d] = col[i + 1]; indices.push(a, b, d, a, d, c); }
}
for (const [y, s] of [[0, -1], [H, 1]]) { // caps
  const n = [0, s, 0], q = [[-W, -W], [W, -W], [W, W], [-W, W]].map(([x, z]) => vert(x, y, z, n));
  if (s > 0) indices.push(q[0], q[2], q[1], q[0], q[3], q[2]); else indices.push(q[0], q[1], q[2], q[0], q[2], q[3]);
}
const uvs = new Array(positions.length / 3 * 2).fill(0);
const ibm = new Float32Array(32); // (column-major: Base at the origin; Tip at MID, so its inverse moves down by MID)
for (const [k, ty] of [[0, 0], [1, -MID]]) { ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, ty, 0, 1], k * 16); }
const nodes = [
  { name: 'Tentacle', mesh: { positions, normals, uvs, indices, joints, weights }, skin: 0 },
  { name: 'Base', translation: [0, 0, 0], children: [2] },
  { name: 'Tip', translation: [0, MID, 0] },
];
writeGlb(new URL('../assets/models/TestTentacle.glb', import.meta.url).pathname, nodes, [0, 1], { color: [0.89, 0.42, 0.27, 1], skins: [{ joints: [1, 2], inverseBindMatrices: ibm }] });
console.log('wrote assets/models/TestTentacle.glb:', positions.length / 3, 'vertices,', indices.length / 3, 'triangles');
