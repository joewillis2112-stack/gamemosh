// Roblox's SoundEffects as Web Audio nodes (classes/SoundEffect.yaml and its subclasses: ranges and meanings there).
// A Sound plays through its own effects, then its SoundGroup's, each enabled one in Priority order ("Higher priority
// effects will be applied earlier"; Priority 0 uses "the base priority for the effect", which isn't published: OURS,
// those keep their child order after the ones given a priority). runtime/soundplayer.js puts the chain between a
// Sound's source and its volume.
// - Reverb: a convolution with a made impulse, decaying 60 dB over DecayTime (OURS: Density is the share of samples
//   that reflect, Diffusion smooths the tail), DryLevel and WetLevel in dB.
// - Echo: a delay of Delay s fed back by Feedback (1: no decay), dry and wet in dB.
// - Equalizer: Low (below 400 Hz), Mid, High (above 4000 Hz) in dB: Mid over everything, shelves at 400 and 4000 Hz for
//   the other two.
// - Chorus and Flange: the sound mixed with a copy delayed by an oscillating amount at Rate Hz; Flange's swing is
//   Depth of its 40 ms maximum, Chorus's (OURS) 20 ms ± Depth × 10 ms. Mix: the copy's share (OURS: on top of the
//   original).
// - Compressor: the browser's compressor at Threshold, Ratio (at most 20 here), Attack, Release, then GainMakeup dB
//   (OURS: SideChain isn't followed).
// - Distortion: soft clipping, harder as Level rises (0: none).
// - Tremolo: the volume dips by Depth for Duty of each period, Frequency times a second.
// - PitchShift: not applied yet (OURS: pitch without speed needs a granular shifter); the sound passes through.
const db = v => Math.pow(10, v / 20);
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(+v) ? +v : a));

export const isEffect = cls => KINDS.has(cls);
const KINDS = new Map([
  ['ReverbSoundEffect', reverb], ['EchoSoundEffect', echo], ['EqualizerSoundEffect', equalizer], ['ChorusSoundEffect', (c) => modulated(c, false)],
  ['FlangeSoundEffect', (c) => modulated(c, true)], ['CompressorSoundEffect', compressor], ['DistortionSoundEffect', distortion],
  ['TremoloSoundEffect', tremolo], ['PitchShiftSoundEffect', passThrough],
]);

/** The effects a Sound plays through, in order. */
export function effectsOf(sound) {
  const group = sound.props.SoundGroup && sound.props.SoundGroup.ClassName === 'SoundGroup' ? sound.props.SoundGroup : null;
  const pick = holder => {
    const list = holder ? holder.children.filter(c => KINDS.has(c.ClassName) && c.props.Enabled) : [];
    const given = list.filter(c => c.props.Priority), rest = list.filter(c => !c.props.Priority);
    return [...given.sort((a, b) => b.props.Priority - a.props.Priority), ...rest];
  };
  return [...pick(sound), ...pick(group)];
}

/** Nodes for these effects in a row: { input, output, nodes: Map(effect -> its node set), stop() }. */
export function buildChain(ctx, effects) {
  const input = ctx.createGain(), nodes = new Map();
  let at = input;
  for (const fx of effects) {
    const n = KINDS.get(fx.ClassName)(ctx);
    n.update(fx.props);
    at.connect(n.input); at = n.output;
    nodes.set(fx, n);
  }
  const output = ctx.createGain();
  at.connect(output);
  return {
    input, output, nodes, kinds: effects.map(f => f.ClassName),
    stop() { for (const n of nodes.values()) { if (n.stop) n.stop(); n.input.disconnect(); n.output.disconnect(); } input.disconnect(); output.disconnect(); },
  };
}

function dryWet(ctx) {
  const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
  input.connect(dry).connect(output); wet.connect(output);
  return { input, output, dry, wet };
}

function reverb(ctx) {
  const n = dryWet(ctx), conv = ctx.createConvolver();
  n.input.connect(conv).connect(n.wet);
  let key = '';
  n.update = P => {
    n.dry.gain.value = db(clamp(P.DryLevel, -80, 10)); n.wet.gain.value = db(clamp(P.WetLevel, -80, 10));
    const T = clamp(P.DecayTime, 0.1, 20), dens = clamp(P.Density, 0, 1), diff = clamp(P.Diffusion, 0, 1), k = `${T},${dens},${diff}`;
    if (k !== key) { key = k; conv.buffer = impulse(ctx, T, dens, diff); }
  };
  return n;
}
// A stereo impulse: noise decaying to -60 dB at T (at most 10 s kept), sparse at low density, smoothed by diffusion.
function impulse(ctx, T, density, diffusion) {
  const rate = ctx.sampleRate, len = Math.max(1, Math.floor(rate * Math.min(T, 10))), buf = ctx.createBuffer(2, len, rate);
  const keep = 0.02 + 0.98 * density, smooth = 0.85 * diffusion;
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 12345 + ch * 777, prev = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < len; i++) {
      const v = rnd() < keep ? rnd() * 2 - 1 : 0;
      prev = prev * smooth + v * (1 - smooth);
      d[i] = prev * Math.exp(-6.9078 * i / (rate * T)) / Math.max(0.15, 1 - smooth);
    }
  }
  return buf;
}

