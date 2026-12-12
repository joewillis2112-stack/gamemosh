// The audio API's effects as Web Audio nodes (classes/Audio*.yaml; mashup-research/ROBLOX_AUDIO_API_2026-12-12.md).
// Each is { input, output, inputs: { pin: node }, update(props), stop(), tick?() }; runtime/audiograph.js wires them.
// Bypass passes the stream around the effect (a switch of two gains). Levels in dB as the docs give them.
// - AudioFader: Volume (0 to 10).
// - AudioEqualizer: LowGain below MidRange.Min, MidGain between, HighGain above MidRange.Max: Mid over everything, a
//   low shelf and a high shelf at the two crossovers for the difference (OURS: shelves, not Roblox's crossovers).
// - AudioFilter: RBJ biquads (the browser's): Peak, LowShelf, HighShelf, Bandpass, Notch; Lowpass/Highpass 12 dB one
//   stage, 24 dB two, 48 dB four (Q on the first, OURS); Lowpass6dB a first-order stage (an IIR filter). Its response is
//   datamodel.js filterGainAt's.
// - AudioEcho: a delay of DelayTime fed back by Feedback, DryLevel and WetLevel; a new DelayTime glides there over
//   RampTime.
// - AudioReverb: soundfx's made impulse (DecayTime, Density, Diffusion) after EarlyDelayTime + LateDelayTime, its wet part
//   low-passed at HighCutFrequency and shelved by LowShelfGain below LowShelfFrequency (OURS: DecayRatio and
//   ReferenceFrequency aren't followed).
// - AudioCompressor: the browser's compressor at Threshold, Ratio (at most 20 here: the browser's limit), Attack,
//   Release, then MakeupGain. OURS: the Sidechain pin is accepted but doesn't key it.
// - AudioDistortion: soundfx's soft clipping by Level.
// - AudioChorus: three copies delayed 0 to Depth x 100 ms, swung at Rate Hz a third of a cycle apart; AudioFlanger: one
//   copy swung between 0 and Depth x 10 ms. Mix: the share of the copies (the plain stream 1 - Mix).
// - AudioPitchShifter: soundfx's delay-line shifter at Pitch (WindowSize not followed).
// - AudioTremolo: the volume dips by Depth x a wave Frequency times a second; the wave is a triangle morphing to a sine
//   by Shape, its peak moved by Skew, flattened toward a square by Square, and present for Duty of each cycle (OURS:
//   how Roblox shapes it isn't published; this follows the property docs' words).
// - AudioLimiter: the browser's compressor as a limiter at MaxLevel (ratio 20, attack 1 ms), Release.
// - AudioGate: closed (muted) until the level rises above Threshold.Max, then open until it falls below Threshold.Min,
//   fading over Attack and Release (OURS: the level measured once a frame).
import { impulse, distortion, pitchShift } from './soundfx.js';

const db = v => Math.pow(10, v / 20);
const clamp = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(+v) ? +v : a));
const en = v => v && v.name || v;

// The switch around an effect: input -> (effect | straight through) -> output.
function bypassable(ctx, fx) {
  const input = ctx.createGain(), output = ctx.createGain(), on = ctx.createGain(), off = ctx.createGain();
  input.connect(on).connect(fx.input); fx.output.connect(output); input.connect(off).connect(output);
  return {
    input, output, inputs: { Input: input, ...(fx.extra || {}) },
    update(P) { const by = !!P.Bypass; on.gain.value = by ? 0 : 1; off.gain.value = by ? 1 : 0; fx.update(P); },
    tick: fx.tick, stop() { if (fx.stop) fx.stop(); for (const n of [input, output, on, off]) n.disconnect(); },
  };
}

