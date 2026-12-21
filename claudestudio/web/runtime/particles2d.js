// ParticleEmitter2D (classes/ParticleEmitter2D.yaml; web/datamodel.js): 2D particles for UI. An emitter whose parent is
// a GuiObject on screen emits from that object and draws its particles over it (a canvas laid over the parent's
// element, so the parent's Rotation, its place in the draw order and ClipsDescendants above it apply as to its own
// drawing). From the page:
// - emitted Rate a second while Enabled (a Lifetime of 0: none), or Emit(count) at once; Clear removes them all;
// - from the parent's centre (Point; EmissionSpread an ellipse of that fraction of its size) or anywhere in its box
//   (BoundingBox; EmissionSpread adds that fraction to its width and height), EmissionOffset shifting it by that
//   fraction of its size;
// - "upward in the parent's local canvas direction", turned by EmissionAngle (degrees, clockwise, as Rotation) plus the
//   parent's Rotation, SpreadAngle spreading it (OURS: uniformly over SpreadAngle centred on it, so 360 is every way);
// - at Speed (offset units a second), Acceleration on the parent's own axes, Drag halving the speed every Drag seconds
//   (negative: doubling), Rotation and RotSpeed (degrees, clockwise), for a Lifetime;
// - Size (half the side, offset units), Squash, Transparency and Color over the life (envelopes drawn per particle),
//   Brightness, Blend (0 normal, 1 additive), the flipbook (as ParticleEmitter's), TimeScale, ZIndex among the parent's
//   emitters; LockedToParent particles move with the parent, others stay where they were emitted on the screen.
// OURS: the default picture (no TextureContent) is our own soft glow; Squash's curve (s > 0: 1/(1+s) wide, 1+s tall);
// LightInfluence, the detail and warp textures aren't drawn; Brightness above 1 adds the colour again additively;
// particles are simulated only while the parent is on screen; at most MAX particles an emitter.
import { rng, hash, seqAt, colorAt, draw } from './particlemath.js';
import { isA } from '../datamodel.js';

export const MAX = 2000;
const FRAME = 1 / 60, MAX_FAST_FORWARD = 3600;
const GRID = { None: 1, Grid2x2: 2, Grid4x4: 4, Grid8x8: 8 };
const en = v => (v && v.name) || v;
const DEG = Math.PI / 180;

