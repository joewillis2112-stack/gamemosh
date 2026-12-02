// A KayKit character (Kay Lousberg, CC0: the Adventurers pack, and any KayKit pack on the same rig)
// as an R15 body file, so it is a Claude Studio character: Roblox's R15 parts, joints and clips, our look.
//   node tools/kaykit.mjs <KayKit .glb> <name> [--keep Cape,Hat] [--height 5] [--drop degrees]
// writes assets/characters/kaykit/<name>.glb (+ .json: parts, joints, how it was made).
//
// KayKit's rig (root, hips, spine, chest, head, upperarm/lowerarm/wrist/hand, upperleg/lowerleg/foot/toes,
// plus IK and control bones that carry no weight) in T-pose. What this does:
//  1. Reads the body's skinned meshes (weapons and props dropped; --keep adds rigid pieces like a cape or
//     hat by name) and skins them at the bind pose with KayKit's own weights.
//  2. Lowers the arms to hang beside the body (R15's rest: arms down), skinning again with the shoulder
//     turned, so the mesh deforms as KayKit's own rig bends it.
//  3. Builds R15 from the bones: each joint (Root, Waist, Neck, shoulders, elbows, wrists, hips, knees,
//     ankles) at its KayKit bone's head; each part unturned (R15's rest), centred between its joint and
//     the next, sized to the vertices it carries; RigAttachments at the joints (C0, C1 as Roblox builds
//     them), so Part1 = Part0 * C0 * C1:Inverse() at rest.
//  4. Re-weights every vertex from KayKit's bones to the R15 part each bone belongs to (summed; four at
//     most), and writes one skinned mesh on the R15 nodes, with KayKit's texture: the same file shape as
//     a generated body (runtime/bodygen.js bodyGlb skinned), which runtime/r15clips.js plays.
// Roblox's axes inside (+Y up, facing -Z); the file's root turned to face +Z as glTF characters do.
import fs from 'node:fs';
import path from 'node:path';
import { glbBytes } from '../web/runtime/glb.js';
import { R15_PARTS, R15_JOINTS } from '../web/runtime/bodygen.js';
import { CF } from '../web/cframe.js';

// ------------------------------------------------------------------ glTF in
export function readGltf(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const jl = dv.getUint32(12, true), j = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + jl)));
  const binOff = 20 + jl + 8;
  const acc = i => {
    const a = j.accessors[i], bv = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[a.type];
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
    const get = { 5126: o => dv.getFloat32(o, true), 5125: o => dv.getUint32(o, true), 5123: o => dv.getUint16(o, true), 5121: o => dv.getUint8(o) }[a.componentType];
    const norm = a.normalized ? { 5121: 255, 5123: 65535 }[a.componentType] : 1;
    const stride = bv.byteStride || n * size, off = binOff + (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count);
    for (let k = 0; k < a.count; k++) { const v = new Array(n); for (let c = 0; c < n; c++) v[c] = get(off + k * stride + c * size) / norm; out[k] = v; }
    return out;
  };
  const view = i => { const bv = j.bufferViews[i]; return u8.slice(binOff + (bv.byteOffset || 0), binOff + (bv.byteOffset || 0) + bv.byteLength); };
  return { j, acc, view };
}

