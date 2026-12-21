// TextChannelWindow in the page (runtime/gui.js, luau/lib_chat.h; classes/TextChannelWindow.yaml):
// - a window targeting RBXGeneral shows its messages (a system message, a sent one); a second window on another channel
//   shows only that channel's;
// - typing in its bar and pressing Enter sends to its channel (Player.Chatted fires; the line comes back); typing a digit
//   there doesn't pick a hotbar slot;
// - only UICorner, UIAspectRatioConstraint, UISizeConstraint and scripts may be its children; IsRendering is read only,
//   true while drawn, false hidden; UseDefaultFont off draws FontFace.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('cw', s), src); await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`local TCS = game:GetService("TextChatService") local general = TCS.TextChannels.RBXGeneral
    local team = Instance.new("TextChannel") team.Name = "Crew" team.Parent = TCS.TextChannels
    task.spawn(function() team:AddUserAsync(game.Players.LocalPlayer.UserId) end)
    game.Players.LocalPlayer.Chatted:Connect(function(m) print("chatted", m) end)
    local sg = Instance.new("ScreenGui") sg.Name = "Talk" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local w = Instance.new("TextChannelWindow") w.Name = "Room" w.Size = UDim2.fromOffset(320, 200) w.Position = UDim2.new(1, -340, 0, 20) w.BackgroundColor3 = Color3.fromRGB(251, 246, 236) w.Target = general w.Parent = sg
    Instance.new("UICorner").Parent = w
    local ok, err = pcall(function() Instance.new("Frame").Parent = w end)
    print("kids", ok, err ~= nil)
    local w2 = Instance.new("TextChannelWindow") w2.Name = "CrewRoom" w2.Size = UDim2.fromOffset(320, 140) w2.Position = UDim2.new(1, -340, 0, 240) w2.Target = team w2.Parent = sg
    print("ro", (pcall(function() w.IsRendering = false end)))`, 10);
  check(said('kids') === 'false true', `a Frame can't be its child; a UICorner can (${said('kids')})`);
  check(said('ro') === 'false', `IsRendering is read only (${said('ro')})`);
  await run(`local TCS = game:GetService("TextChatService")
    TCS.TextChannels.RBXGeneral:DisplaySystemMessage("Welcome aboard")
    TCS.TextChannels.Crew:DisplaySystemMessage("Crew only")
    print("rendering", game.Players.LocalPlayer.PlayerGui.Talk.Room.IsRendering)`, 5);
  const lines = () => t.eval(() => { const out = {}; for (const [inst, e] of window.studio.gui.els) if (inst.ClassName === 'TextChannelWindow' && e.chat) out[inst.props.Name] = [...e.chat.list.querySelectorAll('.cs-chatwin-line')].map(l => l.textContent); return out; });
  let L = await lines();
  check(JSON.stringify(L.Room) === '["Welcome aboard"]' && JSON.stringify(L.CrewRoom) === '["Crew only"]', `each window shows its own channel's messages (${JSON.stringify(L)})`);
  check(said('rendering') === 'true', `IsRendering while drawn (${said('rendering')})`);
  // Typing in its bar: Enter sends to its channel; a digit there doesn't take up a tool.
  await run(`local tool = Instance.new("Tool") tool.Name = "Wrench" tool.RequiresHandle = false tool.Parent = game.Players.LocalPlayer.Backpack`, 3);
  const box = await t.eval(() => { for (const [inst, e] of window.studio.gui.els) if (inst.props.Name === 'Room' && e.chat) { const b = e.chat.input.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } return null; });
  await t.page.mouse.click(box.x, box.y);
  await t.page.keyboard.type('1 from the window');
  await t.sim(5, 'live');
  const held = await t.eval(() => !!window.studio.players.model.children.find(c => c.props.Name === 'Wrench'));
  await t.page.keyboard.press('Enter');
  await t.sim(10);
  L = await lines();
  check(!held, 'a digit typed in the bar picks no hotbar slot');
  check(said('chatted') === '1 from the window' && L.Room.length === 2 && /1 from the window$/.test(L.Room[1]) && L.CrewRoom.length === 1, `Enter sends to its channel: Chatted, and the line comes back to this window only (${said('chatted')}; ${JSON.stringify(L)})`);
  await t.frames(2);
  await t.golden('chatwindow', { text: true });
  // FontFace when UseDefaultFont is off; hidden: not rendering.
  await run(`local w = game.Players.LocalPlayer.PlayerGui.Talk.Room w.UseDefaultFont = false w.FontFace = Font.new("rbxasset://fonts/families/Merriweather.json")`, 3);
  await t.frames(1);
  const ff = await t.eval(() => { for (const [inst, e] of window.studio.gui.els) if (inst.props.Name === 'Room' && e.chat) return e.chat.box.style.fontFamily; return null; });
  check(/Merriweather/.test(ff || ''), `UseDefaultFont off: FontFace (${ff})`);
  await run(`local w = game.Players.LocalPlayer.PlayerGui.Talk.Room w.Visible = false task.wait() task.wait() print("hidden", w.IsRendering)`, 5); // (the layout comes after a resumed wait in a frame: the next one has it)
  check(said('hidden') === 'false', `hidden: IsRendering false (${said('hidden')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
