// UserInputService:CreateVirtualInput (runtime/virtualinput.js, web/datamodel.js VirtualInput; classes/VirtualInput.yaml),
// on the default place, as a script would drive it:
// - SendMousePosition over a TextButton: MouseEnter; SendMouseButton down and up on it: Activated; positions measured
//   from below the top bar (the button's AbsolutePosition passes as it is);
// - SendKey: UserInputService.InputBegan / InputEnded with the KeyCode; holding W walks the character forward;
// - SendPointerAction { Wheel = 1 }: a MouseWheel InputChanged, Position.Z 1;
// - SendTouch Begin / End: TouchStarted and TouchEnded;
// - a TextBox clicked into, then SendTextInput: its Text;
// - errors: Escape, and a press on Claude Studio's own UI (the menu button; ScreenInsets None for window pixels).
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, luau, logs } = helpers(t);
  const last = tag => (logs().filter(l => l.startsWith(tag + ' ')).pop() || '').slice(tag.length + 1);
  const all = tag => logs().filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
  await t.sim(30);
  await luau(`local UIS = game:GetService("UserInputService")
    local g = Instance.new("ScreenGui") g.Name = "VI" g.ResetOnSpawn = false
    local b = Instance.new("TextButton") b.Name = "Btn" b.Size = UDim2.fromOffset(160, 50) b.Position = UDim2.fromOffset(200, 150) b.Text = "Press" b.Parent = g
    local tb = Instance.new("TextBox") tb.Name = "Box" tb.Size = UDim2.fromOffset(200, 40) tb.Position = UDim2.fromOffset(200, 260) tb.Text = "" tb.ClearTextOnFocus = false tb.Parent = g
    g.Parent = game.Players.LocalPlayer.PlayerGui
    b.MouseEnter:Connect(function() print("enter") end)
    b.Activated:Connect(function() print("activated") end)
    UIS.InputBegan:Connect(function(io, gp) if io.UserInputType == Enum.UserInputType.Keyboard then print("began", io.KeyCode.Name) end end)
    UIS.InputEnded:Connect(function(io) if io.UserInputType == Enum.UserInputType.Keyboard then print("ended", io.KeyCode.Name) end end)
    UIS.InputChanged:Connect(function(io) if io.UserInputType == Enum.UserInputType.MouseWheel then print("wheel", io.Position.Z) end end)
    UIS.TouchStarted:Connect(function(io) print("touch", "start", math.round(io.Position.X), math.round(io.Position.Y)) end)
    UIS.TouchEnded:Connect(function(io) print("touch", "end") end)
    _G.vi = UIS:CreateVirtualInput()
    print("vi", typeof(_G.vi), _G.vi.ClassName)`, 3);
  await t.frames(2);
  check(last('vi') === 'Instance VirtualInput', `CreateVirtualInput gives a VirtualInput (${last('vi')})`);
  await luau(`local b = game.Players.LocalPlayer.PlayerGui.VI.Btn
    local c = b.AbsolutePosition + b.AbsoluteSize / 2
    _G.vi:SendMousePosition(c)
    _G.vi:SendMouseButton(c, Enum.UserInputType.MouseButton1, true, 1)
    _G.vi:SendMouseButton(c, Enum.UserInputType.MouseButton1, false, 1)`, 3);
  await t.frames(1);
  check(all('enter').length >= 1 && all('activated').length === 1, `the mouse over the button: MouseEnter; a press and release on it: Activated (${all('enter').length}, ${all('activated').length})`);
  await luau(`_G.vi:SendKey(true, Enum.KeyCode.E, false) _G.vi:SendKey(false, Enum.KeyCode.E, false)`, 3);
  check(all('began').includes('E') && all('ended').includes('E'), `SendKey: InputBegan and InputEnded with KeyCode E (${all('began')}; ${all('ended')})`);
  const z0 = await t.eval(() => { const S = window.studio, r = S.players.player.props.Character.children.find(c => c.props.Name === 'HumanoidRootPart'); return [r.props.CFrame.x, r.props.CFrame.z]; });
  await luau(`_G.vi:SendKey(true, Enum.KeyCode.W, false)`, 0);
  await t.sim(40, 'live'); // ('live': the controls read the keys, not the test's own input)
  await luau(`_G.vi:SendKey(false, Enum.KeyCode.W, false)`, 1);
  const z1 = await t.eval(() => { const S = window.studio, r = S.players.player.props.Character.children.find(c => c.props.Name === 'HumanoidRootPart'); return [r.props.CFrame.x, r.props.CFrame.z]; });
  const moved = Math.hypot(z1[0] - z0[0], z1[1] - z0[1]);
  check(moved > 3, `holding W walks the character (${moved.toFixed(2)} studs)`);
  await luau(`_G.vi:SendPointerAction(Vector2.new(640, 500), { Wheel = 1 })`, 3);
  check(last('wheel') === '1', `SendPointerAction Wheel 1: MouseWheel, Position.Z 1 (${last('wheel')})`);
  await luau(`_G.vi:SendTouch(1, Enum.UserInputState.Begin, Vector2.new(700, 400)) _G.vi:SendTouch(1, Enum.UserInputState.End, Vector2.new(700, 400))`, 3);
  check(all('touch').includes('start 700 400') && all('touch').includes('end'), `SendTouch: TouchStarted at the position given, then TouchEnded (${all('touch')})`);
  await luau(`local tb = game.Players.LocalPlayer.PlayerGui.VI.Box
    local c = tb.AbsolutePosition + tb.AbsoluteSize / 2
    _G.vi:SendMouseButton(c, Enum.UserInputType.MouseButton1, true, 1)
    _G.vi:SendMouseButton(c, Enum.UserInputType.MouseButton1, false, 1)`, 3);
  await t.frames(1);
  await luau(`_G.vi:SendTextInput("hello") task.wait() print("typed", game.Players.LocalPlayer.PlayerGui.VI.Box.Text)`, 4);
  check(last('typed') === 'hello', `a TextBox clicked into, then SendTextInput: its Text (${last('typed')})`);
  await luau(`print("esc", pcall(function() _G.vi:SendKey(true, Enum.KeyCode.Escape, false) end))
    _G.vi.ScreenInsets = Enum.ScreenInsets.None
    print("core", pcall(function() _G.vi:SendMouseButton(Vector2.new(30, 29), Enum.UserInputType.MouseButton1, true, 1) end))`, 3);
  check(/^false.*built-in UI/.test(last('esc')) && /^false.*built-in UI/.test(last('core')), `Escape, and a press on our own top bar, are errors (${last('esc')} | ${last('core')})`);
  check(!(await t.eval(() => window.studio.menu.open)), 'the menu stayed shut');
  check(!logs().some(l => /error/i.test(l) && !/built-in UI/.test(l)), `no other script errors (${logs().filter(l => /error/i.test(l)).join(' | ')})`);
  done();
}
