// The digests EncodingService:ComputeBufferHash and ComputeStringHash give (enums/HashAlgorithm.yaml), synchronous and in
// plain JS: Md5 (16 bytes), Sha1 (20), Sha256 (32), Blake2b (BLAKE2b with a 32-byte digest, which isn't BLAKE2b-512
// truncated) and Blake3 (32). Each takes and returns a Uint8Array. Checked against Node's crypto, Python's hashlib and
// BLAKE3's published vectors (test/encoding.test.mjs).

const rotl = (x, n) => (x << n) | (x >>> (32 - n));
const rotr = (x, n) => (x >>> n) | (x << (32 - n));

// Merkle-Damgard padding: the message, 0x80, zeros, then its bit length (64 bits, big- or little-endian).
function pad(b, bigEndian) {
  const n = b.length, total = ((n + 9 + 63) >> 6) << 6, out = new Uint8Array(total);
  out.set(b); out[n] = 0x80;
  const dv = new DataView(out.buffer), bitsLo = (n * 8) >>> 0, bitsHi = Math.floor(n / 2 ** 29);
  if (bigEndian) { dv.setUint32(total - 8, bitsHi); dv.setUint32(total - 4, bitsLo); } else { dv.setUint32(total - 8, bitsLo, true); dv.setUint32(total - 4, bitsHi, true); }
  return dv;
}

const MD5_K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0);
const MD5_S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
export function md5(b) {
  const dv = pad(b, false);
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const m = new Int32Array(16);
  for (let off = 0; off < dv.byteLength; off += 64) {
    for (let i = 0; i < 16; i++) m[i] = dv.getInt32(off + i * 4, true);
    let a = a0, B = b0, c = c0, d = d0;
    for (let i = 0; i < 64; i++) {
      let f, g;
      if (i < 16) { f = (B & c) | (~B & d); g = i; } else if (i < 32) { f = (d & B) | (~d & c); g = (5 * i + 1) & 15; } else if (i < 48) { f = B ^ c ^ d; g = (3 * i + 5) & 15; } else { f = c ^ (B | ~d); g = (7 * i) & 15; }
      const t = d; d = c; c = B;
      B = (B + rotl((a + f + MD5_K[i] + m[g]) | 0, MD5_S[(i >> 4) * 4 + (i & 3)])) | 0;
      a = t;
    }
    a0 = (a0 + a) | 0; b0 = (b0 + B) | 0; c0 = (c0 + c) | 0; d0 = (d0 + d) | 0;
  }
  const out = new Uint8Array(16), o = new DataView(out.buffer);
  [a0, b0, c0, d0].forEach((v, i) => o.setInt32(i * 4, v, true));
  return out;
}

export function sha1(b) {
  const dv = pad(b, true), w = new Int32Array(80);
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  for (let off = 0; off < dv.byteLength; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4);
    for (let i = 16; i < 80; i++) w[i] = rotl(w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16], 1);
    let a = h0, B = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      const f = i < 20 ? (B & c) | (~B & d) : i < 40 ? B ^ c ^ d : i < 60 ? (B & c) | (B & d) | (c & d) : B ^ c ^ d;
      const k = i < 20 ? 0x5A827999 : i < 40 ? 0x6ED9EBA1 : i < 60 ? 0x8F1BBCDC : 0xCA62C1D6;
      const t = (rotl(a, 5) + f + e + k + w[i]) | 0;
      e = d; d = c; c = rotl(B, 30); B = a; a = t;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + B) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  const out = new Uint8Array(20), o = new DataView(out.buffer);
  [h0, h1, h2, h3, h4].forEach((v, i) => o.setInt32(i * 4, v));
  return out;
}

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
const IV = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
export function sha256(b) {
  const dv = pad(b, true), w = new Int32Array(64), h = Int32Array.from(IV);
  for (let off = 0; off < dv.byteLength; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getInt32(off + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3), s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, B, c, d, e, f, g, H] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (H + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + SHA256_K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & B) ^ (a & c) ^ (B & c))) | 0;
      H = g; g = f; f = e; e = (d + t1) | 0; d = c; c = B; B = a; a = (t1 + t2) | 0;
    }
    [a, B, c, d, e, f, g, H].forEach((v, i) => { h[i] = (h[i] + v) | 0; });
  }
  const out = new Uint8Array(32), o = new DataView(out.buffer);
  h.forEach((v, i) => o.setInt32(i * 4, v));
  return out;
}

