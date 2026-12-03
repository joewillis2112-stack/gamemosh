// Services batch F (web/datamodel.js, luau/lib_callbacks.h, luau/binding.cpp), from Luau, against the creator docs:
// - MemoryStoreService: a queue (priority, then the order added; invisibility; waiting reads; expiry), a sorted map
//   (sort-key order, bounds, UpdateAsync), a hash map (UpdateAsync, ListItemsAsync), limits;
// - ScriptContext.Error with the message, traceback and script;
// - UserService, VoiceChatService, TestService.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : lvl === 3 ? 'INFO ' : '') + s));
const pl = new Instance(dm, 'Player'); Object.assign(pl.props, { Name: 'Ann', DisplayName: 'Annie', UserId: 42 });
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = (src, n = 4) => { vm.run('svc', src); frame(n); };

// Queue: higher priority first, then the order added; read items are invisible until removed or timed out.
run(`local q = game:GetService("MemoryStoreService"):GetQueue("jobs", 2)
q:AddAsync("low1", 60) q:AddAsync("high", 60, 5) q:AddAsync("low2", 60)
local items, id = q:ReadAsync(2)
print("q1", table.concat(items, ","), typeof(id), q:GetSizeAsync(), q:GetSizeAsync(true))
local more = q:ReadAsync(5)
print("q2", table.concat(more, ","))
q:RemoveAsync(id)
print("q3", q:GetSizeAsync())`, 20);
check(said('q1')[0] === 'high,low1 string 3 1', `ReadAsync: priority first, then the order added; read items counted unless excludeInvisible (${said('q1')[0]})`);
check(said('q2')[0] === 'low2', `read items are invisible to the next read (${said('q2')[0]})`);
check(said('q3')[0] === '1', `RemoveAsync removes what was read (${said('q3')[0]})`);
// The invisibility timeout (2 s) passes: the unremoved item comes back. A waiting read is served when an item arrives;
// one with a timeout gives up; allOrNothing waits for them all.
run(`local q = game:GetService("MemoryStoreService"):GetQueue("jobs", 2)
task.delay(0.5, function() q:AddAsync("late", 60) end)
local w = q:ReadAsync(1, false, -1)
print("wait", table.concat(w, ","))
task.wait(2.5)
print("back", table.concat(q:ReadAsync(1), ","))
local none, nid = q:ReadAsync(3, true, 1)
print("aon", #none, nid)`, 60 * 6);
check(said('wait')[0] === 'late', `ReadAsync(…, -1) waits for an item (${said('wait')[0]})`);
check(said('back')[0] === 'low2', `an item not removed before its invisibility timeout is visible again (${said('back')[0]})`);
check(said('aon')[0] === '0 nil', `allOrNothing with too few items: none, after waitTimeout (${said('aon')[0]})`);

// Sorted map: numeric sort keys, then strings, then none; keys alphabetically within; bounds exclusive; UpdateAsync.
run(`local m = game:GetService("MemoryStoreService"):GetSortedMap("board")
m:SetAsync("carl", 1, 60, 30) m:SetAsync("anna", 2, 60, 10) m:SetAsync("bea", 3, 60, 10) m:SetAsync("dan", 4, 60, "z") m:SetAsync("eve", 5, 60)
print("over", m:SetAsync("eve", 6, 60), m:SetAsync("fay", 7, 60, 99))
local function keys(t) local o = {} for _, it in t do table.insert(o, it.key) end return table.concat(o, ",") end
print("asc", keys(m:GetRangeAsync(Enum.SortDirection.Ascending, 10)))
print("desc", keys(m:GetRangeAsync(Enum.SortDirection.Descending, 2)))
print("bound", keys(m:GetRangeAsync(Enum.SortDirection.Ascending, 10, { sortKey = 10, key = "anna" }, { sortKey = 99 })))
local v, sk = m:GetAsync("anna")
print("get", v, sk, m:GetAsync("nobody"), m:GetSizeAsync())
local nv, nsk = m:UpdateAsync("anna", function(old, oldSort) return old + 100, oldSort + 1 end, 60)
local cancelled = m:UpdateAsync("bea", function() return nil end, 60)
print("upd", nv, nsk, select(2, m:GetAsync("anna")), cancelled, (m:GetAsync("bea")))
m:RemoveAsync("carl")
print("rm", m:GetSizeAsync())
print("lim", pcall(m.SetAsync, m, "x", 1, 3888001))
print("lim2", pcall(m.SetAsync, m, string.rep("k", 129), 1, 5))`, 20);
check(said('over')[0] === 'true false', `SetAsync: true when it overwrote (${said('over')[0]})`);
check(said('asc')[0] === 'anna,bea,carl,fay,dan,eve', `ascending: numeric sort keys, then string, then none; same sort key by key (${said('asc')[0]})`);
check(said('desc')[0] === 'eve,dan', `descending, count 2 (${said('desc')[0]})`);
check(said('bound')[0] === 'bea,carl', `exclusive bounds of a sort key and a key (${said('bound')[0]})`);
check(said('get')[0] === '2 10 nil 6', `GetAsync: value and sort key; nothing for a missing key (${said('get')[0]})`);
check(said('upd')[0] === '102 11 11 nil 3', `UpdateAsync: the new value and sort key; nil cancels (${said('upd')[0]})`);
check(said('rm')[0] === '5' && /^false .*expiration/.test(said('lim')[0] || '') && /^false .*1 to 128/.test(said('lim2')[0] || ''), `RemoveAsync; expiration over 45 days and a 129-character key are refused (${said('rm')[0]}; ${said('lim')[0]}; ${said('lim2')[0]})`);

