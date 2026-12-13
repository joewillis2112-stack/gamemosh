// The Input Action System (web/inputactions.js, web/datamodel.js; classes/InputContext.yaml, InputAction.yaml,
// InputBinding.yaml), from Luau, with the devices fed as runtime/input.js feeds them:
// - a Bool action on a key: Pressed, StateChanged(true), GetState; Released on letting go; nothing twice;
// - a modifier must be held, and pressed first; a trigger past PressedThreshold, held until below ReleasedThreshold;
// - Direction2D from WASD (composite, clamped to length 1, scaled) and from a stick (dead zone); Direction1D Up - Down;
//   Direction3D Forward is -Z; MouseDelta for one frame;
// - contexts: a higher-priority Sink context keeps its keys from lower ones; same priority both hear it; Enabled false
//   ends a held action (Released) and hears nothing more; an action not Enabled is reset;
// - a Scriptable binding's Fire (an Automatic one's is an error, a mismatched state too); a GuiButton UIButton;
// - PreferredBinding follows UserInputService.PreferredInput; actions under StarterGui (templates) don't run.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { InputActions } from '../web/inputactions.js';

const out = [];
const dm = new DataModel();
const ia = new InputActions(dm);
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { ia.step(); t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } }; // (as play.js: input first, then scripts)
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));
const run = (name, src, n = 2) => { vm.run(name, src); frame(n); };
const press = (kc, v = 1) => { ia.key(kc, v); frame(1); };

run('setup', `local function ctx(name, pri, sink, parent) local c = Instance.new("InputContext") c.Name = name c.Priority = pri c.Sink = sink c.Parent = parent or workspace return c end
local function action(name, ty, parent) local a = Instance.new("InputAction") a.Name = name a.Type = ty a.Parent = parent
  a.Pressed:Connect(function() print("pressed", name) end) a.Released:Connect(function() print("released", name) end)
  a.StateChanged:Connect(function(v) print("state", name, typeof(v) == "Vector2" and string.format("%.2f,%.2f", v.X, v.Y) or typeof(v) == "Vector3" and string.format("%.2f,%.2f,%.2f", v.X, v.Y, v.Z) or tostring(v)) end)
  _G[name] = a return a end
local function bind(a, props) local b = Instance.new("InputBinding") for k, v in props do b[k] = v end b.Parent = a return b end
local game1 = ctx("Game", 1000, false)
bind(action("Jump", Enum.InputActionType.Bool, game1), { KeyCode = Enum.KeyCode.Space })
bind(action("Dash", Enum.InputActionType.Bool, game1), { KeyCode = Enum.KeyCode.E, PrimaryModifier = Enum.KeyCode.LeftShift })
bind(action("Aim", Enum.InputActionType.Bool, game1), { KeyCode = Enum.KeyCode.ButtonL2 })
local move = action("Move", Enum.InputActionType.Direction2D, game1)
bind(move, { Up = Enum.KeyCode.W, Down = Enum.KeyCode.S, Left = Enum.KeyCode.A, Right = Enum.KeyCode.D, Scale = 2 })
_G.stickBinding = bind(move, { KeyCode = Enum.KeyCode.Thumbstick1 })
bind(action("Zoom", Enum.InputActionType.Direction1D, game1), { Up = Enum.KeyCode.I, Down = Enum.KeyCode.O })
bind(action("Fly", Enum.InputActionType.Direction3D, game1), { Forward = Enum.KeyCode.Up, Backward = Enum.KeyCode.Down })
bind(action("Look", Enum.InputActionType.Direction2D, game1), { KeyCode = Enum.KeyCode.MouseDelta })
local menu = ctx("Menu", 2000, true)
bind(action("Confirm", Enum.InputActionType.Bool, menu), { KeyCode = Enum.KeyCode.E })
local side = ctx("Side", 1000, false)
bind(action("Interact", Enum.InputActionType.Bool, side), { KeyCode = Enum.KeyCode.F })
bind(action("Wave", Enum.InputActionType.Bool, game1), { KeyCode = Enum.KeyCode.F })
_G.scripted = bind(action("Auto", Enum.InputActionType.Bool, game1), { Type = Enum.InputBindingType.Scriptable })
local g = Instance.new("ScreenGui") g.Parent = game.Players local btn = Instance.new("TextButton") btn.Parent = g _G.btn = btn
bind(action("Tap", Enum.InputActionType.Bool, game1), { UIButton = btn })
local tmpl = ctx("Template", 1000, false, game:GetService("StarterGui"))
bind(action("Ghost", Enum.InputActionType.Bool, tmpl), { KeyCode = Enum.KeyCode.Space })
print("ready")`);
check(last('ready') === '' || said('ready').length === 1, 'set up');

press('Space');
check(said('pressed').join() === 'Jump' && said('state').join() === 'Jump true', `Space: Jump's Pressed and StateChanged(true) only; the StarterGui template's action doesn't run (${said('pressed')} | ${said('state')})`);
run('gs', `print("gs", _G.Jump:GetState(), _G.Zoom:GetState(), typeof(_G.Move:GetState()))`);
check(last('gs') === 'true 0 Vector2', `GetState: true; a Direction1D's 0; a Direction2D's a Vector2 (${last('gs')})`);
press('Space', 1); press('Space', 0);
check(said('pressed').length === 1 && said('released').join() === 'Jump' && last('state') === 'Jump false', `held again: nothing; let go: Released, StateChanged(false) (${said('released')})`);

