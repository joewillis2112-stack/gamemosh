// The R15 character clips (assets/characters/r15/anims/<clip>.json), all ours or CC0: the walk, run, idle, jump,
// fall and sit are KayKit's own clips (Kay Lousberg, CC0: the Adventurers 1.0 characters carry 76 of them),
// retargeted onto R15's joints; climb, swim and swimidle (KayKit has none) are keyed here (OURS). They replace
// Roblox's default Animate clips, which tools/r15anims.mjs used to download: Claude Studio plays Roblox's
// behaviour (which clip for which state, its loop and priority) in its own motion.
//   node tools/kaykitanims.mjs [KayKit character .glb (.cache/kaykit/Rogue.glb)]
//
// Retargeting: the KayKit body converted by tools/kaykit.mjs has each R15 part follow one KayKit bone (the bone at
// its joint; UpperTorso the chest), measured from the same rest (the bind pose with the arms down, armsDown; the
// shoulders from KayKit's idle, see retarget). So at
// time t a part's turn is its bone's turn since that rest (world space, KayKit's frame turned into Roblox's: a half
// turn about Y), and each joint's Transform is the turn between its Part0 and Part1. Only the Root joint moves as
// well as turns (the hips' bob and sway, in studs at the converted Rogue's scale); every other joint only turns, so a
// clip fits any R15 body's proportions. Same file shape as before: { name, loop, priority, length, keyframes:
// [{ t, poses: [[joint, [x, y, z, qx, qy, qz, qw], weight, easingStyle, easingDirection]] }] } (runtime/r15clips.js).
import fs from 'node:fs';
import path from 'node:path';
import { readGltf, M, JOINT_BONE, armsDown, convertKayKit } from './kaykit.mjs';
import { R15_JOINTS } from '../web/runtime/bodygen.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const OUT = path.join(ROOT, 'assets/characters/r15/anims');
const FPS = 30;

// Which KayKit clip each R15 clip comes from, and Roblox's loop and priority for that clip (behaviour: the
// Animate script's). `rootMove: false` keeps the Root joint where the body is held (a Seat holds the sitter by
// its root, so the sitting clip only bends).
export const FROM_KAYKIT = {
  idle: { clip: 'Idle', loop: true, priority: 'Core' },
  walk: { clip: 'Walking_A', loop: true, priority: 'Core' },
  // Running_B's legs and body, its arms Walking_A's (in step with the legs): Running_B holds the upper arms back and
  // swings only the forearms, and Running_A swings each arm with the leg on its own side.
  run: { clip: 'Running_B', arms: 'Walking_A', loop: true, priority: 'Core' },
  // (from its deepest crouch: the jump clip starts as the character leaves the ground, so KayKit's wind-up is cut)
  jump: { clip: 'Jump_Start', from: 0.27, loop: false, priority: 'Core' },
  fall: { clip: 'Jump_Idle', loop: true, priority: 'Action' },
  sit: { clip: 'Sit_Chair_Idle', loop: true, priority: 'Core', rootMove: false },
};

