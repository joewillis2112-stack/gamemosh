// VideoFrame (runtime/videoframes.js; classes/VideoFrame.yaml) playing ../assets/video/testcard.webm (made for these tests:
// one second red, one second blue, 160 x 96):
// - loading: IsLoaded, TimeLength 2, Resolution 160 x 96, Loaded once;
// - Play: Played; TimePosition moves; the picture is red early on; a script setting TimePosition seeks (blue at 1.5);
//   Pause: Paused, and the time stays; Volume above 1 plays at full volume;
// - the end: Ended, Playing false, no Paused; Looped: DidLoop and it keeps playing;
// - Video "": not loaded any more.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('vf', s), src); await t.sim(2); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `) || l.endsWith(`[luau] ${tag}`)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), ''));
  const wait = async (ms, until = null) => { for (let i = 0; i < ms / 50; i++) { await t.sim(1); await t.page.waitForTimeout(50); if (until && await until()) return true; } return false; };
  const props = () => t.eval(() => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), v = pg.children.find(c => c.props.Name === 'VG').children[0], P = v.props; return { loaded: P.IsLoaded, len: +P.TimeLength.toFixed(2), res: [P.Resolution.x, P.Resolution.y], playing: P.Playing, time: P.TimePosition }; });
  // The picture's colour now (the <video> drawn to a canvas).
  const colour = () => t.eval(() => { const v = window.studio.videoFrames.live.values().next().value.el, c = document.createElement('canvas'); c.width = 16; c.height = 16; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 16, 16); const d = g.getImageData(8, 8, 1, 1).data; return d[0] > 150 && d[2] < 100 ? 'red' : d[2] > 150 && d[0] < 100 ? 'blue' : `${d[0]},${d[1]},${d[2]}`; });
  await t.sim(30);
  await run(`local g = Instance.new("ScreenGui") g.Name = "VG" g.ResetOnSpawn = false
    local v = Instance.new("VideoFrame") v.Size = UDim2.fromOffset(320, 192) v.Position = UDim2.fromOffset(40, 120) v.Video = "../assets/video/testcard.webm" v.Parent = g
    for _, e in { "Loaded", "Played", "Paused", "Ended", "DidLoop" } do v[e]:Connect(function(id) print("ev", e, id) end) end
    g.Parent = game.Players.LocalPlayer.PlayerGui
    _G.vf = v`);
  await wait(4000, async () => (await props()).loaded && said('ev').length > 0);
  const p0 = await props();
  check(p0.loaded && p0.len === 2 && p0.res.join() === '160,96' && said('ev').join() === 'Loaded ../assets/video/testcard.webm', `loaded: IsLoaded, TimeLength 2, Resolution 160 x 96, Loaded once (${JSON.stringify(p0)}; ${said('ev')})`);
  await run(`_G.vf:Play()`);
  await wait(400);
  const p1 = await props(), c1 = await colour();
  check(said('ev').includes('Played ../assets/video/testcard.webm') && p1.playing && p1.time > 0.1 && p1.time < 1 && c1 === 'red', `Play: Played; TimePosition moves (${p1.time.toFixed(2)}); the picture is red (${c1})`);
  await run(`_G.vf.TimePosition = 1.5`);
  await wait(200);
  const p2 = await props(), c2 = await colour();
  check(p2.time >= 1.5 && p2.time < 1.9 && c2 === 'blue', `setting TimePosition seeks: ${p2.time.toFixed(2)}, blue (${c2})`);
  await run(`_G.vf:Pause() _G.vf.Volume = 5`);
  await wait(300);
  const p3 = await props(), st = await t.eval(() => window.studio.videoFrames.state()[0]);
  await wait(300);
  const p3b = await props();
  check(said('ev').includes('Paused ../assets/video/testcard.webm') && !p3.playing && st.paused && p3b.time === p3.time && st.volume === 1, `Pause: Paused, the time stays (${p3.time.toFixed(2)}); Volume 5 plays at full volume (${st.volume})`);
  if (t.shot) await t.golden('videoframe'); // (paused on the blue second)
  await run(`_G.vf:Play()`);
  await wait(2000, async () => said('ev').some(e => e.startsWith('Ended')));
  const p4 = await props(), evs = said('ev');
  check(evs.filter(e => e.startsWith('Ended')).length === 1 && !p4.playing && evs.filter(e => e.startsWith('Paused')).length === 1, `the end: Ended, Playing false, no second Paused (${evs.join(' | ')})`);
  await run(`_G.vf.Looped = true _G.vf.TimePosition = 1.7 _G.vf.Playing = true`);
  await wait(1500, async () => said('ev').some(e => e.startsWith('DidLoop')));
  const p5 = await props();
  check(said('ev').some(e => e.startsWith('DidLoop')) && p5.playing, `Looped: DidLoop, still playing (${p5.time.toFixed(2)})`);
  await run(`_G.vf.Video = ""`);
  await wait(200);
  const p6 = await props();
  check(!p6.loaded && p6.len === 0, `Video "": not loaded (${JSON.stringify(p6)})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
