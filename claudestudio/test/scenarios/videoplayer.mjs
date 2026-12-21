// VideoPlayer wired to VideoDisplays (runtime/videoplayers.js, runtime/audiograph.js; web/datamodel.js) playing
// ../assets/video/testcard.webm (one second red, one second blue, 160 x 96):
// - LoadAsync loads it (Success, TimeLength 2, Resolution 160 x 96);
// - a display wired to it shows the picture: red at 0.5 s, blue once TimePosition is set to 1.5; Fit letterboxes it (clear
//   above, the picture in the middle); VideoColor3 tints it (halved); a display not wired shows nothing;
// - Play moves the page's <video> along; wired to an AudioDeviceOutput its sound is taken into the audio graph (unmuted),
//   a player not wired stays muted; the end: DidEnd.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('vp', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const wait = async (ms, until) => { for (let i = 0; i < ms / 50; i++) { await t.sim(1); await t.page.waitForTimeout(50); if (await until()) return true; } return false; };
  await t.sim(20);
  await run(`local g = Instance.new("ScreenGui") g.Name = "VG" g.Parent = game.Players.LocalPlayer.PlayerGui
    local function disp(name, x, w, h)
      local d = Instance.new("VideoDisplay") d.Name = name d.Size = UDim2.fromOffset(w, h) d.Position = UDim2.fromOffset(x, 140) d.BackgroundTransparency = 1 d.Parent = g return d
    end
    local a, b, c = disp("Stretch", 40, 240, 144), disp("Fit", 320, 200, 200), disp("Loose", 560, 160, 96)
    b.ScaleType = Enum.ScaleType.Fit b.VideoColor3 = Color3.new(0.5, 0.5, 0.5)
    local v = Instance.new("VideoPlayer") v.Name = "Card" v.VideoContent = Content.fromUri("../assets/video/testcard.webm") v.Parent = workspace
    for _, d in { a, b } do local w = Instance.new("Wire") w.SourceInstance = v w.TargetInstance = d w.Parent = v end
    local out = Instance.new("AudioDeviceOutput") out.Parent = workspace
    local w = Instance.new("Wire") w.SourceInstance = v w.TargetInstance = out w.Parent = v
    local quiet = Instance.new("VideoPlayer") quiet.Name = "Quiet" quiet.VideoContent = Content.fromUri("../assets/video/testcard.webm") quiet.Parent = workspace
    v.DidEnd:Connect(function() print("didend", v.IsPlaying, v.TimePosition) end)
    _G.v = v
    task.spawn(function() print("load", tostring(v:LoadAsync()), v.TimeLength, v.Resolution.X, v.Resolution.Y) quiet:Play() end)`);
  await wait(4000, async () => said('load') !== '');
  check(said('load') === 'Enum.AssetFetchStatus.Success 2 160 96', `LoadAsync: Success, TimeLength 2, Resolution 160 x 96 (${said('load')})`);
  // A pixel of a display's canvas: [r, g, b, a] at a fraction of its size.
  const px = (name, fx, fy) => t.eval(([name, fx, fy]) => { for (const [inst, e] of window.studio.gui.els) if (inst.props.Name === name) { const c = e.videoCanvas; if (!c) return null; const d = c.getContext('2d').getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data; return [...d]; } return null; }, [name, fx, fy]);
  const at = async sec => { await run(`_G.v.TimePosition = ${sec}`, 1); await wait(3000, () => t.eval(s => { const v = window.studio.videoPlayers.live.values().next().value; return !!v && Math.abs(v.el.currentTime - s) < 0.05 && !v.el.seeking && v.el.readyState >= 2; }, sec)); await t.sim(1); await t.frames(1); };
  await at(0.5);
  const red = c => c && c[0] > 150 && c[2] < 100 && c[3] === 255, blue = c => c && c[2] > 150 && c[0] < 100 && c[3] === 255;
  const s1 = await px('Stretch', 0.5, 0.5), f1 = await px('Fit', 0.5, 0.5), top = await px('Fit', 0.5, 0.05), loose = await px('Loose', 0.5, 0.5);
  check(red(s1), `a wired display shows the picture: red at 0.5 s (${s1})`);
  check(f1 && f1[0] > 90 && f1[0] < 150 && f1[3] === 255 && top && top[3] === 0, `Fit letterboxes it (clear above) and VideoColor3 0.5 halves it (${f1}; ${top})`);
  check(loose && loose[3] === 0, `a display not wired shows nothing (${loose})`);
  await t.golden('videoplayer');
  await at(1.5);
  const s2 = await px('Stretch', 0.5, 0.5);
  check(blue(s2), `TimePosition 1.5: blue (${s2})`);
  await run(`_G.v.TimePosition = 0 _G.v:Play()`, 1);
  await wait(1500, () => t.eval(() => { const v = window.studio.videoPlayers.live.values().next().value; return !!v && !v.el.paused && v.el.currentTime > 0.2; }));
  const st = await t.eval(() => window.studio.videoPlayers.state());
  const card = st.find(s => s.name === 'Card'), quiet = st.find(s => s.name === 'Quiet');
  check(card && !card.paused && card.time > 0.2, `Play: the page's video plays (${JSON.stringify(card)})`);
  check(card && !card.muted && quiet && quiet.muted, `wired to an AudioDeviceOutput its sound goes through the graph (unmuted); one not wired stays muted (${card && card.muted} ${quiet && quiet.muted})`);
  await t.sim(130); await wait(2000, async () => said('didend') !== ''); // (the game clock moves by frames: 2 s of them, then the end)
  check(said('didend') === 'false 0', `the end: DidEnd, stopped, back to 0 (${said('didend')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
