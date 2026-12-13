// UI styling (web/uistyles.js, datamodel.js Style* classes; classes/Style*.yaml, Instance GetStyled), from Luau:
// - a StyleLink styles its parent's tree; a script reads the value set or the default, GetStyled what's shown;
// - a write takes the property back; ResetPropertyToDefault lets the style back; a property set before styling stays;
// - Priority (higher wins; equal, the later); tags, names, > with the root itself; :Hover; tokens (rule, sheet, derived;
//   a missing one leaves the property); derived sheets under the sheet's own rules; nested rules;
// - phantoms (::UICorner with its four corners, named ones); StyleQuery (a child's MaxSize, a phantom's MinSize, the
//   built-in @PreferredInputTouch); transitions; StyledPropertiesChanged; SetProperty's failures; SelectorError;
// - InsertStyleRule, SetStyleRules, GetStyleRules, SetDerives, GetDerives; Clone; unlinking.
import createLuau from '../web/luau.mjs';
import { DataModel, V2 } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const lua = src => { vm.run('t', src); vm.flush(); };
const ask = src => { out.length = 0; lua(`print(${src})`); return out.join('\n'); };
const restyle = () => { dm.styles.restyle(); vm.flush(); };
const inst = path => path.split('.').reduce((i, n) => i && i.children.find(c => c.props.Name === n), dm.game);

lua(`
local RS, SG = game:GetService("ReplicatedStorage"), game:GetService("StarterGui")
local function new(cls, props, parent) local i = Instance.new(cls) for k, v in props do i[k] = v end i.Parent = parent return i end
_G.new = new
_G.sheet = new("StyleSheet", { Name = "Core" }, RS)
_G.gui = new("ScreenGui", { Name = "Hud" }, SG)
_G.f = new("Frame", { Name = "Panel" }, _G.gui)
_G.set = new("Frame", { Name = "Set", BackgroundColor3 = Color3.new(0, 0, 1) }, _G.gui)
_G.red = new("StyleRule", { Selector = "Frame" }, _G.sheet)
_G.red:SetProperty("BackgroundColor3", Color3.new(1, 0, 0))
new("StyleLink", { StyleSheet = _G.sheet }, _G.gui)`);
restyle();
const P = inst('StarterGui.Hud.Panel');
check(ask('_G.f.BackgroundColor3') === ask('Instance.new("Frame").BackgroundColor3') && ask('_G.f:GetStyled("BackgroundColor3")') === '1, 0, 0' && P.props.BackgroundColor3.r === 1,
  `a linked rule: the script reads the default, GetStyled and the screen the style (${ask('_G.f.BackgroundColor3')} / ${ask('_G.f:GetStyled("BackgroundColor3")')})`);
check(ask('_G.f:IsPropertyModified("BackgroundColor3")') === 'false', 'a styled property is not modified');
check(ask('_G.set:GetStyled("BackgroundColor3")') === '0, 0, 1', 'a property set before styling keeps its value (modified: the style skips it)');
lua('_G.f.BackgroundColor3 = Color3.new(0, 1, 0)');
check(ask('_G.f.BackgroundColor3, _G.f:GetStyled("BackgroundColor3")') === '0, 1, 0 0, 1, 0' && P.props.BackgroundColor3.g === 1, 'a script\'s write takes the property back from the style');
restyle();
check(ask('_G.f:GetStyled("BackgroundColor3")') === '0, 1, 0', 'and the style stays off it');
lua('_G.f:ResetPropertyToDefault("BackgroundColor3")');
restyle();
check(ask('_G.f:GetStyled("BackgroundColor3")') === '1, 0, 0', 'ResetPropertyToDefault: the style is back');

