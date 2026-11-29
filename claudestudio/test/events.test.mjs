// BindableEvent, BindableFunction, RemoteEvent, UnreliableRemoteEvent, RemoteFunction (web/datamodel.js,
// luau/lib_callbacks.h) against the creator docs (mashup-research/ROBLOX_EVENTS_2026-11-28.md):
// copied arguments (new tables, no metatable, non-string keys as strings, functions nil); Invoke yielding until a
// callback is set and while it runs, its results and errors; callback members not readable; RemoteEvent messages kept
// until a handler connects, UnreliableRemoteEvent's dropped; server-only instances nil on the client.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const players = dm.service('Players'), pl = new Instance(dm, 'Player');
pl.props.Name = 'Tester'; dm.setParent(pl, players); players.props.LocalPlayer = pl;
let t = 0;
const step = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; vm.step(t); } };
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));

vm.run('bindable', `
local be = Instance.new("BindableEvent")
local orig = setmetatable({ x = 1, [workspace] = 2, f = function() end, list = { 10, 20 } }, { __index = function() return "meta" end })
be.Event:Connect(function(a, b, tbl, gap, inst, n)
  print("be", a, b, tbl == orig, tbl.x, tbl.Workspace, tbl.f, tbl.list[2], getmetatable(tbl), tbl.missing, gap, inst == workspace, n, select("#", a, b, tbl, gap, inst, n))
end)
be:Fire(1, "two", orig, nil, workspace, 6)
print("fired") -- (Fire doesn't yield)
`);
step(2);
check(said('fired').length === 1 && said('be')[0] === '1 two false 1 2 nil 20 nil nil nil true 6 6',
  `BindableEvent: Fire doesn't yield; the handler gets a copy (not the same table, no metatable, the Workspace key as "Workspace", the function nil), nil kept in place, the Instance itself (${said('be')[0]})`);

vm.run('invoke', `
local bf = Instance.new("BindableFunction")
_G.bf = bf
task.spawn(function() local a, b = bf:Invoke(2, 3) print("early", a, b) end) -- before any callback: it waits
print("waiting")
local ok, err = pcall(function() return bf.OnInvoke end)
print("read", ok, err)
ok, err = pcall(function() bf.OnInvoke = 5 end)
print("nonfn", ok)
ok, err = pcall(function() workspace.Name = function() end end)
print("propfn", ok, err)
`);
step(2);
check(said('waiting').length === 1 && said('early').length === 0, 'Invoke before a callback is set: the invoker waits');
check(/^false .*OnInvoke is a callback member of BindableFunction; you can only set the callback value, get is not available/.test(said('read')[0] || ''), `reading OnInvoke errors as Roblox's (${said('read')[0]})`);
check(said('nonfn')[0] === 'false' && /got function/.test(said('propfn')[0] || ''), `OnInvoke = 5 errors; a function into a string property errors "got function" (${said('propfn')[0]})`);
vm.run('set', `
_G.bf.OnInvoke = function(a, b) return a + b, { k = a } end
`);
step(2);
check(said('early')[0] === '5 table: ' + (said('early')[0] || '').split('table: ')[1] && /^5 table/.test(said('early')[0] || ''), `setting OnInvoke resumes the waiting invoker with its results (${said('early')[0]})`);
vm.run('invoke2', `
local bf = _G.bf
bf.OnInvoke = function(x) task.wait(0.1) return x * 10 end -- (the last one set runs)
local t0 = os.clock()
task.spawn(function() print("slow", bf:Invoke(4)) end)
print("after spawn")
bf.Name = "Fn"
local e = Instance.new("BindableFunction")
e.OnInvoke = function() error("boom") end
local ok, err = pcall(function() return e:Invoke() end)
print("err", ok, string.find(tostring(err), "boom") ~= nil)
local p = Instance.new("Part")
print("notmember", pcall(function() return p:Invoke() end))
`);
check(said('slow').length === 0 && said('after spawn').length === 1, 'a callback that yields: the invoker yields with it');
step(12);
check(said('slow')[0] === '40', `then gets its result (${said('slow')[0]})`);
check(said('err')[0] === 'false true', `an error in OnInvoke reaches the invoker (${said('err')[0]})`);
check(/^false\s.*Invoke is not a valid member of Part/.test(said('notmember')[0] || ''), `Part:Invoke isn't a member (${said('notmember')[0]})`);

