// StarterGui:SetCore (web/corescripts/setcore.js) and notifications in Claude Studio's own look (runtime/notifications.js):
// - SendNotification: a paper card at the top centre (12 px down), its title and text; a golden of the look;
// - Button1 / Button2 with a BindableFunction Callback: a click on Button1 invokes it with the button's text and the card
//   goes;
// - at most 3 at once, newest on top; each goes after its Duration;
// - TopbarEnabled false hides the menu button, true shows it again;
// - Reset Character in the menu, as ResetButtonCallback steers it.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('nt', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const shown = () => t.eval(() => window.studio.notifications.state());
  await t.sim(30);
  const W = await t.eval(() => innerWidth);
  await run(`game:GetService("StarterGui"):SetCore("SendNotification", { Title = "Welcome", Text = "Notifications are drawn in Claude Studio's own look.", Duration = 4 })`);
  await t.sim(30); await t.page.waitForTimeout(350); await t.frames(1); // the drop-in is a real-time CSS transition
  const a = await shown(), one = a[0] || {};
  check(a.length === 1 && one.title === 'Welcome' && Math.abs(one.x + one.w / 2 - W / 2) <= 1 && one.y === 12 && one.w === 320, `SendNotification: a 320 px card at the top centre, 12 px down (${JSON.stringify(one)})`);
  await t.golden('notification');
  // Buttons and a callback.
  await run(`local bf = Instance.new("BindableFunction")
    bf.OnInvoke = function(text) print("picked", text) end
    game:GetService("StarterGui"):SetCore("SendNotification", { Title = "Trade?", Text = "Swap a sword for a shield", Button1 = "Yes", Button2 = "No", Callback = bf, Duration = 10 })`);
  await t.sim(30); await t.frames(1);
  const btn = await t.eval(() => { const el = document.querySelector('[data-n=b1]'); const r = el && el.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, text: el.textContent } : null; });
  if (btn) await t.page.mouse.click(btn.x, btn.y);
  await t.sim(30); await t.frames(1);
  const b = await shown();
  check(btn && btn.text === 'Yes' && said('picked') === 'Yes' && !b.some(n => n.title === 'Trade?'), `Button1: the callback gets "Yes" and the card goes (${JSON.stringify(btn)}; picked ${said('picked')}; left ${b.map(n => n.title)})`);
  // At most 3, newest on top; each goes after its Duration.
  await run(`for i = 1, 4 do game:GetService("StarterGui"):SetCore("SendNotification", { Title = "N" .. i, Text = "x", Duration = 2 }) end`);
  await t.sim(30);
  const c = await shown();
  check(c.length === 3 && c[0].title === 'N4' && c[2].title === 'N2' && c[0].y < c[1].y, `at most 3 at once: each new one sends the oldest away; newest on top (${c.map(n => n.title)})`);
  await t.sim(60 * 6);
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
