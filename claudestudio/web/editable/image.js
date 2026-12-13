// EditableImage's pixels and drawing (classes/EditableImage.yaml; enums/ImageCombineType.yaml, ImageAlphaType.yaml,
// AntiAliasing.yaml, ResamplerMode.yaml). RGBA bytes, (0, 0) the top-left pixel, (w - 1, h - 1) the bottom-right.
// - Draw calls take a Color3 and a transparency (alpha = 1 - transparency); ReadPixels/WritePixels use alpha bytes.
// - ImageCombineType, per channel as 0..1 (s source, d destination, a the source's alpha after transparency and any
//   anti-aliasing coverage):
//   Overwrite: the source; BlendSourceOver: source over (premultiplied, the destination's alpha weighting its colour);
//   AlphaBlend: rgb = s a + d (1 - a), alpha = a + A (1 - a) (the destination's colour counts whatever its alpha);
//   Add / Subtract: rgb d +/- s a, alpha A +/- a; Multiply: every channel s d;
//   Darken, Lighten, Screen, Overlay, SoftLight, HardLight, Difference: f(s, d) on every channel, alpha too, mixed in
//   by a (d + (f - d) a); NormalMapBlend: AlphaBlend, then rgb renormalised as a tangent-space normal.
// - ImageAlphaType: LockCanvasAlpha keeps the destination's alpha, LockCanvasColor its colour.
// OURS:
// - A new image is clear (0, 0, 0, 0) (UNSURE what Roblox fills it with).
// - A pixel's centre is at its integer coordinates: a circle covers the pixels within radius of its centre (anti-aliased:
//   coverage radius + 0.5 - distance); a line is one pixel wide (anti-aliased: coverage 1 - distance from the segment;
//   else Bresenham's line); a rectangle covers [x, x + w) by [y, y + h).
// - SoftLight is the W3C compositing formula; Overlay and HardLight W3C's too.
export const MAX_SIZE = 1024;
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const SEP = {
  Darken: (s, d) => Math.min(s, d),
  Lighten: (s, d) => Math.max(s, d),
  Screen: (s, d) => 1 - (1 - s) * (1 - d),
  Overlay: (s, d) => d <= 0.5 ? 2 * s * d : 1 - 2 * (1 - s) * (1 - d),
  HardLight: (s, d) => s <= 0.5 ? 2 * s * d : 1 - 2 * (1 - s) * (1 - d),
  SoftLight: (s, d) => s <= 0.5 ? d - (1 - 2 * s) * d * (1 - d) : d + (2 * s - 1) * ((d <= 0.25 ? ((16 * d - 12) * d + 4) * d : Math.sqrt(d)) - d),
  Difference: (s, d) => Math.abs(s - d),
};

