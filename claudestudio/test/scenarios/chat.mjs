// The chat in the page (runtime/chat.js, luau/lib_chat.h; mashup-research/ROBLOX_CHAT_2026-12-01.md), with real keys,
// clicks and taps:
// - at first only the chat button (beside the menu's); "/" (desktop) or the button (phone) opens the bar, focused;
// - typing doesn't move the character; Enter or the send button sends: Player.Chatted, the line in the window, a bubble
//   over the character; a system message; Chat:Chat's bubble over a part; a golden of the look;
// - /cls clears the window; the window fades when idle; SetCoreGuiEnabled(Chat, false) hides it all.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('chat', s), src); await t.sim(3); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const st = () => t.eval(() => window.studio.chat.state());
  const phone = await t.eval(() => matchMedia('(max-width:760px)').matches || window.studio.controls.isTouch);
  const tapAt = async sel => { const r = await t.eval(s => { const el = document.querySelector(s); const b = el && el.getBoundingClientRect(); return b && b.width ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, sel); if (!r) return false; if (phone) await t.page.touchscreen.tap(r.x, r.y); else await t.page.mouse.click(r.x, r.y); await t.sim(2); return true; };
  await t.sim(30);
  await run(`game.Players.LocalPlayer.Chatted:Connect(function(m) print("chatted", m) end)`);
  let s = await st();
  check(s.button && !s.window && !s.bar && s.open === !phone, `at first only the chat button (${JSON.stringify(s)})`);
  // Open the bar: "/" on a desktop, the button on a phone.
  // Opening the bar: "/" on a desktop; on a phone the chat button, or the bar itself once it shows.
  const openBar = async () => { if (!phone) { await t.page.keyboard.press('/'); await t.sim(2); } else if ((await st()).bar) await tapAt('.cs-chat-bar input'); else await tapAt('button[aria-label=Chat]'); };
  await openBar();
  s = await st();
  check(s.bar && s.focused && s.placeholder === (phone ? 'Tap to talk' : 'Press / to talk'), `${phone ? 'the button' : '"/"'} opens the bar, focused (${JSON.stringify({ bar: s.bar, focused: s.focused, placeholder: s.placeholder })})`);
  const at = () => t.eval(() => { const p = window.studio.players.model.children.find(c => c.props.Name === 'HumanoidRootPart').props.CFrame; return [p.x, p.z]; });
  const p0 = await at();
  await t.page.keyboard.type('Hello wwwddd');
  await t.sim(20, 'live');
  const p1 = await at();
  check(Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) < 0.05 && (await t.eval(() => window.studio.controls.keys.size)) === 0, `typing doesn't move the character (${p0.map(n => n.toFixed(2))} -> ${p1.map(n => n.toFixed(2))})`);
  await t.eval(() => { document.querySelector('.cs-chat-bar input').value = 'Hello there!'; });
  if (phone) await tapAt('[data-send]'); else { await t.page.keyboard.press('Enter'); }
  await t.sim(6);
  s = await st();
  const me = await t.eval(() => window.studio.dm.service('Players').props.LocalPlayer.props.DisplayName);
  check(said('chatted') === 'Hello there!' && s.lines.length === 1 && s.lines[0].prefix === me && s.lines[0].text === 'Hello there!' && !s.focused, `sent: Player.Chatted; the line "${me}: Hello there!" in the window; the bar lets go (${said('chatted')}; ${JSON.stringify(s.lines)})`);
  check(s.bubbles.length === 1 && s.bubbles[0].texts[0] === 'Hello there!' && !s.bubbles[0].mini, `a bubble over the character (${JSON.stringify(s.bubbles)})`);
  await run(`game:GetService("TextChatService").TextChannels.RBXSystem:DisplaySystemMessage("Welcome to the lab!")
    local part = workspace:FindFirstChildWhichIsA("Part", true)
    game:GetService("Chat"):Chat(part, "I'm a " .. part.Name .. ".")`);
  await t.sim(4); await t.frames(1);
  s = await st();
  check(s.lines.length === 2 && s.lines[1].prefix === '' && s.lines[1].text === 'Welcome to the lab!' && s.bubbles.length === 2, `a system message; Chat:Chat's bubble over a part (${JSON.stringify(s.lines)}; ${JSON.stringify(s.bubbles.map(b => b.texts))})`);
  if (t.shot) await t.golden('chat');
  // /cls through the bar.
  await openBar();
  await t.page.keyboard.type('/cls'); await t.page.keyboard.press('Enter'); await t.sim(6);
  s = await st();
  check(!s.lines.length && !s.window, `/cls clears the window (${JSON.stringify(s.lines)})`);
  // Idle: the window fades (20 s), and comes back with news.
  await run(`game:GetService("TextChatService").TextChannels.RBXSystem:DisplaySystemMessage("ping")`);
  await t.sim(60 * 21);
  const faded = (await st()).faded;
  await run(`game:GetService("TextChatService").TextChannels.RBXSystem:DisplaySystemMessage("pong")`);
  check(faded && !(await st()).faded, `the window fades when idle and comes back with news (${faded})`);
  await run(`game:GetService("StarterGui"):SetCoreGuiEnabled(Enum.CoreGuiType.Chat, false)`);
  s = await st();
  check(!s.button && !s.window && !s.bar, `SetCoreGuiEnabled(Chat, false) hides the button, window and bar (${JSON.stringify(s)})`);
  check(!t.logs.some(l => /\[luau\].*(error|Error)/.test(l)), `no script errors (${t.logs.filter(l => /\[luau\].*(error|Error)/.test(l)).join(' | ')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
