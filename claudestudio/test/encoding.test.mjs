// EncodingService (classes/EncodingService.yaml; web/codec/zstd.js, web/codec/hash.js; ComputeStringHash in
// luau/lib_callbacks.h):
// - zstd: our frames decode with Node's zlib, and Node's (levels -7 to 22, with and without checksums) decode with ours,
//   on text, binary, runs and random bytes; the content size reads back; corrupt or truncated data is an error;
// - hashes: Md5, Sha1 and Sha256 against Node's crypto, Blake2b-256 against Python's hashlib (fixed digests), Blake3
//   against its published vectors;
// - from Luau: Base64 both ways (padding optional, bad input an error); CompressBuffer, DecompressBuffer and
//   GetDecompressedBufferSize; level limits; ComputeBufferHash and ComputeStringHash (binary-safe).
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import fs from 'node:fs';
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { zstdCompress, zstdDecompress, zstdContentSize } from '../web/codec/zstd.js';
import { HASHES } from '../web/codec/hash.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const eq = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
const hex = u => Buffer.from(u).toString('hex');
const C = zlib.constants;

// zstd against Node's zlib.
let seed = 7;
const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32;
// English-like text of about n bytes, the same every run (its own generator: the others' samples stay as they were).
function wordText(n) {
  const words = 'the a of to and in is it that for on with as by this be are from at or an was which not but have its when each part script game player body camera scene light frame value event thread module service property class method table string number vector physics touch render shadow texture sound terrain motor joint spring rope hinge weld mesh union quality phone page editor test golden scenario batch suite engine luau roblox studio'.split(' ');
  let st = 11; const r = () => (st = (Math.imul(st, 1103515245) + 12345) >>> 0) / 2 ** 32;
  let out = '';
  while (out.length < n) { const len = 6 + (r() * 14 | 0); const w = []; for (let i = 0; i < len; i++) w.push(words[r() * words.length | 0]); out += w.join(' ') + (r() < 0.2 ? '.\n' : '. '); }
  return new TextEncoder().encode(out);
}
const samples = {
  text: wordText(120000), // (fixed: PLAN.md, used before, changes every batch)
  binary: Uint8Array.from({ length: 200000 }, (_, i) => (Math.sin(i / 40) * 90 + 128 + rand() * 6) | 0),
  runs: Uint8Array.from({ length: 300000 }, (_, i) => (i / 700 | 0) % 5),
  random: Uint8Array.from({ length: 50000 }, () => rand() * 256 | 0),
  tiny: Uint8Array.of(1, 2, 3), empty: new Uint8Array(0),
};
let ours = 0, theirs = 0, size = 0;
const bad = [];
for (const [name, b] of Object.entries(samples)) for (const level of [-7, 1, 3, 12, 22]) {
  const c = zstdCompress(b, level);
  try { if (eq(new Uint8Array(zlib.zstdDecompressSync(c)), b)) ours++; else bad.push(`ours ${name} ${level}`); } catch (e) { bad.push(`ours ${name} ${level}: ${e.message}`); }
  const n = new Uint8Array(zlib.zstdCompressSync(b, { params: { [C.ZSTD_c_compressionLevel]: level, [C.ZSTD_c_checksumFlag]: level === 3 ? 1 : 0 } }));
  try { if (eq(zstdDecompress(n), b)) theirs++; else bad.push(`theirs ${name} ${level}`); } catch (e) { bad.push(`theirs ${name} ${level}: ${e.message}`); }
  if (zstdContentSize(c) === b.length) size++;
}
check(ours === 30 && theirs === 30 && size === 30, `zstd both ways with Node's zlib at levels -7 to 22 on 6 samples; content size (${ours}, ${theirs}, ${size}/30) ${bad.join(' | ')}`);
const text = samples.text, ct = zstdCompress(text, 3), nt = zlib.zstdCompressSync(text, { params: { [C.ZSTD_c_compressionLevel]: 3 } }).length;
check(ct.length < text.length * 0.5 && ct.length < nt * 1.15, `text compresses to within 15% of the reference (${ct.length} vs ${nt} of ${text.length})`);
const errs = [];
const throws = (f, why) => { try { f(); errs.push(why); } catch { } };
// Corrupt: the first block's type set to the reserved 3. (A byte flipped inside literal data needn't be an error: without
// a checksum, which zstd's library leaves off by default as ours does, it decodes to different bytes.)
const flip = ct.slice(), fhd = flip[4], single = (fhd >> 5) & 1;
const blockAt = 5 + (single ? 0 : 1) + [0, 1, 2, 4][fhd & 3] + [single ? 1 : 0, 2, 4, 8][fhd >> 6];
flip[blockAt] |= 0b110;
throws(() => zstdDecompress(flip), 'a reserved block type');
throws(() => zstdDecompress(ct.subarray(0, ct.length - 9)), 'truncated');
throws(() => zstdDecompress(Uint8Array.of(1, 2, 3, 4, 5, 6)), 'not zstd');
const withSum = new Uint8Array(zlib.zstdCompressSync(text, { params: { [C.ZSTD_c_checksumFlag]: 1 } })); withSum[withSum.length - 1] ^= 1;
throws(() => zstdDecompress(withSum), 'a wrong checksum');
check(!errs.length, `corrupt, truncated, foreign and wrong-checksum data are errors (${errs.join(', ') || 'all threw'})`);

