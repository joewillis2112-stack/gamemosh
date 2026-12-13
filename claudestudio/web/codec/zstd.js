// Zstandard (RFC 8878) in plain JS, for EncodingService:CompressBuffer and DecompressBuffer (classes/EncodingService.yaml).
// - zstdDecompress: the whole format. It reads raw, RLE and compressed blocks; Huffman literals (direct and FSE-coded
//   weights, one or four streams, treeless repeats); predefined, RLE, FSE-described and repeated sequence tables;
//   repeat offsets; content checksums (XXH64); skippable and concatenated frames.
//   It throws on anything malformed. Dictionaries aren't supported (a frame that names one is an error).
// - zstdCompress: single-segment frames with the content size. It finds LZ77 matches with a hash chain whose depth and
//   laziness grow with the level. Each block's sequence tables are predefined, RLE or described, whichever is cheapest.
//   Literals are Huffman-coded (weights direct or FSE-coded) when that saves bytes, and are otherwise stored raw or as
//   one repeated byte.
//   OURS: the ratio is below the reference encoder's (a simpler match search, no optimal parsing, no repeated tables).
//   The output is plain zstd that any decoder reads; tested against Node's zlib both ways (test/encoding.test.mjs).
// - zstdContentSize: the first frame's declared size, or null.

const LL_BASE = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24, 28, 32, 40, 48, 64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536];
const LL_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
const ML_BASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37, 39, 41, 43, 47, 51, 59, 67, 83, 99, 131, 259, 515, 1027, 2051, 4099, 8195, 16387, 32771, 65539];
const ML_BITS = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 3, 3, 4, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16];
// The predefined distributions (RFC 8878 3.1.1.3.2.2).
const LL_NORM = [4, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 2, 1, 1, 1, 1, 1, -1, -1, -1, -1];
const ML_NORM = [1, 4, 3, 2, 2, 2, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1, -1, -1];
const OF_NORM = [1, 1, 1, 1, 1, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, -1, -1, -1, -1, -1];
const MAGIC = 0xFD2FB528, BLOCK_MAX = 1 << 17, LIMIT = 1 << 30;

const corrupt = (why) => { throw new Error('zstd: corrupt data (' + why + ')'); };
const hi = x => 31 - Math.clz32(x);

// Bits of src[start, ...) numbered LSB-first from 0; bits outside [0, len) read as 0.
function bits(src, start, len, p, n) {
  if (n <= 0) return 0;
  let v = 0, got = 0;
  if (p < 0) { got = -p; p = 0; if (got >= n) return 0; }
  const nbits = len * 8;
  while (got < n && p < nbits) {
    const off = p & 7, take = Math.min(8 - off, n - got);
    v += ((src[start + (p >> 3)] >> off) & ((1 << take) - 1)) * 2 ** got;
    got += take; p += take;
  }
  return v;
}

// A backward bitstream (the end marker is the last byte's highest set bit); `pos` falls below 0 when reads overrun.
class BackReader {
  constructor(src, start, end) {
    if (end <= start || end > src.length) corrupt('bitstream size');
    const last = src[end - 1];
    if (!last) corrupt('bitstream end marker');
    this.src = src; this.start = start; this.len = end - start;
    this.pos = (end - start - 1) * 8 + hi(last);
  }
  peek(n) { return bits(this.src, this.start, this.len, this.pos - n, n); }
  read(n) { if (!n) return 0; this.pos -= n; return bits(this.src, this.start, this.len, this.pos, n); }
}

// The decoding table for a normalized distribution (RFC 8878 4.1.1); also the spread the encoder's table uses.
function spread(norm, al) {
  const size = 1 << al, sym = new Uint8Array(size);
  let high = size - 1;
  for (let s = 0; s < norm.length; s++) if (norm[s] === -1) sym[high--] = s;
  const step = (size >> 1) + (size >> 3) + 3, mask = size - 1;
  let pos = 0;
  for (let s = 0; s < norm.length; s++) for (let i = 0; i < norm[s]; i++) { sym[pos] = s; do pos = (pos + step) & mask; while (pos > high); }
  if (pos !== 0) corrupt('distribution');
  return sym;
}
function fseTable(norm, al) {
  const size = 1 << al, sym = spread(norm, al), nb = new Uint8Array(size), base = new Int32Array(size);
  const next = norm.map(p => p === -1 ? 1 : p);
  for (let u = 0; u < size; u++) { const x = next[sym[u]]++, b = al - hi(x); nb[u] = b; base[u] = (x << b) - size; }
  return { sym, nb, base, al };
}
const rleTable = s => ({ sym: Uint8Array.of(s), nb: new Uint8Array(1), base: new Int32Array(1), al: 0 });