// BLAKE2b (RFC 7693), 64-bit words as low/high 32-bit pairs, unkeyed, digest length 32.
const B2_IV = new Uint32Array([0xF3BCC908, 0x6A09E667, 0x84CAA73B, 0xBB67AE85, 0xFE94F82B, 0x3C6EF372, 0x5F1D36F1, 0xA54FF53A, 0xADE682D1, 0x510E527F, 0x2B3E6C1F, 0x9B05688C, 0xFB41BD6B, 0x1F83D9AB, 0x137E2179, 0x5BE0CD19]);
const SIGMA = [
  0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 14, 10, 4, 8, 9, 15, 13, 6, 1, 12, 0, 2, 11, 7, 5, 3,
  11, 8, 12, 0, 5, 2, 15, 13, 10, 14, 3, 6, 7, 1, 9, 4, 7, 9, 3, 1, 13, 12, 11, 14, 2, 6, 5, 10, 4, 0, 15, 8,
  9, 0, 5, 7, 2, 4, 10, 15, 14, 1, 11, 12, 6, 8, 3, 13, 2, 12, 6, 10, 0, 11, 8, 3, 4, 13, 7, 5, 15, 14, 1, 9,
  12, 5, 1, 15, 14, 13, 4, 10, 0, 7, 6, 3, 9, 2, 8, 11, 13, 11, 7, 14, 12, 1, 3, 9, 5, 0, 15, 4, 8, 6, 2, 10,
  6, 15, 14, 9, 11, 3, 0, 8, 12, 2, 13, 7, 1, 4, 10, 5, 10, 2, 8, 4, 7, 6, 1, 5, 15, 11, 9, 14, 3, 12, 13, 0];
