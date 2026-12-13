// CaptureService on the page (runtime/captures.js; web/datamodel.js CaptureService) and the notification opt-in card:
// - CaptureScreenshot: CaptureBegan and CaptureEnded; its temporary id shown by an ImageLabel (loaded);
// - the UI: left out by default (a red Frame's spot isn't red in the picture), drawn in with UICaptureMode All;
// - PromptSaveCapturesToGallery: our prompt card ("Save", Save / Cancel; a golden); Save downloads it, and the
//   callback says it was saved; PromptShareCapture: Share (no share sheet here: a download), onAccepted;
// - StartVideoCaptureAsync / StopVideoCapture: the callback with its result (this browser records no frames: see below);
// - ExperienceNotificationService:PromptOptIn: the card ("Notifications", Turn on / Not now; a golden); Not now fires
//   OptInPromptClosed.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('cap', s), src); await t.sim(3); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `) || l.endsWith(`[luau] ${tag}`)).map(l => l.replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), ''));
  const shown = () => t.eval(() => window.studio.purchases.state());
  const click = async sel => { const r = await t.eval(s => { const el = document.querySelector(s); const b = el && el.getBoundingClientRect(); return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, sel); if (r) await t.page.mouse.click(r.x, r.y); await t.sim(3); await t.frames(1); return !!r; };
  // Frames drawn (a capture is read just after the second frame drawn; t.sim doesn't draw, and t.frames draws nothing
  // without shots).
  const settle = async (n = 20) => { for (let i = 0; i < n; i++) { await t.sim(1); await t.eval(() => window.studio.frames(1)); await t.page.waitForTimeout(30); } };
  // The colour of a capture's picture at a page point.
  const colourAt = (id, x, y) => t.eval(async ([id, x, y]) => {
    const S = window.studio, c = S.dm.captures.get(id), img = new Image();
    img.src = c.url; await img.decode();
    const r = S.scene.getEngine().getRenderingCanvas().getBoundingClientRect(), k = img.width / r.width, cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const g = cv.getContext('2d'); g.drawImage(img, 0, 0);
    return [...g.getImageData(Math.round((x - r.left) * k), Math.round((y - r.top) * k), 1, 1).data.slice(0, 3)];
  }, [id, x, y]);
  await t.sim(30);
  await run(`local g = Instance.new("ScreenGui") g.Name = "Cap" g.ResetOnSpawn = false
    local f = Instance.new("Frame") f.Name = "Red" f.Size = UDim2.fromOffset(160, 100) f.Position = UDim2.fromOffset(40, 120) f.BackgroundColor3 = Color3.new(1, 0, 0) f.BorderSizePixel = 0 f.Parent = g
    local i = Instance.new("ImageLabel") i.Name = "Shot" i.Size = UDim2.fromOffset(160, 90) i.Position = UDim2.fromOffset(240, 120) i.BackgroundTransparency = 1 i.Parent = g
    g.Parent = game.Players.LocalPlayer.PlayerGui
    local C = game:GetService("CaptureService")
    C.CaptureBegan:Connect(function(k) print("began", k.Name) end)
    C.CaptureEnded:Connect(function(k) print("ended", k.Name) end)
    C:CaptureScreenshot(function(id) _G.shot = id i.Image = id print("shot", id) end)`);
  await settle();
  const id = said('shot').pop();
  const img = await t.eval(() => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), i = pg.children.find(c => c.props.Name === 'Cap').children.find(c => c.props.Name === 'Shot'); return { loaded: i.props.IsLoaded, bg: S.gui.els.get(i).img ? S.gui.els.get(i).img.style.backgroundImage : '' }; });
  check(said('began').join() === 'Screenshot' && said('ended').join() === 'Screenshot' && /^rbxtemp:\/\/\d+$/.test(id || ''), `CaptureScreenshot: CaptureBegan, CaptureEnded, a temporary id (${said('began')} / ${said('ended')} / ${id})`);
  check(img.loaded === true && /blob:/.test(img.bg), `an ImageLabel shows the capture by its id (${JSON.stringify(img)})`);
  const redAt = await t.eval(() => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), f = pg.children.find(c => c.props.Name === 'Cap').children.find(c => c.props.Name === 'Red'), b = S.gui.els.get(f).el.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
  const plain = await colourAt(id, ...redAt);
  check(!(plain[0] > 200 && plain[1] < 60 && plain[2] < 60), `by default the UI is left out: the red Frame's spot isn't red (${plain})`);
  await run(`game:GetService("CaptureService"):TakeScreenshotCaptureAsync(function(r, c) _G.cap = c print("take", r.Name, c and c.LocalId) end, { UICaptureMode = Enum.UICaptureMode.All })`);
  await settle(30);
  const take = (said('take').pop() || '').split(' ');
  const withUi = take[1] ? await colourAt(take[1], ...redAt) : [];
  check(take[0] === 'Success' && withUi[0] > 200 && withUi[1] < 60 && withUi[2] < 60, `UICaptureMode All draws the ScreenGuis in: the spot is red (${take.join(' ')}; ${withUi})`);
  // Saving.
  await run(`game:GetService("CaptureService"):PromptSaveCapturesToGallery({ _G.shot }, function(r) print("saved", r[_G.shot]) end)`);
  await t.frames(2);
  const s = await shown() || {};
  check(s.kind === 'SaveCaptures' && s.head === 'Save' && s.buttons.join() === 'Save,Cancel', `PromptSaveCapturesToGallery: the save card (${JSON.stringify(s)})`);
  if (t.shot) await t.golden('capture-save');
  await click('[data-p=buy]'); await click('[data-p=ok]'); await t.sim(3);
  const st = await t.eval(() => window.studio.captures.state());
  check(said('saved').pop() === 'true' && st.saved.length === 1 && /\.png$/.test(st.saved[0]), `Save downloads it; the callback says saved (${said('saved').pop()}, ${st.saved})`);
  // Sharing (no share sheet in the test browser: a download).
  await run(`game:GetService("CaptureService"):PromptShareCapture(Content.fromObject(_G.cap), "from=test", function() print("share", "accepted") end, function() print("share", "denied") end)`);
  const sh = await shown() || {};
  await click('[data-p=buy]'); await click('[data-p=ok]'); await settle(5);
  const st2 = await t.eval(() => window.studio.captures.state());
  check(sh.kind === 'ShareCapture' && sh.buttons.join() === 'Share,Cancel' && said('share').join() === 'accepted' && st2.saved.length === 2, `PromptShareCapture: Share, then onAccepted (${sh.kind}, ${said('share')}, ${st2.saved.length})`);
  // Video.
  await run(`print("vstart", game:GetService("CaptureService"):StartVideoCaptureAsync(function(r, v) print("video", r.Name, v and v.ClassName, v and v.TimeLength > 0) end).Name)`);
  await settle(25);
  await run(`game:GetService("CaptureService"):StopVideoCapture()`);
  for (let i = 0; i < 40 && !said('video').length; i++) { await t.sim(1); await t.eval(() => window.studio.frames(1)); await t.page.waitForTimeout(50); }
  // (This test browser records nothing from the 3D canvas once Babylon draws to it during a capture: its capture track
  // gets no frames, though plain GL clears reach it. So the callback may report OtherError here; a recorded video is
  // a VideoCapture with its length. RESEARCH.md §4e.)
  check(said('vstart').pop() === 'Success' && /^(Success VideoCapture true|OtherError nil nil)$/.test(said('video').pop() || ''), `StartVideoCaptureAsync and StopVideoCapture: the callback with its result (${said('vstart').pop()}, ${said('video').pop()})`);
  // The notification opt-in card.
  await run(`local N = game:GetService("ExperienceNotificationService")
    N.OptInPromptClosed:Connect(function() print("optclosed") end)
    N:PromptOptIn()`);
  await t.frames(2);
  const n = await shown() || {};
  check(n.kind === 'NotifyOptIn' && n.head === 'Notifications' && n.buttons.join() === 'Turn on,Not now', `PromptOptIn: the notifications card (${JSON.stringify(n)})`);
  if (t.shot) await t.golden('notify-optin');
  await click('[data-p=cancel]');
  check(!(await shown()) && said('optclosed').length === 1, `Not now closes it; OptInPromptClosed (${said('optclosed').length})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