export class PixelImage {
  constructor(w, h, data = null) {
    this.w = w; this.h = h;
    this.data = data || new Uint8ClampedArray(w * h * 4);
    this.version = 0; // (bumped by every change: the renderers redraw)
  }
  // One pixel (x, y) blended with (r, g, b, a), each 0..1.
  blend(x, y, r, g, b, a, mode = 'Overwrite', alphaType = 'Default') {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const D = this.data, i = (y * this.w + x) * 4;
    const R = D[i] / 255, G = D[i + 1] / 255, B = D[i + 2] / 255, A = D[i + 3] / 255;
    let o;
    switch (mode) {
      case 'Overwrite': o = [r, g, b, a]; break;
      case 'BlendSourceOver': {
        const oa = a + A * (1 - a);
        o = oa > 0 ? [(r * a + R * A * (1 - a)) / oa, (g * a + G * A * (1 - a)) / oa, (b * a + B * A * (1 - a)) / oa, oa] : [0, 0, 0, 0];
        break;
      }
      case 'Add': o = [R + r * a, G + g * a, B + b * a, A + a]; break;
      case 'Subtract': o = [R - r * a, G - g * a, B - b * a, A - a]; break;
      case 'Multiply': o = [r * R, g * G, b * B, a * A]; break;
      case 'NormalMapBlend': {
        const n = [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a)].map(c => c * 2 - 1), l = Math.hypot(...n) || 1;
        o = [...n.map(c => (c / l + 1) / 2), a + A * (1 - a)];
        break;
      }
      default: {
        const f = SEP[mode];
        if (f) { const s = [r, g, b, a], d = [R, G, B, A]; o = d.map((dv, k) => dv + (f(s[k], dv) - dv) * a); break; }
        o = [r * a + R * (1 - a), g * a + G * (1 - a), b * a + B * (1 - a), a + A * (1 - a)]; // AlphaBlend
      }
    }
    if (alphaType === 'LockCanvasAlpha') o[3] = A;
    else if (alphaType === 'LockCanvasColor') { o[0] = R; o[1] = G; o[2] = B; }
    D[i] = Math.round(clamp01(o[0]) * 255); D[i + 1] = Math.round(clamp01(o[1]) * 255); D[i + 2] = Math.round(clamp01(o[2]) * 255); D[i + 3] = Math.round(clamp01(o[3]) * 255);
  }
  rect(x, y, w, h, c, alpha, mode, at) {
    const x0 = Math.max(0, Math.round(x)), y0 = Math.max(0, Math.round(y)), x1 = Math.min(this.w, Math.round(x + w)), y1 = Math.min(this.h, Math.round(y + h));
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) this.blend(i, j, c.r, c.g, c.b, alpha, mode, at);
    this.version++;
  }
  circle(cx, cy, radius, c, alpha, mode, aa, at) {
    const r = Math.max(0, radius), x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(this.w - 1, Math.ceil(cx + r + 1)), y0 = Math.max(0, Math.floor(cy - r - 1)), y1 = Math.min(this.h - 1, Math.ceil(cy + r + 1));
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const d = Math.hypot(i - cx, j - cy), cov = aa ? clamp01(r + 0.5 - d) : (d <= r ? 1 : 0);
      if (cov > 0) this.blend(i, j, c.r, c.g, c.b, alpha * cov, mode, at);
    }
    this.version++;
  }
  line(ax, ay, bx, by, c, alpha, mode, aa, at) {
    if (!aa) { // Bresenham
      let x = Math.round(ax), y = Math.round(ay);
      const X = Math.round(bx), Y = Math.round(by), dx = Math.abs(X - x), dy = -Math.abs(Y - y), sx = x < X ? 1 : -1, sy = y < Y ? 1 : -1;
      let err = dx + dy;
      for (;;) {
        this.blend(x, y, c.r, c.g, c.b, alpha, mode, at);
        if (x === X && y === Y) break;
        const e2 = 2 * err;
        if (e2 >= dy) { err += dy; x += sx; }
        if (e2 <= dx) { err += dx; y += sy; }
      }
    } else {
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - 1)), x1 = Math.min(this.w - 1, Math.ceil(Math.max(ax, bx) + 1)), y0 = Math.max(0, Math.floor(Math.min(ay, by) - 1)), y1 = Math.min(this.h - 1, Math.ceil(Math.max(ay, by) + 1));
      const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const t = L2 > 0 ? Math.max(0, Math.min(1, ((i - ax) * vx + (j - ay) * vy) / L2)) : 0;
        const cov = clamp01(1 - Math.hypot(i - (ax + vx * t), j - (ay + vy * t)));
        if (cov > 0) this.blend(i, j, c.r, c.g, c.b, alpha * cov, mode, at);
      }
    }
    this.version++;
  }
  // Another image's pixels at (x, y), blended.
  image(x, y, src, mode = 'AlphaBlend', at = 'Default') {
    const ox = Math.round(x), oy = Math.round(y), S = src.data;
    for (let j = 0; j < src.h; j++) for (let i = 0; i < src.w; i++) {
      const k = (j * src.w + i) * 4;
      this.blend(ox + i, oy + j, S[k] / 255, S[k + 1] / 255, S[k + 2] / 255, S[k + 3] / 255, mode, at);
    }
    this.version++;
  }
  // src scaled and rotated (degrees) about its pivot, the pivot put at (px, py); sampled bilinearly or by nearest pixel.
  imageTransformed(px, py, sx, sy, deg, src, { mode = 'AlphaBlend', sampling = 'Default', pivot = null, at = 'Default' } = {}) {
    const pvx = pivot ? pivot.x : src.w / 2, pvy = pivot ? pivot.y : src.h / 2, th = deg * Math.PI / 180, cs = Math.cos(th), sn = Math.sin(th);
    if (!sx || !sy) return;
    // Destination bounds: the source's corners mapped.
    const map = (u, v) => { const a = (u - pvx) * sx, b = (v - pvy) * sy; return [px + a * cs - b * sn, py + a * sn + b * cs]; };
    const cs4 = [map(0, 0), map(src.w, 0), map(0, src.h), map(src.w, src.h)];
    const x0 = Math.max(0, Math.floor(Math.min(...cs4.map(p => p[0])))), x1 = Math.min(this.w - 1, Math.ceil(Math.max(...cs4.map(p => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...cs4.map(p => p[1])))), y1 = Math.min(this.h - 1, Math.ceil(Math.max(...cs4.map(p => p[1]))));
    const S = src.data, at2 = (i, j) => { const k = (j * src.w + i) * 4; return [S[k], S[k + 1], S[k + 2], S[k + 3]]; };
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      // Inverse: destination pixel centre -> source coordinates (pixel centres at +0.5).
      const dx = i + 0.5 - px, dy = j + 0.5 - py, a = (dx * cs + dy * sn) / sx, b = (-dx * sn + dy * cs) / sy, u = a + pvx, v = b + pvy;
      if (u < 0 || v < 0 || u >= src.w || v >= src.h) continue;
      let p;
      if (sampling === 'Pixelated') p = at2(Math.floor(u), Math.floor(v));
      else {
        const fu = Math.max(0, Math.min(src.w - 1, u - 0.5)), fv = Math.max(0, Math.min(src.h - 1, v - 0.5)), iu = Math.floor(fu), iv = Math.floor(fv), tu = fu - iu, tv = fv - iv;
        const q = [at2(iu, iv), at2(Math.min(src.w - 1, iu + 1), iv), at2(iu, Math.min(src.h - 1, iv + 1)), at2(Math.min(src.w - 1, iu + 1), Math.min(src.h - 1, iv + 1))];
        p = [0, 1, 2, 3].map(c => (q[0][c] * (1 - tu) + q[1][c] * tu) * (1 - tv) + (q[2][c] * (1 - tu) + q[3][c] * tu) * tv);
      }
      this.blend(i, j, p[0] / 255, p[1] / 255, p[2] / 255, p[3] / 255, mode, at);
    }
    this.version++;
  }
  read(x, y, w, h) {
    const out = new Uint8Array(w * h * 4);
    for (let j = 0; j < h; j++) out.set(this.data.subarray(((y + j) * this.w + x) * 4, ((y + j) * this.w + x + w) * 4), j * w * 4);
    return out;
  }
  write(x, y, w, h, bytes) {
    for (let j = 0; j < h; j++) this.data.set(bytes.subarray(j * w * 4, (j + 1) * w * 4), ((y + j) * this.w + x) * 4);
    this.version++;
  }
}