// An FSE table description (RFC 8878 4.1.1): the distribution, its accuracy log and the bytes it took.
function readNCount(src, p, end, maxSym, maxAL) {
  const len = end - p;
  let pos = 0;
  const peek = n => bits(src, p, len, pos, n);
  const al = peek(4) + 5; pos = 4;
  if (al > maxAL) corrupt('accuracy log');
  let remaining = (1 << al) + 1, threshold = 1 << al, nbBits = al + 1, s = 0, prev0 = false;
  const norm = [];
  while (remaining > 1 && s <= maxSym) {
    if (prev0) {
      let rep;
      do { rep = peek(2); pos += 2; for (let k = 0; k < rep; k++) norm[s++] = 0; } while (rep === 3);
      if (s > maxSym) corrupt('symbol count');
    }
    const max = 2 * threshold - 1 - remaining;
    let count = peek(nbBits - 1);
    if (count < max) pos += nbBits - 1;
    else { count = peek(nbBits); if (count >= threshold) count -= max; pos += nbBits; }
    count--;
    remaining -= Math.abs(count);
    norm[s++] = count;
    prev0 = count === 0;
    while (remaining < threshold) { nbBits--; threshold >>= 1; }
  }
  if (remaining !== 1 || s > maxSym + 1) corrupt('distribution total');
  const bytes = (pos + 7) >> 3;
  if (bytes > len) corrupt('table description size');
  while (norm.length <= maxSym) norm.push(0);
  return { norm, al, bytes };
}

// A Huffman tree description (RFC 8878 4.2.1): the decoding table and the bytes it took.
function readHuffman(src, p, end) {
  const h = src[p], weights = [];
  let used;
  if (h < 128) {
    used = 1 + h;
    if (p + used > end) corrupt('huffman header');
    const nc = readNCount(src, p + 1, p + used, 255, 6), t = fseTable(nc.norm, nc.al);
    const r = new BackReader(src, p + 1 + nc.bytes, p + used);
    let s1 = r.read(t.al), s2 = r.read(t.al);
    for (;;) {
      if (weights.length > 253) corrupt('huffman weights');
      weights.push(t.sym[s1]); s1 = t.base[s1] + r.read(t.nb[s1]);
      if (r.pos < 0) { weights.push(t.sym[s2]); break; }
      weights.push(t.sym[s2]); s2 = t.base[s2] + r.read(t.nb[s2]);
      if (r.pos < 0) { weights.push(t.sym[s1]); break; }
    }
  } else {
    const n = h - 127;
    used = 1 + ((n + 1) >> 1);
    if (p + used > end) corrupt('huffman header');
    for (let i = 0; i < n; i++) { const b = src[p + 1 + (i >> 1)]; weights.push(i & 1 ? b & 15 : b >> 4); }
  }
  let total = 0;
  for (const w of weights) { if (w > 11) corrupt('huffman weight'); if (w) total += 1 << (w - 1); }
  if (!total) corrupt('huffman weights');
  const log = hi(total) + 1, rest = (1 << log) - total;
  if (log > 11 || rest & (rest - 1)) corrupt('huffman weights');
  weights.push(hi(rest) + 1);
  const size = 1 << log, sym = new Uint8Array(size), nb = new Uint8Array(size), count = new Int32Array(13), start = new Int32Array(13);
  for (const w of weights) count[w]++;
  for (let w = 1, next = 0; w <= log; w++) { start[w] = next; next += count[w] << (w - 1); }
  weights.forEach((w, s) => { if (!w) return; const n = 1 << (w - 1); sym.fill(s, start[w], start[w] + n); nb.fill(log + 1 - w, start[w], start[w] + n); start[w] += n; });
  return { table: { sym, nb, log }, bytes: used };
}
function huffStream(src, start, end, t, out, o, n) {
  const r = new BackReader(src, start, end);
  for (let i = 0; i < n; i++) { const v = r.peek(t.log); out[o + i] = t.sym[v]; r.pos -= t.nb[v]; }
  if (r.pos !== 0) corrupt('literals stream');
}

function readLiterals(src, p, end, st) {
  const b0 = src[p], type = b0 & 3, sf = (b0 >> 2) & 3;
  if (type < 2) {
    let size, hl;
    if (!(sf & 1)) { size = b0 >> 3; hl = 1; } else if (sf === 1) { size = (b0 >> 4) + (src[p + 1] << 4); hl = 2; } else { size = (b0 >> 4) + (src[p + 1] << 4) + (src[p + 2] << 12); hl = 3; }
    if (size > BLOCK_MAX) corrupt('literals size');
    if (type === 0) { if (p + hl + size > end) corrupt('literals size'); return { lits: src.subarray(p + hl, p + hl + size), p: p + hl + size }; }
    if (p + hl + 1 > end) corrupt('literals size');
    return { lits: new Uint8Array(size).fill(src[p + hl]), p: p + hl + 1 };
  }
  const hl = sf < 2 ? 3 : sf + 2, v = bits(src, p, hl, 4, hl * 8 - 4), w = sf < 2 ? 10 : sf === 2 ? 14 : 18;
  const regen = v % 2 ** w, comp = Math.floor(v / 2 ** w), streams = sf === 0 ? 1 : 4;
  let q = p + hl;
  const stop = q + comp;
  if (stop > end || regen > BLOCK_MAX) corrupt('literals size');
  if (type === 2) { const h = readHuffman(src, q, stop); st.huf = h.table; q += h.bytes; } else if (!st.huf) corrupt('treeless literals with no table');
  const out = new Uint8Array(regen);
  if (streams === 1) huffStream(src, q, stop, st.huf, out, 0, regen);
  else {
    if (q + 6 > stop) corrupt('jump table');
    const s1 = src[q] | src[q + 1] << 8, s2 = src[q + 2] | src[q + 3] << 8, s3 = src[q + 4] | src[q + 5] << 8, seg = (regen + 3) >> 2, last = regen - 3 * seg;
    q += 6;
    if (last < 0 || q + s1 + s2 + s3 > stop) corrupt('jump table');
    huffStream(src, q, q + s1, st.huf, out, 0, seg); q += s1;
    huffStream(src, q, q + s2, st.huf, out, seg, seg); q += s2;
    huffStream(src, q, q + s3, st.huf, out, 2 * seg, seg); q += s3;
    huffStream(src, q, stop, st.huf, out, 3 * seg, last);
  }
  return { lits: out, p: stop };
}