export function blake2b(b, outLen = 32) {
  const h = Uint32Array.from(B2_IV), v = new Uint32Array(32), m = new Uint32Array(32);
  h[0] ^= 0x01010000 ^ outLen;
  const add = (a, x) => { const o0 = v[a] + v[x]; let o1 = v[a + 1] + v[x + 1]; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const addm = (a, lo, hi) => { const o0 = v[a] + lo; let o1 = v[a + 1] + hi; if (o0 >= 0x100000000) o1++; v[a] = o0; v[a + 1] = o1; };
  const G = (a, B, c, d, ix, iy) => {
    add(a, B); addm(a, m[ix], m[ix + 1]);
    let x0 = v[d] ^ v[a], x1 = v[d + 1] ^ v[a + 1]; v[d] = x1; v[d + 1] = x0;
    add(c, d);
    x0 = v[B] ^ v[c]; x1 = v[B + 1] ^ v[c + 1]; v[B] = (x0 >>> 24) ^ (x1 << 8); v[B + 1] = (x1 >>> 24) ^ (x0 << 8);
    add(a, B); addm(a, m[iy], m[iy + 1]);
    x0 = v[d] ^ v[a]; x1 = v[d + 1] ^ v[a + 1]; v[d] = (x0 >>> 16) ^ (x1 << 16); v[d + 1] = (x1 >>> 16) ^ (x0 << 16);
    add(c, d);
    x0 = v[B] ^ v[c]; x1 = v[B + 1] ^ v[c + 1]; v[B] = (x1 >>> 31) ^ (x0 << 1); v[B + 1] = (x0 >>> 31) ^ (x1 << 1);
  };
  const block = new Uint8Array(128), dv = new DataView(block.buffer);
  const compress = (t, last) => {
    for (let i = 0; i < 16; i++) { v[i] = h[i]; v[i + 16] = B2_IV[i]; }
    v[24] ^= t >>> 0; v[25] ^= Math.floor(t / 2 ** 32);
    if (last) { v[28] = ~v[28]; v[29] = ~v[29]; }
    for (let i = 0; i < 32; i++) m[i] = dv.getUint32(i * 4, true);
    for (let r = 0; r < 12; r++) {
      const s = (r % 10) * 16, S = i => SIGMA[s + i] * 2;
      G(0, 8, 16, 24, S(0), S(1)); G(2, 10, 18, 26, S(2), S(3)); G(4, 12, 20, 28, S(4), S(5)); G(6, 14, 22, 30, S(6), S(7));
      G(0, 10, 20, 30, S(8), S(9)); G(2, 12, 22, 24, S(10), S(11)); G(4, 14, 16, 26, S(12), S(13)); G(6, 8, 18, 28, S(14), S(15));
    }
    for (let i = 0; i < 16; i++) h[i] ^= v[i] ^ v[i + 16];
  };
  let p = 0;
  for (; b.length - p > 128; p += 128) { block.set(b.subarray(p, p + 128)); compress(p + 128, false); }
  block.fill(0); block.set(b.subarray(p)); compress(b.length, true);
  const out = new Uint8Array(outLen);
  for (let i = 0; i < outLen; i++) out[i] = h[i >> 2] >>> (8 * (i & 3));
  return out;
}

// BLAKE3, the default hash mode, 32-byte output.
const PERM = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8];
const CHUNK_START = 1, CHUNK_END = 2, PARENT = 4, ROOT = 8;
function b3compress(cv, m, counter, len, flags) {
  const s = new Uint32Array(16);
  s.set(cv); s.set(IV.slice(0, 4), 8);
  s[12] = counter >>> 0; s[13] = Math.floor(counter / 2 ** 32); s[14] = len; s[15] = flags;
  const g = (a, B, c, d, x, y) => {
    s[a] = s[a] + s[B] + x; s[d] = rotr(s[d] ^ s[a], 16); s[c] = s[c] + s[d]; s[B] = rotr(s[B] ^ s[c], 12);
    s[a] = s[a] + s[B] + y; s[d] = rotr(s[d] ^ s[a], 8); s[c] = s[c] + s[d]; s[B] = rotr(s[B] ^ s[c], 7);
  };
  let w = Uint32Array.from(m);
  for (let r = 0; r < 7; r++) {
    g(0, 4, 8, 12, w[0], w[1]); g(1, 5, 9, 13, w[2], w[3]); g(2, 6, 10, 14, w[4], w[5]); g(3, 7, 11, 15, w[6], w[7]);
    g(0, 5, 10, 15, w[8], w[9]); g(1, 6, 11, 12, w[10], w[11]); g(2, 7, 8, 13, w[12], w[13]); g(3, 4, 9, 14, w[14], w[15]);
    if (r < 6) w = Uint32Array.from(PERM, i => w[i]);
  }
  for (let i = 0; i < 8; i++) s[i] ^= s[i + 8];
  return s.subarray(0, 8);
}
const words = (b, p, len) => { const blk = new Uint8Array(64); blk.set(b.subarray(p, p + len)); const dv = new DataView(blk.buffer); return Uint32Array.from({ length: 16 }, (_, i) => dv.getUint32(i * 4, true)); };
export function blake3(b) {
  const key = Uint32Array.from(IV), chunks = Math.max(1, Math.ceil(b.length / 1024)), stack = [];
  // A chunk's output: its last block, not yet compressed, so the root flag can still be added.
  const chunkOut = c => {
    const start = c * 1024, len = Math.min(1024, b.length - start), blocks = Math.max(1, Math.ceil(len / 64));
    let cv = key;
    for (let j = 0; j < blocks - 1; j++) cv = b3compress(cv, words(b, start + j * 64, 64), c, 64, j === 0 ? CHUNK_START : 0);
    const j = blocks - 1, bl = len - j * 64;
    return { cv, m: words(b, start + j * 64, bl), counter: c, len: bl, flags: (j === 0 ? CHUNK_START : 0) | CHUNK_END };
  };
  const cvOf = o => b3compress(o.cv, o.m, o.counter, o.len, o.flags);
  const parent = (l, r) => ({ cv: key, m: Uint32Array.from([...l, ...r]), counter: 0, len: 64, flags: PARENT });
  for (let c = 0; c < chunks - 1; c++) {
    let cv = cvOf(chunkOut(c));
    for (let total = c + 1; !(total & 1); total >>= 1) cv = cvOf(parent(stack.pop(), cv));
    stack.push(cv);
  }
  let out = chunkOut(chunks - 1);
  while (stack.length) out = parent(stack.pop(), cvOf(out));
  const h = b3compress(out.cv, out.m, out.counter, out.len, out.flags | ROOT), r = new Uint8Array(32), dv = new DataView(r.buffer);
  h.forEach((x, i) => dv.setUint32(i * 4, x, true));
  return r;
}

export const HASHES = { Md5: md5, Sha1: sha1, Sha256: sha256, Blake2b: b => blake2b(b, 32), Blake3: blake3 };