// 4x4 matrices, column-major (glTF's).
export const M = {
  id: () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
  mul(a, b) { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; },
  trs(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
    const [x, y, z, w] = q;
    return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
      2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
      2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
  },
  inv(m) { // general 4x4 inverse
    const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = m;
    const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10, b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
    const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30, b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
    const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
    return [(a11 * b11 - a12 * b10 + a13 * b09) * d, (a02 * b10 - a01 * b11 - a03 * b09) * d, (a31 * b05 - a32 * b04 + a33 * b03) * d, (a22 * b04 - a21 * b05 - a23 * b03) * d,
      (a12 * b08 - a10 * b11 - a13 * b07) * d, (a00 * b11 - a02 * b08 + a03 * b07) * d, (a32 * b02 - a30 * b05 - a33 * b01) * d, (a20 * b05 - a22 * b02 + a23 * b01) * d,
      (a10 * b10 - a11 * b08 + a13 * b06) * d, (a01 * b08 - a00 * b10 - a03 * b06) * d, (a30 * b04 - a31 * b02 + a33 * b00) * d, (a21 * b02 - a20 * b04 - a23 * b00) * d,
      (a11 * b07 - a10 * b09 - a12 * b06) * d, (a00 * b09 - a01 * b07 + a02 * b06) * d, (a31 * b01 - a30 * b03 - a32 * b00) * d, (a20 * b03 - a21 * b01 + a22 * b00) * d];
  },
  pt: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2] + m[12], m[1] * v[0] + m[5] * v[1] + m[9] * v[2] + m[13], m[2] * v[0] + m[6] * v[1] + m[10] * v[2] + m[14]],
  dir: (m, v) => [m[0] * v[0] + m[4] * v[1] + m[8] * v[2], m[1] * v[0] + m[5] * v[1] + m[9] * v[2], m[2] * v[0] + m[6] * v[1] + m[10] * v[2]],
  rotAbout(axis, ang, at) { // rotation by ang about a unit axis through point `at`
    const [x, y, z] = axis, s = Math.sin(ang / 2), q = [x * s, y * s, z * s, Math.cos(ang / 2)];
    return M.mul(M.trs(at), M.mul(M.trs(undefined, q), M.trs(at.map(v => -v))));
  },
};

// KayKit bone -> R15 part (the bones a vertex can carry weight on). Anything else (IK, controls) goes
// to the part of its nearest weighted ancestor.
export const BONE_PART = {
  root: 'LowerTorso', hips: 'LowerTorso', spine: 'UpperTorso', chest: 'UpperTorso', head: 'Head',
  'upperarm.l': 'LeftUpperArm', 'lowerarm.l': 'LeftLowerArm', 'wrist.l': 'LeftHand', 'hand.l': 'LeftHand', 'handslot.l': 'LeftHand',
  'upperarm.r': 'RightUpperArm', 'lowerarm.r': 'RightLowerArm', 'wrist.r': 'RightHand', 'hand.r': 'RightHand', 'handslot.r': 'RightHand',
  'upperleg.l': 'LeftUpperLeg', 'lowerleg.l': 'LeftLowerLeg', 'foot.l': 'LeftFoot', 'toes.l': 'LeftFoot',
  'upperleg.r': 'RightUpperLeg', 'lowerleg.r': 'RightLowerLeg', 'foot.r': 'RightFoot', 'toes.r': 'RightFoot',
};
// Each R15 joint's place: the head of this KayKit bone (KayKit's .l is the character's left).
export const JOINT_BONE = {
  Root: 'hips', Waist: 'spine', Neck: 'head',
  LeftShoulder: 'upperarm.l', LeftElbow: 'lowerarm.l', LeftWrist: 'wrist.l', RightShoulder: 'upperarm.r', RightElbow: 'lowerarm.r', RightWrist: 'wrist.r',
  LeftHip: 'upperleg.l', LeftKnee: 'lowerleg.l', LeftAnkle: 'foot.l', RightHip: 'upperleg.r', RightKnee: 'lowerleg.r', RightAnkle: 'foot.r',
};
const BODY_MESH = /_(Body|Head|Head_Hooded|ArmLeft|ArmRight|LegLeft|LegRight)$/;

export const ARM_DROP = 68 * Math.PI / 180; // (KayKit's shoulders sit inside its wide chest: straight down, the arms vanish into it)
/** The bind pose (each skin joint's world matrix) with the arms down: each upper arm turned about the forward axis
 *  (+Z, KayKit faces +Z) at its shoulder by `drop`, its children with it. Shared with tools/kaykitanims.mjs, whose
 *  clips are measured from this pose. */
export function armsDown(bind, joints, parent, name, drop = ARM_DROP) {
  const at = b => { const m = bind[joints.findIndex(n => name(n) === b)]; return [m[12], m[13], m[14]]; };
  const descends = (k, root) => { for (let n = joints[k]; n !== undefined; n = parent[n]) if (name(n) === root) return true; return false; };
  return bind.map((m, k) => {
    for (const [bone, sgn] of [['upperarm.l', -1], ['upperarm.r', 1]]) // .l is at +X: down is a negative turn about +Z
      if (descends(k, bone)) return M.mul(M.rotAbout([0, 0, 1], sgn * drop, at(bone)), m);
    return m;
  });
}