let PRE = null;
const predefined = () => PRE || (PRE = { LL: fseTable(LL_NORM, 6), OF: fseTable(OF_NORM, 5), ML: fseTable(ML_NORM, 6) });

// The offset an Offset_Value (1-3 repeat codes, more a new offset + 3) names, updating the repeat offsets as both
// sides must (RFC 8878 3.1.1.5).
function resolveOffset(reps, ofv, ll) {
  if (ofv > 3) { reps[2] = reps[1]; reps[1] = reps[0]; return (reps[0] = ofv - 3); }
  const idx = ofv - 1 + (ll === 0 ? 1 : 0);
  if (idx === 0) return reps[0];
  let off = idx === 3 ? reps[0] - 1 : reps[idx];
  if (!off) off = 1;
  if (idx !== 1) reps[2] = reps[1];
  reps[1] = reps[0];
  return (reps[0] = off);
}

// A growable output.
class Out {
  constructor(n) { this.b = new Uint8Array(Math.max(16, n)); this.n = 0; }
  need(k) { if (this.n + k > LIMIT) corrupt('more than 1 GB'); if (this.n + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b.subarray(0, this.n)); this.b = nb; } }
  push(bytes) { this.need(bytes.length); this.b.set(bytes, this.n); this.n += bytes.length; }
  fill(v, k) { this.need(k); this.b.fill(v, this.n, this.n + k); this.n += k; }
  copy(off, k, floor) {
    if (off > this.n - floor || off <= 0) corrupt('offset beyond the window');
    this.need(k);
    const b = this.b;
    let i = this.n - off, o = this.n;
    if (off >= k) b.copyWithin(o, i, i + k); else for (let e = o + k; o < e;) b[o++] = b[i++];
    this.n += k;
  }
}

function sequences(src, p, end, st, lits, out, floor) {
  let nseq = src[p++];
  if (nseq >= 128) { if (nseq < 255) nseq = ((nseq - 128) << 8) + src[p++]; else { nseq = src[p] + (src[p + 1] << 8) + 0x7F00; p += 2; } }
  if (p > end) corrupt('sequences header');
  if (!nseq) { if (p !== end) corrupt('block size'); out.push(lits); return; }
  const modes = src[p++], pre = predefined();
  const table = (kind, mode, maxSym, maxAL) => {
    if (mode === 0) return (st[kind] = pre[kind]);
    if (mode === 1) { if (src[p] > maxSym) corrupt('rle symbol'); return (st[kind] = rleTable(src[p++])); }
    if (mode === 2) { const nc = readNCount(src, p, end, maxSym, maxAL); p += nc.bytes; return (st[kind] = fseTable(nc.norm, nc.al)); }
    if (!st[kind]) corrupt('repeated table with none before');
    return st[kind];
  };
  if (modes & 3) corrupt('reserved bits');
  const tLL = table('LL', modes >> 6, 35, 9), tOF = table('OF', (modes >> 4) & 3, 31, 8), tML = table('ML', (modes >> 2) & 3, 52, 9);
  const r = new BackReader(src, p, end), reps = st.reps;
  let sLL = r.read(tLL.al), sOF = r.read(tOF.al), sML = r.read(tML.al), lp = 0;
  for (let i = 0; i < nseq; i++) {
    const ofc = tOF.sym[sOF], mlc = tML.sym[sML], llc = tLL.sym[sLL];
    if (ofc > 31 || mlc > 52 || llc > 35) corrupt('sequence code');
    const ofv = 2 ** ofc + r.read(ofc), ml = ML_BASE[mlc] + r.read(ML_BITS[mlc]), ll = LL_BASE[llc] + r.read(LL_BITS[llc]);
    if (i < nseq - 1) { sLL = tLL.base[sLL] + r.read(tLL.nb[sLL]); sML = tML.base[sML] + r.read(tML.nb[sML]); sOF = tOF.base[sOF] + r.read(tOF.nb[sOF]); }
    if (lp + ll > lits.length) corrupt('literal length');
    out.push(lits.subarray(lp, lp + ll)); lp += ll;
    out.copy(resolveOffset(reps, ofv, ll), ml, floor);
  }
  if (r.pos !== 0) corrupt('sequences bitstream');
  out.push(lits.subarray(lp));
}

