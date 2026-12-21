// VideoPlayers and VideoDisplays on the page (web/datamodel.js VideoPlayer, VideoDisplay; classes/VideoPlayer.yaml,
// VideoDisplay.yaml):
// - dm.hooks.loadVideo(player, uri): a <video> for the player (kept off the page, muted until runtime/audiograph.js takes
//   its sound for the wires), resolved with its duration and size once its metadata has loaded, or null when it can't
//   load. The URL as VideoFrame.Video takes it (runtime/videoframes.js: a path from the page, https, data:, blob:, a
//   capture's temporary id).
// - Each frame: the element follows its player's clock (DataModel.stepVideo): playing while IsPlaying and in the game, at
//   PlaybackSpeed (0 to 1), and moved to TimePosition when they part by more than a quarter second (a script's seek, a
//   loop, a test's fast frames). An element whose player was unloaded, given new content or destroyed goes.
// - A VideoDisplay draws the picture of the VideoPlayer wired to its Input on a canvas filling it: ScaleType Stretch, Fit
//   (letterboxed), Crop, Tile (TileSize) (OURS: Slice as Stretch); VideoRectOffset and VideoRectSize pick the part of the
//   picture (a zero size: all of it); VideoColor3 tints it (multiplied); VideoTransparency; ResampleMode Pixelated draws
//   it without smoothing. Nothing wired, or not loaded: nothing drawn (its own background still is).
import { enumNameOf } from '../datamodel.js';

const DRIFT = 0.25;

export class VideoPlayers {
  constructor(dm, gui, frames) {
    Object.assign(this, { dm, gui, frames, live: new Map() }); // player -> { el, uri }
    dm.hooks.loadVideo = (v, uri) => this.load(v, uri);
  }
  urlOf(uri) { return this.frames ? this.frames.urlOf(uri) : uri; }
  /** The <video> playing a VideoPlayer, if it has one (runtime/audiograph.js takes its sound). */
  elementOf(v) { const e = this.live.get(v); return e ? e.el : null; }
  load(v, uri) {
    const url = this.urlOf(uri);
    if (!url) return null;
    const old = this.live.get(v);
    if (old) this.drop(v, old);
    const el = document.createElement('video');
    el.playsInline = true; el.preload = 'auto'; el.muted = true;
    const e = { el, uri };
    this.live.set(v, e);
    return new Promise(ok => {
      el.addEventListener('loadedmetadata', () => ok({ duration: Number.isFinite(el.duration) ? el.duration : 0, width: el.videoWidth, height: el.videoHeight }), { once: true });
      el.addEventListener('error', () => { if (this.live.get(v) === e) this.drop(v, e); ok(null); }, { once: true });
      el.src = url; el.load();
    });
  }
  drop(v, e) { e.el.pause(); e.el.removeAttribute('src'); e.el.load(); this.live.delete(v); }

  update() {
    const dm = this.dm;
    for (const [v, e] of this.live) {
      const P = v.props;
      if (v.destroyed || !v.videoLoad || v.videoLoad.uri !== e.uri) { this.drop(v, e); continue; }
      const el = e.el;
      if (!P.IsLoaded || el.readyState < 1) continue;
      const speed = Math.min(1, Math.max(0, +P.PlaybackSpeed || 0)), run = P.IsPlaying && speed > 0 && dm.inGame(v);
      el.loop = !!P.Looping;
      if (speed > 0) el.playbackRate = Math.max(0.0625, speed);
      if (Math.abs(el.currentTime - P.TimePosition) > DRIFT) el.currentTime = Math.max(0, Math.min(P.TimePosition, P.TimeLength || 0));
      if (run && el.paused) el.play().catch(() => {});
      if (!run && !el.paused) el.pause();
    }
    for (const [inst, ge] of this.gui.els) if (inst.ClassName === 'VideoDisplay' && !inst.destroyed) this.draw(inst, ge);
  }
  // The VideoPlayer wired to a display's Input, if any.
  source(d) {
    const w = this.dm.wiresAt(d, 'Input')[0];
    return w && w.linked && w.linked.src.ClassName === 'VideoPlayer' ? w.linked.src : null;
  }
  draw(d, ge) {
    let c = ge.videoCanvas;
    if (!c || c.parentNode !== ge.el) {
      c = ge.videoCanvas = document.createElement('canvas');
      Object.assign(c.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', pointerEvents: 'none', borderRadius: 'inherit' });
      ge.el.insertBefore(c, ge.el.firstChild);
    }
    const P = d.props, v = this.source(d), el = v && v.props.IsLoaded ? this.elementOf(v) : null;
    const W = Math.max(1, Math.round(ge.el.clientWidth)), H = Math.max(1, Math.round(ge.el.clientHeight));
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = c.getContext('2d');
    g.clearRect(0, 0, W, H);
    c.style.opacity = String(1 - Math.min(1, Math.max(0, +P.VideoTransparency || 0)));
    const pix = enumNameOf(P.ResampleMode) === 'Pixelated';
    c.style.imageRendering = pix ? 'pixelated' : 'auto';
    if (!el || el.readyState < 2 || !el.videoWidth) return;
    g.imageSmoothingEnabled = !pix;
    const vw = el.videoWidth, vh = el.videoHeight, O = P.VideoRectOffset, S = P.VideoRectSize;
    const sx = Math.min(vw, Math.max(0, O.x)), sy = Math.min(vh, Math.max(0, O.y));
    const sw = S.x > 0 ? Math.min(S.x, vw - sx) : vw - sx, sh = S.y > 0 ? Math.min(S.y, vh - sy) : vh - sy;
    if (sw <= 0 || sh <= 0) return;
    const mode = enumNameOf(P.ScaleType) || 'Stretch', rects = [];
    if (mode === 'Fit' || mode === 'Crop') {
      const k = mode === 'Fit' ? Math.min(W / sw, H / sh) : Math.max(W / sw, H / sh), w = sw * k, h = sh * k;
      rects.push([(W - w) / 2, (H - h) / 2, w, h]);
    } else if (mode === 'Tile') {
      const T = P.TileSize, tw = Math.max(1, T.xs * W + T.xo), th = Math.max(1, T.ys * H + T.yo);
      for (let y = 0; y < H && rects.length < 4096; y += th) for (let x = 0; x < W && rects.length < 4096; x += tw) rects.push([x, y, tw, th]);
    } else rects.push([0, 0, W, H]);
    for (const [x, y, w, h] of rects) g.drawImage(el, sx, sy, sw, sh, x, y, w, h);
    const C = P.VideoColor3;
    if (C && (C.r < 1 || C.g < 1 || C.b < 1)) {
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = `rgb(${Math.round(C.r * 255)},${Math.round(C.g * 255)},${Math.round(C.b * 255)})`;
      for (const [x, y, w, h] of rects) g.fillRect(x, y, w, h);
      g.globalCompositeOperation = 'source-over';
    }
  }
  /** Tests: each loaded player's element state. */
  state() { return [...this.live].map(([v, e]) => ({ name: v.props.Name, uri: e.uri, paused: e.el.paused, time: e.el.currentTime, muted: e.el.muted, rate: e.el.playbackRate })); }
}
