// DataStoreService from Luau (web/datamodel.js; UpdateAsync in luau/lib_callbacks.h): Get/Set/Increment/Remove/Update with
// yields, key info (versions, times, UserIds, metadata), the same store object per name and scope, scopes kept apart,
// copied tables, refused values, OrderedDataStore pages; and the records surviving a new DataModel on the same storage
// (as a page reload does with localStorage).
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const mem = new Map(), storage = { get: k => mem.has(k) ? mem.get(k) : null, set: (k, v) => mem.set(k, v), remove: k => mem.delete(k), keys: () => [...mem.keys()] };
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
async function session() {
  const out = [], dm = new DataModel(); dm.hooks.storage = storage;
  const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
  let t = 0;
  const step = (n = 10) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.flushDeferred(); vm.step(t); } };
  const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
  return { vm, step, said, out };
}
const A = await session();
A.vm.run('ds', `
local DSS = game:GetService("DataStoreService")
local store = DSS:GetDataStore("Players")
print("same", store == DSS:GetDataStore("Players"), store == DSS:GetDataStore("Players", "other"), store.ClassName)
task.spawn(function()
  print("empty", store:GetAsync("p1"))
  local data = { coins = 5, items = { "sword", "shield" } }
  local version = store:SetAsync("p1", data, { 42 })
  data.coins = 999 -- (stored as it was)
  local v, info = store:GetAsync("p1")
  print("got", version, v.coins, #v.items, v.items[2], typeof(info), info.Version, info.CreatedTime > 0, info:GetUserIds()[1])
  print("inc", store:IncrementAsync("visits"), store:IncrementAsync("visits", 4))
  local newV, info2 = store:UpdateAsync("p1", function(old) old.coins += 10 return old end)
  print("upd", newV.coins, info2.Version)
  print("cancel", store:UpdateAsync("p1", function(old) return nil end), store:GetAsync("p1").coins)
  local opts = Instance.new("DataStoreSetOptions"); opts:SetMetadata({ tag = "beta" })
  store:SetAsync("meta", 1, {}, opts)
  local _, mi = store:GetAsync("meta")
  print("meta", mi:GetMetadata().tag)
  local old, oi = store:RemoveAsync("visits")
  print("rem", old, oi.Version, store:GetAsync("visits"))
  print("bad", pcall(function() store:SetAsync("x", workspace) end), pcall(function() store:SetAsync(string.rep("k", 51), 1) end), pcall(function() store:SetAsync("x", { 1, a = 2 }) end))
  local other = DSS:GetDataStore("Players", "other")
  print("scope", other:GetAsync("p1"))
  local board = DSS:GetOrderedDataStore("Wins")
  for i, n in ipairs({ 30, 10, 50, 20, 40 }) do board:SetAsync("u" .. i, n) end
  print("ordint", pcall(function() board:SetAsync("bad", 1.5) end))
  local pages = board:GetSortedAsync(false, 2)
  local seen = {}
  while true do
    for _, e in ipairs(pages:GetCurrentPage()) do table.insert(seen, e.key .. "=" .. e.value) end
    if pages.IsFinished then break end
    pages:AdvanceToNextPageAsync()
  end
  print("sorted", table.concat(seen, ","))
  local ranged = board:GetSortedAsync(true, 10, 15, 45):GetCurrentPage()
  print("range", #ranged, ranged[1].value, ranged[#ranged].value)
  print("done")
end)
`);
A.step(200);
const S = A.said;
check(S('same')[0] === 'true false DataStore', `GetDataStore: the same object per name and scope (${S('same')[0]})`);
check(S('empty')[0] === 'nil nil', 'GetAsync of a new key: nil, nil');
check(S('got')[0] === '1 5 2 shield Instance 1 true 42', `SetAsync returns the version; GetAsync a copy as it was set, with its key info (${S('got')[0]})`);
check(S('inc')[0] === '1 5', `IncrementAsync from nothing, then by 4 (${S('inc')[0]})`);
check(S('upd')[0] === '15 2' && S('cancel')[0] === 'nil 15', `UpdateAsync writes the callback's value; nil cancels (${S('upd')[0]} / ${S('cancel')[0]})`);
check(S('meta')[0] === 'beta', 'metadata through DataStoreSetOptions');
check(S('rem')[0] === '5 2 nil nil', `RemoveAsync returns what was there; then it's gone (${S('rem')[0]})`);
check(/^false .*false .*false/.test(S('bad')[0] || ''), `an Instance, a 51-character key and a mixed table are refused (${(S('bad')[0] || '').slice(0, 120)})`);
check(S('scope')[0] === 'nil nil', 'another scope is another store');
check(/^false/.test(S('ordint')[0] || ''), 'OrderedDataStore takes integers only');
check(S('sorted')[0] === 'u3=50,u5=40,u1=30,u4=20,u2=10', `GetSortedAsync descending, two to a page (${S('sorted')[0]})`);
check(S('range')[0] === '3 20 40', `ascending within 15 to 45 (${S('range')[0]})`);
check(S('done').length === 1 && !A.out.some(l => l.startsWith('ERR')), `the whole sequence ran without errors (${A.out.filter(l => l.startsWith('ERR')).join(' / ').slice(0, 200)})`);
// A new session on the same storage: the records are still there.
const B = await session();
B.vm.run('ds2', `task.spawn(function() local s = game:GetService("DataStoreService"):GetDataStore("Players") print("again", s:GetAsync("p1").coins) end)`);
B.step(20);
check(B.said('again')[0] === '15', `a new session (as after a reload) reads what the last one saved (${B.said('again')[0]})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
