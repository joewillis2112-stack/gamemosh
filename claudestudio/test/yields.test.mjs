// Yielding (task.wait, Signal:Wait, a yielding method) where Luau allows it and where it doesn't, without the page:
// - inside pcall and xpcall, a BindableFunction's OnInvoke, a coroutine.wrap'd function (which yields to its caller,
//   as Roblox's task.wait does there), it works;
// - inside a metamethod or a function a C function calls (string.gsub's), it raises Luau's own "attempt to yield
//   across metamethod/C-call boundary", and nothing later tries to resume the thread ("cannot resume dead coroutine");
// - task.spawn returns the thread it runs.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('y', `
task.spawn(function() print("pcall", pcall(function() task.wait(0.05) return "ok" end)) end)
task.spawn(function() print("xpcall", xpcall(function() task.wait(0.05) error("e", 0) end, function(m) return "h:" .. tostring(m) end)) end)
task.spawn(function() local f = Instance.new("BindableFunction") f.OnInvoke = function(a) task.wait(0.05) return a * 2 end print("invoke", f:Invoke(21)) end)
task.spawn(function() local f = coroutine.wrap(function() task.wait(0.05) return "late" end) print("wrap", select("#", f())) end)
task.spawn(function() local t = setmetatable({}, { __index = function(_, k) task.wait() return k end }) print("mt", pcall(function() return t.x end)) end)
task.spawn(function() print("gsub", pcall(string.gsub, "abc", "b", function() task.wait() return "B" end)) end)
task.spawn(function() local b = Instance.new("BindableEvent") local t = setmetatable({}, { __index = function() return b.Event:Wait() end }) print("mtwait", pcall(function() return t.x end)) task.wait(0.05) b:Fire() end)
task.spawn(function() local t = setmetatable({}, { __index = function() return workspace:WaitForChild("NotYet", 1) end }) print("mtmethod", pcall(function() return t.x end)) end)
local th = task.spawn(function() task.wait(0.05) print("notcancelled") end)
print("spawnret", typeof(th), coroutine.status(th)) task.cancel(th)
local co = coroutine.create(function() end) print("spawnco", task.spawn(co) == co)
`);
for (let i = 1; i <= 40; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); await new Promise(r => setImmediate(r)); }
const one = t => said(t)[0];
const BOUNDARY = 'false attempt to yield across metamethod/C-call boundary';
check(one('pcall') === 'true ok' && one('xpcall') === 'false h:e', `pcall and xpcall: their function may yield (${one('pcall')}; ${one('xpcall')})`);
check(one('invoke') === '42', `a BindableFunction's OnInvoke may yield (${one('invoke')})`);
check(one('wrap') === '0', `task.wait in a coroutine.wrap'd function yields to its caller with nothing (${one('wrap')})`);
check([one('mt'), one('gsub'), one('mtwait'), one('mtmethod')].every(v => (v || '').endsWith(BOUNDARY.slice(6)) && v.startsWith('false')), `in a metamethod or a C function's callback: Luau's boundary error, for task.wait, Signal:Wait and a yielding method (${one('mt')}; ${one('gsub')}; ${one('mtwait')}; ${one('mtmethod')})`);
check(one('spawnret') === 'thread suspended' && !out.includes('notcancelled') && one('spawnco') === 'true', `task.spawn returns the thread (a function's new one, or the one given), which task.cancel stops (${one('spawnret')}; ${one('spawnco')})`);
check(!out.some(l => /dead coroutine/.test(l)), `nothing resumes those threads later (${out.filter(l => /dead coroutine/.test(l)).length} "cannot resume dead coroutine")`);
check(!out.some(l => l.startsWith('ERR')), `no uncaught errors (${out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