// Expiry, a hash map, ListItemsAsync.
run(`local h = game:GetService("MemoryStoreService"):GetHashMap("lobby")
h:SetAsync("a", { players = 3 }, 1) h:SetAsync("b", "x", 60)
print("hm", h:GetAsync("a").players, h:SetAsync("b", "y", 60), h:UpdateAsync("c", function(old) return (old or 0) + 1 end, 60), h:UpdateAsync("c", function(old) return old + 1 end, 60))
task.wait(1.5)
local pages = h:ListItemsAsync(10)
local ks = {} for _, it in pages:GetCurrentPage() do table.insert(ks, it.key .. "=" .. tostring(it.value)) end
table.sort(ks)
print("hm2", h:GetAsync("a"), table.concat(ks, ","), pages.ClassName)`, 60 * 2);
check(said('hm')[0] === '3 true 1 2', `hash map: tables kept; SetAsync true on overwrite; UpdateAsync from nil (${said('hm')[0]})`);
check(said('hm2')[0] === 'nil b=y,c=2 MemoryStoreHashMapPages', `an item past its expiration is gone; ListItemsAsync pages (${said('hm2')[0]})`);

// ScriptContext.Error: the message, the traceback and the script.
run(`game:GetService("ScriptContext").Error:Connect(function(msg, trace, script) print("scerr", (string.find(msg, "kaboom", 1, true) ~= nil), type(trace), script and script.Name) end)`);
const sc = new Instance(dm, 'Script'); sc.props.Name = 'Broken'; sc.props.Source = 'error("kaboom")';
dm.setParent(sc, dm.service('ServerScriptService')); // (a Script in place runs: web/luau.js)
frame(4);
check(said('scerr')[0] === 'true string Broken', `ScriptContext.Error fires with the message and traceback (${said('scerr')[0]})`);

// UserService, VoiceChatService, TestService.
run(`local infos = game:GetService("UserService"):GetUserInfosByUserIdsAsync({ 42, 999 })
print("users", #infos, infos[1].Id, infos[1].Username, infos[1].DisplayName, infos[1].HasVerifiedBadge)
local v = game:GetService("VoiceChatService")
print("voice", v:IsVoiceEnabledForUserIdAsync(42), v.EnableDefaultVoice, v.DefaultDistanceAttenuation)
local T = game:GetService("TestService")
T:Check(true, "one") T:Check(false, "two") T:Warn(false, "three") T:Message("hello") T:Done()
print("tests", T.TestCount, T.ErrorCount, T.WarnCount, pcall(function() T.ErrorCount = 0 end))`);
check(said('users')[0] === '1 42 Ann Annie false', `GetUserInfosByUserIdsAsync: the ones it knows (${said('users')[0]})`);
check(said('voice')[0] === 'false true Enum.VoiceChatDistanceAttenuationType.Inverse', `VoiceChatService (${said('voice')[0]})`);
check(out.includes('INFO Check passed: one') && out.includes('ERR Check failed: two') && out.includes('WARN Warning: three') && out.includes('INFO TestService: hello') && out.includes('INFO Testing Done'), 'TestService prints what the docs say, in their colours');
check(/^2 1 1 false/.test(said('tests')[0] || ''), `TestService counts (read-only) (${said('tests')[0]})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
