// The audio API heard (web/datamodel.js AudioPlayer, Wire and the rest; mashup-research/ROBLOX_AUDIO_API_2026-12-12.md):
// the instances that connected Wires join become Web Audio nodes, and each connected Wire a connection from its
// source's output to its target's pin.
// - AudioPlayer: Asset loads as a Sound's SoundId does (runtime/soundplayer.js: a file or URL; Roblox's ids aren't
//   fetched, so those never become ready), with AutoLoad, or at the first Play when it's false. Once decoded, IsReady
//   and TimeLength are set. While IsPlaying and in the DataModel, a buffer source plays from TimePosition at
//   PlaybackSpeed, over LoopRegion when Looping and to PlaybackRegion's end otherwise; it restarts where it is when a
//   script moves TimePosition or changes the speed, Looping or a region. Volume is its gain.
// - VideoPlayer: its <video>'s sound (runtime/videoplayers.js) at Volume (0 to 3), once it has one.
// - AudioDeviceOutput: what is wired to it is heard (Player: only when nil or the local player).
// - AudioEmitter to AudioListener: every listener with a node hears every emitter, at DataModel.audibility (both ends'
//   curves, the interaction group) and panned left or right by where the emitter is from the listener (OURS: a stereo
//   balance, no HRTF; no acoustic simulation).
// - AudioAnalyzer passes its stream on and measures it each frame: RmsLevel, PeakLevel (no Changed events) and the
//   spectrum (levels 0 Hz to half the sample rate; WindowSize Small, Medium, Large: 512, 1024, 2048 samples, OURS).
// - AudioChannelMixer: Input straight to Output; each channel pin its Layout has, mixed down to one channel, fills that
//   channel of Output (a ChannelMerger). AudioChannelSplitter: Input straight to Output, and spread to its Layout's
//   channels (speaker up-mixing), each channel on its pin (a ChannelSplitter). A Layout change makes them again.
// - The effects: runtime/audiofx.js.
// - SoundService.DefaultListenerLocation: Camera makes an AudioListener under the CurrentCamera, an AudioDeviceOutput
//   under SoundService and a Wire under the listener joining them; Character puts the listener on an Attachment in the
//   character's PrimaryPart, turned each frame to the camera's facing (made again for each new character). Default
//   makes one only "in experiences that enable voice chat" (the Audio objects guide), and this engine has none, so it
//   makes nothing, as None. OURS: a script setting it at run time is followed too.
import { Instance, audioPins, enumNameOf } from '../datamodel.js';

// Each AudioChannelLayout's channels, in Web Audio's order for it (Left, Right, Center, Sub (LFE), then the rest).
const LAYOUT = {
  Mono: ['Center'], Stereo: ['Left', 'Right'], Quad: ['Left', 'Right', 'BackLeft', 'BackRight'], Surround_5: ['Left', 'Right', 'Center', 'BackLeft', 'BackRight'],
  Surround_5_1: ['Left', 'Right', 'Center', 'Sub', 'BackLeft', 'BackRight'], Surround_7_1: ['Left', 'Right', 'Center', 'Sub', 'BackLeft', 'BackRight', 'SurroundLeft', 'SurroundRight'],
  Surround_7_1_4: ['Left', 'Right', 'Center', 'Sub', 'BackLeft', 'BackRight', 'SurroundLeft', 'SurroundRight', 'TopLeft', 'TopRight', 'TopBackLeft', 'TopBackRight'],
};
/** An AudioChannelMixer's nodes: Input straight to output; each of the layout's channel pins, mixed to one channel, fills
 *  that channel of the output. */
export function makeChannelMixer(ctx, layout) {
  const L = LAYOUT[layout] || LAYOUT.Stereo, input = ctx.createGain(), out = ctx.createGain(), merge = ctx.createChannelMerger(L.length), inputs = { Input: input };
  input.connect(out); merge.connect(out);
  L.forEach((pin, i) => { const g = ctx.createGain(); g.channelCount = 1; g.channelCountMode = 'explicit'; g.channelInterpretation = 'speakers'; g.connect(merge, 0, i); inputs[pin] = g; });
  return { inputs, output: out };
}
/** An AudioChannelSplitter's nodes: Input straight to Output, and spread to the layout's channels (speaker up-mixing),
 *  each on its pin. */
