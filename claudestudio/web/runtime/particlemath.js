// The particle helpers both emitters use (runtime/particles.js, the 3D one; runtime/particles2d.js, ParticleEmitter2D):
// a seeded generator, a hash, sequences at a particle's age. (No Babylon here: node tests load it.)
// A small seeded generator, so tests see the same particles every run.
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const hash = (a, b) => { let h = Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x632BE5AB, 0xC2B2AE35); h ^= h >>> 13; h = Math.imul(h, 0x27D4EB2F); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

// A NumberSequence at time t, with this particle's own keypoint values.
export function seqAt(k, vals, t) {
  if (t <= k[0][0]) return vals[0];
  for (let i = 1; i < k.length; i++) {
    if (t <= k[i][0]) { const t0 = k[i - 1][0], t1 = k[i][0], f = t1 > t0 ? (t - t0) / (t1 - t0) : 1; return vals[i - 1] + (vals[i] - vals[i - 1]) * f; }
  }
  return vals[vals.length - 1];
}
export function colorAt(k, t, out) {
  let i = 1; while (i < k.length - 1 && t > k[i][0]) i++;
  const t0 = k[i - 1][0], t1 = k[i][0], f = t1 > t0 ? Math.min(1, Math.max(0, (t - t0) / (t1 - t0))) : 1;
  const a = k[i - 1][1], b = k[i][1];
  out[0] = a.r + (b.r - a.r) * f; out[1] = a.g + (b.g - a.g) * f; out[2] = a.b + (b.b - a.b) * f;
  return out;
}
export const draw = (k, r) => k.map(([, v, e]) => e > 0 ? v + (r() * 2 - 1) * e : v);