const KINDS = {
  AudioFader(ctx) { const g = ctx.createGain(); return { input: g, output: g, update: P => { g.gain.value = clamp(P.Volume, 0, 10); } }; },
  AudioEqualizer(ctx) {
    const mid = ctx.createGain(), low = ctx.createBiquadFilter(), high = ctx.createBiquadFilter();
    low.type = 'lowshelf'; high.type = 'highshelf'; mid.connect(low).connect(high);
    return { input: mid, output: high, update: P => {
      const R = P.MidRange, lo = clamp(R ? R.min : 400, 200, 20000), hi = clamp(R ? R.max : 4000, lo, 20000), M = clamp(P.MidGain, -80, 10);
      mid.gain.value = db(M); low.frequency.value = lo; high.frequency.value = hi; low.gain.value = clamp(P.LowGain, -80, 10) - M; high.gain.value = clamp(P.HighGain, -80, 10) - M;
    } };
  },
  AudioFilter(ctx) {
    const input = ctx.createGain(), output = ctx.createGain();
    let chain = [], key = '';
    const update = P => {
      const t = en(P.FilterType) || 'Peak', f = clamp(P.Frequency, 20, Math.min(22000, ctx.sampleRate / 2 - 1)), q = clamp(P.Q, 0.1, 10), g = clamp(P.Gain, -30, 30);
      const stages = /48dB/.test(t) ? 4 : /24dB/.test(t) ? 2 : 1, k = `${t}|${t === 'Lowpass6dB' ? f : ''}`;
      if (k !== key) { // (rebuilt when the type changes; a first-order stage's coefficients are fixed, so also its frequency)
        key = k;
        input.disconnect(); for (const n of chain) n.disconnect();
        if (t === 'Lowpass6dB') { const K = Math.tan(Math.PI * f / ctx.sampleRate); chain = [ctx.createIIRFilter([K / (1 + K), K / (1 + K)], [1, (K - 1) / (1 + K)])]; }
        else chain = Array.from({ length: stages }, () => ctx.createBiquadFilter());
        let at = input; for (const n of chain) { at.connect(n); at = n; } at.connect(output);
      }
      if (t === 'Lowpass6dB') return;
      const type = { Peak: 'peaking', LowShelf: 'lowshelf', HighShelf: 'highshelf', Bandpass: 'bandpass', Notch: 'notch' }[t] || (/^Lowpass/.test(t) ? 'lowpass' : 'highpass');
      chain.forEach((n, i) => { n.type = type; n.frequency.value = f; n.Q.value = /pass\d/.test(t) && i > 0 ? 0.7071 : q; n.gain.value = g; });
    };
    return { input, output, update, stop() { for (const n of chain) n.disconnect(); } };
  },
  AudioEcho(ctx) {
    const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), delay = ctx.createDelay(5), fb = ctx.createGain();
    input.connect(dry).connect(output); input.connect(delay); delay.connect(wet).connect(output); delay.connect(fb).connect(delay);
    let first = true;
    const update = P => {
      dry.gain.value = db(clamp(P.DryLevel, -80, 10)); wet.gain.value = db(clamp(P.WetLevel, -80, 10)); fb.gain.value = clamp(P.Feedback, 0, 1);
      const d = clamp(P.DelayTime, 0.001, 5), ramp = clamp(P.RampTime, 0, 10), now = ctx.currentTime;
      if (first || ramp <= 0) delay.delayTime.value = d;
      else { delay.delayTime.cancelScheduledValues(now); delay.delayTime.setValueAtTime(delay.delayTime.value, now); delay.delayTime.linearRampToValueAtTime(d, now + ramp); }
      first = false;
    };
    return { input, output, update };
  },
  AudioReverb(ctx) {
    const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain(), pre = ctx.createDelay(1), conv = ctx.createConvolver(), cut = ctx.createBiquadFilter(), shelf = ctx.createBiquadFilter();
    cut.type = 'lowpass'; shelf.type = 'lowshelf';
    input.connect(dry).connect(output); input.connect(pre).connect(conv).connect(cut).connect(shelf).connect(wet).connect(output);
    let key = '';
    const update = P => {
      dry.gain.value = db(clamp(P.DryLevel, -80, 20)); wet.gain.value = db(clamp(P.WetLevel, -80, 20));
      pre.delayTime.value = clamp(P.EarlyDelayTime, 0, 0.3) + clamp(P.LateDelayTime, 0, 0.1);
      cut.frequency.value = clamp(P.HighCutFrequency, 20, Math.min(20000, ctx.sampleRate / 2 - 1));
      shelf.frequency.value = clamp(P.LowShelfFrequency, 20, 20000); shelf.gain.value = clamp(P.LowShelfGain, -36, 12);
      const T = clamp(P.DecayTime, 0.1, 20), dens = clamp(P.Density, 0.1, 1), diff = clamp(P.Diffusion, 0.1, 1), k = `${T},${dens},${diff}`;
      if (k !== key) { key = k; conv.buffer = impulse(ctx, T, dens, diff); }
    };
    return { input, output, update };
  },
  AudioCompressor(ctx) {
    const comp = ctx.createDynamicsCompressor(), makeup = ctx.createGain(), side = ctx.createGain();
    comp.connect(makeup); comp.knee.value = 0;
    return { input: comp, output: makeup, extra: { Sidechain: side }, update: P => {
      comp.threshold.value = clamp(P.Threshold, -60, 0); comp.ratio.value = clamp(P.Ratio, 1, 20);
      comp.attack.value = clamp(P.Attack, 0.0001, 0.5); comp.release.value = clamp(P.Release, 0.01, 1); makeup.gain.value = db(clamp(P.MakeupGain, -30, 30));
    } };
  },
  AudioDistortion: ctx => distortion(ctx),
  AudioChorus: ctx => swung(ctx, 3, 0.1),
  AudioFlanger: ctx => swung(ctx, 1, 0.01),
  AudioPitchShifter(ctx) { const n = pitchShift(ctx), up = n.update; n.update = P => up({ Octave: clamp(P.Pitch, 0.5, 2) }); return n; },
  AudioTremolo: tremolo,
  AudioLimiter(ctx) {
    const comp = ctx.createDynamicsCompressor();
    comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = 0.001;
    return { input: comp, output: comp, update: P => { comp.threshold.value = clamp(P.MaxLevel, -12, 0); comp.release.value = clamp(P.Release, 0.001, 1); } };
  },
  AudioGate(ctx) {
    const input = ctx.createGain(), gate = ctx.createGain(), an = ctx.createAnalyser(), buf = new Float32Array(1024);
    an.fftSize = 1024; input.connect(gate); input.connect(an); gate.gain.value = 0;
    let open = false, P = {};
    return { input, output: gate, update: p => { P = p; }, tick() {
      an.getFloatTimeDomainData(buf);
      let s = 0; for (const v of buf) s += v * v;
      const level = 10 * Math.log10(s / buf.length + 1e-12), T = P.Threshold || { min: -36, max: -24 };
      const next = open ? level >= T.min : level > T.max;
      if (next !== open) { open = next; const now = ctx.currentTime; gate.gain.cancelScheduledValues(now); gate.gain.setValueAtTime(gate.gain.value, now); gate.gain.linearRampToValueAtTime(open ? 1 : 0, now + (open ? clamp(P.Attack, 0.001, 5) : clamp(P.Release, 0.001, 5))); }
    } };
  },
};