// Priority, tags, names, the root.
lua(`_G.green = _G.new("StyleRule", { Selector = "Frame", Priority = 5 }, _G.sheet); _G.green:SetProperty("BackgroundColor3", Color3.new(0, 1, 0))
_G.blue = _G.new("StyleRule", { Selector = "Frame" }, _G.sheet); _G.blue:SetProperty("BackgroundColor3", Color3.new(0, 0, 1))`);
restyle();
check(ask('_G.f:GetStyled("BackgroundColor3")') === '0, 1, 0', 'the higher Priority wins');
lua('_G.green.Priority = 0');
restyle();
check(ask('_G.f:GetStyled("BackgroundColor3")') === '0, 0, 1', 'at equal priority the later rule wins');
lua(`_G.green:Destroy(); _G.blue:Destroy()
_G.b = _G.new("TextButton", { Name = "Ok" }, _G.f); _G.b:AddTag("Btn")
_G.t = _G.new("TextLabel", { Name = "Title" }, _G.gui)
local r = _G.new("StyleRule", { Selector = ".Btn" }, _G.sheet); r:SetProperty("TextSize", 30)
local r2 = _G.new("StyleRule", { Selector = "#Title" }, _G.sheet); r2:SetProperty("TextSize", 40)
local r3 = _G.new("StyleRule", { Selector = "ScreenGui > TextLabel" }, _G.sheet); r3:SetProperty("TextTransparency", 0.5)
local r4 = _G.new("StyleRule", { Selector = "ScreenGui" }, _G.sheet); r4:SetProperty("DisplayOrder", 7)`);
restyle();
check(ask('_G.b:GetStyled("TextSize"), _G.t:GetStyled("TextSize"), _G.t:GetStyled("TextTransparency"), _G.gui:GetStyled("DisplayOrder"), _G.gui.DisplayOrder') === '30 40 0.5 7 0',
  `.Tag, #Name, "ScreenGui > TextLabel" with the root as the parent, the root itself (${ask('_G.b:GetStyled("TextSize"), _G.t:GetStyled("TextSize"), _G.t:GetStyled("TextTransparency"), _G.gui:GetStyled("DisplayOrder"), _G.gui.DisplayOrder')})`);

// :Hover, StyledPropertiesChanged, a transition.
lua(`local h = _G.new("StyleRule", { Selector = ".Btn:Hover" }, _G.sheet); h:SetProperty("TextSize", 50)
h:SetPropertyTransition("TextSize", TweenInfo.new(1, Enum.EasingStyle.Linear))
_G.styledN, _G.sizeN = 0, 0
_G.b.StyledPropertiesChanged:Connect(function() _G.styledN += 1 end)
_G.b:GetStyledPropertyChangedSignal("TextSize"):Connect(function() _G.sizeN += 1 end)
_G.changedN = 0; _G.b:GetPropertyChangedSignal("TextSize"):Connect(function() _G.changedN += 1 end)`);
restyle();
const B = inst('StarterGui.Hud.Panel.Ok');
dm.set(B, 'GuiState', 'Hover'); restyle();
dm.styles.step(0.5);
check(Math.abs(B.props.TextSize - 40) < 1e-6 && ask('_G.b.TextSize') === ask('Instance.new("TextButton").TextSize'), `:Hover with a 1 s linear transition: halfway after 0.5 s (${B.props.TextSize}); scripts still read the default`);
dm.styles.step(0.6); vm.flush();
check(B.props.TextSize === 50 && ask('_G.styledN > 0, _G.sizeN > 0, _G.changedN') === 'true true 0', `then there; StyledPropertiesChanged and GetStyledPropertyChangedSignal fired, Changed didn't (${ask('_G.styledN, _G.sizeN, _G.changedN')})`);
dm.set(B, 'GuiState', 'Idle'); restyle(); dm.styles.step(2);
check(B.props.TextSize === 30, `out of Hover: back to the .Btn style (${B.props.TextSize})`);

