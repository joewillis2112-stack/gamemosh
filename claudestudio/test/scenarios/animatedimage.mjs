// AnimationPlayer and AnimatedImage content in the page (runtime/animatedimages.js, runtime/gui.js; web/datamodel.js):
// - an Aseprite sheet export and a GIF (assets/anim/test-coin.*) load into four frames each; the sheet's tag is its
//   clip ("Spin"), the GIF's one clip "Default";
// - an AnimationPlayer under an ImageLabel plays by itself (AutoPlay): the label shows the current frame's picture, which
//   changes as it plays; the first frame of each matches its source (the coin's mark);
// - Pause holds the frame shown.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('ai', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(20);
  await run(`local sg = Instance.new("ScreenGui") sg.Name = "Anim" sg.Parent = game.Players.LocalPlayer.PlayerGui
    for i, src in { "assets/anim/test-coin.json", "assets/anim/test-coin.gif" } do
      local img = Instance.new("ImageLabel") img.Name = "Coin" .. i img.Size = UDim2.fromOffset(128, 128) img.Position = UDim2.new(0.5, -160 + (i - 1) * 192, 0.5, -64)
      img.BackgroundTransparency = 1 img.ResampleMode = Enum.ResamplerMode.Pixelated img.Parent = sg
      local ap = Instance.new("AnimationPlayer") ap.AnimationContent = Content.fromUri(src) ap.Parent = img
    end
    task.spawn(function()
      local ACP = game:GetService("AnimationClipProvider")
      for _, src in { "assets/anim/test-coin.json", "assets/anim/test-coin.gif" } do
        local c = Content.fromUri(src) local clips = ACP:GetAnimatedImageClipsAsync(c)
        print("clips", src, table.concat(clips, ","), #ACP:GetAnimatedImageClipFramesAsync(c, clips[1]))
      end
    end)`, 2);
  // Wait for both to load (fetch, decode) and start.
  let st = null;
  for (let i = 0; i < 120; i++) {
    await t.page.waitForTimeout(25); await t.sim(1);
    st = await t.eval(() => [...window.studio.dm.animationPlayers].map(p => ({ name: p.parent.props.Name, loaded: !!(p.anim && p.anim.record), playing: p.props.IsPlaying, frame: p.anim && p.anim.frame })));
    if (st.length === 2 && st.every(s => s.loaded && s.playing) && t.logs.filter(l => l.includes('[luau] clips ')).length === 2) break; // (the clips' own loads too)
  }
  check(st.every(s => s.loaded && s.playing && s.frame >= 1), `both load and play by themselves (${JSON.stringify(st)})`);
  const clipsLines = t.logs.filter(l => l.includes('[luau] clips ')).map(l => l.replace(/^.*\[luau\] clips /, ''));
  check(clipsLines.includes('assets/anim/test-coin.json Spin 4') && clipsLines.includes('assets/anim/test-coin.gif Default 4'), `the sheet's tag is its clip, the GIF's one clip Default; four frames each (${clipsLines.join(' | ')})`);
  // The label shows the current frame: seek both to frame 1 and look at the coin's mark (ink, at pixel (8, 3) of 16).
  await run(`for _, img in game.Players.LocalPlayer.PlayerGui.Anim:GetChildren() do img.AnimationPlayer:Pause() img.AnimationPlayer:SetParameter("CurrentFrame", 1) end`, 2);
  await t.frames(3);
  const shot = async () => {
    const boxes = await t.eval(() => [...window.studio.gui.els].filter(([i]) => /^Coin/.test(i.props.Name)).map(([i, e]) => { const b = e.el.getBoundingClientRect(); return { name: i.props.Name, x: b.left, y: b.top, w: b.width, h: b.height, bg: e.img && e.img.style.backgroundImage.slice(0, 40) }; }));
    const png = PNG.sync.read(await t.page.screenshot()), k = png.width / (await t.eval(() => innerWidth));
    const px = (b, fx, fy) => { const x = Math.round((b.x + fx * b.w) * k), y = Math.round((b.y + fy * b.h) * k), o = (y * png.width + x) * 4; return [png.data[o], png.data[o + 1], png.data[o + 2]]; };
    return boxes.map(b => ({ name: b.name, bg: b.bg, mark: px(b, 8.5 / 16, 3.5 / 16), centre: px(b, 0.5, 0.5), edge: px(b, 1.5 / 16, 0.5) }));
  };
  const s1 = await shot();
  const ink = c => c[0] < 80 && c[1] < 80, coral = c => c[0] > 150 && c[0] > c[1] * 1.5, paper = c => c[0] > 230 && c[1] > 225;
  check(s1.length === 2 && s1.every(s => s.bg.startsWith('url("data:image/png') && ink(s.mark) && coral(s.centre) && paper(s.edge)), `paused on frame 1, each label shows that frame (the mark, the coral coin, the paper round it) (${JSON.stringify(s1)})`);
  await t.golden('animatedimage');
  // Frame 3 (the coin edge-on): the mark gone, paper where the coin was wide.
  await run(`for _, img in game.Players.LocalPlayer.PlayerGui.Anim:GetChildren() do img.AnimationPlayer:SetParameter("CurrentFrame", 3) end`, 2);
  await t.frames(2);
  const s3 = await shot();
  check(s3.every(s => !ink(s.mark) && coral(s.centre)), `frame 3 shows: the mark gone, the coin still at the centre (${JSON.stringify(s3)})`);
  // Playing on, the frame changes by itself; paused, it holds.
  await run(`for _, img in game.Players.LocalPlayer.PlayerGui.Anim:GetChildren() do img.AnimationPlayer:Play() end`, 1);
  const f0 = await t.eval(() => [...window.studio.dm.animationPlayers].map(p => p.anim.frame));
  await t.sim(9);
  const f1 = await t.eval(() => [...window.studio.dm.animationPlayers].map(p => p.anim.frame));
  check(f0.every((f, i) => f1[i] !== f), `playing on, each moves to another frame (${f0} -> ${f1})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