function u32(src, p) { return (src[p] | src[p + 1] << 8 | src[p + 2] << 16 | src[p + 3] << 24) >>> 0; }

function frameHeader(src, p) {
  if (p + 5 > src.length) corrupt('frame header');
  const fhd = src[p + 4];
  let q = p + 5;
  const fcsFlag = fhd >> 6, single = (fhd >> 5) & 1, checksum = (fhd >> 2) & 1, dictFlag = fhd & 3;
  if (fhd & 8) corrupt('reserved bit');
  let window = 0;
  if (!single) { const wd = src[q++], base = 2 ** (10 + (wd >> 3)); window = base + (base / 8) * (wd & 7); }
  const db = [0, 1, 2, 4][dictFlag];
  let dict = 0;
  for (let i = 0; i < db; i++) dict += src[q + i] * 2 ** (8 * i);
  q += db;
  const fb = [single ? 1 : 0, 2, 4, 8][fcsFlag];
  let size = null;
  if (fb) { size = 0; for (let i = 0; i < fb; i++) size += src[q + i] * 2 ** (8 * i); if (fb === 2) size += 256; }
  q += fb;
  if (q > src.length) corrupt('frame header');
  if (single) window = size;
  return { q, size, window, checksum, dict };
}

export function zstdContentSize(src) {
  let p = 0;
  while (p + 8 <= src.length && (u32(src, p) & 0xFFFFFFF0) === 0x184D2A50) p += 8 + u32(src, p + 4);
  if (p + 4 > src.length || u32(src, p) !== MAGIC) return null;
  try { return frameHeader(src, p).size; } catch { return null; }
}

export function zstdDecompress(src) {
  const out = new Out(Math.min(zstdContentSize(src) ?? src.length * 4, 1 << 26));
  let p = 0;
  if (!src.length) corrupt('empty');
  while (p < src.length) {
    if (p + 4 > src.length) corrupt('truncated');
    const magic = u32(src, p);
    if ((magic & 0xFFFFFFF0) === 0x184D2A50) { if (p + 8 > src.length) corrupt('truncated'); p += 8 + u32(src, p + 4); if (p > src.length) corrupt('truncated'); continue; }
    if (magic !== MAGIC) corrupt('not a zstd frame');
    const h = frameHeader(src, p);
    if (h.dict) throw new Error('zstd: the data needs a dictionary');
    const floor = out.n, blockMax = Math.min(h.window || BLOCK_MAX, BLOCK_MAX), st = { reps: [1, 4, 8] };
    p = h.q;
    for (let last = 0; !last;) {
      if (p + 3 > src.length) corrupt('truncated');
      const bh = src[p] | src[p + 1] << 8 | src[p + 2] << 16, type = (bh >> 1) & 3, size = bh >>> 3;
      last = bh & 1; p += 3;
      const before = out.n;
      if (type === 0) { if (p + size > src.length) corrupt('truncated'); out.push(src.subarray(p, p + size)); p += size; }
      else if (type === 1) { if (p >= src.length) corrupt('truncated'); out.fill(src[p], size); p += 1; }
      else if (type === 2) {
        const end = p + size;
        if (end > src.length || size > blockMax) corrupt('block size');
        const L = readLiterals(src, p, end, st);
        sequences(src, L.p, end, st, L.lits, out, floor);
        p = end;
      } else corrupt('reserved block type');
      if (out.n - before > blockMax) corrupt('block bigger than the maximum');
    }
    if (h.size != null && out.n - floor !== h.size) corrupt('size differs from the frame header');
    if (h.checksum) {
      if (p + 4 > src.length) corrupt('truncated');
      const want = u32(src, p), got = Number(xxh64(out.b.subarray(floor, out.n)) & 0xFFFFFFFFn);
      if (want !== got) corrupt('checksum');
      p += 4;
    }
  }
  return out.b.slice(0, out.n);
}

// XXH64 (seed 0), for content checksums.
const P1 = 11400714785074694791n, P2 = 14029467366897019727n, P3 = 1609587929392839161n, P4 = 9650029242287828579n, P5 = 2870177450012600261n, M64 = (1n << 64n) - 1n;
const rotl = (x, r) => ((x << r) | (x >> (64n - r))) & M64;
const xround = (acc, lane) => (rotl((acc + lane * P2) & M64, 31n) * P1) & M64;
const xmerge = (acc, v) => ((acc ^ xround(0n, v)) * P1 + P4) & M64;
export function xxh64(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length, u64 = i => dv.getBigUint64(i, true);
  let p = 0, h;
  if (n >= 32) {
    let v1 = (P1 + P2) & M64, v2 = P2, v3 = 0n, v4 = (M64 + 1n - P1) & M64;
    for (; p + 32 <= n; p += 32) { v1 = xround(v1, u64(p)); v2 = xround(v2, u64(p + 8)); v3 = xround(v3, u64(p + 16)); v4 = xround(v4, u64(p + 24)); }
    h = (rotl(v1, 1n) + rotl(v2, 7n) + rotl(v3, 12n) + rotl(v4, 18n)) & M64;
    h = xmerge(xmerge(xmerge(xmerge(h, v1), v2), v3), v4);
  } else h = P5;
  h = (h + BigInt(n)) & M64;
  for (; p + 8 <= n; p += 8) h = (rotl(h ^ xround(0n, u64(p)), 27n) * P1 + P4) & M64;
  if (p + 4 <= n) { h = (rotl(h ^ ((BigInt(dv.getUint32(p, true)) * P1) & M64), 23n) * P2 + P3) & M64; p += 4; }
  for (; p < n; p++) h = (rotl(h ^ ((BigInt(b[p]) * P5) & M64), 11n) * P1) & M64;
  h ^= h >> 33n; h = (h * P2) & M64; h ^= h >> 29n; h = (h * P3) & M64; h ^= h >> 32n;
  return h;
}