// Tokens and derived sheets.
lua(`_G.sheet:SetAttribute("Accent", Color3.new(1, 1, 0))
local r = _G.new("StyleRule", { Selector = "TextLabel" }, _G.sheet); r:SetProperty("TextColor3", "$Accent"); r:SetProperty("BackgroundTransparency", "$Missing")
_G.base = _G.new("StyleSheet", { Name = "Base" }, game:GetService("ReplicatedStorage"))
_G.base:SetAttribute("Gap", 4); _G.base:SetAttribute("Accent2", "$Gap")
local b1 = _G.new("StyleRule", { Selector = "TextLabel" }, _G.base); b1:SetProperty("TextColor3", Color3.new(0, 0, 0)); b1:SetProperty("TextStrokeTransparency", 0.25); b1:SetProperty("LineHeight", "$Accent2")
_G.sheet:SetDerives({ _G.base })`);
restyle();
check(ask('_G.t:GetStyled("TextColor3"), _G.t:GetStyled("TextStrokeTransparency"), _G.t:GetStyled("LineHeight"), _G.t:GetStyled("BackgroundTransparency")') === '1, 1, 0 0.25 4 0',
  `a sheet token; a derived sheet's rule (under the sheet's own) and its token through another token; a missing token leaves the property (${ask('_G.t:GetStyled("TextColor3"), _G.t:GetStyled("TextStrokeTransparency"), _G.t:GetStyled("LineHeight"), _G.t:GetStyled("BackgroundTransparency")')})`);
lua('_G.sheet:SetAttribute("Accent", Color3.new(0, 1, 1))');
restyle();
check(ask('_G.t:GetStyled("TextColor3")') === '0, 1, 1', 'changing the token restyles');
check(ask('#_G.sheet:GetDerives(), _G.sheet:GetDerives()[1] == _G.base, #_G.sheet:GetChildren()') === '1 true ' + (dm.styles && inst('ReplicatedStorage.Core').children.length), 'SetDerives makes a StyleDerive; GetDerives lists the sheet');

// Nested rules.
lua(`_G.menu = _G.new("Frame", { Name = "Menu" }, _G.gui)
_G.mb = _G.new("TextButton", { Name = "Play" }, _G.menu)
_G.deep = _G.new("TextButton", { Name = "Deep" }, _G.new("Frame", { Name = "Inner" }, _G.menu))
local m = _G.new("StyleRule", { Selector = "#Menu" }, _G.sheet)
local c = _G.new("StyleRule", { Selector = "> TextButton" }, m); c:SetProperty("TextSize", 21)
local h = _G.new("StyleRule", { Selector = ":Press" }, c); h:SetProperty("TextSize", 22)`);
restyle();
check(ask('_G.mb:GetStyled("TextSize"), _G.deep:GetStyled("TextSize")') === `21 ${ask('Instance.new("TextButton").TextSize')}`, 'a nested "> TextButton" under "#Menu": its child buttons, not deeper ones');
dm.set(inst('StarterGui.Hud.Menu.Play'), 'GuiState', 'Press'); restyle();
check(ask('_G.mb:GetStyled("TextSize")') === '22', 'a nested ":Press" under that narrows to the pressed button');

// Phantoms.
lua(`local r = _G.new("StyleRule", { Selector = "#Menu::UICorner" }, _G.sheet); r:SetProperty("CornerRadius", UDim.new(0, 12))
local s1 = _G.new("StyleRule", { Selector = "#Menu::UIStroke #Outer" }, _G.sheet); s1:SetProperty("Thickness", 3)
local s2 = _G.new("StyleRule", { Selector = "#Menu::UIStroke #Inner" }, _G.sheet); s2:SetProperty("Thickness", 1)`);
restyle();
const M = inst('StarterGui.Hud.Menu'), ph = M.phantoms || [];
check(ph.length === 3 && ph[0].ClassName === 'UICorner' && ph[0].props.TopLeftRadius.o === 12 && ask('#_G.menu:GetChildren(), _G.menu:FindFirstChildOfClass("UICorner")') === '2 nil',
  `::UICorner makes a phantom (its four corners too); two named UIStrokes; scripts don't see them (${ph.map(p => p.ClassName + ':' + p.props.Name).join(' ')})`);
check(ask('_G.menu:GetStyled("CornerRadius", "::UICorner"), _G.menu:GetStyled("Thickness", "::UIStroke #Outer"), _G.f:GetStyled("CornerRadius", "::UICorner")') === '0, 12 3 0, 8',
  'GetStyled with a phantom selector; one the styles make none of reads its class\'s default');