// ------------------------------------------------------------------ glTF animation sampling
const qslerp = (a, b, u) => {
  let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3], s = 1;
  if (d < 0) { d = -d; s = -1; }
  let k0 = 1 - u, k1 = u * s;
  if (d < 0.9995) { const th = Math.acos(d), sn = Math.sin(th); k0 = Math.sin((1 - u) * th) / sn; k1 = Math.sin(u * th) / sn * s; }
  const q = a.map((x, i) => x * k0 + b[i] * k1), l = Math.hypot(...q);
  return q.map(x => x / l);
};
function channelSampler(acc, s, path) {
  const T = acc(s.input).map(v => v[0]), V0 = acc(s.output), cubic = s.interpolation === 'CUBICSPLINE';
  const V = cubic ? V0.filter((_, i) => i % 3 === 1) : V0; // (cubic: in-tangent, value, out-tangent; the values)
  return t => {
    if (t <= T[0]) return V[0];
    if (t >= T[T.length - 1]) return V[V.length - 1];
    let i = 1; while (T[i] < t) i++;
    if (s.interpolation === 'STEP') return V[i - 1];
    const u = (t - T[i - 1]) / (T[i] - T[i - 1]);
    return path === 'rotation' ? qslerp(V[i - 1], V[i], u) : V[i - 1].map((x, c) => x + (V[i][c] - x) * u);
  };
}
/** A KayKit character file's skeleton and clips: world(t, clip) gives every node's world matrix at time t. */
export function kaykitSkeleton(bytes) {
  const { j, acc } = readGltf(bytes);
  const parent = {}; j.nodes.forEach((n, i) => (n.children || []).forEach(c => { parent[c] = i; }));
  const name = i => j.nodes[i].name;
  const skin = j.skins[0], joints = skin.joints, ibm = acc(skin.inverseBindMatrices);
  const bind = joints.map((_, k) => M.inv(ibm[k]));
  const rest = armsDown(bind, joints, parent, name);
  const clips = new Map(j.animations.map(a => {
    const ch = new Map(); // node -> { translation, rotation, scale } samplers
    let length = 0;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler]; length = Math.max(length, acc(s.input).at(-1)[0]);
      if (!ch.has(c.target.node)) ch.set(c.target.node, {});
      ch.get(c.target.node)[c.target.path] = channelSampler(acc, s, c.target.path);
    }
    return [a.name, { ch, length }];
  }));
  const world = (clipName, t) => {
    const c = clips.get(clipName); if (!c) throw new Error('no KayKit clip ' + clipName);
    const W = new Map();
    const of = i => {
      if (W.has(i)) return W.get(i);
      const n = j.nodes[i], s = c.ch.get(i) || {};
      const local = n.matrix && !s.translation && !s.rotation ? n.matrix
        : M.trs(s.translation ? s.translation(t) : n.translation, s.rotation ? s.rotation(t) : n.rotation, s.scale ? s.scale(t) : n.scale);
      const m = parent[i] === undefined ? local : M.mul(of(parent[i]), local);
      W.set(i, m); return m;
    };
    return { of, bone: b => of(joints[joints.findIndex(n => name(n) === b)]) };
  };
  const restOf = b => rest[joints.findIndex(n => name(n) === b)];
  return { clips, world, restOf };
}

// ------------------------------------------------------------------ rotations (quaternions [x, y, z, w])
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qinv = q => [-q[0], -q[1], -q[2], q[3]];
function qOfMatrix(m) { // a 4x4 (column-major) matrix's rotation, its columns normalised (KayKit's rig scales)
  const c = [0, 1, 2].map(k => { const v = [m[k * 4], m[k * 4 + 1], m[k * 4 + 2]], l = Math.hypot(...v); return v.map(x => x / l); });
  const [m00, m10, m20] = c[0], [m01, m11, m21] = c[1], [m02, m12, m22] = c[2], tr = m00 + m11 + m22;
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4]; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; q = [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; q = [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s]; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; q = [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s]; }
  const l = Math.hypot(...q); return q.map(x => x / l);
}
// KayKit's frame into Roblox's: a half turn about Y (KayKit faces +Z, Roblox -Z). A rotation's axis turns with it.
const toRoblox = q => [-q[0], q[1], -q[2], q[3]];
const toRobloxV = v => [-v[0], v[1], -v[2]];
const qrot = (q, v) => qmul(qmul(q, [...v, 0]), qinv(q)).slice(0, 3); // v turned by q
function qFromTo(a, b) { // the least turn taking direction a to direction b
  const n = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, u = n(a), w = n(b);
  const c = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], d = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  return n([...c, 1 + d]);
}
const fromEuler = (x, y, z) => { // degrees, applied X then Y then Z (each about the joint's own unturned axes)
  const h = d => d * Math.PI / 360, [cx, sx, cy, sy, cz, sz] = [Math.cos(h(x)), Math.sin(h(x)), Math.cos(h(y)), Math.sin(h(y)), Math.cos(h(z)), Math.sin(h(z))];
  return qmul(qmul([0, 0, sz, cz], [0, sy, 0, cy]), [sx, 0, 0, cx]);
};
const r6 = v => +v.toFixed(5);