// ---- Encoder ----

class Bytes {
  constructor(n = 1024) { this.b = new Uint8Array(n); this.n = 0; }
  need(k) { if (this.n + k > this.b.length) { const nb = new Uint8Array(Math.max(this.b.length * 2, this.n + k)); nb.set(this.b.subarray(0, this.n)); this.b = nb; } }
  u8(v) { this.need(1); this.b[this.n++] = v; }
  put(a) { this.need(a.length); this.b.set(a, this.n); this.n += a.length; }
  le(v, k) { for (let i = 0; i < k; i++) { this.u8(v % 256); v = Math.floor(v / 256); } }
  get bytes() { return this.b.subarray(0, this.n); }
}
// A forward LSB-first bit writer; close() adds the end marker a backward reader starts from.
class BitWriter {
  constructor() { this.o = new Bytes(); this.acc = 0; this.k = 0; }
  write(v, n) {
    while (n > 24) { this.write(v % 2 ** 24, 24); v = Math.floor(v / 2 ** 24); n -= 24; }
    if (!n) return;
    this.acc += (v % 2 ** n) * 2 ** this.k; this.k += n;
    while (this.k >= 8) { this.o.u8(this.acc % 256); this.acc = Math.floor(this.acc / 256); this.k -= 8; }
  }
  close() { this.write(1, 1); if (this.k) { this.o.u8(this.acc); this.acc = 0; this.k = 0; } return this.o.bytes; }
}

function fseCTable(norm, al) {
  const size = 1 << al, sym = spread(norm, al), cum = new Int32Array(norm.length + 1);
  for (let s = 0; s < norm.length; s++) cum[s + 1] = cum[s] + (norm[s] === -1 ? 1 : norm[s]);
  const state = new Uint16Array(size), dnb = new Int32Array(norm.length), dfs = new Int32Array(norm.length);
  for (let u = 0; u < size; u++) state[cum[sym[u]]++] = size + u;
  for (let s = 0, total = 0; s < norm.length; s++) {
    const p = norm[s];
    if (p === 0) dnb[s] = ((al + 1) << 16) - size;
    else if (p === -1 || p === 1) { dnb[s] = (al << 16) - size; dfs[s] = total - 1; total++; }
    else { const out = al - hi(p - 1); dnb[s] = (out << 16) - (p << out); dfs[s] = total - p; total += p; }
  }
  return { state, dnb, dfs, al, size };
}
let CPRE = null;
const cpredefined = () => CPRE || (CPRE = { LL: fseCTable(LL_NORM, 6), OF: fseCTable(OF_NORM, 5), ML: fseCTable(ML_NORM, 6) });
const cinit = (t, s) => { const nb = (t.dnb[s] + (1 << 15)) >> 16; return t.state[((nb << 16) - t.dnb[s] >> nb) + t.dfs[s]]; };
const cenc = (t, st, s, w) => { const nb = (st + t.dnb[s]) >> 16; w.write(st & ((1 << nb) - 1), nb); return t.state[(st >> nb) + t.dfs[s]]; };

const codeOf = (base, v) => { let c = base.length - 1; while (base[c] > v) c--; return c; };