export function makeChannelSplitter(ctx, layout) {
  const L = LAYOUT[layout] || LAYOUT.Stereo, input = ctx.createGain(), out = ctx.createGain(), wide = ctx.createGain(), split = ctx.createChannelSplitter(L.length), outputs = { Output: out };
  wide.channelCount = L.length; wide.channelCountMode = 'explicit'; wide.channelInterpretation = 'speakers';
  input.connect(out); input.connect(wide); wide.connect(split);
  L.forEach((pin, i) => { const g = ctx.createGain(); split.connect(g, i); outputs[pin] = g; });
  return { inputs: { Input: input }, output: out, outputs };
}
import { isAudioEffect, makeAudioEffect } from './audiofx.js';

const RESTART = new Set(['TimePosition', 'PlaybackSpeed', 'Looping', 'LoopRegion', 'PlaybackRegion', 'Asset']);
const WINDOW = { Small: 512, Medium: 1024, Large: 2048 };

export class AudioGraph {
  constructor(dm, audio, sounds) {
    Object.assign(this, { dm, audio, sounds });
    this.ctx = audio.ctx;
    this.nodes = new Map(); // instance -> its nodes
    this.links = []; // [from, to] Web Audio connections made for wires
    this.live = new Map(); // AudioPlayer -> { src, key }
    this.stale = new Set(); this.dirty = true;
    dm.watch((inst, key) => {
      if (inst === dm.game && key === 'Wiring') { this.dirty = true; return; }
      const cls = inst.ClassName;
      if (!audioPins(cls)) return;
      if (cls === 'AudioPlayer') {
        if (key === 'Asset' || key === 'AutoLoad' || key === 'Parent') this.load(inst);
        if (key === 'Playback' && inst.props.IsPlaying) this.load(inst, true);
        if (RESTART.has(key)) this.stale.add(inst);
      }
      if (key === 'Reset' && this.nodes.has(inst)) { this.drop(inst); this.dirty = true; return; }
      if (key === 'Layout' && this.nodes.has(inst)) { this.drop(inst); this.dirty = true; return; } // (a mixer's or splitter's channels: made again)
      const n = this.nodes.get(inst);
      if (n && n.update && key !== 'Parent') n.update(inst.props);
    });
    const walk = i => { if (i.ClassName === 'AudioPlayer') this.load(i); i.children.forEach(walk); };
    walk(dm.game);
    dm.rewire(); // (wires a place file set up)
  }
  // An AudioPlayer's Asset, fetched and decoded (with AutoLoad, or once asked to play).
  load(a, asked = false) {
    const id = a.props.Asset, url = this.sounds.url(id);
    if (!url || a.loadingId === id || (!a.props.AutoLoad && !asked)) return;
    a.loadingId = id;
    this.sounds.buffer(url).then(b => {
      if (!b || a.destroyed || a.props.Asset !== id) { if (a.props.Asset === id) this.dm.waveformReady(a); return; }
      a.buf = b;
      this.dm.waveformReady(a);
      const P = a.props;
      P.TimeLength = b.duration; P.IsReady = true;
      this.dm.fire(a, 'Changed', ['TimeLength']); this.dm.fire(a, 'Changed', ['IsReady']);
    });
  }
  // The nodes for an instance (made the first time).
  node(inst) {
    let n = this.nodes.get(inst);
    if (n) return n;
    const ctx = this.ctx, cls = inst.ClassName;
    if (isAudioEffect(cls)) n = makeAudioEffect(ctx, cls);
    else if (cls === 'AudioPlayer') { const g = ctx.createGain(); n = { output: g, inputs: {}, update: P => { g.gain.value = Math.min(10, Math.max(0, +P.Volume || 0)); } }; }
    else if (cls === 'VideoPlayer') {
      // Its <video> (runtime/videoplayers.js), taken into the graph once it has one (and heard only through the wires).
      const g = ctx.createGain();
      n = { output: g, inputs: {}, el: null, update: P => { g.gain.value = Math.min(3, Math.max(0, +P.Volume || 0)); }, tick: () => this.videoInto(inst, n), stop() { g.disconnect(); } };
    } else if (cls === 'VideoDisplay') return null;
    else if (cls === 'AudioDeviceOutput') {
      const g = ctx.createGain(); g.connect(this.audio.master);
      n = { inputs: { Input: g }, update: P => { const lp = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer; g.gain.value = !P.Player || P.Player === lp ? 1 : 0; }, stop() { g.disconnect(); } };
    } else if (cls === 'AudioDeviceInput') {
      // The local player's microphone (runtime/mic.js hands it over: setMic), heard while Active and not Muted.
      const g = ctx.createGain();
      n = { output: g, inputs: {}, src: null, update: P => { g.gain.value = P.Active && !P.Muted ? Math.min(3, Math.max(0, +P.Volume || 0)) : 0; this.micInto(inst, n); }, stop() { if (n.src) n.src.disconnect(); g.disconnect(); } };
    } else if (cls === 'AudioEmitter') n = { inputs: { Input: ctx.createGain() }, pairs: new Map() };
    else if (cls === 'AudioListener') n = { output: ctx.createGain(), inputs: {} };
    else if (cls === 'AudioAnalyzer') {
      const input = ctx.createGain(), an = ctx.createAnalyser();
      input.connect(an);
      n = { inputs: { Input: input }, output: input, an, update: P => { an.fftSize = WINDOW[enumNameOf(P.WindowSize)] || 1024; }, tick: () => this.measure(inst, an) };
    } else if (cls === 'AudioChannelMixer') n = makeChannelMixer(ctx, enumNameOf(inst.props.Layout));
    else if (cls === 'AudioChannelSplitter') n = makeChannelSplitter(ctx, enumNameOf(inst.props.Layout));
    else return null;
    if (n.update) n.update(inst.props);
    this.nodes.set(inst, n);
    return n;
  }
  /** The microphone's stream (runtime/mic.js, once the player allows it): into every AudioDeviceInput of the local player. */
  setMic(stream) { this.mic = stream; for (const [inst, n] of this.nodes) if (inst.ClassName === 'AudioDeviceInput') this.micInto(inst, n); }
  micInto(inst, n) {
    const lp = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, mine = !!this.mic && inst.props.Player === lp && !!lp;
    if (mine && !n.src) { n.src = this.ctx.createMediaStreamSource(this.mic); n.src.connect(n.output); }
    else if (!mine && n.src) { n.src.disconnect(); n.src = null; }
  }
  videoInto(inst, n) {
    const el = this.videos && this.videos.elementOf(inst);
    if (!el || el === n.el) return;
    n.el = el;
    if (!el.audioSource) el.audioSource = this.ctx.createMediaElementSource(el); // (once per element: its sound leaves the speakers for the graph)
    el.audioSource.connect(n.output); el.muted = false;
  }
  drop(inst) {
    const n = this.nodes.get(inst); if (!n) return;
    if (n.stop) n.stop();
    if (n.pairs) for (const p of n.pairs.values()) { p.g.disconnect(); p.pan.disconnect(); }
    this.nodes.delete(inst);
  }
  // The connections, made again from the connected wires.
  relink() {
    this.dirty = false;
    for (const [from, to] of this.links) { try { from.disconnect(to); } catch { /* already gone */ } }
    this.links = [];
    for (const [inst] of this.nodes) if (inst.destroyed) this.drop(inst);
    for (const w of this.dm.audioSets.Wire) {
      const l = w.linked; if (!l) continue;
      const a = this.node(l.src), b = this.node(l.tgt), to = b && b.inputs[l.tn], from = a && (a.outputs ? a.outputs[l.sn] : a.output);
      if (from && to) { from.connect(to); this.links.push([from, to]); }
    }
  }
  measure(inst, an) {
    const t = new Float32Array(an.fftSize);
    an.getFloatTimeDomainData(t);
    let sum = 0, peak = 0; for (const v of t) { sum += v * v; peak = Math.max(peak, Math.abs(v)); }
    inst.props.RmsLevel = Math.sqrt(sum / t.length); inst.props.PeakLevel = peak;
    if (inst.props.SpectrumEnabled) { const f = new Float32Array(an.frequencyBinCount); an.getFloatFrequencyData(f); inst.spectrum = f.map(d => (Number.isFinite(d) ? Math.pow(10, d / 20) : 0)); }
    else inst.spectrum = null;
  }
  // An AudioPlayer's source, started where its clock is.
  start(a) {
    const P = a.props, b = a.buf, n = this.node(a), src = this.ctx.createBufferSource();
    const len = b.duration, R = P.PlaybackRegion, L = P.LoopRegion, s0 = Math.max(0, R.min), end = Math.min(len, R.max), ls = Math.max(s0, L.min), le = Math.min(end, L.max);
    const at = Math.min(Math.max(P.TimePosition, s0), end);
    src.buffer = b; src.playbackRate.value = Math.min(20, Math.max(0.01, P.PlaybackSpeed));
    src.connect(n.output);
    if (P.Looping && le > ls) { src.loop = true; src.loopStart = ls; src.loopEnd = le; src.start(0, at); }
    else src.start(0, at, Math.max(0, end - at));
    this.live.set(a, { src });
    this.audio.log.push('audioplayer:' + P.Asset);
  }
  stop(a) { const e = this.live.get(a); if (!e) return; try { e.src.stop(); } catch { /* not started */ } e.src.disconnect(); this.live.delete(a); }
  // The default listener (SoundService.DefaultListenerLocation Camera or Character).
  defaults() {
    const dm = this.dm, svc = dm.service('SoundService'), where = enumNameOf(svc.props.DefaultListenerLocation) || 'Default';
    if ((where !== 'Camera' && where !== 'Character') || this.defaultListener && !this.defaultListener.destroyed && where !== 'Character') return;
    const make = (cls, parent, props = {}) => { const i = new Instance(dm, cls); for (const [k, v] of Object.entries(props)) dm.set(i, k, v); dm.setParent(i, parent); return i; };
    let parent;
    if (where === 'Character') {
      const lp = dm.services.Players && dm.services.Players.props.LocalPlayer, ch = lp && lp.props.Character, root = ch && (ch.props.PrimaryPart || ch.children.find(c => c.props.Name === 'HumanoidRootPart'));
      if (!root || (this.defaultListener && !this.defaultListener.destroyed && this.defaultListener.parent && this.defaultListener.parent.parent === root)) return;
      parent = this.earAttachment = make('Attachment', root, { Name: 'AudioListenerAttachment' });
    } else parent = dm.workspace.props.CurrentCamera;
    if (!parent) return;
    const l = this.defaultListener = make('AudioListener', parent);
    if (!this.defaultOutput || this.defaultOutput.destroyed) this.defaultOutput = make('AudioDeviceOutput', svc);
    make('Wire', l, { SourceInstance: l, TargetInstance: this.defaultOutput });
  }
  // Each frame, after the DataModel's clocks moved.
  update() {
    const dm = this.dm;
    this.defaults();
    if (this.earAttachment && !this.earAttachment.destroyed && this.earAttachment.parent) { // (Character: the camera's facing)
      const cam = dm.workspace.props.CurrentCamera, root = this.earAttachment.parent;
      if (cam && root.props.CFrame) { const c = cam.props.CFrame, r = root.props.CFrame, rel = r.inverse().mul(c); dm.set(this.earAttachment, 'CFrame', rel.withPosition(0, 0, 0)); }
    }
    if (this.dirty) this.relink();
    for (const [a] of this.live) if (a.destroyed || !a.props.IsPlaying || !dm.inGame(a)) this.stop(a);
    for (const a of dm.playingAudio) {
      if (!a.buf || !a.props.IsReady || a.destroyed || !dm.inGame(a)) continue;
      if (this.stale.has(a)) this.stop(a);
      if (!this.live.has(a)) this.start(a);
    }
    this.stale.clear();
    // Emitters into listeners.
    const listeners = [...this.nodes].filter(([i]) => i.ClassName === 'AudioListener' && !i.destroyed && dm.inGame(i));
    for (const [e, n] of this.nodes) {
      if (e.ClassName !== 'AudioEmitter') continue;
      const inGame = !e.destroyed && dm.inGame(e), ec = inGame && dm.audioCFrame(e);
      for (const [l, ln] of listeners) {
        let p = n.pairs.get(l);
        if (!p) { p = { g: this.ctx.createGain(), pan: this.ctx.createStereoPanner(), gain: -1, panv: 0 }; p.g.gain.value = 0; n.inputs.Input.connect(p.g).connect(p.pan).connect(ln.output); n.pairs.set(l, p); }
        const g = ec ? dm.audibility(e, l) : 0, lc = dm.audioCFrame(l);
        let pan = 0;
        if (ec && lc) { const d = [ec.x - lc.x, ec.y - lc.y, ec.z - lc.z], m = Math.hypot(...d); if (m > 1e-6) pan = Math.max(-1, Math.min(1, (d[0] * lc.m[3] + d[1] * lc.m[6] + d[2] * lc.m[9]) / m)); }
        if (Math.abs(g - p.gain) > 1e-4) { p.g.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02); p.gain = g; }
        if (Math.abs(pan - p.panv) > 1e-3) { p.pan.pan.setTargetAtTime(pan, this.ctx.currentTime, 0.02); p.panv = pan; }
      }
      for (const [l, p] of n.pairs) if (!listeners.some(([x]) => x === l)) { p.g.disconnect(); p.pan.disconnect(); n.pairs.delete(l); }
    }
    for (const n of this.nodes.values()) if (n.tick) n.tick();
  }
}