// One emitter's particles and how they move (no DOM: test/particles2d.test.mjs drives it).
export class Emitter2D {
  constructor(inst, seed = 1) {
    this.inst = inst; this.ps = []; this.carry = 0; this.r = rng(seed); this.ids = 0;
  }
  // The parent's frame on screen: { cx, cy, w, h, rot } (its centre, size and Rotation in degrees).
  emit(n, F) {
    const P = this.inst.props, r = this.r, L = P.Lifetime, S = P.Speed, R = P.Rotation, RS = P.RotSpeed;
    if (!(L.max > 0)) return; // "A lifetime of 0 will prevent particles from emitting at all"
    for (let i = 0; i < n && this.ps.length < MAX; i++) {
      const mode = en(P.EmissionMode), sp = P.EmissionSpread, off = P.EmissionOffset;
      let lx, ly;
      if (mode === 'Point') { const a = r() * Math.PI * 2, d = Math.sqrt(r()); lx = Math.cos(a) * d * sp.x * F.w / 2; ly = Math.sin(a) * d * sp.y * F.h / 2; }
      else { lx = (r() - 0.5) * F.w * (1 + sp.x); ly = (r() - 0.5) * F.h * (1 + sp.y); }
      lx += off.x * F.w; ly += off.y * F.h;
      const ang = (+P.EmissionAngle || 0) + (r() - 0.5) * (+P.SpreadAngle || 0), speed = S.min + r() * (S.max - S.min);
      let vx = Math.sin(ang * DEG) * speed, vy = -Math.cos(ang * DEG) * speed; // (0 degrees: up the screen)
      const p = { id: ++this.ids, age: 0, life: L.min + r() * (L.max - L.min), rot: R.min + r() * (R.max - R.min), rs: RS.min + r() * (RS.max - RS.min),
        size: draw(P.Size.k, r), tr: draw(P.Transparency.k, r), sq: draw(P.Squash.k, r), f0: P.FlipbookStartRandom ? r() : 0,
        fps: P.FlipbookFramerate.min + r() * (P.FlipbookFramerate.max - P.FlipbookFramerate.min), local: !!P.LockedToParent, x: lx, y: ly, vx, vy };
      if (!p.local) { const w = toScreen(F, lx, ly), v = turn(F.rot, vx, vy); p.x = w[0]; p.y = w[1]; p.vx = v[0]; p.vy = v[1]; p.prot = F.rot; } // (its turn on the screen: the parent's then)
      if (p.life > 0) this.ps.push(p);
    }
  }
  step(dt, F) {
    const P = this.inst.props;
    dt *= Math.min(1, Math.max(0, +P.TimeScale));
    if (!(dt > 0)) return;
    // Natural emission: Rate a second while Enabled.
    if (P.Enabled && P.Rate > 0) { this.carry += P.Rate * dt; const n = Math.floor(this.carry + 1e-9); this.carry -= n; if (n) this.emit(n, F); } // (1e-9: a second at Rate 10 is 10, not 9 and a sliver)
    const A = P.Acceleration, Al = [A.x, A.y], Aw = turn(F.rot, A.x, A.y), h = dt * dt / 2, k = P.Drag ? Math.pow(2, -dt / P.Drag) : 1;
    for (const p of this.ps) {
      p.age += dt; p.rot += p.rs * dt;
      const a = p.local ? Al : Aw;
      p.x += p.vx * dt + a[0] * h; p.y += p.vy * dt + a[1] * h; p.vx += a[0] * dt; p.vy += a[1] * dt;
      if (k !== 1) { p.vx *= k; p.vy *= k; }
    }
    this.ps = this.ps.filter(p => p.age < p.life);
  }
  fastForward(frames, F) { for (let i = 0; i < Math.min(MAX_FAST_FORWARD, frames); i++) this.step(FRAME, F); }
  clear() { this.ps = []; this.carry = 0; }
  // Each particle as drawn now, in the parent's frame (from its centre, unturned): { x, y, half-width, half-height,
  // rotation (degrees), rgb, alpha, frames: [f0, f1, blend] }.
  view(F) {
    const P = this.inst.props, out = [], c = [0, 0, 0];
    const layout = en(P.FlipbookLayout), cols = layout === 'Custom' ? Math.max(1, P.FlipbookSizeX | 0) : GRID[layout] || 1, rows = layout === 'Custom' ? Math.max(1, P.FlipbookSizeY | 0) : cols;
    const frames = cols * rows, mode = en(P.FlipbookMode);
    for (const p of this.ps) {
      const t = Math.min(1, p.age / p.life), s = Math.max(0, seqAt(P.Size.k, p.size, t)), q = seqAt(P.Squash.k, p.sq, t), tr = seqAt(P.Transparency.k, p.tr, t);
      const sx = q > 0 ? 1 / (1 + q) : 1 - q, sy = q > 0 ? 1 + q : 1 / (1 - q);
      const at = p.local ? [p.x, p.y] : toLocal(F, p.x, p.y);
      let f0 = 0, f1 = 0, fb = 0;
      if (frames > 1) {
        let f;
        if (mode === 'OneShot') { f = Math.min(frames - 1, t * frames); f0 = Math.floor(f); f1 = Math.min(frames - 1, f0 + 1); }
        else if (mode === 'PingPong') { const per = 2 * (frames - 1), g = (p.f0 * per + p.age * p.fps) % per; f = g < frames - 1 ? g : per - g; f0 = Math.floor(f); f1 = Math.min(frames - 1, f0 + 1); }
        else if (mode === 'Random') { f = p.f0 * frames + p.age * p.fps; const st = Math.floor(f); f0 = Math.floor(hash(p.id, st) * frames); f1 = Math.floor(hash(p.id, st + 1) * frames); }
        else { f = p.f0 * frames + p.age * p.fps; f0 = Math.floor(f) % frames; f1 = (f0 + 1) % frames; }
        fb = P.FlipbookBlendFrames ? f - Math.floor(f) : 0;
        if (mode === 'OneShot' && f0 === frames - 1) fb = 0;
      }
      colorAt(P.Color.k, t, c);
      out.push({ x: at[0], y: at[1], hw: s * sx, hh: s * sy, rot: p.local ? p.rot : p.rot + p.prot - F.rot, rgb: [c[0], c[1], c[2]], alpha: Math.min(1, Math.max(0, 1 - tr)), frames: [f0, f1, fb], cols, rows });
    }
    return out;
  }
}
// A point in the parent's frame (from its centre, before its Rotation) on the screen, and back; a vector turned by the
// parent's Rotation (clockwise degrees, as the screen's y runs down).
function turn(rot, x, y) { const c = Math.cos(rot * DEG), s = Math.sin(rot * DEG); return [x * c - y * s, x * s + y * c]; }
function toScreen(F, x, y) { const v = turn(F.rot, x, y); return [F.cx + v[0], F.cy + v[1]]; }
function toLocal(F, x, y) { return turn(-F.rot, x - F.cx, y - F.cy); }