// A distribution over 1 << al cells for these counts (every present symbol at least 1), by greedy adjustment of the
// rounded shares. The caller keeps the distinct symbols within the table.
function normalize(count, total, al) {
  const size = 1 << al, norm = new Array(count.length).fill(0);
  let sum = 0;
  for (let s = 0; s < count.length; s++) if (count[s]) { norm[s] = Math.max(1, Math.round(count[s] * size / total)); sum += norm[s]; }
  while (sum !== size) {
    let best = -1, bv = sum > size ? Infinity : -1;
    for (let s = 0; s < count.length; s++) {
      if (!count[s]) continue;
      if (sum > size) { if (norm[s] > 1) { const c = count[s] * Math.log2(norm[s] / (norm[s] - 1)); if (c < bv) { bv = c; best = s; } } }
      else { const g = count[s] * Math.log2((norm[s] + 1) / norm[s]); if (g > bv) { bv = g; best = s; } }
    }
    if (best < 0) throw new Error('zstd: distribution too wide for its table');
    if (sum > size) { norm[best]--; sum--; } else { norm[best]++; sum++; }
  }
  return norm;
}
// An FSE table description (the inverse of readNCount).
function writeNCount(norm, al) {
  const w = new BitWriter();
  w.write(al - 5, 4);
  let remaining = (1 << al) + 1, threshold = 1 << al, nbBits = al + 1, s = 0, prev0 = false;
  while (remaining > 1 && s < norm.length) {
    if (prev0) { const start = s; while (s < norm.length && !norm[s]) s++; let run = s - start; while (run >= 3) { w.write(3, 2); run -= 3; } w.write(run, 2); }
    let count = norm[s++];
    const max = 2 * threshold - 1 - remaining;
    remaining -= Math.abs(count);
    count++;
    if (count >= threshold) count += max;
    w.write(count, count < max ? nbBits - 1 : nbBits);
    prev0 = count === 1;
    while (remaining < threshold) { nbBits--; threshold >>= 1; }
  }
  if (w.k) { w.o.u8(w.acc); w.acc = 0; w.k = 0; }
  return w.o.bytes;
}
// The estimated bits for these counts under a distribution.
const costOf = (count, norm, al) => { let c = 0; for (let s = 0; s < count.length; s++) if (count[s]) { const p = norm[s] === -1 ? 1 : norm[s]; if (p <= 0) return Infinity; c += count[s] * (al - Math.log2(p)); } return c; };
// Huffman weights FSE-coded with two interleaved states (as the reference's HUF_compressWeights), or null.
function fseWeights(wts) {
  const count = new Array(12).fill(0);
  for (const w of wts) count[w]++;
  if (count.filter(Boolean).length < 2) return null;
  const al = 6, norm = normalize(count, wts.length, al), t = fseCTable(norm, al), w = new BitWriter();
  let i = wts.length, s1, s2;
  if (wts.length & 1) { s1 = cinit(t, wts[--i]); s2 = cinit(t, wts[--i]); s1 = cenc(t, s1, wts[--i], w); }
  else { s2 = cinit(t, wts[--i]); s1 = cinit(t, wts[--i]); }
  while (i > 0) { s2 = cenc(t, s2, wts[--i], w); s1 = cenc(t, s1, wts[--i], w); }
  w.write(s2 - t.size, al); w.write(s1 - t.size, al);
  const desc = writeNCount(norm, al), stream = w.close();
  if (desc.length + stream.length >= 128) return null;
  const o = new Bytes();
  o.u8(desc.length + stream.length); o.put(desc); o.put(stream);
  return o.bytes;
}

// Huffman code lengths of at most maxLen bits, by package-merge (always a complete code).
function huffLengths(freq, maxLen) {
  const syms = [];
  for (let s = 0; s < freq.length; s++) if (freq[s]) syms.push(s);
  syms.sort((a, b) => freq[a] - freq[b] || a - b);
  const leaves = syms.map(s => ({ w: freq[s], l: [s] }));
  let list = leaves;
  for (let d = 1; d < maxLen; d++) {
    const pk = [];
    for (let i = 0; i + 1 < list.length; i += 2) pk.push({ w: list[i].w + list[i + 1].w, l: list[i].l.concat(list[i + 1].l) });
    const m = [];
    for (let i = 0, j = 0; i < leaves.length || j < pk.length;) m.push(j >= pk.length || (i < leaves.length && leaves[i].w <= pk[j].w) ? leaves[i++] : pk[j++]);
    list = m;
  }
  const len = new Uint8Array(freq.length);
  for (let i = 0; i < 2 * syms.length - 2; i++) for (const s of list[i].l) len[s]++;
  return len;
}

function rawLiterals(o, lits, type) {
  const n = lits.length;
  if (n < 32) o.u8(type | n << 3);
  else if (n < 4096) { o.u8(type | 4 | (n & 15) << 4); o.u8(n >> 4); }
  else { o.u8(type | 12 | (n & 15) << 4); o.u8((n >> 4) & 255); o.u8(n >> 12); }
  if (type === 0) o.put(lits); else o.u8(lits[0]);
}

