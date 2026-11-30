// StarterGui:SetCore and Roblox's notification CoreScript (web/corescripts/notifications.js, setcore.js):
// - SendNotification: a 200 x 64 frame, black at 0.6 transparency, 4 px in from the right; it slides in from the right
//   edge and stacks up from the bottom of NotificationFrame (the screen's middle down 42%); a golden of the look;
// - a notification with Button1 and Button2 and a BindableFunction callback: a click on Button1 invokes it with the
//   button's text and takes the notification away;
// - at most 3 at once (a fourth makes the oldest go); each goes after its Duration;
// - TopbarEnabled false hides the top bar's menu button, true shows it again;
// - Reset Character in the menu, as ResetButtonCallback steers it.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('nt', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  // Every notification frame on screen: its title, its box (DOM), its AbsoluteSize.
  const shown = () => t.eval(() => {
    const S = window.studio, rg = S.dm.services.CoreGui.children.find(c => c.props.Name === 'RobloxGui');
    const nf = rg && rg.children.find(c => c.props.Name === 'NotificationFrame');
    return (nf ? nf.children : []).filter(c => c.props.Name === 'Notification').map(n => {
      const e = S.gui.els.get(n), r = e && e.el.getBoundingClientRect(), title = n.children.find(c => c.props.Name === 'NotificationTitle');
      return { title: title && title.props.Text, x: r && Math.round(r.left), y: r && Math.round(r.top), w: r && Math.round(r.width), h: r && Math.round(r.height), bg: e && getComputedStyle(e.el).backgroundColor };
    });
  });
  await t.sim(30);
  const W = await t.eval(() => innerWidth), H = await t.eval(() => innerHeight);
  await run(`game:GetService("StarterGui"):SetCore("SendNotification", { Title = "Welcome", Text = "Notifications are Roblox's own CoreScript here.", Duration = 4 })`);
  await t.sim(60); await t.frames(1);
  const a = await shown();
  const one = a[0] || {};
  // NotificationFrame: x W - 204, y 0.5 H, height 0.42 H; the notification at its bottom, 4 px up: y = 0.92 H - 68 (in
  // the ScreenGui, under the 58 px inset: OURS, the CoreGui's inset as the player's).
  const wantY = Math.round(58 + 0.92 * (H - 58) - 68);
  check(a.length === 1 && one.w === 200 && one.h === 64 && one.x === W - 204 && Math.abs(one.y - wantY) <= 1 && /rgba\(0, 0, 0, 0\.4\)/.test(one.bg), `SendNotification: 200 x 64, black at 0.6 transparency, 4 px in from the right, at the bottom of NotificationFrame (${JSON.stringify(one)}; want y ${wantY})`);
  await t.golden('notification');
  // Buttons and a callback.
  await run(`local bf = Instance.new("BindableFunction")
    bf.OnInvoke = function(text) print("picked", text) end
    game:GetService("StarterGui"):SetCore("SendNotification", { Title = "Trade?", Text = "Swap a sword for a shield", Button1 = "Yes", Button2 = "No", Callback = bf, Duration = 10 })`);
  await t.sim(60); await t.frames(1);
  const btn = await t.eval(() => {
    const S = window.studio, rg = S.dm.services.CoreGui.children.find(c => c.props.Name === 'RobloxGui');
    const n = rg.children.find(c => c.props.Name === 'NotificationFrame').children.find(c => c.children.some(k => k.props.Name === 'Button1'));
    const b = n && n.children.find(k => k.props.Name === 'Button1'), e = b && S.gui.els.get(b), r = e && e.el.getBoundingClientRect();
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, text: b.props.Text } : null;
  });
  if (btn) { await t.page.mouse.click(btn.x, btn.y); }
  await t.sim(60); await t.frames(1);
  const b = await shown();
  check(btn && btn.text === 'Yes' && said('picked') === 'Yes' && !b.some(n => n.title === 'Trade?'), `Button1: the callback gets "Yes" and the notification goes (${JSON.stringify(btn)}; picked ${said('picked')}; left ${b.map(n => n.title)})`);
  // At most 3; each goes after its Duration.
  await run(`for i = 1, 4 do game:GetService("StarterGui"):SetCore("SendNotification", { Title = "N" .. i, Text = "x", Duration = 2 }) end`);
  for (let i = 0; i < 6; i++) { await t.sim(30); await t.page.waitForTimeout(150); } // (the script spaces insertions by real time: tick())
  const c = await shown();
  check(c.length <= 3, `at most 3 at once (${c.map(n => n.title)})`);
  for (let i = 0; i < 12; i++) { await t.sim(60); await t.page.waitForTimeout(100); }
  const d = await shown();
  check(d.length === 0, `each goes after its Duration (${d.map(n => n.title)})`);
  // TopbarEnabled.
  const menuShown = () => t.eval(() => getComputedStyle(window.studio.menu.button).display !== 'none');
  await run(`game:GetService("StarterGui"):SetCore("TopbarEnabled", false)`); const m0 = await menuShown();
  await run(`game:GetService("StarterGui"):SetCore("TopbarEnabled", true) print("topbar", game:GetService("StarterGui"):GetCore("TopbarEnabled"))`); const m1 = await menuShown();
  check(!m0 && m1 && said('topbar') === 'true', `TopbarEnabled false hides the menu button, true shows it (${m0}, ${m1})`);
  // Reset Character (the menu): R asks, Reset sets Health 0; ResetButtonCallback false greys it out and R does nothing;
  // a BindableEvent is fired instead of resetting; GetCore says whether it's enabled.
  const hp = () => t.eval(() => window.studio.players.model.children.find(c => c.ClassName === 'Humanoid').props.Health);
  const menuState = () => t.eval(() => { const m = window.studio.menu; return { open: m.open, confirming: !!m.confirming, disabled: m.resetButton.disabled }; });
  await run(`local SG = game:GetService("StarterGui") local be = Instance.new("BindableEvent") be.Name = "ResetEvent" be.Parent = workspace
    be.Event:Connect(function() print("reset event") end)
    SG:SetCore("ResetButtonCallback", false) print("rb", SG:GetCore("ResetButtonCallback"))`);
  await t.page.keyboard.press('Escape'); await t.page.keyboard.press('KeyR'); const r0 = await menuState();
  await t.page.keyboard.press('Escape');
  await run(`local SG = game:GetService("StarterGui") SG:SetCore("ResetButtonCallback", workspace.ResetEvent) print("rb2", SG:GetCore("ResetButtonCallback"))`);
  await t.page.keyboard.press('Escape'); await t.page.keyboard.press('KeyR'); const r1 = await menuState();
  await t.eval(() => window.studio.menu.resetYes.click()); await t.sim(3);
  const h1 = await hp(), r2 = await menuState();
  await run(`game:GetService("StarterGui"):SetCore("ResetButtonCallback", true)`);
  await t.page.keyboard.press('Escape'); await t.page.keyboard.press('KeyR'); await t.eval(() => window.studio.menu.resetYes.click()); await t.sim(3);
  const h2 = await hp();
  check(said('rb') === 'false' && r0.disabled && !r0.confirming && said('rb2') === 'true' && r1.confirming && said('reset event') === '' && t.logs.some(l => l.includes('[luau] reset event')) && h1 > 0 && !r2.open && h2 === 0,
    `Reset Character: off with ResetButtonCallback false; R asks; a BindableEvent fires instead of a reset; true resets (Health ${h1} -> ${h2}) (${JSON.stringify([r0, r1, r2])})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