press('E');
check(!said('pressed').includes('Dash'), 'E alone: not Dash (no Shift)');
check(last('pressed') === 'Confirm', `E: the higher-priority Menu context's Confirm (${said('pressed')})`);
press('E', 0); press('LeftShift'); press('E');
check(!said('pressed').includes('Dash'), 'Shift then E: Dash still not, because Menu Sinks E');
press('E', 0); press('LeftShift', 0);
run('nosink', `workspace.Menu.Sink = false`);
press('E'); press('E', 0); press('LeftShift'); press('E');
check(said('pressed').filter(x => x === 'Dash').length === 1, `Sink off: Shift then E is Dash (${said('pressed')})`);
press('E', 0); press('LeftShift', 0);
press('E'); press('LeftShift');
check(said('pressed').filter(x => x === 'Dash').length === 1, 'E then Shift: not Dash (the modifier must come first)');
press('E', 0); press('LeftShift', 0);

press('F'); press('F', 0);
check(said('pressed').includes('Interact') && said('pressed').includes('Wave'), `two contexts of the same Priority both hear F (${said('pressed')})`);

press('ButtonL2', 0.4);
check(!said('pressed').includes('Aim'), 'a trigger at 0.4: not past PressedThreshold 0.5');
press('ButtonL2', 0.6);
check(said('pressed').filter(x => x === 'Aim').length === 1, 'at 0.6: Aim pressed');
press('ButtonL2', 0.3);
check(!said('released').includes('Aim'), 'back to 0.3: still held (ReleasedThreshold 0.2)');
press('ButtonL2', 0.1);
check(said('released').includes('Aim'), 'below 0.2: released');

press('W'); press('D');
const mv = said('state').filter(s => s.startsWith('Move '));
check(mv.join('|') === 'Move 0.00,2.00|Move 1.41,1.41', `WASD: up (x Scale 2), then up and right clamped to length 1 before Scale (${mv.join(' | ')})`);
press('W', 0); press('D', 0);
ia.stick('Thumbstick1', 0.05, 0); frame(1);
check(said('state').filter(s => s.startsWith('Move ')).pop() === 'Move 0.00,0.00', 'a stick inside the dead zone: nothing');
ia.stick('Thumbstick1', 1, 0); frame(1);
check(said('state').filter(s => s.startsWith('Move ')).pop() === 'Move 1.00,0.00', 'the stick right: (1, 0)');
ia.stick('Thumbstick1', 0, 0); frame(1);
press('W'); ia.stick('Thumbstick1', 1, 0); frame(1); ia.stick('Thumbstick1', 0, 0); frame(1); press('W', 0);
const both = said('state').filter(s => s.startsWith('Move ')).slice(-4);
check(both.join('|') === 'Move 0.00,2.00|Move 1.00,0.00|Move 0.00,2.00|Move 0.00,0.00', `two bindings at once: the one that changed last drives it, then the other again (${both.join(' | ')})`);
press('I'); press('I', 0); press('O');
check(said('state').filter(s => s.startsWith('Zoom ')).join('|') === 'Zoom 1|Zoom 0|Zoom -1', `Direction1D: Up 1, Down -1 (${said('state').filter(s => s.startsWith('Zoom '))})`);
press('O', 0);
press('Up');
check(said('state').filter(s => s.startsWith('Fly ')).pop() === 'Fly 0.00,0.00,-1.00', `Direction3D: Forward is -Z (${said('state').filter(s => s.startsWith('Fly ')).pop()})`);
press('Up', 0);
ia.mouseMove(4, 3); frame(2);
const look = said('state').filter(s => s.startsWith('Look '));
check(look.join('|') === 'Look 4.00,-3.00|Look 0.00,0.00', `MouseDelta: the frame's movement (Y up), then zero (${look.join(' | ')})`);

// Turning things off.
press('Space');
run('off', `workspace.Game.Enabled = false`);
check(said('released').filter(x => x === 'Jump').length === 2, 'a context turned off while Space is held: Jump ends (Released)');
press('Space', 0); press('Space');
check(said('pressed').filter(x => x === 'Jump').length === 2, 'and hears nothing more (Jump pressed twice in all, both before)');
press('Space', 0);
run('on', `workspace.Game.Enabled = true`);

// Scriptable bindings, UIButton, PreferredBinding.
run('scr', `_G.scripted:Fire(true) _G.scripted:Fire(true)
print("e1", pcall(function() _G.stickBinding:Fire(Vector2.new(1, 0)) end))
print("e2", pcall(function() _G.scripted:Fire(1) end))`);
check(said('pressed').filter(x => x === 'Auto').length === 1, 'a Scriptable binding Fire(true): Pressed once (the same state again: nothing)');
check(/^false.*Scriptable/.test(last('e1') || '') && /^false.*boolean/.test(last('e2') || ''), `Fire on an Automatic binding, or with the wrong type, is an error (${last('e1')} | ${last('e2')})`);
const btn = (() => { let b = null; const walk = i => { for (const c of i.children) { if (c.ClassName === 'TextButton') b = c; walk(c); } }; walk(dm.game); return b; })();
ia.uiButton(btn, true); frame(1); ia.uiButton(btn, false); frame(1);
check(said('pressed').includes('Tap') && said('released').includes('Tap'), 'a UIButton held: Tap pressed, then released');
run('pref', `print("pref", _G.Move.PreferredBinding and _G.Move.PreferredBinding.KeyCode.Name, _G.Move.PreferredBinding and _G.Move.PreferredBinding.Up.Name)`);
dm.set(dm.service('UserInputService'), 'PreferredInput', 'Gamepad'); frame(2);
run('pref2', `print("pref2", _G.Move.PreferredBinding and _G.Move.PreferredBinding.KeyCode.Name)`);
check(last('pref') === 'None W' && last('pref2') === 'Thumbstick1', `PreferredBinding: the WASD binding on keyboard, the stick on a gamepad (${last('pref')}, ${last('pref2')})`);
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