/** One R15 clip from a KayKit clip: Transforms per joint at FPS. */
export function retarget(sk, scale, spec) {
  const { clip, loop, priority, rootMove = true, from = 0, arms } = spec, length = sk.clips.get(clip).length - from;
  const driver = Object.fromEntries(R15_JOINTS.map(([jn, , part1]) => [part1, jn === 'Waist' ? 'chest' : JOINT_BONE[jn]]));
  const turn = (w, b) => toRoblox(qOfMatrix(M.mul(w.bone(b), M.inv(sk.restOf(b))))); // the bone's turn since the rest
  const turns = w => { const Q = { HumanoidRootPart: [0, 0, 0, 1] }; for (const [part, b] of Object.entries(driver)) Q[part] = turn(w, b); return Q; };
  // The shoulders: KayKit's idle holds the arms well out from the body, near level (made for the Rogue's wide chest),
  // and an R15 body's arms hang at its sides at rest, as in Roblox's idle. So each arm's motion is KayKit's turned
  // as a whole by G, the turn that brings KayKit's idle arm down to hanging: the shoulder's Transform is
  // G * T * Ti^-1 * G^-1 (T KayKit's, Ti the idle's). At idle the arm hangs at the body's rest, and a sweep of KayKit's
  // level arm about the vertical (its hand forward) is a swing of the hanging arm about the side axis, not a twist.
  // The elbows and wrists are as KayKit's (the arm turns as one).
  const Qi = turns(sk.world('Idle', 0)), shoulder = {};
  for (const [jn, p0, p1] of R15_JOINTS.filter(([jn]) => /Shoulder$/.test(jn))) {
    const Ti = qmul(qinv(Qi[p0]), Qi[p1]), side = jn.startsWith('Left') ? 'l' : 'r';
    const a = sk.restOf('upperarm.' + side), b = sk.restOf('lowerarm.' + side);
    const rest = toRobloxV([b[12] - a[12], b[13] - a[13], b[14] - a[14]]); // the arm's way at the rest
    const G = qFromTo(qrot(Ti, rest), [0, -1, 0]);
    shoulder[jn] = q => qmul(qmul(G, qmul(q, qinv(Ti))), qinv(G));
  }
  // `arms`: the arm joints from another clip, stretched to this one's cycle and shifted so its left thigh swings in
  // step with this clip's (its arms then counter-swing the legs as they do in it).
  let armsAt = null;
  if (arms) {
    const la = sk.clips.get(arms).length, N = 32, thigh = (c, t) => { const Q = turns(sk.world(c, t)); return qmul(qinv(Q.LowerTorso), Q.LeftUpperLeg)[0]; };
    const a = [...Array(N)].map((_, k) => thigh(clip, from + k / N * length)), b = [...Array(N)].map((_, k) => thigh(arms, k / N * la));
    let best = -Infinity, shift = 0;
    for (let d = 0; d < N; d++) { const c = a.reduce((x, v, k) => x + v * b[(k + d) % N], 0); if (c > best) { best = c; shift = d / N; } }
    armsAt = t => turns(sk.world(arms, ((t / length + shift) % 1) * la));
  }
  const ARM = /^(Left|Right)(Shoulder|Elbow|Wrist)$/;
  const hipsRest = sk.restOf('hips');
  const n = Math.max(1, Math.round(length * FPS)), keyframes = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.min(length, i / FPS), w = sk.world(clip, from + t), Q = turns(w), QA = armsAt && armsAt(t);
    const poses = [];
    for (const [jn, p0, p1] of R15_JOINTS) {
      const S = QA && ARM.test(jn) ? QA : Q;
      let q = qmul(qinv(S[p0]), S[p1]);
      if (shoulder[jn]) q = shoulder[jn](q);
      let x = 0, y = 0, z = 0;
      if (jn === 'Root' && rootMove) { // the hips' move since the rest, in studs (Roblox's axes)
        const h = w.bone('hips'); x = -(h[12] - hipsRest[12]) * scale; y = (h[13] - hipsRest[13]) * scale; z = -(h[14] - hipsRest[14]) * scale;
      }
      poses.push([p1, [x, y, z, ...q].map(r6), 1, 'Linear', 'In']);
    }
    keyframes.push({ t: r6(t), poses });
  }
  return { name: spec.name, loop, priority, length: r6(length), source: `KayKit ${clip}${from ? ` from ${from} s` : ''}${arms ? `, arms ${arms}` : ''} (CC0)`, keyframes };
}