vm.run('remote', `
local rs = game:GetService("ReplicatedStorage")
local re = Instance.new("RemoteEvent"); re.Name = "Ping"; re.Parent = rs
re:FireServer("first", { 1, 2 })  -- nothing listens yet: kept
re:FireServer("second")
local secret = Instance.new("Part"); secret.Name = "Secret"; secret.Parent = game:GetService("ServerStorage")
re.OnClientEvent:Connect(function(...) print("client", select("#", ...), ...) end)
re:FireAllClients("all", secret, workspace)
re:FireClient(game.Players.LocalPlayer, "one")
print("fc", pcall(function() re:FireClient(workspace, "x") end))
task.delay(0.05, function()
  re.OnServerEvent:Connect(function(player, a, b) print("server", player.Name, a, type(b) == "table" and #b or b) end)
end)
local ur = Instance.new("UnreliableRemoteEvent"); ur.Parent = rs
ur:FireServer("lost")
ur.OnServerEvent:Connect(function(player, a) print("unreliable", a) end)
ur:FireServer("got")
`);
step(10);
check(said('client').join('|') === '3 all nil Workspace|1 one', `FireAllClients / FireClient reach OnClientEvent; a ServerStorage part arrives nil (${said('client').join('|')})`);
check(/^false\s.*FireClient: player argument must be a Player object/.test(said('fc')[0] || ''), 'FireClient needs a Player');
check(said('server').join('|') === 'Tester first 2|Tester second nil', `FireServer before anything listened: kept and delivered in order, with the player first (${said('server').join('|')})`);
check(said('unreliable').join('|') === 'got', `UnreliableRemoteEvent: fired with nothing connected is dropped (${said('unreliable').join('|')})`);

vm.run('rf', `
local rf = Instance.new("RemoteFunction")
rf.OnServerInvoke = function(player, a) return player.Name .. ":" .. a end
print("rfs", rf:InvokeServer("hi"))
rf.OnClientInvoke = function(a) if a == "bad" then error("client broke") end return a .. "!" end
print("rfc", rf:InvokeClient(game.Players.LocalPlayer, "yo"))
print("rfe", pcall(function() return rf:InvokeClient(game.Players.LocalPlayer, "bad") end))
rf:Destroy() -- (its callbacks go with it)
print("destroyed")
`);
step(2);
check(said('rfs')[0] === 'Tester:hi' && said('rfc')[0] === 'yo!', `RemoteFunction: InvokeServer gets OnServerInvoke(player, ...)'s result, InvokeClient OnClientInvoke's (${said('rfs')[0]}, ${said('rfc')[0]})`);
check(/^false/.test(said('rfe')[0] || '') && /client broke/.test(said('rfe')[0] || ''), `"If the client throws an error, the server throws the error too" (${said('rfe')[0]})`);
check(said('destroyed').length === 1, 'destroying one with callbacks set is fine');
// Instance.AncestryChanged / DescendantAdded / DescendantRemoving (classes/Instance.yaml).
vm.run('tree', `
local log = {} _G.treelog = log
local function mark() task.wait() table.insert(log, "|") end
local f = Instance.new("Folder") f.Name = "F" f.Parent = workspace
local m = Instance.new("Model") m.Name = "M"
local p = Instance.new("Part") p.Name = "P" p.Parent = m
f.DescendantAdded:Connect(function(d) table.insert(log, "add:" .. d.Name) end)
f.DescendantRemoving:Connect(function(d) table.insert(log, "rem:" .. d.Name .. ":" .. tostring(d.Parent and d.Parent.Name)) end)
workspace.DescendantAdded:Connect(function(d) if d.Name == "M" then table.insert(log, "wsadd:M") end end)
p.AncestryChanged:Connect(function(child, parent) table.insert(log, "anc:" .. child.Name .. ":" .. (parent and parent.Name or "nil")) end)
m.Parent = f
mark()
local g = Instance.new("Folder") g.Name = "G" g.Parent = f
m.Parent = g -- (still in F: no add or remove there)
mark()
m.Parent = nil
`);
step(4);
vm.run('tree2', `print("tree", table.concat(_G.treelog, " "))`);
step(1);
// (Handlers run deferred, as under Roblox's default SignalBehavior Deferred: by then M's Parent is nil.)
check(said('tree')[0] === 'add:M add:P wsadd:M anc:M:F | add:G anc:M:G | rem:M:nil rem:P:M anc:M:nil',
  `DescendantAdded for the instance then its descendants; moved within the tree, nothing; DescendantRemoving for it then its descendants; AncestryChanged(child, new parent) on a descendant (${said('tree')[0]})`);
const errs = out.filter(l => l.startsWith('ERR '));
check(errs.length === 0, `no script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
