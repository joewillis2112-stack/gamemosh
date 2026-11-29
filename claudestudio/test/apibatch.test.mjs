// Batch of commonly used members (web/datamodel.js, luau/lib_callbacks.h), from Luau, against the creator docs:
// HttpService JSON / GUID / UrlEncode, the Value classes, RunService:BindToRenderStep, Instance:FindFirstDescendant /
// IsAncestorOf, Players:GetPlayerByUserId, Model:GetBoundingBox / GetExtentsSize / MoveTo, ContentProvider:PreloadAsync,
// GuiService:GetGuiInset.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const run = dm.service('RunService');
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); dm.fire(run, '__RenderStep', [1 / 60]); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));

vm.run('http', `
local H = game:GetService("HttpService")
print("enc", H:JSONEncode({ a = 1, b = { true, false, "x" } }))
print("arr", H:JSONEncode({ 1, 2, 3, k = "ignored" }), H:JSONEncode({}), H:JSONEncode(math.huge), H:JSONEncode("q\\"uote"))
local d = H:JSONDecode('{"name":"Bob","list":[1,2,{"deep":true}],"n":null}')
print("dec", d.name, #d.list, d.list[3].deep, d.n)
print("bad", pcall(function() return H:JSONDecode("{nope") end))
local cyc = {} cyc.self = cyc
print("cyc", pcall(function() return H:JSONEncode(cyc) end))
local g = H:GenerateGUID(); local g2 = H:GenerateGUID(false)
print("guid", #g, g:sub(1, 1), g:sub(-1), #g2, string.match(g2, "^%x+%-%x+%-4%x+%-[89AB]%x+%-%x+$") ~= nil, g ~= H:GenerateGUID())
print("url", H:UrlEncode("https://www.roblox.com/discover#/"))
print("http", pcall(function() return H:GetAsync("https://example.com") end))
`);
check(said('enc')[0] === '{"a":1,"b":[true,false,"x"]}' || said('enc')[0] === '{"b":[true,false,"x"],"a":1}', `JSONEncode: a dictionary as an object, an array as an array (${said('enc')[0]})`);
check(said('arr')[0] === '[1,2,3] [] inf "q\\"uote"', `"an array takes priority (string keys are ignored)"; {} is []; inf allowed; strings escaped (${said('arr')[0]})`);
check(said('dec')[0] === 'Bob 3 true nil', `JSONDecode to tables (${said('dec')[0]})`);
check(/^false/.test(said('bad')[0] || '') && /^false.*cyclic/.test(said('cyc')[0] || ''), 'invalid JSON and cyclic tables error');
check(said('guid')[0] === '38 { } 36 true true', `GenerateGUID: braced by default, a version 4 UUID, different each time (${said('guid')[0]})`);
check(said('url')[0] === 'https%3A%2F%2Fwww%2Eroblox%2Ecom%2Fdiscover%23%2F', `UrlEncode matches the docs' example (${said('url')[0]})`);
check(/^false/.test(said('http')[0] || ''), 'GetAsync errors (no HTTP)');

vm.run('values', `
local v = Instance.new("Vector3Value"); local got
v.Changed:Connect(function(x) got = x end)
v.Value = Vector3.new(1, 2, 3)
local c = Instance.new("CFrameValue"); c.Value = CFrame.new(4, 5, 6)
local col = Instance.new("Color3Value"); col.Value = Color3.new(1, 0, 0)
local b = Instance.new("BrickColorValue"); b.Value = BrickColor.new("Bright blue")
local cfg = Instance.new("Configuration")
task.defer(function() print("values", typeof(got), got and got.Y, c.Value.Y, col.Value.R, b.Value.Name, cfg.ClassName) end)
`);
frame(2);
check(said('values')[0] === 'Vector3 2 5 1 Bright blue Configuration', `Vector3Value (Changed with the new value), CFrameValue, Color3Value, BrickColorValue, Configuration (${said('values')[0]})`);