// StyleQuery: a child with MaxSize, a phantom with MinSize, a built-in.
lua(`local q = _G.new("StyleQuery", { Name = "Small" }, _G.f); q:SetCondition("MaxSize", Vector2.new(200, 200)); q:SetCondition("Size", 3)
_G.q = q
local r = _G.new("StyleRule", { Selector = "Frame@Small" }, _G.sheet); r:SetProperty("BackgroundTransparency", 0.75)
local w = _G.new("StyleRule", { Selector = "ScreenGui::StyleQuery #Wide" }, _G.sheet); w:SetProperty("MinSize", Vector2.new(1000, 0))
local wr = _G.new("StyleRule", { Selector = "ScreenGui@Wide" }, _G.sheet); wr:SetProperty("DisplayOrder", 9)
local t = _G.new("StyleRule", { Selector = "TextLabel@PreferredInputTouch" }, _G.sheet); t:SetProperty("TextScaled", true)`);
P.props.AbsoluteSize = new V2(100, 100); inst('StarterGui.Hud').props.AbsoluteSize = new V2(800, 600); dm.styles.touch(); restyle();
check(ask('_G.q.IsActive, _G.f:GetStyled("BackgroundTransparency"), _G.q:GetConditions().MaxSize, _G.q:GetCondition("Size")') === 'true 0.75 200, 200 nil', `a StyleQuery child with MaxSize: active under it; @Small matches; an invalid condition is ignored (${ask('_G.q.IsActive, _G.f:GetStyled("BackgroundTransparency")')})`);
P.props.AbsoluteSize = new V2(300, 100); restyle();
check(ask('_G.q.IsActive, _G.f:GetStyled("BackgroundTransparency")') === 'false 0', 'wider than MaxSize: inactive, the style goes (size queries are looked at each frame)');
check(ask('_G.gui:GetStyled("DisplayOrder")') === '7', 'a phantom StyleQuery with MinSize 1000: inactive at 800 wide');
inst('StarterGui.Hud').props.AbsoluteSize = new V2(1200, 600); restyle();
check(ask('_G.gui:GetStyled("DisplayOrder")') === '9', 'active at 1200: @Wide matches');
check(ask('_G.t:GetStyled("TextScaled")') === 'false', 'built-in @PreferredInputTouch: not with a keyboard');
dm.set(dm.service('UserInputService'), 'PreferredInput', 'Touch'); restyle();
check(ask('_G.t:GetStyled("TextScaled")') === 'true', 'and with touch');

// The rule API's edges.
out.length = 0;
lua(`local r = Instance.new("StyleRule"); r:SetProperty("BkColor", Color3.new()); _G.bad = r:GetProperty("BkColor")`);
check(ask('_G.bad') === 'nil' && out.length === 1, `an invalid name silently fails (${out.join(' | ')})`);
out.length = 0;
lua(`local r = Instance.new("StyleRule"); r:SetProperty("AnchorPoint", CFrame.new()); print(r:GetProperty("AnchorPoint"))`);
check(out.includes('nil') && out.some(l => /^ERR .*AnchorPoint expects Vector2/.test(l)) && !out.some(l => /stack|Script/.test(l)), `a wrong type: an error in the output, the script goes on (${out.join(' | ')})`);
out.length = 0;
lua(`local r = Instance.new("StyleRule"); r:SetProperties({ AnchorPoint = Vector2.new(0.5, 0), BackgroundColor3 = "$Tok" })
print(r:GetProperty("AnchorPoint"), r:GetProperty("BackgroundColor3"))
r:SetDefaultPropertyTransition(TweenInfo.new(0.2)); print(r:GetDefaultPropertyTransition() ~= nil, r:GetPropertyTransitions()["*"] ~= nil)
r:SetPropertyTransitions({ TextSize = TweenInfo.new(1) }); print(r:GetDefaultPropertyTransition() == nil, r:GetPropertyTransitions().TextSize ~= nil)`);
check(out.join(' | ') === '0.5, 0 $Tok | true true | true true', `SetProperties (a token too); the default transition is "*"; SetPropertyTransitions replaces them (${out.join(' | ')})`);
lua(`_G.broken = _G.new("StyleRule", { Selector = "Frame >" }, _G.sheet)`);
restyle();
check(/expected/.test(ask('_G.broken.SelectorError')) && ask('_G.red.SelectorError') === '', `an invalid Selector: SelectorError says why (${ask('_G.broken.SelectorError')})`);
check(/read only/.test(ask('pcall(function() _G.broken.SelectorError = "x" end)')), 'SelectorError is read-only');

