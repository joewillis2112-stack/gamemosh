// The Input Action System in the page (web/inputactions.js fed by runtime/input.js and runtime/gui.js), on the default
// place, with the browser's own input:
// - a key held: a Bool action's Pressed, GetState true, Released;
// - WASD on a Direction2D action: its state while held;
// - the mouse moving: a MouseDelta action's state that frame;
// - a GuiButton UIButton pressed with the mouse: its action Pressed and Released;
// - typing in a TextBox: no action;
// - InputActionLabels drawing their actions' bindings (keys, a DisplayName, the placeholder).
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, luau, logs, box } = helpers(t);
  const all = tag => logs().filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
  await t.sim(30);
  await luau(`local c = Instance.new("InputContext") c.Parent = game.Players.LocalPlayer.PlayerGui
    local function action(name, ty) local a = Instance.new("InputAction") a.Name = name a.Type = ty a.Parent = c
      a.Pressed:Connect(function() print("pressed", name) end) a.Released:Connect(function() print("released", name) end)
      a.StateChanged:Connect(function(v) if typeof(v) == "Vector2" then print("state", name, math.round(v.X * 100) / 100, math.round(v.Y * 100) / 100) end end) return a end
    local function bind(a, p) local b = Instance.new("InputBinding") for k, v in p do b[k] = v end b.Parent = a end
    bind(action("Wave", Enum.InputActionType.Bool), { KeyCode = Enum.KeyCode.G })
    bind(action("Walk", Enum.InputActionType.Direction2D), { Up = Enum.KeyCode.W, Down = Enum.KeyCode.S, Left = Enum.KeyCode.A, Right = Enum.KeyCode.D })
    bind(action("Look", Enum.InputActionType.Direction2D), { KeyCode = Enum.KeyCode.MouseDelta })
    local g = Instance.new("ScreenGui") g.Name = "IA" g.ResetOnSpawn = false
    local b = Instance.new("TextButton") b.Name = "Fire" b.Size = UDim2.fromOffset(140, 50) b.Position = UDim2.fromOffset(200, 200) b.Text = "Fire" b.Parent = g
    local tb = Instance.new("TextBox") tb.Name = "Box" tb.Size = UDim2.fromOffset(200, 40) tb.Position = UDim2.fromOffset(200, 300) tb.Text = "" tb.Parent = g
    g.Parent = game.Players.LocalPlayer.PlayerGui
    bind(action("Shoot", Enum.InputActionType.Bool), { UIButton = b })
    _G.wave = c.Wave`, 3);
  await t.frames(1);
  await t.page.keyboard.down('KeyG'); await t.sim(3);
  await luau(`print("gs", _G.wave:GetState())`, 2);
  await t.page.keyboard.up('KeyG'); await t.sim(3);
  check(all('pressed').includes('Wave') && all('gs').includes('true') && all('released').includes('Wave'), `G held: Wave pressed, GetState true; let go: released (${all('pressed')}; ${all('gs')}; ${all('released')})`);
  await t.page.keyboard.down('KeyW'); await t.page.keyboard.down('KeyD'); await t.sim(3);
  await t.page.keyboard.up('KeyW'); await t.page.keyboard.up('KeyD'); await t.sim(3);
  const walk = all('state').filter(s => s.startsWith('Walk '));
  check(walk.includes('Walk 0.71 0.71') && walk[walk.length - 1] === 'Walk 0 0', `W and D: (0.71, 0.71), then (0, 0) (${walk.join(' | ')})`);
  await t.page.mouse.move(600, 400); await t.sim(2);
  await t.page.mouse.move(640, 380); await t.sim(1);
  const look = all('state').filter(s => s.startsWith('Look '));
  check(look.length >= 1 && look.some(s => s !== 'Look 0 0'), `the mouse moved: Look's MouseDelta state (${look.join(' | ')})`);
  const fb = await box('Fire');
  await t.page.mouse.move(fb.x + fb.w / 2, fb.y + fb.h / 2); await t.page.mouse.down(); await t.sim(3);
  await t.page.mouse.up(); await t.sim(3);
  check(all('pressed').includes('Shoot') && all('released').includes('Shoot'), `the button pressed: Shoot pressed, then released (${all('pressed')})`);
  const tbb = await box('Box');
  await t.page.mouse.click(tbb.x + tbb.w / 2, tbb.y + tbb.h / 2); await t.sim(2);
  const before = all('pressed').length;
  await t.page.keyboard.press('KeyG'); await t.sim(3);
  check(all('pressed').length === before, 'typing G into a TextBox: no action');
  await t.page.keyboard.press('Escape'); await t.sim(2);
  // InputActionLabels (runtime/gui.js drawActionLabel): a key, the docs' Ctrl + Shift + Space, a directional binding, a
  // DisplayName, and no action (our placeholder: an ink key-cap with a question mark); the screen shows each (golden).
  await luau(`local g = game.Players.LocalPlayer.PlayerGui.IA
    local c = game.Players.LocalPlayer.PlayerGui:FindFirstChildOfClass("InputContext")
    local dash = Instance.new("InputAction") dash.Name = "Dash" dash.Parent = c
    local b = Instance.new("InputBinding") b.KeyCode = Enum.KeyCode.Space b.PrimaryModifier = Enum.KeyCode.LeftControl b.SecondaryModifier = Enum.KeyCode.LeftShift b.Parent = dash
    local named = Instance.new("InputAction") named.Name = "Talk" named.Parent = c
    local nb = Instance.new("InputBinding") nb.KeyCode = Enum.KeyCode.T nb.DisplayName = "Talk" nb.Parent = named
    local function label(name, a, x, y) local l = Instance.new("InputActionLabel") l.Name = name l.InputAction = a l.Size = UDim2.fromOffset(200, 48) l.Position = UDim2.fromOffset(x, y)
      l.TextSize = 22 l.BackgroundColor3 = Color3.fromRGB(240, 236, 226) l.Parent = g return l end
    local ls = { label("LWave", c.Wave, 40, 420), label("LDash", dash, 260, 420), label("LWalk", c.Walk, 480, 420), label("LTalk", named, 40, 490), label("LNone", nil, 260, 490) }
    local o = {} for _, l in ls do table.insert(o, l.Name .. "=" .. l.ResolvedText) end print("labels", table.concat(o, ","))`, 3);
  check(all('labels')[0] === 'LWave=G,LDash=Ctrl + Shift + Space,LWalk=W / A / S / D,LTalk=Talk,LNone=', `InputActionLabel: ResolvedText for each (${all('labels')[0]})`);
  const drawn = await t.eval(() => { const out = {}; for (const [i, e] of window.studio.gui.els) if (i.ClassName === 'InputActionLabel') out[i.props.Name] = { text: e.span ? e.span.textContent : '', img: !!(e.img && e.img.style.display !== 'none' && /svg/.test(e.img.style.backgroundImage)) }; return out; });
  check(drawn.LDash && drawn.LDash.text === 'Ctrl + Shift + Space' && !drawn.LDash.img && drawn.LNone && drawn.LNone.text === '' && drawn.LNone.img, `drawn: the keys as text; no action, the placeholder image (${JSON.stringify(drawn)})`);
  if (t.shot) await t.golden('inputactionlabel');
  check(!logs().some(l => /error/i.test(l)), `no script errors (${logs().filter(l => /error/i.test(l)).join(' | ')})`);
  done();
}