// Every ParticleEmitter2D whose parent is on screen: simulated each frame, drawn on a canvas over the parent.
export class Particles2D {
  constructor(dm, gui) {
    Object.assign(this, { dm, gui });
    this.emitters = new Map(); // inst -> { em, canvas, ctx }
    this.textures = new Map(); // url -> image (or 'glow': our own)
    this.tints = new Map(); // texture/colour -> a tinted copy
    dm.onEvent((inst, ev, args) => {
      if (inst.ClassName !== 'ParticleEmitter2D') return;
      const e = this.entry(inst), F = e && this.frameOf(inst);
      if (!e) return;
      if (ev === 'OnEmitRequested' && F) e.em.emit(args[0], F);
      else if (ev === 'OnClearRequested') e.em.clear();
      else if (ev === 'OnFastForwardRequested' && F) e.em.fastForward(args[0], F);
    });
  }
  entry(inst) {
    let e = this.emitters.get(inst);
    if (!e && !inst.destroyed) { e = { em: new Emitter2D(inst, (inst.handle || 1) * 7919), canvas: null }; this.emitters.set(inst, e); }
    return e;
  }
  // The parent GuiObject's frame on screen, when it's shown: its centre, size and Rotation (CSS pixels).
  frameOf(inst) {
    const p = inst.parent, g = p && isA(p.ClassName, 'GuiObject') && this.gui.els.get(p);
    if (!g || !g.el.isConnected || !this.shown(g.el)) return null;
    const A = p.props.AbsolutePosition, S = p.props.AbsoluteSize;
    return { cx: A.x + S.x / 2, cy: A.y + S.y / 2, w: S.x, h: S.y, rot: +p.props.AbsoluteRotation || 0, el: g.el };
  }
  shown(el) { for (let n = el; n && n !== document.body; n = n.parentElement) if (n.style && n.style.display === 'none') return false; return true; }
  update(dt) {
    // Every emitter ever parented (DataModel.particles2d); dropped once destroyed.
    for (const inst of this.dm.particles2d) { if (inst.destroyed) this.dm.particles2d.delete(inst); else this.entry(inst); }
    for (const [inst, e] of this.emitters) {
      if (inst.destroyed) { if (e.canvas) e.canvas.remove(); this.emitters.delete(inst); continue; }
      const F = this.frameOf(inst);
      if (!F) { if (e.canvas) e.canvas.style.display = 'none'; continue; } // (OURS: a parent off the screen pauses its particles)
      e.em.step(dt, F);
      this.paint(e, F);
    }
  }
  // Drawn on a canvas inside the parent's element, centred on it, big enough for every particle (DPR-sharp).
  paint(e, F) {
    const views = e.em.view(F), P = e.em.inst.props;
    let reach = 0;
    for (const v of views) reach = Math.max(reach, Math.abs(v.x) + Math.max(v.hw, v.hh) * 1.5, Math.abs(v.y) + Math.max(v.hw, v.hh) * 1.5);
    const cw = Math.min(4096, Math.ceil(Math.max(F.w, 2 * reach) + 4)), ch = Math.min(4096, Math.ceil(Math.max(F.h, 2 * reach) + 4)), dpr = Math.min(2, devicePixelRatio || 1);
    if (!e.canvas) { e.canvas = document.createElement('canvas'); e.canvas.dataset.particles2d = '1'; Object.assign(e.canvas.style, { position: 'absolute', pointerEvents: 'none' }); e.ctx = e.canvas.getContext('2d'); }
    if (e.canvas.parentNode !== F.el) F.el.appendChild(e.canvas);
    const c = e.canvas;
    if (c.width !== Math.round(cw * dpr) || c.height !== Math.round(ch * dpr)) { c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr); }
    // (inside the parent's element: its own size before the parent's CSS turn, whose centre is the parent's centre)
    Object.assign(c.style, { display: 'block', left: (F.w - cw) / 2 + 'px', top: (F.h - ch) / 2 + 'px', width: cw + 'px', height: ch + 'px', zIndex: String(1000000 + (P.ZIndex | 0)) });
    const g = e.ctx, tex = this.texture(P.TextureContent), blend = Math.min(1, Math.max(0, +P.Blend || 0)), br = Math.max(0, +P.Brightness);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    if (!tex) return;
    g.setTransform(dpr, 0, 0, dpr, cw * dpr / 2, ch * dpr / 2);
    for (const v of views) {
      if (v.alpha <= 0 || v.hw <= 0 || v.hh <= 0) continue;
      const rgb = v.rgb.map(x => Math.min(1, x * Math.min(1, br)));
      g.save(); g.translate(v.x, v.y); g.rotate(v.rot * DEG);
      const passes = [[1 - blend, 'source-over'], [blend, 'lighter'], [Math.min(1, Math.max(0, br - 1)), 'lighter']];
      for (const [w, op] of passes) {
        if (w <= 0) continue;
        g.globalCompositeOperation = op;
        const [f0, f1, fb] = v.frames;
        g.globalAlpha = v.alpha * w * (1 - fb); this.blit(g, tex, rgb, f0, v);
        if (fb > 0) { g.globalAlpha = v.alpha * w * fb; this.blit(g, tex, rgb, f1, v); }
      }
      g.restore();
    }
    g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  }
  // One flipbook frame of the (tinted) texture, centred, half-width by half-height.
  blit(g, tex, rgb, frame, v) {
    const t = this.tinted(tex, rgb), fw = t.width / v.cols, fh = t.height / v.rows, sx = (frame % v.cols) * fw, sy = Math.floor(frame / v.cols) * fh;
    g.drawImage(t, sx, sy, fw, fh, -v.hw, -v.hh, v.hw * 2, v.hh * 2);
  }
  // The picture: TextureContent's (a file or URL; Roblox's own ids aren't fetched: the asset gate), else our glow.
  texture(content) {
    const url = content && content.kind === 'Uri' && content.uri && !/^rbx/.test(content.uri) ? content.uri : 'glow';
    let t = this.textures.get(url);
    if (t === undefined) {
      if (url === 'glow') {
        t = document.createElement('canvas'); t.width = t.height = 64;
        const g = t.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
        grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.4, 'rgba(255,255,255,0.8)'); grad.addColorStop(0.75, 'rgba(255,255,255,0.25)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
      } else { t = new Image(); t.crossOrigin = 'anonymous'; t.src = url; }
      this.textures.set(url, t);
    }
    return t instanceof HTMLImageElement && !(t.complete && t.naturalWidth) ? null : t;
  }
  // The texture multiplied by a colour (cached by the colour, in 1/32 steps).
  tinted(tex, rgb) {
    const q = rgb.map(x => Math.round(x * 32) / 32), key = q.join(','), per = this.tints.get(tex) || (this.tints.set(tex, new Map()), this.tints.get(tex));
    let t = per.get(key);
    if (!t) {
      const w = tex.naturalWidth || tex.width, h = tex.naturalHeight || tex.height;
      t = document.createElement('canvas'); t.width = w; t.height = h;
      const g = t.getContext('2d');
      g.drawImage(tex, 0, 0);
      g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${q.map(x => Math.round(x * 255)).join(',')})`; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'destination-in'; g.drawImage(tex, 0, 0);
      if (per.size > 256) per.clear();
      per.set(key, t);
    }
    return t;
  }
}