function echo(ctx) {
  const n = dryWet(ctx), delay = ctx.createDelay(5), fb = ctx.createGain();
  n.input.connect(delay); delay.connect(n.wet); delay.connect(fb).connect(delay);
  n.update = P => {
    n.dry.gain.value = db(clamp(P.DryLevel, -80, 10)); n.wet.gain.value = db(clamp(P.WetLevel, -80, 10));
    delay.delayTime.value = clamp(P.Delay, 0.01, 5); fb.gain.value = clamp(P.Feedback, 0, 1);
  };
  return n;
}

function equalizer(ctx) {
  const mid = ctx.createGain(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
  low.type = 'lowshelf'; low.frequency.value = 400; high.type = 'highshelf'; high.frequency.value = 4000;
  mid.connect(low).connect(high);
  const update = P => {
    const L = clamp(P.LowGain, -80, 10), M = clamp(P.MidGain, -80, 10), H = clamp(P.HighGain, -80, 10);
    mid.gain.value = db(M); low.gain.value = L - M; high.gain.value = H - M;
  };
  return { input: mid, output: high, update };
}

// Chorus and Flange: a copy through a delay swung by an oscillator.
function modulated(ctx, flange) {
  const input = ctx.createGain(), output = ctx.createGain(), delay = ctx.createDelay(0.1), wet = ctx.createGain(), lfo = ctx.createOscillator(), swing = ctx.createGain();
  input.connect(output); input.connect(delay).connect(wet).connect(output);
  lfo.connect(swing).connect(delay.delayTime); lfo.start();
  const update = P => {
    const depth = flange ? clamp(P.Depth, 0.01, 1) : clamp(P.Depth, 0, 1);
    const base = flange ? depth * 0.02 : 0.02, amp = flange ? depth * 0.02 : depth * 0.01;
    delay.delayTime.value = base; swing.gain.value = amp;
    lfo.frequency.value = clamp(P.Rate, 0, 20); wet.gain.value = clamp(P.Mix, 0, 1);
  };
  return { input, output, update, stop() { try { lfo.stop(); } catch { /* stopped */ } lfo.disconnect(); } };
}

function compressor(ctx) {
  const comp = ctx.createDynamicsCompressor(), makeup = ctx.createGain();
  comp.connect(makeup);
  comp.knee.value = 0;
  const update = P => {
    comp.threshold.value = clamp(P.Threshold, -80, 0); comp.ratio.value = clamp(P.Ratio, 1, 20);
    comp.attack.value = clamp(P.Attack, 0, 1); comp.release.value = clamp(P.Release, 0, 1);
    makeup.gain.value = db(clamp(P.GainMakeup, -30, 30));
  };
  return { input: comp, output: makeup, update };
}

function distortion(ctx) {
  const shaper = ctx.createWaveShaper();
  shaper.oversample = '2x';
  let level = -1;
  const update = P => {
    const L = clamp(P.Level, 0, 1);
    if (L === level) return;
    level = L;
    const k = L * 100, curve = new Float32Array(1024);
    for (let i = 0; i < curve.length; i++) { const x = i / (curve.length - 1) * 2 - 1; curve[i] = (1 + k) * x / (1 + k * Math.abs(x)); }
    shaper.curve = curve;
  };
  return { input: shaper, output: shaper, update };
}

// Tremolo: gain = 1 - Depth x pulse(t), the pulse 1 for Duty of each period (its DC part set directly, the rest a
// periodic wave of 32 harmonics).
function tremolo(ctx) {
  const g = ctx.createGain(), osc = ctx.createOscillator(), scale = ctx.createGain();
  osc.connect(scale).connect(g.gain); osc.start();
  let duty = -1;
  const update = P => {
    const D = clamp(P.Duty, 0, 1), depth = clamp(P.Depth, 0, 1);
    if (D !== duty) {
      duty = D;
      const N = 32, re = new Float32Array(N + 1), im = new Float32Array(N + 1);
      for (let k = 1; k <= N; k++) { re[k] = Math.sin(2 * Math.PI * k * D) / (Math.PI * k); im[k] = (1 - Math.cos(2 * Math.PI * k * D)) / (Math.PI * k); }
      osc.setPeriodicWave(ctx.createPeriodicWave(re, im, { disableNormalization: true }));
    }
    osc.frequency.value = clamp(P.Frequency, 0.1, 20);
    g.gain.value = 1 - depth * D; scale.gain.value = -depth;
  };
  return { input: g, output: g, update, stop() { try { osc.stop(); } catch { /* stopped */ } osc.disconnect(); } };
}

function passThrough(ctx) { const g = ctx.createGain(); return { input: g, output: g, update() {} }; }