// Chorus and flanger: copies of the stream through delays swung by oscillators (`copies` of them, phases spread), each
// between 0 and Depth x maxDelay.
function swung(ctx, copies, maxDelay) {
  const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
  input.connect(dry).connect(output); wet.connect(output);
  const lines = Array.from({ length: copies }, (_, i) => {
    const delay = ctx.createDelay(maxDelay * 1.1), lfo = ctx.createOscillator(), amp = ctx.createGain();
    lfo.connect(amp).connect(delay.delayTime); input.connect(delay).connect(wet);
    lfo.start(ctx.currentTime + i / copies / 5); // (a third of a 5 Hz cycle apart)
    return { delay, lfo, amp };
  });
  const update = P => {
    const d = clamp(P.Depth, 0, 1) * maxDelay, mix = clamp(P.Mix, 0, 1);
    dry.gain.value = 1 - mix; wet.gain.value = mix / copies;
    for (const l of lines) { l.delay.delayTime.value = d / 2; l.amp.gain.value = d / 2; l.lfo.frequency.value = clamp(P.Rate, 0, 20); }
  };
  return { input, output, update, stop() { for (const l of lines) { try { l.lfo.stop(); } catch { /* stopped */ } l.lfo.disconnect(); l.delay.disconnect(); } } };
}

// The tremolo's wave over one cycle (phase 0..1 -> 0..1), from its properties' words.
export function tremoloWave(P, x) {
  const duty = clamp(P.Duty, 0, 1), shape = clamp(P.Shape, 0, 1), skew = clamp(P.Skew, -1, 1), sq = clamp(P.Square, 0, 1);
  if (duty <= 0 || x >= duty) return 0;
  let u = x / duty; // (through the active part of the cycle)
  const peak = 0.5 + 0.49 * skew; u = u < peak ? 0.5 * u / peak : 0.5 + 0.5 * (u - peak) / (1 - peak);
  const tri = 1 - Math.abs(2 * u - 1), sine = 0.5 - 0.5 * Math.cos(2 * Math.PI * u);
  let w = tri + (sine - tri) * shape;
  if (sq > 0) w = Math.min(1, w * (1 + 9 * sq)); // (flattened toward a square: the top clipped and the sides steepened)
  return w;
}
function tremolo(ctx) {
  const g = ctx.createGain(), osc = ctx.createOscillator(), scale = ctx.createGain();
  osc.connect(scale).connect(g.gain); osc.start();
  let key = '';
  const update = P => {
    const depth = clamp(P.Depth, 0, 1), k = [P.Duty, P.Shape, P.Skew, P.Square].join();
    let mean = 0;
    const N = 256, w = Array.from({ length: N }, (_, i) => tremoloWave(P, i / N)); for (const v of w) mean += v / N;
    if (k !== key) { // its Fourier series (32 harmonics) as the oscillator's periodic wave; the mean set directly
      key = k;
      const H = 32, re = new Float32Array(H + 1), im = new Float32Array(H + 1);
      for (let h = 1; h <= H; h++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const t = 2 * Math.PI * h * i / N; a += w[i] * Math.cos(t); b += w[i] * Math.sin(t); } re[h] = 2 * a / N; im[h] = 2 * b / N; }
      osc.setPeriodicWave(ctx.createPeriodicWave(re, im, { disableNormalization: true }));
    }
    osc.frequency.value = clamp(P.Frequency, 0.1, 20);
    g.gain.value = 1 - depth * mean; scale.gain.value = -depth;
  };
  return { input: g, output: g, update, stop() { try { osc.stop(); } catch { /* stopped */ } osc.disconnect(); } };
}

export const isAudioEffect = cls => cls in KINDS;
/** An effect's nodes, behind its Bypass switch. */
export function makeAudioEffect(ctx, cls) { return bypassable(ctx, KINDS[cls](ctx)); }