// Hashes.
const lens = [0, 1, 55, 56, 64, 65, 1000, 4097, 70000], hb = [];
for (const n of lens) {
  const b = Uint8Array.from({ length: n }, (_, i) => i % 251);
  for (const [a, alg] of [['md5', 'Md5'], ['sha1', 'Sha1'], ['sha256', 'Sha256']]) if (crypto.createHash(a).update(b).digest('hex') !== hex(HASHES[alg](b))) hb.push(alg + ' ' + n);
}
check(!hb.length, `Md5, Sha1 and Sha256 equal Node's crypto at ${lens.length} lengths (${hb})`);
const b2 = [[new TextEncoder().encode('abc'), 'bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319'], [new Uint8Array(0), '0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8'], [Uint8Array.from({ length: 300 }, (_, i) => i % 251), '940563f11807c8ba3192299e05cf544b82463742c8a5e80c2a5d81751cd8b0ca']];
check(b2.every(([b, h]) => hex(HASHES.Blake2b(b)) === h), 'Blake2b-256 equals hashlib.blake2b(digest_size=32)');
const b3 = { 0: 'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262', 1: '2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213', 1023: '10108970eeda3eb932baac1428c7a2163b0e924c9a9e25b35bba72b28f70bd11', 1024: '42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7', 1025: 'd00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444', 2048: 'e776b6028c7cd22a4d0ba182a8bf62205d2ef576467e838ed6f2529b85fba24a', 4096: '015094013f57a5277b59d8475c0501042c0b642e531b0a1c8f58d2163229e969', 102400: 'bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085' };
check(Object.entries(b3).every(([n, h]) => hex(HASHES.Blake3(Uint8Array.from({ length: +n }, (_, i) => i % 251))) === h), 'Blake3 equals its published vectors (1 chunk to 100 chunks)');

// From Luau.
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
vm.run('e', `local E = game:GetService("EncodingService")
local function hexs(s) return (s:gsub(".", function(c) return string.format("%02x", c:byte()) end)) end
local b64 = E:Base64Encode(buffer.fromstring("hello!?"))
print("b64", buffer.tostring(b64), buffer.tostring(E:Base64Decode(b64)), buffer.tostring(E:Base64Decode(buffer.fromstring("aGVsbG8"))), typeof(b64))
print("b64bad", pcall(function() return E:Base64Decode(buffer.fromstring("aGV*bG8=")) end))
local data = string.rep("the quick brown fox jumps over the lazy dog. ", 400)
local c = E:CompressBuffer(buffer.fromstring(data), Enum.CompressionAlgorithm.Zstd, 9)
print("zip", buffer.len(c) < #data / 10, buffer.tostring(E:DecompressBuffer(c, Enum.CompressionAlgorithm.Zstd)) == data, E:GetDecompressedBufferSize(c, Enum.CompressionAlgorithm.Zstd), #data)
print("zipout", buffer.tostring(E:Base64Encode(E:CompressBuffer(buffer.fromstring("abcabcabcabc-xyz"), Enum.CompressionAlgorithm.Zstd))))
local ok23, e23 = pcall(function() return E:CompressBuffer(buffer.create(4), Enum.CompressionAlgorithm.Zstd, 23) end)
print("lvl", ok23, e23, (pcall(function() return E:CompressBuffer(buffer.create(4), Enum.CompressionAlgorithm.Zstd, -7) end)))
local okj, ej = pcall(function() return E:DecompressBuffer(buffer.fromstring("not zstd at all"), Enum.CompressionAlgorithm.Zstd) end)
print("junk", okj, ej, E:GetDecompressedBufferSize(buffer.fromstring("nope"), Enum.CompressionAlgorithm.Zstd))
print("hash", hexs(buffer.tostring(E:ComputeBufferHash(buffer.fromstring("abc"), Enum.HashAlgorithm.Sha256))), buffer.len(E:ComputeBufferHash(buffer.create(0), Enum.HashAlgorithm.Sha1)))
local sh = E:ComputeStringHash("a\\0b\\255", Enum.HashAlgorithm.Md5)
print("shash", type(sh), #sh, hexs(sh), hexs(E:ComputeStringHash("abc", Enum.HashAlgorithm.Blake3)))
print("noalg", pcall(function() return E:ComputeBufferHash(buffer.create(1), Enum.CompressionAlgorithm.Zstd) end))`);
frame(2);
check(last('b64') === 'aGVsbG8hPw== hello!? hello buffer', `Base64Encode and Base64Decode; padding optional (${last('b64')})`);
check(/^false.*Base64/.test(last('b64bad') || ''), `invalid Base64 is an error (${last('b64bad')})`);
check(last('zip') === 'true true 18000 18000', `CompressBuffer shrinks repetitive text; DecompressBuffer restores it; GetDecompressedBufferSize (${last('zip')})`);
const zo = last('zipout');
let zd = null; try { zd = zlib.zstdDecompressSync(Buffer.from(zo, 'base64')).toString(); } catch (e) { zd = e.message; }
check(zd === 'abcabcabcabc-xyz', `a script's compressed buffer decodes with Node's zlib (${zd})`);
check(/^false .*-7 to 22.* true$/.test(last('lvl') || ''), `level 23 is an error, -7 isn't (${last('lvl')})`);
check(/^false.*DecompressBuffer.* nil$/.test(last('junk') || ''), `DecompressBuffer of junk errors; GetDecompressedBufferSize gives nil (${last('junk')})`);
check(last('hash') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad 20', `ComputeBufferHash Sha256 of "abc"; Sha1 is 20 bytes (${last('hash')})`);
const md5 = crypto.createHash('md5').update(Buffer.from([0x61, 0, 0x62, 0xff])).digest('hex');
check(last('shash') === `string 16 ${md5} 6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85`, `ComputeStringHash keeps a binary string's bytes and returns the digest's (${last('shash')})`);
check(/^false.*HashAlgorithm/.test(last('noalg') || ''), `a non-hash algorithm is an error (${last('noalg')})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
