// Sounds heard: the Sound instances the DataModel keeps clocks for (web/datamodel.js Sound; mashup-research/
// ROBLOX_SOUND_2026-11-29.md), played through the Web Audio context of runtime/audio.js.
// - SoundId: a file or URL (a place's own sound) is fetched and decoded once per id; when it arrives the Sound gets
//   TimeLength and IsLoaded and fires Loaded(soundId). Roblox's ids (rbxassetid://...) aren't fetched, so those never
//   load and never play (the asset gate: nothing of Roblox's is downloaded). A few of Roblox's built-in rbxasset://sounds
//   play our CC0 stand-ins from assets/sounds (OURS).
// - A playing, loaded Sound in the DataModel is a buffer source started at its TimePosition, PlaybackSpeed its rate,
//   looping over its LoopRegion when Looped, restarted when a script moves TimePosition or changes the speed or region.
// - Its gain: Volume (0 to 10) times its SoundGroup's Volume; under a BasePart or an Attachment, times the roll-off at its
//   distance from the listener (datamodel.js soundGain; SoundService.RolloffScale), and panned left or right by where it
//   is from the listener (OURS: a stereo balance, no HRTF). Doppler (SoundService.DopplerScale, DistanceFactor): the rate
//   times FMOD's (c - s vL.u) / (c - s vS.u), c 340 m/s, velocities in studs/s over DistanceFactor studs a metre, u
//   from the sound to the listener; the sound's from its part's AssemblyLinearVelocity (none for an anchored part), the listener's from how it moved
//   since the last frame (OURS, UNSURE: which velocities Roblox gives FMOD). The listener: SoundService:SetListener's (a
//   CFrame, an object's position or CFrame), else the current Camera.
// - PlaybackLoudness: the source's RMS level times 1000 (OURS: Roblox doesn't say how it measures, only 0 to 1000).
// - Its SoundEffects (and its SoundGroup's) between the source and the volume (runtime/soundfx.js). A change to an
//   effect's settings reaches its nodes at once; adding, removing, enabling or reordering effects restarts the sound
//   where it is.
// - PlayOnRemove and SoundService:PlayLocalSound play a copy once (OURS: without effects).
import { soundGain, isA } from '../datamodel.js';
import { isEffect, effectsOf, buildChain, ambientPreset, ambientReverb } from './soundfx.js';

const BUILTIN = { // Roblox's built-in character sounds -> our CC0 stand-ins (assets/sounds/README.md)
  'rbxasset://sounds/action_jump.mp3': 'jump', 'rbxasset://sounds/action_jump_land.mp3': 'land', 'rbxasset://sounds/uuhhh.mp3': 'death',
  'rbxasset://sounds/action_falling.mp3': 'fall_wind', 'rbxasset://sounds/action_footsteps_plastic.mp3': 'footstep_1',
};
const en = v => v && v.name || v;

