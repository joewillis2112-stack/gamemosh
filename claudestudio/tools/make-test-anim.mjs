// Write assets/anim/test-coin.gif and test-coin.json + test-coin.png: a four-frame spinning coin for testing AnimatedImage
// content (ours, CC0). 16 x 16 frames of 100 ms: a coral coin on paper, narrowing and widening as it turns. The JSON is
// laid out as Aseprite's sheet export (frames by filename, meta.frameTags), with one tag, "Spin", over all four.
// node tools/make-test-anim.mjs
import fs from 'fs';
import { PNG } from 'pngjs';

const W = 16, H = 16, N = 4, out = new URL('../assets/anim/', import.meta.url).pathname;
fs.mkdirSync(out, { recursive: true });
const PALETTE = [[251, 246, 236], [227, 107, 69], [185, 80, 47], [42, 36, 32]]; // paper, coral, dark coral, ink
const halfWidth = [6.5, 4, 1.2, 4]; // the coin's half width in each frame
// Frame i's pixels as palette indices.
const frame = i => {
  const px = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x + 0.5 - W / 2) / halfWidth[i], dy = (y + 0.5 - H / 2) / 6.5, r = dx * dx + dy * dy;
    px[y * W + x] = r <= 0.55 ? 1 : r <= 1 ? 2 : 0;
  }
  if (i === 0) px[3 * W + 8] = 3; // (a mark on the first frame: it's told apart)
  return px;
};

// GIF89a, looping, LZW written plainly: 8-bit codes, a Clear before the table would need 9 bits.
const bytes = [];
const u16 = v => bytes.push(v & 255, v >> 8);
bytes.push(...Buffer.from('GIF89a')); u16(W); u16(H); bytes.push(0xF6, 0, 0); // global table of 128 colours (2^(6+1))
for (let i = 0; i < 128; i++) bytes.push(...(PALETTE[i] || [0, 0, 0]));
bytes.push(0x21, 0xFF, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0); // loop for ever
for (let f = 0; f < N; f++) {
  bytes.push(0x21, 0xF9, 4, 0x04, 10, 0, 0, 0); // graphic control: leave in place, 10/100 s
  bytes.push(0x2C); u16(0); u16(0); u16(W); u16(H); bytes.push(0);
  const MIN = 7, CLEAR = 1 << MIN, END = CLEAR + 1, codes = [CLEAR];
  let n = 0;
  for (const p of frame(f)) { if (n === 125) { codes.push(CLEAR); n = 0; } codes.push(p); n++; }
  codes.push(END);
  const data = []; let acc = 0, bits = 0;
  for (const c of codes) { acc |= c << bits; bits += 8; while (bits >= 8) { data.push(acc & 255); acc >>= 8; bits -= 8; } }
  bytes.push(MIN);
  for (let i = 0; i < data.length; i += 255) { const blk = data.slice(i, i + 255); bytes.push(blk.length, ...blk); }
  bytes.push(0);
}
bytes.push(0x3B);
fs.writeFileSync(out + 'test-coin.gif', Buffer.from(bytes));

// The sheet: the four frames side by side; the JSON as Aseprite exports it.
const png = new PNG({ width: W * N, height: H });
for (let f = 0; f < N; f++) { const px = frame(f); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = (y * W * N + f * W + x) * 4, c = PALETTE[px[y * W + x]]; png.data.set([...c, 255], o); } }
fs.writeFileSync(out + 'test-coin.png', PNG.sync.write(png));
const json = { frames: Object.fromEntries([...Array(N).keys()].map(i => [`test-coin ${i}.aseprite`, { frame: { x: i * W, y: 0, w: W, h: H }, rotated: false, trimmed: false, spriteSourceSize: { x: 0, y: 0, w: W, h: H }, sourceSize: { w: W, h: H }, duration: 100 }])),
  meta: { app: 'tools/make-test-anim.mjs', image: 'test-coin.png', format: 'RGBA8888', size: { w: W * N, h: H }, scale: '1', frameTags: [{ name: 'Spin', from: 0, to: N - 1, direction: 'forward' }] } };
fs.writeFileSync(out + 'test-coin.json', JSON.stringify(json, null, 1) + '\n');
console.log('wrote', out + 'test-coin.{gif,png,json}');