// Huffman-coded literals with direct weights, or null when they don't fit that or wouldn't save anything.
function huffLiterals(lits) {
  const n = lits.length;
  if (n < 64) return null;
  const freq = new Int32Array(256);
  for (let i = 0; i < n; i++) freq[lits[i]]++;
  let last = 255;
  while (!freq[last]) last--;
  if (freq[last] === n) return null;
  const len = huffLengths(freq, 11);
  let log = 0;
  for (const l of len) log = Math.max(log, l);
  const weight = Array.from(len, l => l ? log + 1 - l : 0), count = new Int32Array(13), start = new Int32Array(13), code = new Int32Array(256);
  for (const w of weight) count[w]++;
  for (let w = 1, next = 0; w <= log; w++) { start[w] = next; next += count[w] << (w - 1); }
  for (let s = 0; s < 256; s++) { const w = weight[s]; if (w) { code[s] = start[w] >> (w - 1); start[w] += 1 << (w - 1); } }
  // The tree: weights direct (when there are at most 128 to give) or FSE-coded, whichever is shorter.
  const fw = fseWeights(weight.slice(0, last));
  let tree = new Bytes();
  if (last <= 128) { tree.u8(127 + last); for (let i = 0; i < last; i += 2) tree.u8(weight[i] << 4 | (i + 1 < last ? weight[i + 1] : 0)); }
  if (fw && (last > 128 || fw.length < tree.n)) { tree = new Bytes(); tree.put(fw); }
  if (!tree.n) return null;
  const stream = (a, b) => { const w = new BitWriter(); for (let i = b - 1; i >= a; i--) w.write(code[lits[i]], len[lits[i]]); return w.close(); };
  let body, sf;
  if (n <= 1023) { const s = stream(0, n); if (tree.n + s.length <= 1023) { body = new Bytes(); body.put(tree.bytes); body.put(s); sf = 0; } }
  if (!body) {
    const seg = (n + 3) >> 2, ss = [stream(0, seg), stream(seg, 2 * seg), stream(2 * seg, 3 * seg), stream(3 * seg, n)];
    if (ss.slice(0, 3).some(s => s.length > 65535)) return null;
    body = new Bytes(); body.put(tree.bytes);
    for (let i = 0; i < 3; i++) body.le(ss[i].length, 2);
    for (const s of ss) body.put(s);
    const m = Math.max(n, body.n);
    sf = m <= 1023 ? 1 : m <= 16383 ? 2 : 3;
  }
  const comp = body.n, w = sf < 2 ? 10 : sf === 2 ? 14 : 18, hl = sf < 2 ? 3 : sf + 2;
  if (comp + hl >= n + (n < 32 ? 1 : n < 4096 ? 2 : 3)) return null;
  const o = new Bytes(hl + comp);
  o.le(2 + sf * 4 + (n + comp * 2 ** w) * 16, hl);
  o.put(body.bytes);
  return o.bytes;
}

function compressedBlock(lits, seqs) {
  const o = new Bytes(lits.length + seqs.length * 4 + 16);
  const allSame = lits.length > 0 && lits.every(b => b === lits[0]);
  if (allSame && lits.length > 1) rawLiterals(o, lits, 1);
  else { const h = huffLiterals(lits); if (h) o.put(h); else rawLiterals(o, lits, 0); }
  const n = seqs.length;
  if (n < 128) o.u8(n); else if (n < 0x7F00) { o.u8((n >> 8) + 128); o.u8(n & 255); } else { o.u8(255); o.le(n - 0x7F00, 2); }
  if (!n) return o.bytes;
  const P = cpredefined(), w = new BitWriter();
  const llc = new Uint8Array(n), mlc = new Uint8Array(n), ofc = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const [ll, ml, ofv] = seqs[i]; llc[i] = codeOf(LL_BASE, ll); mlc[i] = codeOf(ML_BASE, ml); ofc[i] = hi(ofv); }
  // Each table: predefined, one symbol (RLE), or a distribution described here, whichever costs fewest bits.
  const desc = [], T = {};
  const choose = (kind, codes, size, maxAL, preNorm, preAL) => {
    const count = new Array(size).fill(0);
    for (const c of codes) count[c]++;
    const used = count.filter(Boolean).length;
    if (used === 1 && n > 2) { const sym = count.findIndex(Boolean), norm = new Array(size).fill(0); norm[sym] = 1; T[kind] = fseCTable(norm, 0); desc.push(Uint8Array.of(sym)); return 1; }
    let best = costOf(count, preNorm, preAL), mode = 0;
    T[kind] = P[kind];
    const al = Math.min(maxAL, Math.max(5, hi(n) + 1, hi(used - 1) + 2));
    if (n >= 16) {
      const norm = normalize(count, n, al), d = writeNCount(norm, al), c = costOf(count, norm, al) + d.length * 8;
      if (c < best) { best = c; mode = 2; T[kind] = fseCTable(norm, al); desc.push(d); }
    }
    return mode;
  };
  const mLL = choose('LL', llc, 36, 9, LL_NORM, 6), mOF = choose('OF', ofc, 32, 8, OF_NORM, 5), mML = choose('ML', mlc, 53, 9, ML_NORM, 6);
  o.u8(mLL << 6 | mOF << 4 | mML << 2);
  for (const d of desc) o.put(d);
  const extras = i => { const [ll, ml, ofv] = seqs[i]; w.write(ll - LL_BASE[llc[i]], LL_BITS[llc[i]]); w.write(ml - ML_BASE[mlc[i]], ML_BITS[mlc[i]]); w.write(ofv - 2 ** ofc[i], ofc[i]); };
  let sML = cinit(T.ML, mlc[n - 1]), sOF = cinit(T.OF, ofc[n - 1]), sLL = cinit(T.LL, llc[n - 1]);
  extras(n - 1);
  for (let i = n - 2; i >= 0; i--) { sOF = cenc(T.OF, sOF, ofc[i], w); sML = cenc(T.ML, sML, mlc[i], w); sLL = cenc(T.LL, sLL, llc[i], w); extras(i); }
  w.write(sML - T.ML.size, T.ML.al); w.write(sOF - T.OF.size, T.OF.al); w.write(sLL - T.LL.size, T.LL.al);
  o.put(w.close());
  return o.bytes;
}

