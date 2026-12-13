// The audio API heard (runtime/audiograph.js, runtime/audiofx.js; mashup-research/ROBLOX_AUDIO_API_2026-12-12.md):
// - an AudioPlayer's own file loads (IsReady, TimeLength the decoded length), plays through Web Audio (a source started:
//   the audio log) and ends on the DataModel's clock (Ended); a Roblox asset id never loads;
// - its wires become connections (player -> fader -> device output);
// - SoundService.DefaultListenerLocation: Default makes no listener (no voice chat here); Camera makes an AudioListener
//   under the camera wired to an AudioDeviceOutput under SoundService; an emitter 20 studs to the camera's right is heard
//   at its audibility, panned right;
// - an AudioAnalyzer reads the stream's level (when the page's audio is running), none after a Fader at Volume 0;
// - the effects, rendered offline from a tone: AudioFilter's low-pass as GetGainAt says, AudioEqualizer's high band,
//   AudioEcho's repeat at DelayTime, AudioTremolo's dips, AudioPitchShifter's octave, Bypass passing the tone unchanged.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('aud', s), src);
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`_G.ev = {}
    local c = workspace.CurrentCamera; c.CameraType = Enum.CameraType.Scriptable; c.CFrame = CFrame.lookAt(Vector3.new(0, 10, 40), Vector3.new(0, 10, 0))
    local function new(cls, name, parent) local i = Instance.new(cls); i.Name = name; i.Parent = parent or workspace; return i end
    local function wire(a, b) local w = Instance.new("Wire"); w.SourceInstance = a; w.TargetInstance = b; w.Parent = a; return w end
    local hop = new("AudioPlayer", "Hop"); hop.Asset = "../assets/sounds/jump.mp3"
    hop.Ended:Connect(function() table.insert(_G.ev, "Hop.Ended") end)
    local remote = new("AudioPlayer", "Remote"); remote.Asset = "rbxassetid://1234567"
    local fader = new("AudioFader", "Fade"); local out = new("AudioDeviceOutput", "Out")
    wire(hop, fader); wire(fader, out)
    hop:Play(); remote:Play()`);
  await t.page.waitForTimeout(1500); await t.sim(2); // (decoding is async)
  const st = await t.eval(() => { const s = window.studio, f = n => s.dm.workspace.children.find(c => c.props.Name === n); return { ready: f('Hop').props.IsReady, len: f('Hop').props.TimeLength, buf: f('Hop').buf && f('Hop').buf.duration, remote: f('Remote').props.IsReady, log: s.audio.log.filter(x => x.startsWith('audioplayer:')), links: s.audioGraph.links.length }; });
  check(st.ready && st.len > 0.1 && Math.abs(st.len - st.buf) < 1e-6 && !st.remote, `a place's own file loads: IsReady, TimeLength ${st.len && st.len.toFixed(3)} s as decoded; a Roblox id never does (${st.remote})`);
  check(st.log.length === 1 && st.log[0] === 'audioplayer:../assets/sounds/jump.mp3', `ready and playing: its source starts (${st.log})`);
  check(st.links === 2, `two connected wires, two connections (${st.links})`);
  await t.sim(40);
  const ended = await t.eval(() => window.studio.vm.run('q', 'print("ev", table.concat(_G.ev, " "))'));
  check(said('ev') === 'Hop.Ended', `it ends on the clock: Ended (${said('ev')})`);

  // The default listener, and an emitter heard from the camera's right.
  await t.sim(3);
  await run(`print("nodl", workspace.CurrentCamera:FindFirstChildOfClass("AudioListener") == nil)
    game:GetService("SoundService").DefaultListenerLocation = Enum.ListenerLocation.Camera
    local box = Instance.new("Part"); box.Name = "Box"; box.Anchored = true; box.Position = Vector3.new(20, 10, 40); box.Parent = workspace
    local e = Instance.new("AudioEmitter"); e.Name = "Emit"; e.Parent = box
    local loop = Instance.new("AudioPlayer"); loop.Name = "Wind"; loop.Asset = "../assets/sounds/fall_wind.mp3"; loop.Looping = true; loop.Parent = box
    local w = Instance.new("Wire"); w.SourceInstance = loop; w.TargetInstance = e; w.Parent = loop
    loop:Play()`);
  await t.page.waitForTimeout(1000); await t.sim(5);
  await run(`local cam = workspace.CurrentCamera; local l = cam:FindFirstChildOfClass("AudioListener"); local o = game:GetService("SoundService"):FindFirstChildOfClass("AudioDeviceOutput")
    local w = l and l:FindFirstChildOfClass("Wire")
    print("dl", l ~= nil, o ~= nil, w ~= nil and w.SourceInstance == l and w.TargetInstance == o and w.Connected, l and string.format("%.4f", workspace.Box.Emit:GetAudibilityFor(l)))`);
  const dl = said('dl').split(' ');
  check(said('nodl') === 'true' && dl[0] === 'true' && dl[1] === 'true' && dl[2] === 'true', `DefaultListenerLocation Default: no listener (${said('nodl')}); Camera: one under the camera, wired to an AudioDeviceOutput in SoundService (${said('dl')})`);
  const pair = await t.eval(() => { const s = window.studio, e = s.dm.workspace.children.find(c => c.props.Name === 'Box').children.find(c => c.props.Name === 'Emit'), n = s.audioGraph.nodes.get(e); const p = n && [...n.pairs.values()][0]; return p ? { gain: p.gain, pan: p.panv } : null; });
  check(pair && Math.abs(pair.gain - +dl[3]) < 1e-3 && pair.pan > 0.99, `heard at its audibility (${pair && pair.gain.toFixed(4)} of ${dl[3]}) and panned right (${pair && pair.pan.toFixed(2)})`);

  // An analyzer's level, if the page's audio runs (a click unlocks it).
  await t.page.mouse.click(5, 5);
  const running = await t.eval(async () => { const c = window.studio.audio.ctx; if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 500))]); return c.state; });
  if (running === 'running') {
    await run(`local wind = workspace.Box.Wind; local an = Instance.new("AudioAnalyzer"); an.Name = "Meter"; an.Parent = workspace
      local w = Instance.new("Wire"); w.SourceInstance = wind; w.TargetInstance = an; w.Parent = an`);
    await t.sim(2); await t.page.waitForTimeout(600); await t.sim(3);
    await run(`print("lvl", workspace.Meter.RmsLevel, workspace.Meter.PeakLevel, #workspace.Meter:GetSpectrum())`);
    const lvl = said('lvl').split(' ').map(Number);
    await run(`local f = Instance.new("AudioFader"); f.Name = "Mute"; f.Volume = 0; f.Parent = workspace
      local w1 = workspace.Meter:FindFirstChildOfClass("Wire"); w1.TargetInstance = f
      local w2 = Instance.new("Wire"); w2.SourceInstance = f; w2.TargetInstance = workspace.Meter; w2.Parent = f`);
    await t.sim(2); await t.page.waitForTimeout(400); await t.sim(3); // (rewired on a frame; the audio thread a few ms later)
    await run(`print("lvl2", workspace.Meter.RmsLevel)`);
    check(lvl[0] > 0.005 && lvl[1] >= lvl[0] && lvl[2] > 100 && +said('lvl2') < 1e-4, `an AudioAnalyzer reads the looping wind (rms ${lvl[0].toFixed(4)}, peak ${lvl[1].toFixed(4)}, ${lvl[2]} spectrum bins); after a Fader at Volume 0, nothing (${said('lvl2')})`);
  } else console.log(`skip the analyzer's live level: the page's audio is ${running}`);

  // AudioChannelMixer and AudioChannelSplitter, offline: a left-only stereo tone split (Left has it, Right none); a tone on
  // the mixer's Right pin (the output's right channel only); a mono tone split to 5.1 (speaker up-mixing: Center only);
  // and their pins from Luau.
  const ch = await t.eval(async () => {
    const { makeChannelMixer, makeChannelSplitter } = await import('./runtime/audiograph.js');
    const rms = (b, c) => { const d = b.getChannelData(c); let s = 0; for (const v of d) s += v * v; return Math.sqrt(s / d.length); };
    let ctx = new OfflineAudioContext(2, 24000, 48000);
    const buf = ctx.createBuffer(2, 24000, 48000), L0 = buf.getChannelData(0);
    for (let i = 0; i < 24000; i++) L0[i] = Math.sin(i * 2 * Math.PI * 440 / 48000) * 0.5;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const sp = makeChannelSplitter(ctx, 'Stereo'); src.connect(sp.inputs.Input);
    const m = ctx.createChannelMerger(2); sp.outputs.Left.connect(m, 0, 0); sp.outputs.Right.connect(m, 0, 1); m.connect(ctx.destination); src.start();
    const r1 = await ctx.startRendering();
    ctx = new OfflineAudioContext(2, 24000, 48000);
    const osc = ctx.createOscillator(), mx = makeChannelMixer(ctx, 'Stereo'); osc.connect(mx.inputs.Right); mx.output.connect(ctx.destination); osc.start();
    const r2 = await ctx.startRendering();
    ctx = new OfflineAudioContext(2, 24000, 48000);
    const osc2 = ctx.createOscillator(), one = ctx.createGain(); one.channelCount = 1; one.channelCountMode = 'explicit'; osc2.connect(one);
    const sp2 = makeChannelSplitter(ctx, 'Surround_5_1'); one.connect(sp2.inputs.Input);
    const m2 = ctx.createChannelMerger(2); sp2.outputs.Center.connect(m2, 0, 0); sp2.outputs.Left.connect(m2, 0, 1); m2.connect(ctx.destination); osc2.start();
    const r3 = await ctx.startRendering();
    return [rms(r1, 0), rms(r1, 1), rms(r2, 0), rms(r2, 1), rms(r3, 0), rms(r3, 1)].map(x => +x.toFixed(4));
  });
  check(ch[0] > 0.3 && ch[1] < 1e-4 && ch[2] < 1e-4 && ch[3] > 0.5 && ch[4] > 0.5 && ch[5] < 1e-4, `channel splitter and mixer: Left carries a left-only tone, Right nothing; the mixer's Right pin fills only the right channel; mono split to 5.1 is Center only (${ch})`);
  await run(`print("pins", #Instance.new("AudioChannelSplitter"):GetOutputPins(), #Instance.new("AudioChannelMixer"):GetInputPins(), Instance.new("AudioChannelMixer").Layout.Name)`); await t.sim(2);
  check(said('pins') === '13 13 Stereo', `the channel pins: Output or Input and the twelve channels; Layout Stereo (${said('pins')})`);

  // The effects, offline: a tone through each.
  const fx = await t.eval(async () => {
    const { makeAudioEffect } = await import('./runtime/audiofx.js'), { filterGainAt } = await import('./datamodel.js');
    const render = async (cls, P, f = 440, secs = 1, click = false) => {
      const ctx = new OfflineAudioContext(1, 48000 * secs, 48000), n = makeAudioEffect(ctx, cls);
      n.update({ Bypass: false, ...P });
      let src;
      if (click) { const b = ctx.createBuffer(1, 48, 48000); b.getChannelData(0).fill(1); src = ctx.createBufferSource(); src.buffer = b; }
      else { src = ctx.createOscillator(); src.frequency.value = f; }
      src.connect(n.input); n.output.connect(ctx.destination); src.start();
      return (await ctx.startRendering()).getChannelData(0);
    };
    const rms = (d, a = 24000, b = d.length) => { let s = 0; for (let i = a; i < b; i++) s += d[i] * d[i]; return Math.sqrt(s / (b - a)); };
    const zc = (d, a, b) => { let z = 0; for (let i = a + 1; i < b; i++) if (d[i - 1] < 0 && d[i] >= 0) z++; return z * 48000 / (b - a); };
    const out = {};
    const lp = { FilterType: 'Lowpass24dB', Frequency: 1000, Q: 0.707, Gain: 0 };
    out.lp = { measured: rms(await render('AudioFilter', lp, 3000)) / rms(await render('AudioFader', { Volume: 1 }, 3000)), predicted: filterGainAt(lp, 3000) };
    const eq = { LowGain: 0, MidGain: 0, HighGain: -20, MidRange: { min: 400, max: 4000 } };
    out.eq = { high: rms(await render('AudioEqualizer', eq, 12000)) / rms(await render('AudioFader', { Volume: 1 }, 12000)), low: rms(await render('AudioEqualizer', eq, 100)) / rms(await render('AudioFader', { Volume: 1 }, 100)) };
    const echo = await render('AudioEcho', { DelayTime: 0.25, Feedback: 0, DryLevel: 0, WetLevel: 0, RampTime: 0 }, 0, 1, true);
    out.echo = { at0: Math.max(...echo.slice(0, 48).map(Math.abs)), at250: Math.max(...echo.slice(12000, 12048).map(Math.abs)), between: Math.max(...echo.slice(2000, 11000).map(Math.abs)) };
    const trem = await render('AudioTremolo', { Depth: 1, Duty: 1, Frequency: 5, Shape: 1, Skew: 0, Square: 0 }, 2000);
    const env = []; for (let i = 0; i < 48000; i += 480) { let m = 0; for (let j = i; j < i + 480; j++) m = Math.max(m, Math.abs(trem[j])); env.push(m); }
    out.trem = { min: Math.min(...env.slice(10)), max: Math.max(...env.slice(10)) };
    const ps = await render('AudioPitchShifter', { Pitch: 2 }, 440);
    out.pitch = zc(ps, 24000, 48000);
    const by = await render('AudioReverb', { Bypass: true, DecayTime: 3, Density: 1, Diffusion: 1, DryLevel: -40, WetLevel: 10, EarlyDelayTime: 0.02, LateDelayTime: 0.04, HighCutFrequency: 20000, LowShelfFrequency: 250, LowShelfGain: 0 }, 440);
    out.bypass = rms(by) / rms(await render('AudioFader', { Volume: 1 }, 440));
    const ch = await render('AudioChorus', { Depth: 0.45, Mix: 0.85, Rate: 5 }, 440), fl = await render('AudioFlanger', { Depth: 0.45, Mix: 0.85, Rate: 5 }, 440);
    out.mod = [rms(ch), rms(fl)];
    return out;
  });
  check(Math.abs(fx.lp.measured - fx.lp.predicted) < 0.02 && fx.lp.measured < 0.15, `AudioFilter Lowpass24dB at 1 kHz: a 3 kHz tone at x${fx.lp.measured.toFixed(3)}, GetGainAt says x${fx.lp.predicted.toFixed(3)}`);
  check(Math.abs(fx.eq.high - 0.1) < 0.02 && Math.abs(fx.eq.low - 1) < 0.05, `AudioEqualizer HighGain -20 dB: a 12 kHz tone at x${fx.eq.high.toFixed(3)}, 100 Hz unchanged (x${fx.eq.low.toFixed(3)})`);
  check(fx.echo.at0 > 0.9 && fx.echo.at250 > 0.9 && fx.echo.between < 0.01, `AudioEcho DelayTime 0.25, Feedback 0: the click, then once again 0.25 s later (${JSON.stringify(fx.echo)})`);
  check(fx.trem.min < 0.08 && fx.trem.max > 0.9, `AudioTremolo Depth 1: the tone dips to nothing and back (${fx.trem.min.toFixed(3)} to ${fx.trem.max.toFixed(3)})`);
  check(Math.abs(fx.pitch - 880) < 30, `AudioPitchShifter Pitch 2: 440 Hz comes out at ${fx.pitch} Hz`);
  check(Math.abs(fx.bypass - 1) < 0.01, `Bypass: a reverb set loud passes the tone unchanged (x${fx.bypass.toFixed(3)})`);
  check(fx.mod.every(v => v > 0.2), `AudioChorus and AudioFlanger pass the tone on, modulated (rms ${fx.mod.map(v => v.toFixed(3))})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