// ------------------------------------------------------------------ our own clips (KayKit has no climb or swim)
// Each is a function of the cycle's phase (0..1) giving joint turns in degrees about the joint's X (forward is +X
// for arms and legs: a raised arm, a thigh forward), Y and Z (an arm out to its side: +Z right, -Z left), and the
// Root's move in studs. Sampled at FPS; the first and last keys match, so the loop is seamless.
const S = (p, k = 0) => Math.sin(2 * Math.PI * (p + k));
const C = (p, k = 0) => Math.cos(2 * Math.PI * (p + k));
const KEYED = {
  // Climbing a ladder or truss, facing it: hands reach up in turn, the knee on the other side lifts with each reach.
  climb: { length: 1.0, loop: true, priority: 'Core', pose: p => ({
    Root: { r: [-6, 0, 0], at: [0, -0.15 + 0.08 * S(p, 0.25) * S(p, 0.25), 0.2] },
    Waist: { r: [-4, 5 * S(p), 0] }, Neck: { r: [14, 0, 0] },
    RightShoulder: { r: [150 + 22 * S(p), 0, 12] }, RightElbow: { r: [35 - 25 * S(p), 0, 0] }, RightWrist: { r: [10, 0, 0] },
    LeftShoulder: { r: [150 - 22 * S(p), 0, -12] }, LeftElbow: { r: [35 + 25 * S(p), 0, 0] }, LeftWrist: { r: [10, 0, 0] },
    RightHip: { r: [40 - 35 * S(p), 0, 4] }, RightKnee: { r: [-(55 - 45 * S(p)), 0, 0] }, RightAnkle: { r: [15, 0, 0] },
    LeftHip: { r: [40 + 35 * S(p), 0, -4] }, LeftKnee: { r: [-(55 + 45 * S(p)), 0, 0] }, LeftAnkle: { r: [15, 0, 0] },
  }) },
  // Swimming forward: a breaststroke-like sweep (arms reach ahead, part, sweep back to the chest), a frog kick, the
  // body leaning into the water.
  swim: { length: 1.4, loop: true, priority: 'Core', pose: p => {
    const pull = 0.5 - 0.5 * C(p), kick = 0.5 - 0.5 * C(p, 0.5); // 0..1
    return {
      Root: { r: [-(22 + 4 * S(p)), 0, 0], at: [0, 0.1 * S(p), 0] },
      Waist: { r: [-6, 0, 0] }, Neck: { r: [24, 0, 0] },
      RightShoulder: { r: [165 - 70 * pull, 0, 10 + 45 * pull] }, RightElbow: { r: [10 + 70 * pull * (1 - pull) * 4, 0, 0] }, RightWrist: { r: [0, 0, 0] },
      LeftShoulder: { r: [165 - 70 * pull, 0, -(10 + 45 * pull)] }, LeftElbow: { r: [10 + 70 * pull * (1 - pull) * 4, 0, 0] }, LeftWrist: { r: [0, 0, 0] },
      RightHip: { r: [-(5 - 35 * kick), 0, 6 + 18 * kick] }, RightKnee: { r: [-(10 + 70 * kick), 0, 0] }, RightAnkle: { r: [-30, 0, 0] },
      LeftHip: { r: [-(5 - 35 * kick), 0, -(6 + 18 * kick)] }, LeftKnee: { r: [-(10 + 70 * kick), 0, 0] }, LeftAnkle: { r: [-30, 0, 0] },
    };
  } },
  // Treading water: upright, bobbing, hands sculling out to the sides and back, legs cycling slowly.
  swimidle: { length: 2.4, loop: true, priority: 'Core', pose: p => ({
    Root: { r: [-4 + 2 * S(p, 0.25), 0, 0], at: [0, 0.12 * S(p), 0] },
    Waist: { r: [2, 3 * S(p), 0] }, Neck: { r: [-4, 0, 0] },
    RightShoulder: { r: [35 + 12 * S(p), 18 * S(p, 0.25), 42 + 10 * S(p)] }, RightElbow: { r: [40 + 12 * S(p, 0.25), 0, 0] }, RightWrist: { r: [0, 0, -20 * S(p)] },
    LeftShoulder: { r: [35 + 12 * S(p), -18 * S(p, 0.25), -(42 + 10 * S(p))] }, LeftElbow: { r: [40 + 12 * S(p, 0.25), 0, 0] }, LeftWrist: { r: [0, 0, 20 * S(p)] },
    RightHip: { r: [25 + 20 * S(p), 0, 5] }, RightKnee: { r: [-(35 + 25 * S(p, 0.15)), 0, 0] }, RightAnkle: { r: [-15, 0, 0] },
    LeftHip: { r: [25 - 20 * S(p), 0, -5] }, LeftKnee: { r: [-(35 - 25 * S(p, 0.15)), 0, 0] }, LeftAnkle: { r: [-15, 0, 0] },
  }) },
};
export function keyedClip(name) {
  const { length, loop, priority, pose } = KEYED[name], n = Math.round(length * FPS), keyframes = [];
  for (let i = 0; i <= n; i++) {
    const p = i / n, P = pose(p), poses = [];
    for (const [jn, , p1] of R15_JOINTS) {
      const j = P[jn] || { r: [0, 0, 0] }, [x, y, z] = j.at || [0, 0, 0];
      poses.push([p1, [x, y, z, ...fromEuler(...j.r)].map(r6), 1, 'Linear', 'In']);
    }
    keyframes.push({ t: r6(p * length), poses });
  }
  return { name, loop, priority, length, source: 'Claude Studio (keyed in tools/kaykitanims.mjs)', keyframes };
}
export const KEYED_CLIPS = Object.keys(KEYED);

if (process.argv[1] && process.argv[1].endsWith('kaykitanims.mjs')) {
  const src = process.argv[2] || path.join(ROOT, '.cache/kaykit/Rogue.glb');
  if (!fs.existsSync(src)) { console.log(`no ${src}: put KayKit's Adventurers 1.0 Characters/gltf/Rogue.glb there (assets/characters/kaykit/README.md)`); process.exit(1); }
  const bytes = fs.readFileSync(src), sk = kaykitSkeleton(bytes), { info } = convertKayKit(bytes, { keep: ['Cape'] });
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.json')) fs.unlinkSync(path.join(OUT, f)); // (Roblox's files go)
  for (const [name, spec] of Object.entries(FROM_KAYKIT)) {
    const clip = retarget(sk, info.scale, { ...spec, name });
    fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(clip));
    console.log(`${name}: KayKit ${spec.clip}, ${clip.length} s, ${clip.keyframes.length} keys`);
  }
  for (const name of KEYED_CLIPS) {
    const clip = keyedClip(name);
    fs.writeFileSync(path.join(OUT, name + '.json'), JSON.stringify(clip));
    console.log(`${name}: keyed, ${clip.length} s, ${clip.keyframes.length} keys`);
  }
}