// InsertStyleRule, SetStyleRules, GetStyleRules.
lua(`_G.s2 = Instance.new("StyleSheet")
local a, b, c = Instance.new("StyleRule"), Instance.new("StyleRule"), Instance.new("StyleRule")
a.Name, b.Name, c.Name = "A", "B", "C"
_G.rc = 0; _G.s2.StyleRulesChanged:Connect(function() _G.rc += 1 end)
_G.s2:InsertStyleRule(a); _G.s2:InsertStyleRule(b); _G.s2:InsertStyleRule(c, -1)
local n = {} for _, r in _G.s2:GetStyleRules() do table.insert(n, r.Name .. r.Priority) end
_G.order = table.concat(n, " ")
_G.s2:SetStyleRules({ b, a })
local m = {} for _, r in _G.s2:GetStyleRules() do table.insert(m, r.Name .. r.Priority) end
_G.order2 = table.concat(m, " ") .. " C:" .. tostring(c.Parent)`);
check(ask('_G.order, _G.order2, _G.rc') === 'C-1 A0 B1 B0 A1 C:nil 4', `InsertStyleRule ranks after the others (or at the given priority); SetStyleRules sets the list in order; StyleRulesChanged (${ask('_G.order, _G.order2, _G.rc')})`);

// The place file: what scripts see, and the rules' properties, transitions and a query's conditions.
{
  const file = JSON.parse(JSON.stringify(savePlace(dm))), dm2 = new DataModel();
  loadPlace(dm2, file);
  const find = (root, pred) => { const st = [root]; while (st.length) { const i = st.pop(); if (pred(i)) return i; st.push(...i.children); } return null; };
  const f2 = find(dm2.game, i => i.props.Name === 'Panel'), red2 = find(dm2.game, i => i.ClassName === 'StyleRule' && i.props.Selector === 'Frame');
  const hov2 = find(dm2.game, i => i.ClassName === 'StyleRule' && i.props.Selector === '.Btn:Hover'), q2 = find(dm2.game, i => i.ClassName === 'StyleQuery');
  const T = hov2 && hov2.transitions && hov2.transitions.get('TextSize');
  check(f2 && f2.props.BackgroundColor3.r !== 1 && red2 && red2.styleProps.get('BackgroundColor3').r === 1 && T && T.time === 1 && T.style === 'Linear' && q2 && q2.conditions.get('MaxSize').x === 200,
    'saved and loaded: the frame\'s own colour (not the style\'s), a rule\'s properties and transition, a query\'s conditions');
}

// Clone and unlinking.
lua('_G.copy = _G.f:Clone(); _G.copy.Parent = workspace');
check(ask('_G.copy.BackgroundColor3') === ask('Instance.new("Frame").BackgroundColor3') && ask('_G.red:Clone():GetProperty("BackgroundColor3")') === '1, 0, 0', 'Clone copies what scripts see, not the style; a cloned rule keeps its properties');
lua('_G.gui:FindFirstChildOfClass("StyleLink"):Destroy()');
restyle();
check(ask('_G.f:GetStyled("BackgroundColor3")') === ask('Instance.new("Frame").BackgroundColor3') && P.props.BackgroundColor3.r !== 1 && !(M.phantoms || []).length, 'the link gone: the styles and phantoms go');
check(!out.some(l => l.startsWith('ERR ') && !/AnchorPoint expects/.test(l)), 'no script errors: ' + out.filter(l => l.startsWith('ERR ')).join(' | '));

console.log(fails ? fails + ' FAILED' : 'PASS');
process.exit(fails ? 1 : 0);
