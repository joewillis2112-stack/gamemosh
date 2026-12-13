// Animation curves' keys and how they're sampled (classes/FloatCurve.yaml, RotationCurve.yaml, ValueCurve.yaml,
// EulerRotationCurve.yaml, CompositeValueCurve.yaml; datatypes/FloatCurveKey.yaml, RotationCurveKey.yaml,
// ValueCurveKey.yaml; enums/KeyInterpolationMode.yaml). Engine-free; web/datamodel.js keeps a curve's keys on the
// instance (inst.curveKeys) and web/animation.js plays a CurveAnimation through compileCurveAnimation.
// A key: { t, v, mode: 'Constant' | 'Linear' | 'Cubic', lt, rt } (tangents null while unset: "an effective value of 0").
// - A segment runs from a key to the next, as the first key's mode says: Constant holds its value, Linear interpolates
//   (rotations: spherical), Cubic is a cubic Hermite spline from its RightTangent to the next key's LeftTangent (slopes
//   per second). Before the first key and after the last, the curve holds the end's value.
// - UNSURE: a rotation's tangents are numbers, so a cubic rotation segment here eases the spherical interpolation's
//   fraction by them (0 and 0: smoothstep). A ValueCurve's cubic segments on vectors and colours ease the same way;
//   numbers use the Hermite spline. Types that can't be interpolated (strings, booleans, enums, sequences) hold, as
//   "revert to Constant interpolation" says.
import { CF } from './cframe.js';

export const MODES = ['Constant', 'Linear', 'Cubic'];

/** Insert or replace (same time) a key; returns [added, its one-based index]. */
export function insertKey(keys, key) {
  let i = 0;
  while (i < keys.length && keys[i].t < key.t) i++;
  if (i < keys.length && keys[i].t === key.t) { keys[i] = key; return [false, i + 1]; }
  keys.splice(i, 0, key);
  return [true, i + 1];
}
/** Keys sorted by time, duplicate times removed stably (the first kept), as SetKeys takes them. */
export function sortedKeys(list) {
  const s = list.map((k, i) => [k, i]).sort((a, b) => a[0].t - b[0].t || a[1] - b[1]).map(x => x[0]);
  return s.filter((k, i) => i === 0 || k.t !== s[i - 1].t);
}
/** GetKeyIndicesAtTime: [the last key at or before t (else min(1, length)), the first at or after t (else length)]. */
export function keyIndicesAt(keys, t) {
  let a = 0, b = 0;
  for (let i = 0; i < keys.length; i++) if (keys[i].t <= t) a = i + 1;
  for (let i = keys.length - 1; i >= 0; i--) if (keys[i].t >= t) b = i + 1;
  return [a || Math.min(1, keys.length), b || keys.length];
}
const hermite = (p0, m0, p1, m1, h, s) => {
  const s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * p0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * p1 + (s3 - s2) * h * m1;
};
// The segment t falls in: { a, b, s (0..1), h }, or { a } alone at or beyond an end.
function segment(keys, t) {
  const n = keys.length;
  if (t <= keys[0].t || n === 1) return { a: keys[0] };
  if (t >= keys[n - 1].t) return { a: keys[n - 1] };
  let i = 0;
  while (keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1], h = b.t - a.t;
  return { a, b, h, s: h > 0 ? (t - a.t) / h : 0 };
}
// The fraction of the way a segment is at s, its mode applied (Cubic: eased by the tangents, UNSURE above).
const fraction = ({ a, b, s, h }) => a.mode === 'Constant' ? 0 : a.mode === 'Linear' ? s : hermite(0, a.rt ?? 0, 1, b.lt ?? 0, h, s);

/** A FloatCurve's value at t (null when it has no keys). */
export function floatAt(keys, t) {
  if (!keys.length) return null;
  const g = segment(keys, t);
  if (!g.b) return g.a.v;
  const { a, b, s, h } = g;
  if (a.mode === 'Constant') return a.v;
  if (a.mode === 'Linear') return a.v + (b.v - a.v) * s;
  return hermite(a.v, a.rt ?? 0, b.v, b.lt ?? 0, h, s);
}
// A CFrame's rotation alone.
const rotationOf = cf => new CF([0, 0, 0, ...cf.m.slice(3)]);
/** A RotationCurve's rotation at t (identity when it has no keys). */
export function rotationAt(keys, t) {
  if (!keys.length) return new CF();
  const g = segment(keys, t);
  if (!g.b || g.a.mode === 'Constant') return rotationOf(g.a.v);
  return rotationOf(g.a.v).lerp(rotationOf(g.b.v), fraction(g));
}

// A value's interpolation, for the types that have one.
function lerpOf(v) {
  if (typeof v === 'number') return (a, b, f) => a + (b - a) * f;
  if (!v || typeof v !== 'object') return null;
  if (v instanceof CF) return (a, b, f) => a.lerp(b, f);
  // (by their fields: Vector3, Vector2, Color3, UDim, UDim2)
  const C = v.constructor, fields = 'xs' in v ? ['xs', 'xo', 'ys', 'yo'] : 'r' in v && 'g' in v && 'b' in v ? ['r', 'g', 'b'] : 's' in v && 'o' in v ? ['s', 'o'] : 'z' in v && 'x' in v ? ['x', 'y', 'z'] : 'x' in v && 'y' in v ? ['x', 'y'] : null;
  if (!fields) return null;
  return (a, b, f) => { const o = Object.create(C.prototype); Object.assign(o, a); for (const k of fields) o[k] = a[k] + (b[k] - a[k]) * f; return o; };
}
/** A ValueCurve's value at t (null when it has no keys). */
export function valueAt(keys, t) {
  if (!keys.length) return null;
  const g = segment(keys, t);
  if (!g.b || g.a.mode === 'Constant') return g.a.v;
  if (typeof g.a.v === 'number' && typeof g.b.v === 'number') return floatAt(keys, t);
  const L = lerpOf(g.a.v);
  return L && g.b.v && g.b.v.constructor === g.a.v.constructor ? L(g.a.v, g.b.v, fraction(g)) : g.a.v;
}

// Rotation about one axis, as a CFrame.
function axisCF(axis, a) {
  const c = Math.cos(a), s = Math.sin(a);
  if (axis === 'X') return new CF([0, 0, 0, 1, 0, 0, 0, c, -s, 0, s, c]);
  if (axis === 'Y') return new CF([0, 0, 0, c, 0, s, 0, 1, 0, -s, 0, c]);
  return new CF([0, 0, 0, c, -s, 0, s, c, 0, 0, 0, 1]);
}
/** The rotation from Euler angles (radians) in a RotationOrder: XYZ is Rx * Ry * Rz (CFrame.fromEulerAnglesXYZ), YXZ is
 *  Ry * Rx * Rz (fromEulerAnglesYXZ), and so on. */
export function eulerCF(x, y, z, order = 'XYZ') {
  const a = { X: x, Y: y, Z: z };
  return [...order].reduce((cf, k) => cf.mul(axisCF(k, a[k])), new CF());
}
