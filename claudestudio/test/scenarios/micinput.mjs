// AudioDeviceInput and the microphone (runtime/mic.js, runtime/audiograph.js; classes/AudioDeviceInput.yaml). The test
// browser has Chromium's fake microphone (tools/play.mjs: --use-fake-device-for-media-stream, a beeping tone, and
// --use-fake-ui-for-media-stream, so the permission is given):
// - no mic button until an AudioDeviceInput's Player is the local player; then it shows, the input not yet Active;
// - pressing it turns the microphone on: the input is Active and IsReady (scripts can't set either), and an
//   AudioAnalyzer wired to it hears the tone;
// - pressing again mutes (Muted true, nothing heard); again unmutes;
// - an input whose Player isn't the local player isn't Active.
// Golden: the button, muted (our look: paper card, struck-through ink mark).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('mic', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const shown = () => t.eval(() => { const b = document.querySelector('button[aria-label=Microphone]'); return b && b.style.display !== 'none' ? b.dataset.mic : 'hidden'; });
  // The loudest the analyzer reads over a while (the fake device beeps): one frame each 30 ms or more, a fixed number of
  // them (a count by the clock varied with the machine's load, and so did the character's pose in the golden after it).
  const loudest = ms => t.eval(async ms => {
    const S = window.studio, a = S.dm.workspace.children.find(c => c.props.Name === 'Meter');
    let peak = 0;
    for (let i = 0; i < Math.round(ms / 30); i++) { S.frames ? S.frames(1) : null; await new Promise(r => setTimeout(r, 30)); peak = Math.max(peak, a.props.PeakLevel || 0); }
    return peak;
  }, ms);
  await t.sim(5);
  const running = await t.eval(async () => { const c = window.studio.audio.ctx; if (c.state !== 'running') await Promise.race([c.resume(), new Promise(r => setTimeout(r, 500))]); return c.state; });
  check((await shown()) === 'hidden', 'no mic button with no AudioDeviceInput of the local player');
  await lua(`
    local d = Instance.new("AudioDeviceInput") d.Name = "Mic" d.Player = game.Players.LocalPlayer d.Parent = workspace
    local a = Instance.new("AudioAnalyzer") a.Name = "Meter" a.Parent = workspace
    local w = Instance.new("Wire") w.SourceInstance = d w.TargetInstance = a w.Parent = workspace
    local other = Instance.new("AudioDeviceInput") other.Name = "Other" other.Parent = workspace
    _G.d, _G.other = d, other
  `);
  await t.sim(2);
  await lua(`print("before", _G.d.Active, _G.d.IsReady, pcall(function() _G.d.Active = true end))`);
  check((await shown()) === 'off' && line('before').startsWith('before false false false'), `an AudioDeviceInput of the local player: the button shows, not yet Active; scripts can't set Active (${await shown()}; ${line('before')})`);
  await t.page.click('button[aria-label=Microphone]');
  await t.page.waitForFunction(() => { const b = document.querySelector('button[aria-label=Microphone]'); return b && (b.dataset.mic === 'live' || b.dataset.mic === 'refused'); }, null, { timeout: 10000 });
  await t.sim(2);
  await lua(`print("on", _G.d.Active, _G.d.IsReady, _G.other.Active)`);
  check((await shown()) === 'live' && line('on') === 'on true true false', `pressed: the microphone is on; the local player's input Active and IsReady, the other not (${await shown()}; ${line('on')})`);
  if (running === 'running') {
    const heard = await loudest(2500);
    check(heard > 0.01, `an AudioAnalyzer wired to it hears the microphone (peak ${heard.toFixed(3)})`);
  } else console.log(`skip the live level: the page's audio is ${running}`);
  await t.page.click('button[aria-label=Microphone]');
  await t.sim(2);
  await lua(`print("muted", _G.d.Muted, _G.d.Active)`);
  // (The analyzer reads its last WindowSize samples, about 21 ms: what it heard just before the mute takes a moment to
  // leave the window. Measured right away, a run caught that tail at 0.0035; so listen after it has passed.)
  if (running === 'running') { await t.page.waitForTimeout(250); await t.sim(2); }
  const quiet = running === 'running' ? await loudest(1200) : 0;
  check((await shown()) === 'muted' && line('muted') === 'muted true true' && quiet < 0.001, `pressed again: muted (Muted true, still Active), nothing heard (${await shown()}; ${line('muted')}; peak ${quiet.toFixed(4)})`);
  // (The idle sway's phase depends on when the character's animations loaded: restarted, it's the same every run.)
  if (t.shot) { await t.eval(() => window.studio.restartAnimations && window.studio.restartAnimations()); await t.frames(2); await t.golden('micinput'); }
  await t.page.click('button[aria-label=Microphone]');
  await t.sim(2);
  await lua(`print("unmuted", _G.d.Muted) _G.d.Player = nil`);
  await t.sim(2);
  await lua(`print("gone", _G.d.Active, _G.d.IsReady)`);
  check(line('unmuted') === 'unmuted false' && line('gone') === 'gone false false', `again: unmuted; its Player cleared: not Active (${line('unmuted')}; ${line('gone')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l) && !/Active/.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