/** The conversion, pure (bytes in, { glb, info } out), so a test can run it on a fixture. */
export function convertKayKit(bytes, { keep = [], height = 5, armDrop = null } = {}) {
  const { j, acc, view } = readGltf(bytes);
  const parent = {}; j.nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
  const local = i => { const n = j.nodes[i]; return n.matrix || M.trs(n.translation, n.rotation, n.scale); };
  const worldCache = new Map();
  const world = i => { if (!worldCache.has(i)) worldCache.set(i, parent[i] === undefined ? local(i) : M.mul(world(parent[i]), local(i))); return worldCache.get(i); };
  const skin = j.skins[0], joints = skin.joints, ibm = acc(skin.inverseBindMatrices), name = i => j.nodes[i].name;
  const bind = joints.map((_, k) => M.inv(ibm[k])); // each joint's world matrix at the bind pose
  const jointIndex = new Map(joints.map((n, k) => [name(n), k]));

  // The arms down: each upper arm turned about the forward axis (+Z, KayKit faces +Z) at its shoulder,
  // its children with it. The angle: from the T-pose's arm line to straight down, less a gap so the arm
  // clears the body (armDrop, radians, if given).
  const pose = armsDown(bind, joints, parent, name, armDrop ?? ARM_DROP);
  const skinMat = pose.map((p, k) => M.mul(p, ibm[k]));
  const poseHead = b => { const m = pose[jointIndex.get(b)]; return [m[12], m[13], m[14]]; };

  // The meshes: skinned body pieces, and rigid kept pieces (on their parent bone).
  const verts = []; // { p, n, uv, w: Map(part -> weight) }
  const tris = [];
  let image = null;
  const partOfNode = n => { for (; n !== undefined; n = parent[n]) if (BONE_PART[name(n)]) return BONE_PART[name(n)]; return 'LowerTorso'; };
  const partOfJoint = k => partOfNode(joints[k]);
  j.nodes.forEach((n, i) => {
    if (n.mesh === undefined) return;
    const skinned = n.skin !== undefined && BODY_MESH.test(n.name), rigid = keep.some(k => n.name.endsWith('_' + k) || n.name === k);
    if (!skinned && !rigid) return;
    for (const p of j.meshes[n.mesh].primitives) {
      const mat = j.materials[p.material], tex = mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorTexture;
      if (tex && !image) { const img = j.images[j.textures[tex.index].source]; image = { bytes: view(img.bufferView), mimeType: img.mimeType }; }
      const P = acc(p.attributes.POSITION), N = acc(p.attributes.NORMAL), U = acc(p.attributes.TEXCOORD_0);
      const J = skinned && acc(p.attributes.JOINTS_0), W = skinned && acc(p.attributes.WEIGHTS_0), I = acc(p.indices).map(v => v[0]);
      const base = verts.length;
      // A rigid piece follows its bone's pose (its own world at bind, moved as the bone moved).
      const rigidM = !skinned && (() => { let b = parent[i]; while (b !== undefined && !jointIndex.has(name(b))) b = parent[b]; const k = jointIndex.get(name(b)); return [M.mul(skinMat[k], world(i)), k]; })();
      for (let v = 0; v < P.length; v++) {
        let m, w = new Map();
        if (skinned) {
          m = new Array(16).fill(0);
          for (let c = 0; c < 4; c++) if (W[v][c] > 0) {
            const k = J[v][c]; for (let e = 0; e < 16; e++) m[e] += W[v][c] * skinMat[k][e];
            const part = partOfJoint(k); w.set(part, (w.get(part) || 0) + W[v][c]);
          }
        } else { m = rigidM[0]; w.set(partOfJoint(rigidM[1]), 1); }
        const nn = M.dir(m, N[v]), l = Math.hypot(...nn) || 1;
        verts.push({ p: M.pt(m, P[v]), n: nn.map(x => x / l), uv: U[v], w });
      }
      for (let t = 0; t < I.length; t += 3) tris.push(base + I[t], base + I[t + 1], base + I[t + 2]);
    }
  });
  if (!verts.length) throw new Error('no KayKit body meshes (…_Body, _Head, _ArmLeft…) in this file');

  // Into studs and Roblox's frame: a half turn about Y (KayKit faces +Z; Roblox's -Z), soles at 0,
  // `height` studs tall. R(v) = (-x, y, -z) * scale, then lifted.
  let minY = Infinity, maxY = -Infinity;
  for (const v of verts) { minY = Math.min(minY, v.p[1]); maxY = Math.max(maxY, v.p[1]); }
  const scale = height / (maxY - minY);
  const R = p => [-p[0] * scale, (p[1] - minY) * scale, -p[2] * scale];
  for (const v of verts) { v.r = R(v.p); v.rn = [-v.n[0], v.n[1], -v.n[2]]; }
  const J = Object.fromEntries(Object.entries(JOINT_BONE).map(([jn, b]) => [jn, R(poseHead(b))]));

  // Each part's vertices (by its largest weight), for sizes and leaf centres.
  const box = Object.fromEntries(R15_PARTS.map(n => [n, { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity], n: 0 }]));
  for (const v of verts) {
    let best = null, bw = -1; for (const [k, w] of v.w) if (w > bw) { bw = w; best = k; }
    const b = box[best]; b.n++; for (let c = 0; c < 3; c++) { b.min[c] = Math.min(b.min[c], v.r[c]); b.max[c] = Math.max(b.max[c], v.r[c]); }
  }
  const mid = (a, b) => a.map((x, i) => (x + b[i]) / 2), centreOf = n => mid(box[n].min, box[n].max);
  const sizeOf = n => box[n].n ? box[n].max.map((x, i) => Math.max(0.1, x - box[n].min[i])) : [0.2, 0.2, 0.2];
  // Centres: between a part's joint and its child's (limbs and torso), the vertices' box for ends.
  const C = {};
  const hrpY = J.Root[1];
  C.HumanoidRootPart = [0, hrpY, 0];
  C.LowerTorso = mid(J.Root, J.Waist); C.UpperTorso = mid(J.Waist, J.Neck); C.Head = centreOf('Head');
  for (const s of ['Left', 'Right']) {
    C[s + 'UpperArm'] = mid(J[s + 'Shoulder'], J[s + 'Elbow']); C[s + 'LowerArm'] = mid(J[s + 'Elbow'], J[s + 'Wrist']); C[s + 'Hand'] = centreOf(s + 'Hand');
    C[s + 'UpperLeg'] = mid(J[s + 'Hip'], J[s + 'Knee']); C[s + 'LowerLeg'] = mid(J[s + 'Knee'], J[s + 'Ankle']); C[s + 'Foot'] = centreOf(s + 'Foot');
  }
  // Rest CFrames in the HumanoidRootPart's frame (unturned: R15's rest), attachments, joints.
  const T = (x, y, z) => new CF([x, y, z, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
  const parts = Object.fromEntries(R15_PARTS.map(n => [n, { size: n === 'HumanoidRootPart' ? [2, 2, 1] : sizeOf(n), rest: T(C[n][0], C[n][1] - hrpY, C[n][2]) }]));
  const jointsOut = R15_JOINTS.map(([jn, a, b]) => {
    const at = J[jn];
    const c0 = T(at[0] - C[a][0], at[1] - C[a][1], at[2] - C[a][2]), c1 = T(at[0] - C[b][0], at[1] - C[b][1], at[2] - C[b][2]);
    return { name: jn, part0: a, part1: b, c0, c1 };
  });
  // The file's nodes (as bodyNodes writes them): the root at hrpY turned to face +Z, each part a child of
  // its Part0's node, its joint in extras.r15, its box in extras.part.
  const index = new Map(R15_PARTS.map((n, i) => [n, i])), flat = c => c.m.map(x => +x.toFixed(6));
  const nodes = R15_PARTS.map(n => {
    const jt = jointsOut.find(x => x.part1 === n), local = jt ? parts[jt.part0].rest.inverse().mul(parts[n].rest) : parts[n].rest;
    return {
      name: n, translation: jt ? [local.x, local.y, local.z] : [0, hrpY, 0], rotation: jt ? [0, 0, 0, 1] : [0, 1, 0, 0],
      children: jointsOut.filter(k => k.part0 === n).map(k => index.get(k.part1)),
      extras: { r15: { part: n, size: parts[n].size, ...(jt ? { joint: jt.name, c0: flat(jt.c0), c1: flat(jt.c1) } : {}) }, part: { min: parts[n].size.map(v => -v / 2), max: parts[n].size.map(v => v / 2) } },
      mesh: null,
    };
  });
  // The skinned mesh in the file's space (the root's half turn undone: file = turn(Roblox)), each vertex on
  // up to four R15 parts. Inverse bind matrices: each part's world rest frame inverted (file space).
  const toFile = p => [-p[0], p[1], -p[2]];
  const positions = [], normals = [], uvs = [], jn = [], wt = [];
  for (const v of verts) {
    positions.push(...toFile(v.r)); normals.push(...toFile(v.rn)); uvs.push(v.uv[0], v.uv[1]);
    const top = [...v.w].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((a, c) => a + c[1], 0);
    for (let k = 0; k < 4; k++) { jn.push(top[k] ? index.get(top[k][0]) : 0); wt.push(top[k] ? top[k][1] / sum : 0); }
  }
  const rootCF = new CF([0, hrpY, 0, -1, 0, 0, 0, 1, 0, 0, 0, -1]);
  const inverseBindMatrices = new Float32Array(16 * R15_PARTS.length);
  R15_PARTS.forEach((n, i) => {
    const v = rootCF.mul(parts[n].rest).inverse(), r = v.m;
    inverseBindMatrices.set([r[3], r[6], r[9], 0, r[4], r[7], r[10], 0, r[5], r[8], r[11], 0, v.x, v.y, v.z, 1], i * 16);
  });
  nodes.push({ name: 'Body', translation: [0, 0, 0], rotation: [0, 0, 0, 1], mesh: { positions, normals, uvs, indices: tris, joints: jn, weights: wt } , skin: 0 });
  const glb = glbBytes(nodes, [index.get('HumanoidRootPart'), nodes.length - 1], { color: [1, 1, 1, 1], roughness: 0.75, image, skins: [{ joints: R15_PARTS.map((_, i) => i), inverseBindMatrices }] });
  const info = {
    hrpHeight: +hrpY.toFixed(4), height: +height.toFixed(4), scale: +scale.toFixed(4), vertices: verts.length, triangles: tris.length / 3,
    parts: Object.fromEntries(R15_PARTS.map(n => [n, { size: parts[n].size.map(v => +v.toFixed(4)), rest: flat(parts[n].rest), vertices: box[n] ? box[n].n : 0 }])),
    joints: jointsOut.map(x => ({ name: x.name, part0: x.part0, part1: x.part1, c0: flat(x.c0), c1: flat(x.c1) })),
  };
  return { glb, info };
}

if (process.argv[1] && process.argv[1].endsWith('kaykit.mjs')) {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const [src, name] = args;
  if (!src || !name) { console.log('node tools/kaykit.mjs <KayKit .glb> <name> [--keep Cape,Hat] [--height 5] [--drop degrees]'); process.exit(1); }
  const keep = opt('keep', '') ? opt('keep').split(',') : [];
  const armDrop = opt('drop') ? Number(opt('drop')) * Math.PI / 180 : null;
  const { glb, info } = convertKayKit(fs.readFileSync(src), { keep, height: Number(opt('height', 5)), armDrop });
  const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), OUT = path.join(ROOT, 'assets/characters/kaykit');
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, name + '.glb'), glb);
  fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify({ generated: `tools/kaykit.mjs ${path.basename(src)} ${name}${keep.length ? ' --keep ' + keep.join(',') : ''}`, source: 'KayKit Character Pack: Adventurers 1.0 (Kay Lousberg, CC0)', ...info }, null, 1));
  console.log(`${name}: ${info.vertices} vertices, ${info.triangles} triangles, ${info.height} studs, root ${info.hrpHeight} above the soles`);
}