vm.run('bind', `
local R = game:GetService("RunService")
_G.order = {}
R:BindToRenderStep("late", 300, function(dt) table.insert(_G.order, "late") end)
R:BindToRenderStep("early", Enum.RenderPriority.Input.Value, function(dt) table.insert(_G.order, "early") end)
R:BindToRenderStep("bad", 200, function() error("oops") end)
`);
frame(1);
vm.run('b2', `print("bound", table.concat(_G.order, ",")) game:GetService("RunService"):UnbindFromRenderStep("early") _G.order = {}`);
frame(1);
vm.run('b3', `print("after", table.concat(_G.order, ","))`);
check(said('bound')[0] === 'early,late' && said('after')[0] === 'late', `BindToRenderStep: lower priority first, an erroring one doesn't stop the rest; Unbind removes it (${said('bound')[0]} / ${said('after')[0]})`);
check(out.some(l => l.startsWith('ERR') && /oops/.test(l)), "the bound function's error is reported");

vm.run('tree', `
local m = Instance.new("Model"); m.Name = "M"; m.Parent = workspace
local f = Instance.new("Folder", m); local deep = Instance.new("Part"); deep.Name = "Deep"; deep.Parent = f
print("tree", m:FindFirstDescendant("Deep") == deep, m:IsAncestorOf(deep), deep:IsAncestorOf(m), m:FindFirstDescendant("Nope"))
`);
check(said('tree')[0] === 'true true false nil', `FindFirstDescendant, IsAncestorOf (${said('tree')[0]})`);
const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42; dm.setParent(pl, dm.service('Players'));
vm.run('pid', `print("pid", game.Players:GetPlayerByUserId(42).Name, game.Players:GetPlayerByUserId(7))`);
check(said('pid')[0] === 'Ann nil', 'GetPlayerByUserId');

vm.run('model', `
local m = Instance.new("Model"); m.Name = "Car"; m.Parent = workspace
local a = Instance.new("Part"); a.Anchored = true; a.Size = Vector3.new(4, 2, 2); a.CFrame = CFrame.new(0, 10, 0); a.Parent = m
local b = Instance.new("Part"); b.Anchored = true; b.Size = Vector3.new(2, 2, 2); b.CFrame = CFrame.new(5, 10, 0); b.Parent = m
m.PrimaryPart = a
local cf, size = m:GetBoundingBox()
print("box", cf.X, cf.Y, size.X, size.Y, size.Z, m:GetExtentsSize().X)
local floor = Instance.new("Part"); floor.Anchored = true; floor.Size = Vector3.new(20, 1, 20); floor.CFrame = CFrame.new(0, 0, 30); floor.Parent = workspace
m:MoveTo(Vector3.new(0, 0, 30))  -- (into the floor: it rises until clear)
print("moved", a.Position.X, a.Position.Y, a.Position.Z, b.Position.X - a.Position.X)
m:MoveTo(Vector3.new(0, 50, -30))
print("moved2", a.Position.Y)
`);
check(said('box')[0] === '2 10 8 2 2 8', `GetBoundingBox: centre and size of both parts (x -2 to 6) in the PrimaryPart's frame; GetExtentsSize (${said('box')[0]})`);
check(said('moved')[0] === '0 1.5 30 5' && said('moved2')[0] === '50', `MoveTo: the PrimaryPart to the point, raised clear of the floor (bottom on its top), rigid; in the open it stays put (${said('moved')[0]} / ${said('moved2')[0]})`);

vm.run('misc', `
local inset1, inset2 = game:GetService("GuiService"):GetGuiInset()
game:GetService("ContentProvider"):PreloadAsync({ workspace })
print("misc", inset1.Y, inset2.Y)
`);
frame(2);
check(said('misc')[0] === '58 0', `PreloadAsync yields and comes back; GetGuiInset (0, 58) and (0, 0) (${said('misc')[0]})`);
const errs = out.filter(l => l.startsWith('ERR ') && !/oops/.test(l));
check(errs.length === 0, `no other script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
