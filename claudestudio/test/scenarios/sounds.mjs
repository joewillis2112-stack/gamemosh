// Sounds heard (runtime/soundplayer.js): a place's own file loads (Loaded, IsLoaded, TimeLength the decoded length),
// plays through Web Audio (a source started; the audio log), and ends (Ended) on the DataModel's clock; under a part 20
// studs from the camera with RollOffMinDistance 10 its gain is Volume x 0.5 (Inverse), and a SoundGroup's Volume
// multiplies it; a Roblox asset id is never fetched (never loads, never plays); PlayOnRemove plays a copy once; its
// SoundEffects and its SoundGroup's play in Priority order; PitchShift changes a tone's pitch by Octave;
// SoundService.AmbientReverb's FMOD presets ring as long as their decay.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = src => t.eval(s => window.studio.vm.run('snd', s), src);
  const logs = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `) || l.endsWith(`[luau] ${tag}`)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`_G.ev = {}
    local c = workspace.CurrentCamera; c.CameraType = Enum.CameraType.Scriptable; c.CFrame = CFrame.lookAt(Vector3.new(0, 10, 40), Vector3.new(0, 10, 0))
    local function snd(name, id, parent) local s = Instance.new("Sound"); s.Name = name; s.SoundId = id; s.Parent = parent or workspace
      for _, e in ipairs({"Loaded", "Played", "Ended"}) do s[e]:Connect(function() table.insert(_G.ev, name .. "." .. e) end) end return s end
    local hop = snd("Hop", "../assets/sounds/jump.mp3")
    local box = Instance.new("Part"); box.Name = "Box"; box.Anchored = true; box.Position = Vector3.new(0, 10, 20); box.Parent = workspace -- (20 studs in front of the camera)
    local wind = snd("Wind", "../assets/sounds/fall_wind.mp3", box); wind.Looped = true; wind.Volume = 1
    local grp = Instance.new("SoundGroup"); grp.Volume = 0.5; grp.Parent = game:GetService("SoundService")
    local quiet = snd("Quiet", "../assets/sounds/fall_wind.mp3"); quiet.SoundGroup = grp; quiet.Volume = 1; quiet.Looped = true
    local remote = snd("Remote", "rbxassetid://1234567")
    hop:Play(); wind:Play(); quiet:Play(); remote:Play()`);
  await t.page.waitForTimeout(1500); await t.sim(2); // (decoding is async: the page must get back to its event loop, which t.sim's frames don't)
  await t.sim(40); // (the hop, 0.37 s, ends on the clock)
  await run(`print("st", workspace.Hop.IsLoaded, string.format("%.2f", workspace.Hop.TimeLength), workspace.Remote.IsLoaded, workspace.Remote.IsPlaying, table.concat(_G.ev, ","))`);
  await t.sim(2);
  const st = logs('st').split(' ');
  const dur = await t.eval(() => { const d = [...window.studio.soundPlayer.decoded.keys()].find(k => k.endsWith('jump.mp3')); return d; });
  const len = await t.eval(async () => { const p = [...window.studio.soundPlayer.decoded.entries()].find(([k]) => k.endsWith('jump.mp3')); const b = p && await p[1]; return b ? b.duration.toFixed(2) : null; });
  check(st[0] === 'true' && st[1] === len, `a place's own file loads: IsLoaded, TimeLength ${st[1]} = the decoded length ${len} (${dur})`);
  check(/Hop\.Loaded/.test(st[4] || '') && /Hop\.Played/.test(st[4] || '') && /Hop\.Ended/.test(st[4] || ''), `Loaded, Played, then Ended on its clock (${st[4]})`);
  check(st[2] === 'false' && st[3] === 'true' && !(await t.eval(() => [...window.studio.soundPlayer.decoded.keys()].some(k => /rbxasset/.test(k)))), 'a Roblox asset id: never fetched, never loads (Playing stays true)');
  const mix = await t.eval(() => { const out = {}; for (const [s, e] of window.studio.soundPlayer.live) out[s.props.Name] = [+e.g.toFixed(3), +e.p.toFixed(3)]; return out; });
  const log = await t.eval(() => window.studio.audio.log.filter(x => /^sound:|^oneshot:/.test(x)));
  check(mix.Wind && mix.Wind[0] === 0.5 && Math.abs(mix.Wind[1]) < 0.01, `the looped wind under a part 20 studs away, RollOffMinDistance 10, Volume 1: gain 0.5, centred (${JSON.stringify(mix.Wind)})`);
  check(mix.Quiet && mix.Quiet[0] === 0.5, `a SoundGroup at 0.5 halves a sound at Volume 1 with no part (${JSON.stringify(mix.Quiet)})`);
  check(log.includes('sound:../assets/sounds/jump.mp3') && log.includes('sound:../assets/sounds/fall_wind.mp3') && !log.some(x => /rbxasset/.test(x)), `sources started for the loaded sounds only (${log.join(', ')})`);
  await run(`workspace.Box.Position = Vector3.new(30, 10, 40)`); await t.sim(3); // (now off to the camera's right)
  const pan = await t.eval(() => { for (const [s, e] of window.studio.soundPlayer.live) if (s.props.Name === 'Wind') return +e.p.toFixed(2); return null; });
  check(pan > 0.9, `moved to the camera's right, it pans right (${pan})`);
  await run(`local s = Instance.new("Sound"); s.SoundId = "../assets/sounds/checkpoint.mp3"; s.PlayOnRemove = true; s.Parent = workspace; task.wait(0.5); s:Destroy()`);
  await t.sim(40); await t.page.waitForTimeout(800); await t.sim(2);
  const after = await t.eval(() => window.studio.audio.log.filter(x => /^oneshot:/.test(x)));
  check(after.includes('oneshot:../assets/sounds/checkpoint.mp3'), `PlayOnRemove: destroyed, a copy plays (${after.join(', ')})`);
  // SoundEffects (runtime/soundfx.js): the Sound's own by Priority (higher first; 0 after, in child order), then its
  // SoundGroup's; a setting reaches the live node; disabling one restarts the sound without it.
  await run(`local q = workspace.Quiet
    local rv = Instance.new("ReverbSoundEffect"); rv.Parent = q
    local eq = Instance.new("EqualizerSoundEffect"); eq.Priority = 5; eq.Parent = q
    local ech = Instance.new("EchoSoundEffect"); ech.Parent = q.SoundGroup
    local ps = Instance.new("PitchShiftSoundEffect"); ps.Enabled = false; ps.Parent = q`); await t.sim(3);
  const chain = () => t.eval(() => { for (const [s, e] of window.studio.soundPlayer.live) if (s.props.Name === 'Quiet') return e.chain ? e.chain.kinds.join(',') : ''; return null; });
  const c1 = await chain();
  check(c1 === 'EqualizerSoundEffect,ReverbSoundEffect,EchoSoundEffect', `effects in order: Priority 5, then 0, then the SoundGroup's; a disabled one left out (${c1})`);
  await run(`workspace.Quiet.EqualizerSoundEffect.HighGain = -30`); await t.sim(2);
  const high = await t.eval(() => { for (const [s, e] of window.studio.soundPlayer.live) if (s.props.Name === 'Quiet') { for (const [fx, n] of e.chain.nodes) if (fx.ClassName === 'EqualizerSoundEffect') return [+n.output.gain.value.toFixed(2), +n.input.gain.value.toFixed(3)]; } return null; });
  check(high && high[0] === -20 && high[1] === 0.316, `a setting reaches the live equalizer: the high shelf HighGain - MidGain dB, Mid as a gain (${JSON.stringify(high)})`);
  await run(`workspace.Quiet.ReverbSoundEffect.Enabled = false`); await t.sim(3);
  const c2 = await chain();
  check(c2 === 'EqualizerSoundEffect,EchoSoundEffect', `disabled, an effect drops out of the restarted chain (${c2})`);
  // PitchShift: a 440 Hz tone rendered offline through the effect (runtime/soundfx.js) at Octave 2, 0.5 and 1: its
  // pitch by zero crossings over the second half second (after the first sweeps).
  const pitch = await t.eval(async () => {
    const { buildChain } = await import('./runtime/soundfx.js'), out = {};
    for (const k of [2, 0.5, 1]) {
      const ctx = new OfflineAudioContext(1, 48000, 48000), osc = ctx.createOscillator(); osc.frequency.value = 440;
      const ch = buildChain(ctx, [{ ClassName: 'PitchShiftSoundEffect', props: { Octave: k, Enabled: true } }]);
      osc.connect(ch.input); ch.output.connect(ctx.destination); osc.start();
      const d = (await ctx.startRendering()).getChannelData(0);
      let z = 0; for (let i = 24001; i < 48000; i++) if (d[i - 1] < 0 && d[i] >= 0) z++;
      out[k] = z * 2; // (crossings up per half second, per second)
    }
    return out;
  });
  check(Math.abs(pitch[2] - 880) < 30 && Math.abs(pitch[0.5] - 220) < 15 && Math.abs(pitch[1] - 440) < 4, `PitchShift Octave 2, 0.5, 1: the tone at 880, 220, 440 Hz (${JSON.stringify(pitch)})`);
  // SoundService.AmbientReverb: FMOD's presets over every Sound. A click rendered offline through each: its tail between
  // 0.3 and 0.6 s (Room's 0.4 s decay is gone by then; Cave's 2.9 s and Hangar's 10 s aren't, Hangar's the longer).
  const tails = await t.eval(async () => {
    const { ambientReverb } = await import('./runtime/soundfx.js'), out = {};
    for (const name of ['Room', 'Cave', 'Hangar']) {
      const ctx = new OfflineAudioContext(2, 48000, 48000), b = ctx.createBuffer(1, 48, 48000); b.getChannelData(0).fill(1);
      const src = ctx.createBufferSource(); src.buffer = b; const r = ambientReverb(ctx, name);
      src.connect(r.input); r.output.connect(ctx.destination); src.start();
      const d = (await ctx.startRendering()).getChannelData(0); let e = 0; for (let i = 14400; i < 28800; i++) e += d[i] * d[i];
      out[name] = Math.sqrt(e / 14400);
    }
    return out;
  });
  await run(`game:GetService("SoundService").AmbientReverb = Enum.ReverbType.Cave`); await t.sim(3);
  const amb = await t.eval(() => window.studio.audio.log.filter(x => x.startsWith('ambient:')));
  check(tails.Cave > 5 * tails.Room && tails.Hangar > tails.Cave && amb.pop() === 'ambient:Cave', `AmbientReverb: a tail as long as the preset's decay (rms 0.3-0.6 s: ${JSON.stringify(tails)}); set, every Sound goes through it (${amb})`);
  await run(`game:GetService("SoundService").AmbientReverb = Enum.ReverbType.NoReverb`); await t.sim(2);
  await run(`workspace.Box.Wind:Stop()`); await t.sim(3);
  check(!(await t.eval(() => [...window.studio.soundPlayer.live.keys()].some(s => s.props.Name === 'Wind'))), 'Stop takes it off the mixer');
  if (fail.length) throw new Error(fail.length + ' failed');
}
