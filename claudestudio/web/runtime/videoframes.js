// VideoFrames on the page (web/datamodel.js VideoFrame; classes/VideoFrame.yaml): a <video> in each shown VideoFrame's
// element (runtime/gui.js), stretched over "the entirety of the rectangle", kept in step each frame after the GUI's
// update:
// - Video: a URL (a path in the game, https, data: or blob:), or a capture's temporary id (CaptureService's videos);
//   Roblox's ids aren't fetched. A new one resets IsLoaded; once it has loaded, IsLoaded, TimeLength and Resolution
//   are set and Loaded fires (with the Video).
// - Playing plays or pauses it; TimePosition follows it (a script's own change seeks: the server must answer byte-range
//   requests, or Chromium snaps a seek back to the start); Volume (0 to 10) as the element's
//   volume, at most full (OURS).
// - At the end: with Looped, back to the start and DidLoop; else Playing goes false (no Paused) and Ended fires.
// A VideoFrame no longer shown loses its <video> (its place kept in TimePosition).
import { V2 } from '../datamodel.js';

export class VideoFrames {
  constructor(dm, gui) { Object.assign(this, { dm, gui, live: new Map() }); }
  urlOf(u) {
    if (!u || /^rbxasset/.test(u)) return '';
    if (u.startsWith('rbxtemp://')) { const c = this.dm.captures && this.dm.captures.get(u); return c && c.type === 'Video' ? c.url : ''; }
    return u;
  }
  update() {
    const seen = new Set();
    for (const [inst, e] of this.gui.els) {
      if (inst.ClassName !== 'VideoFrame' || inst.destroyed) continue;
      seen.add(inst);
      let v = this.live.get(inst);
      if (!v || v.host !== e.el) { if (v) this.drop(v); v = this.make(inst, e.el); this.live.set(inst, v); }
      this.sync(inst, v);
    }
    for (const [inst, v] of this.live) if (!seen.has(inst)) { this.drop(v); this.live.delete(inst); }
  }
  drop(v) { v.el.pause(); v.el.removeAttribute('src'); v.el.load(); v.el.remove(); }
  changed(inst, keys) { for (const k of keys) this.dm.fire(inst, 'Changed', [k]); }
  make(inst, host) {
    const el = document.createElement('video');
    el.playsInline = true; el.preload = 'auto';
    Object.assign(el.style, { position: 'absolute', left: '0', top: '0', width: '100%', height: '100%', objectFit: 'fill', pointerEvents: 'none', borderRadius: 'inherit' });
    host.insertBefore(el, host.firstChild);
    const v = { el, host, src: null, written: null };
    el.addEventListener('loadedmetadata', () => {
      const P = inst.props;
      P.TimeLength = Number.isFinite(el.duration) ? el.duration : 0; P.Resolution = new V2(el.videoWidth, el.videoHeight); P.IsLoaded = true;
      if (P.TimePosition > 0) el.currentTime = Math.min(P.TimePosition, P.TimeLength);
      this.changed(inst, ['TimeLength', 'Resolution', 'IsLoaded']);
      this.dm.fire(inst, 'Loaded', [P.Video]);
    });
    el.addEventListener('ended', () => {
      const P = inst.props;
      if (P.Looped) { el.currentTime = 0; el.play().catch(() => {}); this.dm.fire(inst, 'DidLoop', [P.Video]); return; }
      P.Playing = false; P.TimePosition = v.written = el.currentTime;
      this.changed(inst, ['Playing']);
      this.dm.fire(inst, 'Ended', [P.Video]);
    });
    return v;
  }
  sync(inst, v) {
    const P = inst.props, el = v.el, url = this.urlOf(P.Video);
    if (url !== v.src) {
      v.src = url; v.written = null;
      if (P.IsLoaded) { P.IsLoaded = false; P.TimeLength = 0; P.Resolution = new V2(0, 0); this.changed(inst, ['IsLoaded', 'TimeLength', 'Resolution']); }
      if (url) el.src = url; else el.removeAttribute('src');
      el.load();
    }
    el.volume = Math.max(0, Math.min(1, +P.Volume || 0));
    if (!P.IsLoaded) return;
    if (v.written !== null && P.TimePosition !== v.written) el.currentTime = Math.max(0, Math.min(P.TimePosition, P.TimeLength)); // (a script seeked)
    if (P.Playing && el.paused) el.play().catch(() => {}); // (after the end: from the start again)
    if (!P.Playing && !el.paused) el.pause();
    P.TimePosition = v.written = el.currentTime;
  }
  /** Tests: each shown VideoFrame's element state. */
  state() { return [...this.live].map(([inst, v]) => ({ name: inst.props.Name, src: v.src, paused: v.el.paused, time: v.el.currentTime, volume: v.el.volume, w: v.el.videoWidth, h: v.el.videoHeight })); }
}
