// InputActionLabel (classes/InputActionLabel.yaml) from Luau, without the page: what it resolves its InputAction's
// preferred binding to, in the docs' order: the binding's DisplayImage (ResolvedImageContent), else its DisplayName, else
// the keys, modifiers first, joined " + " ("Ctrl + Shift + Space"); a placeholder (both empty) with no action or no
// binding for the device; the device switching to a gamepad picks the gamepad's binding; defaults; read-only readouts.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = src => vm.run('ial', src);
run(`
local l = Instance.new("InputActionLabel")
print("defaults", l.TextSize, l.TextColor3 == Color3.new(27/255, 42/255, 53/255), l.ImageColor3 == Color3.new(1, 1, 1), l.TextXAlignment.Name, l.TextYAlignment.Name, l.TextWrapped, l.InputAction)
print("none", "[" .. l.ResolvedText .. "]", tostring(l.ResolvedImageContent))
local ctx = Instance.new("InputContext") ctx.Parent = game:GetService("ReplicatedStorage")
local a = Instance.new("InputAction") a.Name = "Dash" a.Parent = ctx
l.InputAction = a
print("nobinding", "[" .. l.ResolvedText .. "]")
local b = Instance.new("InputBinding") b.KeyCode = Enum.KeyCode.Space b.PrimaryModifier = Enum.KeyCode.LeftControl b.SecondaryModifier = Enum.KeyCode.LeftShift b.Parent = a
print("keys", l.ResolvedText)
local b2 = Instance.new("InputBinding") b2.KeyCode = Enum.KeyCode.ButtonX b2.Parent = a
local e = Instance.new("InputAction") e.Name = "Use" e.Parent = ctx
local eb = Instance.new("InputBinding") eb.KeyCode = Enum.KeyCode.E eb.Parent = e
local l2 = Instance.new("InputActionLabel") l2.InputAction = e
print("one", l2.ResolvedText)
eb.DisplayName = "Use it"
print("named", l2.ResolvedText)
eb.DisplayImage = Content.fromUri("https://example.com/use.png")
print("image", "[" .. l2.ResolvedText .. "]", tostring(l2.ResolvedImageContent))
local m = Instance.new("InputAction") m.Name = "Move" m.Type = Enum.InputActionType.Direction2D m.Parent = ctx
local mb = Instance.new("InputBinding") mb.Up = Enum.KeyCode.W mb.Down = Enum.KeyCode.S mb.Left = Enum.KeyCode.A mb.Right = Enum.KeyCode.D mb.Parent = m
local l3 = Instance.new("InputActionLabel") l3.InputAction = m
print("dir", l3.ResolvedText)
local ok, err = pcall(function() l.ResolvedText = "x" end)
print("ro", ok, err)
_G.l = l
`);
dm.service('UserInputService').props.PreferredInput = 'Gamepad';
run(`print("pad", _G.l.ResolvedText) _G.l.InputAction = nil print("cleared", "[" .. _G.l.ResolvedText .. "]")`);
check(said('defaults')[0] === '8 true true Center Center false nil', `defaults (${said('defaults')[0]})`);
check(said('none')[0] === '[] None', `no action: the placeholder, nothing resolved (${said('none')[0]})`);
check(said('nobinding')[0] === '[]', `an action with no binding: the placeholder (${said('nobinding')[0]})`);
check(said('keys')[0] === 'Ctrl + Shift + Space', `modifiers first, joined " + ", as the docs' example (${said('keys')[0]})`);
check(said('one')[0] === 'E', `one key (${said('one')[0]})`);
check(said('named')[0] === 'Use it', `the binding's DisplayName before the keys (${said('named')[0]})`);
check(said('image')[0] === '[] https://example.com/use.png', `its DisplayImage before both: image mode, ResolvedText empty (${said('image')[0]})`);
check(said('dir')[0] === 'W / A / S / D', `a directional binding: its keys, up, left, down, right (${said('dir')[0]})`);
check(/^false .*ResolvedText/.test(said('ro')[0] || ''), `ResolvedText is read-only (${said('ro')[0]})`);
check(said('pad')[0] === 'ButtonX', `on a gamepad, the gamepad's binding (${said('pad')[0]})`);
check(said('cleared')[0] === '[]', `InputAction nil: the placeholder again (${said('cleared')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).slice(0, 2).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
