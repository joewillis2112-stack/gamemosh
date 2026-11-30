// ProximityPrompts (runtime/prompts.js) and their default look, Claude Studio's own (runtime/promptui.js):
// - within MaxActivationDistance: PromptShown(Keyboard) on the prompt and the service; a card at the part with its
//   ActionText, ObjectText and key, sized to its text; a golden of it; holding fills its bar; a click on it holds it;
// - E: Triggered(player) and PromptTriggered, released: TriggerEnded; a HoldDuration prompt: PromptButtonHoldBegan, not
//   triggered before its time, triggered after, PromptButtonHoldEnded on release;
// - OnePerButton: of two prompts on E, the nearer shows; a wall between the camera and a RequiresLineOfSight prompt hides
//   it; MaxIndicatorDistance shows an indicator; Style Custom fires PromptShown with no UI; out of range: PromptHidden and
//   the UI goes; the service's Enabled false hides all.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('prompt', s), src); await t.sim(2); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await t.eval(() => window.studio.gui.fontsReady && window.studio.gui.fontsReady());
  await run(`_G.ev = {}
    local PPS = game:GetService("ProximityPromptService")
    for _, e in ipairs({ "PromptShown", "PromptHidden", "PromptTriggered", "PromptTriggerEnded", "PromptButtonHoldBegan", "PromptButtonHoldEnded", "IndicatorShown", "IndicatorHidden" }) do
      PPS[e]:Connect(function(p, x) table.insert(_G.ev, e .. ":" .. p.Name .. (typeof(x) == "EnumItem" and (":" .. x.Name) or typeof(x) == "Instance" and (":" .. x.Name) or "")) end)
    end
    local function part(name, pos) local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(pos) p.Parent = workspace return p end
    local door = part("Door", Vector3.new(0, 1, -6))
    local pr = Instance.new("ProximityPrompt") pr.Name = "Open" pr.ActionText = "Open" pr.ObjectText = "Door" pr.Parent = door
    pr.Triggered:Connect(function(plr) table.insert(_G.ev, "Triggered:" .. plr.Name) end)`);
  await t.sim(10);
  const ev = async () => { await run(`print("pev", table.concat(_G.ev, " ")) _G.ev = {}`); return said('pev'); };
  const me = await t.eval(() => window.studio.dm.services.Players.props.LocalPlayer.props.Name);
  let k = await ev();
  check(k.includes('PromptShown:Open:Keyboard'), `in range: PromptShown(Keyboard) (${k})`);
  const ui = () => t.eval(() => window.studio.promptUI.state());
  await t.sim(12); // (the card fades in over 0.15 s)
  let u = await ui();
  const p0 = u.prompts[0] || {};
  check(u.prompts.length === 1 && p0.adornee === 'Door' && p0.action === 'Open' && p0.object === 'Door' && p0.key === 'E', `its card (Claude Studio's own look): on the Door, "Open" / "Door", key E (${JSON.stringify(u)})`);
  check(p0.w > 72 && p0.h >= 40 && p0.h <= 56, `the card fits its text (${p0.w} x ${p0.h})`);
  if (t.shot) { await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(5, 4, 2), Vector3.new(0, 1.5, -6))`); await t.frames(3); await t.shot('prompt'); await t.golden('prompt-card'); await run(`workspace.CurrentCamera.CameraType = Enum.CameraType.Custom`); }
  await t.page.keyboard.down('KeyE'); await t.sim(2); await t.page.keyboard.up('KeyE'); await t.sim(2);
  k = await ev();
  check(k.includes(`PromptTriggered:Open:${me}`) && k.includes(`Triggered:${me}`) && k.includes(`PromptTriggerEnded:Open:${me}`), `E: Triggered and PromptTriggered, then TriggerEnded (${k})`);
  await run(`workspace.Door.Open.HoldDuration = 0.5`); await t.sim(2);
  await t.page.keyboard.down('KeyE'); await t.sim(12); k = await ev(); const mid = (await ui()).prompts[0]; await t.page.keyboard.up('KeyE'); await t.sim(2);
  check(mid && mid.progress > 0.3 && mid.progress < 0.6, `holding 0.2 s of 0.5: the card's bar part filled (${mid && mid.progress})`);
  const k2 = await ev();
  check(k.includes('PromptButtonHoldBegan:Open') && !k.includes('Triggered') && k2.includes('PromptButtonHoldEnded:Open') && !k2.includes('Triggered'), `held 0.2 s of 0.5: HoldBegan, no trigger; let go: HoldEnded (${k} / ${k2})`);
  await t.page.keyboard.down('KeyE'); await t.sim(40); await t.page.keyboard.up('KeyE'); await t.sim(2);
  k = await ev();
  check(k.includes('PromptTriggered:Open') && k.includes('PromptButtonHoldEnded:Open') && k.includes('PromptTriggerEnded:Open'), `held 0.67 s: triggered, then HoldEnded and TriggerEnded (${k})`);
  // A click on the card holds it (ClickablePrompt); ClickablePrompt false: a click does nothing.
  await run(`workspace.Door.Open.HoldDuration = 0`); await t.sim(2); await ev();
  const box = await t.eval(() => { const c = [...window.studio.promptUI.cards.values()][0]; const r = c && c.el.getBoundingClientRect(); return r && { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  if (box) { await t.page.mouse.click(box.x, box.y); await t.sim(2); }
  const kc = await ev();
  await run(`workspace.Door.Open.ClickablePrompt = false`); await t.sim(2);
  if (box) { await t.page.mouse.click(box.x, box.y); await t.sim(2); }
  const kn = await ev();
  check(box && kc.includes(`Triggered:${me}`) && !kn.includes('Triggered'), `a click on the card triggers it; with ClickablePrompt false it doesn't (${kc} / ${kn})`);
  await run(`workspace.Door.Open.ClickablePrompt = true`); await t.sim(2);
  // OnePerButton, an indicator, Custom.
  await run(`workspace.Door.Open.HoldDuration = 0
    local function part(name, pos) local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(pos) p.Parent = workspace return p end
    local near = Instance.new("ProximityPrompt") near.Name = "Near" near.Parent = part("Closer", Vector3.new(3, 1, -3))
    local far = Instance.new("ProximityPrompt") far.Name = "Far" far.MaxActivationDistance = 10 far.MaxIndicatorDistance = 40 far.Parent = part("Away", Vector3.new(20, 1, 0))
    local c = Instance.new("ProximityPrompt") c.Name = "Mine" c.Style = Enum.ProximityPromptStyle.Custom c.KeyboardKeyCode = Enum.KeyCode.F c.Parent = part("Custom", Vector3.new(-4, 1, -3))`);
  await t.sim(20);
  k = await ev(); u = await ui();
  check(k.includes('PromptHidden:Open') && k.includes('PromptShown:Near') && !k.includes('PromptShown:Open'), `OnePerButton: the nearer prompt on E shows, the Door's hides (${k})`);
  check(k.includes('IndicatorShown:Far') && u.indicators === 1, `MaxIndicatorDistance 40 at 20 studs: an indicator (${k}; ${u.indicators})`);
  check(k.includes('PromptShown:Mine') && !u.prompts.some(p => p.adornee === 'Custom'), `Style Custom: PromptShown, no default UI (${JSON.stringify(u.prompts.map(p => p.adornee))})`);
  // Line of sight: a wall between the camera and the Near prompt.
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(3, 4, 12), Vector3.new(3, 1, -3))
    local w = Instance.new("Part") w.Name = "Wall" w.Anchored = true w.Size = Vector3.new(8, 8, 1) w.CFrame = CFrame.new(3, 3, 4) w.Parent = workspace`);
  await t.sim(10);
  k = await ev();
  check(k.includes('PromptHidden:Near'), `a wall between the camera and it: hidden (${k})`);
  await run(`workspace.Wall:Destroy() workspace.CurrentCamera.CameraType = Enum.CameraType.Custom game:GetService("ProximityPromptService").Enabled = false`); await t.sim(20);
  k = await ev(); u = await ui();
  // (The wall hid Near and Mine already: what's left to go is the Far indicator.)
  const left = await t.eval(() => window.studio.prompts.shown.size + window.studio.prompts.indicated.size);
  check(k.includes('IndicatorHidden:Far') && !/PromptShown|IndicatorShown/.test(k) && left === 0, `the service disabled: nothing shown, the indicator hidden (${k}; ${left} left)`);
  await t.sim(30); u = await ui();
  check(u.prompts.length === 0, `their UI gone 0.2 s after hiding (${u.prompts.length})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