export class SoundPlayer {
  constructor(dm, audio, base = '../assets/sounds/') {
    Object.assign(this, { dm, audio, base });
    this.ctx = audio.ctx;
    this.decoded = new Map(); // url -> Promise<AudioBuffer | null>
    this.live = new Map(); // Sound -> { src, gain, pan, an, data, key, startedAt, from }
    this.stale = new Set(); // Sounds whose source must restart (a script moved them)
    dm.hooks.sound = { oneShot: s => this.oneShot(s) };
    dm.watch((inst, key) => {
      if (isEffect(inst.ClassName)) {
        if (key === 'Parent' || key === 'Enabled' || key === 'Priority') for (const s of this.live.keys()) this.stale.add(s);
        else for (const e of this.live.values()) { const n = e.chain && e.chain.nodes.get(inst); if (n) n.update(inst.props); }
        return;
      }
      if (inst.ClassName === 'Sound' && key === 'SoundGroup') this.stale.add(inst);
      if (inst.ClassName !== 'Sound') return;
      if (key === 'SoundId' || key === 'Parent') this.load(inst);
      if (key === 'TimePosition' || key === 'PlaybackSpeed' || key === 'Looped' || key === 'PlaybackRegion' || key === 'LoopRegion' || key === 'PlaybackRegionsEnabled') this.stale.add(inst);
    });
    const walk = i => { if (i.ClassName === 'Sound') this.load(i); i.children.forEach(walk); };
    walk(dm.game);
  }
  url(id) {
    if (!id) return null;
    if (BUILTIN[id]) return this.base + BUILTIN[id] + '.mp3';
    if (/^rbxasset/i.test(id)) return null;
    return id;
  }
  buffer(url) {
    if (!this.decoded.has(url)) this.decoded.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(d => this.ctx.decodeAudioData(d)).catch(e => { console.warn('Sound', url, e.message); return null; }));
    return this.decoded.get(url);
  }
  // Fetch a Sound's SoundId; when it's decoded the Sound is loaded.
  load(s) {
    const id = s.props.SoundId, url = this.url(id);
    if (!url || s.loadingId === id) return;
    s.loadingId = id;
    this.buffer(url).then(b => {
      if (!b || s.destroyed || s.props.SoundId !== id) return;
      s.buf = b;
      const P = s.props;
      P.TimeLength = b.duration; P.IsLoaded = true;
      this.dm.fire(s, 'Changed', ['TimeLength']); this.dm.fire(s, 'Changed', ['IsLoaded']);
      this.dm.fire(s, 'Loaded', [id]);
    });
  }
  // The listener's place and right-hand direction.
  listener() {
    const svc = this.dm.services.SoundService, P = svc && svc.props, dm = this.dm, t = P && (P.ListenerType && P.ListenerType.name || P.ListenerType);
    const l = !P || t === 'Camera' ? null : [t, t === 'CFrame' ? P.ListenerCFrame : P.ListenerObject]; // (SoundService's listener properties)
    const cam = dm.workspace.props.CurrentCamera, camCF = cam && cam.props.CFrame;
    const fromCF = cf => ({ p: [cf.x, cf.y, cf.z], r: [cf.m[3], cf.m[6], cf.m[9]] });
    if (l && l[0] === 'CFrame' && l[1] && l[1].m) return fromCF(l[1]);
    if (l && (l[0] === 'ObjectPosition' || l[0] === 'ObjectCFrame') && l[1] && !l[1].destroyed) {
      const w = this.where(l[1]);
      if (w) return l[0] === 'ObjectCFrame' && l[1].props.CFrame ? fromCF(l[1].props.CFrame) : { p: w, r: camCF ? fromCF(camCF).r : [1, 0, 0] };
    }
    return camCF ? fromCF(camCF) : { p: [0, 0, 0], r: [1, 0, 0] };
  }
  // Where a Sound's parent is in the world (a part's centre, an attachment's WorldPosition), or null.
  where(i) {
    if (!i) return null;
    if (isA(i.ClassName, 'Attachment') && i.parent) { const w = this.dm.attachmentWorld(i).WorldPosition; return [w.x, w.y, w.z]; }
    const cf = i.props && i.props.CFrame; if (cf && i.props.Size) return [cf.x, cf.y, cf.z];
    return null;
  }
  // [gain, pan] for a Sound now.
  mix(s, L) {
    const P = s.props, g = P.SoundGroup && P.SoundGroup.ClassName === 'SoundGroup' ? Math.max(0, P.SoundGroup.props.Volume) : 1;
    let gain = Math.min(10, Math.max(0, P.Volume)) * g, pan = 0;
    const at = this.where(s.parent);
    if (at) {
      const d = [at[0] - L.p[0], at[1] - L.p[1], at[2] - L.p[2]], dist = Math.hypot(...d), svc = this.dm.services.SoundService;
      gain *= soundGain(en(P.RollOffMode), dist, Math.max(0, P.RollOffMinDistance), Math.max(0, P.RollOffMaxDistance), svc ? svc.props.RolloffScale : 1);
      if (dist > 1e-3) pan = Math.max(-1, Math.min(1, (d[0] * L.r[0] + d[1] * L.r[1] + d[2] * L.r[2]) / dist));
    }
    return [gain, pan];
  }
  // The Doppler factor on a Sound's rate now (1 for one not in the world, or with DopplerScale 0).
  doppler(s, L) {
    const svc = this.dm.services.SoundService, k = svc ? Math.max(0, svc.props.DopplerScale) : 1, at = this.where(s.parent);
    if (!k || !at || !L.v) return 1;
    const part = isA(s.parent.ClassName, 'Attachment') ? s.parent.parent : s.parent, V = part && part.props && !part.props.Anchored ? part.props.AssemblyLinearVelocity : null; // (OURS: an anchored part, a conveyor's velocity and all, doesn't move)
    const d = [L.p[0] - at[0], L.p[1] - at[1], L.p[2] - at[2]], dist = Math.hypot(...d);
    if (dist < 1e-3) return 1;
    const u = d.map(x => x / dist), per = Math.max(1e-3, svc ? svc.props.DistanceFactor : 3.33), c = 340;
    const vs = V ? (V.x * u[0] + V.y * u[1] + V.z * u[2]) / per : 0, vl = (L.v[0] * u[0] + L.v[1] * u[1] + L.v[2] * u[2]) / per;
    return Math.max(0.1, Math.min(10, Math.max(0.1 * c, c - k * vl) / Math.max(0.1 * c, c - k * vs))); // (OURS: kept short of the sound barrier)
  }
  stop(s) {
    const e = this.live.get(s); if (!e) return;
    try { e.src.stop(); } catch { /* not started */ }
    e.src.disconnect(); e.gain.disconnect(); e.pan.disconnect(); if (e.chain) e.chain.stop();
    this.live.delete(s);
    s.props.PlaybackLoudness = 0;
  }
  start(s, L) {
    const P = s.props, b = s.buf, len = b.duration, R = P.PlaybackRegionsEnabled ? P.PlaybackRegion : null, LR = P.LoopRegion;
    const start = R ? Math.max(0, R.min) : 0, end = R ? Math.min(len, R.max) : len;
    const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : this.ctx.createGain(), an = this.ctx.createAnalyser();
    const dop = this.doppler(s, L);
    src.buffer = b; src.playbackRate.value = Math.max(0.01, P.PlaybackSpeed) * dop;
    if (P.Looped) { src.loop = true; src.loopStart = R ? Math.max(start, LR.min) : start; src.loopEnd = R ? Math.min(end, LR.max) : end; }
    an.fftSize = 256;
    const fx = effectsOf(s), chain = fx.length ? buildChain(this.ctx, fx) : null;
    if (chain) { src.connect(chain.input); chain.output.connect(gain); } else src.connect(gain);
    gain.connect(pan).connect(this.bus()); gain.connect(an);
    const from = Math.min(Math.max(P.TimePosition, start), end);
    if (P.Looped) src.start(0, from); else src.start(0, from, Math.max(0, end - from));
    const [g, p] = this.mix(s, L);
    gain.gain.value = g; if (pan.pan) pan.pan.value = p;
    this.live.set(s, { src, gain, pan, an, chain, data: new Float32Array(an.fftSize), g, p, dop, rate: src.playbackRate.value });
    this.audio.log.push('sound:' + P.SoundId + (chain ? ' fx:' + chain.kinds.join(',') : ''));
  }
  // Where every Sound goes: SoundService.AmbientReverb's reverb (runtime/soundfx.js ambientReverb), or straight to the mix.
  bus() { return this.ambient ? this.ambient.input : this.audio.master; }
  ambientSync() {
    const svc = this.dm.services.SoundService, name = svc ? en(svc.props.AmbientReverb) : 'NoReverb', want = ambientPreset(name) ? name : null;
    if ((this.ambient ? this.ambient.preset : null) === want) return;
    if (this.ambient) this.ambient.stop();
    this.ambient = want ? ambientReverb(this.ctx, want) : null;
    if (this.ambient) this.ambient.output.connect(this.audio.master);
    for (const e of this.live.values()) { e.pan.disconnect(); e.pan.connect(this.bus()); }
    this.audio.log.push('ambient:' + (want || 'NoReverb'));
  }
  // Each frame, after the DataModel's clocks moved.
  update() {
    this.ambientSync();
    const L = this.listener(), now = this.dm.clock || 0;
    // The listener's velocity, from where it was a frame ago (a teleport of the camera: none that frame).
    if (this.lastL && now > this.lastL.t) { const dt = now - this.lastL.t, v = L.p.map((x, i) => (x - this.lastL.p[i]) / dt); L.v = Math.hypot(...v) < 2000 ? v : [0, 0, 0]; } else L.v = this.lastL ? this.lastL.v : [0, 0, 0];
    this.lastL = { p: L.p, t: now, v: L.v };
    for (const [s] of this.live) if (s.destroyed || !s.props.Playing || !this.dm.inGame(s)) this.stop(s);
    for (const s of this.dm.playingSounds) {
      if (!s.buf || !s.props.IsLoaded || s.destroyed || !this.dm.inGame(s)) continue;
      if (this.stale.has(s)) this.stop(s);
      let e = this.live.get(s);
      if (!e) { this.start(s, L); continue; }
      const [g, p] = this.mix(s, L);
      if (Math.abs(g - e.g) > 1e-4) { e.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02); e.g = g; }
      if (e.pan.pan && Math.abs(p - e.p) > 1e-3) { e.pan.pan.setTargetAtTime(p, this.ctx.currentTime, 0.02); e.p = p; }
      const rate = Math.max(0.01, s.props.PlaybackSpeed) * this.doppler(s, L);
      if (Math.abs(rate - e.rate) > 1e-4) { e.src.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.02); e.rate = rate; }
      e.an.getFloatTimeDomainData(e.data);
      let sum = 0; for (const v of e.data) sum += v * v;
      s.props.PlaybackLoudness = Math.min(1000, Math.sqrt(sum / e.data.length) * 1000);
    }
    this.stale.clear();
  }
  // A copy heard once: its Volume, TimePosition and PlaybackSpeed, where it is now (PlayOnRemove, PlayLocalSound).
  oneShot(s) {
    const url = this.url(s.props.SoundId); if (!url) return;
    const P = s.props, at = this.where(s.parent), snap = { Volume: P.Volume, PlaybackSpeed: P.PlaybackSpeed, TimePosition: P.TimePosition, SoundId: P.SoundId };
    this.buffer(url).then(b => {
      if (!b) return;
      const L = this.listener(), src = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      let g = Math.min(10, Math.max(0, snap.Volume));
      if (at) { const dist = Math.hypot(at[0] - L.p[0], at[1] - L.p[1], at[2] - L.p[2]); g *= soundGain(en(P.RollOffMode), dist, P.RollOffMinDistance, P.RollOffMaxDistance); }
      src.buffer = b; src.playbackRate.value = Math.max(0.01, snap.PlaybackSpeed); gain.gain.value = g;
      src.connect(gain).connect(this.audio.master);
      src.start(0, Math.min(snap.TimePosition, b.duration));
      this.audio.log.push('oneshot:' + snap.SoundId);
    });
  }
}
