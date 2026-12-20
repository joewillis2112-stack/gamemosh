// What old scripts still use, in the page (runtime/messages.js, runtime/input.js, web/play.js):
// - a Message in the Workspace and a Hint in the PlayerGui are drawn (our look: a paper card on a dimmed view, a paper
//   strip under the top bar), an empty Message isn't, and both go when removed;
// - Mouse.KeyDown / KeyUp give the key as a character: "w" for W, "0" for LeftShift (its KeyCode 304's low byte);
// - GuiObject.Draggable: an Active one is dragged by the mouse (DragBegin, DragStopped), one not Active isn't;
// - on --phone, UserInputService.ModalEnabled hides the touch controls and shows them again.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const phone = await t.eval(() => !!window.studio.controls.isTouch);
  const lua = src => t.eval(s => window.studio.vm.run('legacy', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const drawn = () => t.eval(() => window.studio.messages.state());
  await t.sim(30);
  await lua(`local pl = game:GetService("Players").LocalPlayer
    local m = Instance.new("Message") m.Name = "Msg" m.Text = "The round starts in 10 seconds\\nGet ready!" m.Parent = workspace
    local h = Instance.new("Hint") h.Name = "Hnt" h.Text = "Find the hidden key" h.Parent = pl:WaitForChild("PlayerGui")
    local e = Instance.new("Message") e.Name = "Empty" e.Parent = workspace
    local mouse = pl:GetMouse()
    mouse.KeyDown:Connect(function(k) print("keydown", string.byte(k)) end)
    mouse.KeyUp:Connect(function(k) print("keyup", string.byte(k)) end)`);
  await t.sim(3);
  let d = await drawn();
  const msg = d.find(x => x.kind === 'Message'), hint = d.find(x => x.kind === 'Hint');
  const vw = await t.eval(() => innerWidth), vh = await t.eval(() => innerHeight);
  check(d.length === 2 && msg && msg.text === 'The round starts in 10 seconds\nGet ready!' && hint && hint.text === 'Find the hidden key', `a Message in the Workspace and a Hint in the PlayerGui are drawn; the empty Message isn't (${JSON.stringify(d.map(x => x.kind + ':' + x.text))})`);
  check(msg && Math.abs(msg.x + msg.w / 2 - vw / 2) < 3 && Math.abs(msg.y + msg.h / 2 - vh / 2) < 3, `the Message's text is in the middle of the view (${msg && [msg.x, msg.y, msg.w, msg.h]})`);
  check(hint && hint.y === 58 && hint.w === vw, `the Hint runs across the view, under the top bar (${hint && [hint.x, hint.y, hint.w, hint.h]})`);
  if (t.shot) await t.golden('legacy'); // (tools/play.mjs names the phone's legacy-phone)
  await lua(`workspace.Empty.Text = "Now with text" workspace.Msg:Destroy()`);
  await t.sim(2);
  d = await drawn();
  check(d.length === 2 && d.some(x => x.kind === 'Message' && x.text === 'Now with text') && !d.some(x => x.text.startsWith('The round')), `a Message given text shows; a destroyed one goes (${JSON.stringify(d.map(x => x.text))})`);
  await lua(`game:GetService("Players").LocalPlayer.PlayerGui.Hnt.Parent = nil workspace.Empty:Remove()`);
  await t.sim(2);
  check((await drawn()).length === 0, `unparented, they go (${(await drawn()).length} left)`);
  if (!phone) {
    // GuiObject.Draggable: an Active one follows the mouse (Position's offsets) and reports the drag; one not Active doesn't move.
    await lua(`local sg = Instance.new("ScreenGui") sg.Parent = game:GetService("Players").LocalPlayer.PlayerGui
      local f = Instance.new("Frame") f.Name = "Drag" f.Size = UDim2.fromOffset(120, 80) f.Position = UDim2.new(0, 100, 0, 200) f.Active = true f.Draggable = true f.Parent = sg
      local g = Instance.new("Frame") g.Name = "Still" g.Size = UDim2.fromOffset(120, 80) g.Position = UDim2.new(0, 400, 0, 200) g.Draggable = true g.Active = false g.Parent = sg
      f.DragBegin:Connect(function(p) print("dragbegin", p.X.Offset, p.Y.Offset) end)
      f.DragStopped:Connect(function(x, y) print("dragstopped", x, y) end)
      _G.dragF, _G.dragG = f, g`);
    await t.sim(3);
    const drag = async (x, y) => { await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.sim(1); for (let i = 1; i <= 6; i++) { await t.page.mouse.move(x + i * 10, y + i * 5); await t.sim(1); } await t.page.mouse.up(); await t.sim(3); };
    await drag(160, 58 + 240); await drag(460, 58 + 240);
    const pos = await t.eval(() => { const v = window.studio.vm; v.run('dragpos', 'print("dragpos", _G.dragF.Position.X.Offset, _G.dragF.Position.Y.Offset, _G.dragG.Position.X.Offset, _G.dragG.Position.Y.Offset)'); return true; });
    await t.sim(2);
    const dl = out().filter(l => /^drag(begin|stopped|pos) /.test(l)).join(' | ');
    check(pos && dl === 'dragbegin 100 200 | dragstopped 220 270 | dragpos 160 230 400 200', `Draggable: an Active frame follows the mouse (DragBegin with where it started, DragStopped with where the mouse let go); one not Active stays (${dl})`);
    await t.page.keyboard.press('KeyW'); await t.sim(3);
    await t.page.keyboard.press('ShiftLeft'); await t.sim(3);
    const k = out().filter(l => /^key(down|up) /.test(l)).join(' | ');
    check(k === 'keydown 119 | keyup 119 | keydown 48 | keyup 48', `Mouse.KeyDown / KeyUp: "w" for W, "0" for LeftShift (${k})`);
  } else {
    const vis = () => t.eval(() => getComputedStyle(window.studio.controls.jumpBtn).visibility);
    const before = await vis();
    await lua(`game:GetService("UserInputService").ModalEnabled = true`); await t.sim(2);
    const hidden = await vis();
    await lua(`game:GetService("UserInputService").ModalEnabled = false`); await t.sim(2);
    const again = await vis();
    check(before === 'visible' && hidden === 'hidden' && again === 'visible', `ModalEnabled hides the touch controls, and off shows them (${before}, ${hidden}, ${again})`);
  }
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