// The search for each level: chain depth, lazy matching, and the skip step's growth for the negative levels.
function params(level) {
  if (level === 0) level = 3;
  if (level < 0) return { depth: 1, lazy: false, skip: 3 + level + 7 };
  const depth = [1, 1, 2, 4, 8, 8, 16, 16, 32, 32, 32, 64, 64, 64, 64, 128, 128, 128, 256, 256, 256, 256, 256][level];
  return { depth, lazy: level >= 5, skip: 0 };
}

export function zstdCompress(src, level = 1) {
  const n = src.length, o = new Bytes(Math.max(64, (n >> 1) + 64));
  o.le(MAGIC, 4);
  const fcsFlag = n < 256 ? 0 : n < 65536 + 256 ? 1 : n < 2 ** 32 ? 2 : 3;
  o.u8(fcsFlag << 6 | 32);
  o.le(fcsFlag === 1 ? n - 256 : n, [1, 2, 4, 8][fcsFlag]);
  if (!n) { o.u8(1); o.u8(0); o.u8(0); return o.bytes.slice(); }
  const P = params(level), HLOG = level >= 3 ? 17 : 16, CLOG = Math.min(20, 15 + Math.max(0, level >> 2)), CMASK = (1 << CLOG) - 1;
  const head = new Int32Array(1 << HLOG).fill(-1), chain = new Int32Array(1 << CLOG), MAXOFF = (1 << 28) - 3;
  const hash = i => (Math.imul(src[i] | src[i + 1] << 8 | src[i + 2] << 16 | src[i + 3] << 24, 0x9E3779B1) >>> (32 - HLOG));
  const insert = i => { const h = hash(i); chain[i & CMASK] = head[h]; head[h] = i; };
  const reps = [1, 4, 8];
  const matchLen = (a, b, end) => { let k = 0; while (b + k < end && src[a + k] === src[b + k]) k++; return k; };
  // The best match at i (length, offset), ending by `end`.
  const find = (i, end) => {
    let best = 0, off = 0;
    if (i + 4 > end) return [0, 0];
    for (const r of reps) if (r <= i) { const k = matchLen(i - r, i, end); if (k > best) { best = k; off = r; } }
    let c = head[hash(i)], d = P.depth;
    while (c >= 0 && d-- > 0 && i - c <= MAXOFF && i - c < CMASK) {
      if (src[c + best] === src[i + best]) { const k = matchLen(c, i, end); if (k > best) { best = k; off = i - c; } }
      const nc = chain[c & CMASK];
      if (nc >= c) break;
      c = nc;
    }
    return best >= 4 || (best >= 3 && off === reps[0]) ? [best, off] : [0, 0];
  };
  let inserted = 0;
  for (let start = 0; start < n; start += BLOCK_MAX) {
    const end = Math.min(n, start + BLOCK_MAX), saved = reps.slice(), seqs = [], lits = new Bytes(end - start);
    let i = start, anchor = start, miss = 0;
    const fill = upto => { for (; inserted < upto && inserted + 4 <= n; inserted++) insert(inserted); };
    while (i + 4 <= end) {
      fill(i);
      let [len, off] = find(i, end);
      if (!len) { miss++; i += P.skip ? 1 + (miss >> P.skip) : 1; continue; }
      if (P.lazy) while (i + 5 <= end) { fill(i + 1); const [l2, o2] = find(i + 1, end); if (l2 > len + 1) { i++; len = l2; off = o2; } else break; }
      miss = 0;
      const ll = i - anchor;
      lits.put(src.subarray(anchor, i));
      let ofv;
      if (ll > 0) ofv = off === reps[0] ? 1 : off === reps[1] ? 2 : off === reps[2] ? 3 : off + 3;
      else ofv = off === reps[1] ? 1 : off === reps[2] ? 2 : off === reps[0] - 1 ? 3 : off + 3;
      if (resolveOffset(reps, ofv, ll) !== off) throw new Error('zstd: offset bookkeeping');
      seqs.push([ll, len, ofv]);
      i += len; anchor = i;
    }
    lits.put(src.subarray(anchor, end));
    fill(Math.min(end, n - 3));
    const block = src.subarray(start, end), last = end === n ? 1 : 0;
    const comp = seqs.length || lits.n ? compressedBlock(lits.bytes, seqs) : null;
    if (block.every(b => b === block[0]) && block.length > 2) { reps.splice(0, 3, ...saved); o.le(last | 2 | block.length << 3, 3); o.u8(block[0]); }
    else if (comp && comp.length < block.length) { o.le(last | 4 | comp.length << 3, 3); o.put(comp); }
    else { reps.splice(0, 3, ...saved); o.le(last | block.length << 3, 3); o.put(block); }
  }
  return o.bytes.slice();
}
