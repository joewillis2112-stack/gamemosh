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
// Listings and versions (classes/DataStore.yaml, DataStoreService.yaml, GlobalDataStore.yaml BatchGetAsync).
const C = await session();
C.vm.run('ds3', `task.spawn(function()
  local DSS = game:GetService("DataStoreService")
  local inv = DSS:GetDataStore("Inventory")
  for i, k in ipairs({"sword", "shield", "bow", "axe", "spear"}) do inv:SetAsync(k, i) end
  inv:SetAsync("sword", 10); inv:SetAsync("sword", 11)
  inv:RemoveAsync("bow")
  local function names(pages) local r = {} while true do for _, k in ipairs(pages:GetCurrentPage()) do table.insert(r, k.KeyName) end if pages.IsFinished then break end pages:AdvanceToNextPageAsync() end return table.concat(r, ",") end
  print("keys", names(inv:ListKeysAsync()), "|", names(inv:ListKeysAsync("s")), "|", names(inv:ListKeysAsync(nil, 2)), "|", names(inv:ListKeysAsync(nil, 0, nil, true)))
  local p = inv:ListKeysAsync(nil, 2); print("cursor", p.Cursor, p.IsFinished, #p:GetCurrentPage(), names(inv:ListKeysAsync(nil, 2, p.Cursor)))
  local vp = inv:ListVersionsAsync("sword")
  local vs = {} for _, v in ipairs(vp:GetCurrentPage()) do table.insert(vs, v.Version .. (v.IsDeleted and "x" or "")) end
  local dv = {} for _, v in ipairs(inv:ListVersionsAsync("sword", Enum.SortDirection.Descending):GetCurrentPage()) do table.insert(dv, v.Version) end
  local bv = {} for _, v in ipairs(inv:ListVersionsAsync("bow"):GetCurrentPage()) do table.insert(bv, v.Version .. (v.IsDeleted and "x" or "")) end
  local first = vp:GetCurrentPage()[1]
  local v1, info1 = inv:GetVersionAsync("sword", first.Version)
  local vb = inv:GetVersionAsync("bow", "2")
  print("versions", table.concat(vs, ","), "|", table.concat(dv, ","), "|", table.concat(bv, ","), "|", v1, info1.Version, "|", tostring(vb))
  local atFirst = inv:GetVersionAtTimeAsync("sword", first.CreatedTime)
  local atNow = inv:GetVersionAtTimeAsync("sword", DateTime.now().UnixTimestampMillis + 1000)
  local before = inv:GetVersionAtTimeAsync("sword", 1)
  print("attime", atFirst, atNow, tostring(before), (pcall(function() inv:GetVersionAtTimeAsync("sword", 0) end)), (pcall(function() inv:GetVersionAtTimeAsync("sword", DateTime.now().UnixTimestampMillis + 3600000) end)))
  print("removed", tostring(inv:GetAsync("bow")))
  DSS:GetDataStore("Bank"):SetAsync("x", 1); DSS:GetDataStore("Empty"):SetAsync("y", 1); DSS:GetDataStore("Empty"):RemoveAsync("y"); DSS:GetOrderedDataStore("Ranks"):SetAsync("a", 5)
  local function stores(pages) local r = {} while true do for _, i in ipairs(pages:GetCurrentPage()) do table.insert(r, i.DataStoreName) end if pages.IsFinished then break end pages:AdvanceToNextPageAsync() end return table.concat(r, ",") end
  local one = DSS:ListDataStoresAsync():GetCurrentPage()[1]
  print("stores", stores(DSS:ListDataStoresAsync()), "|", stores(DSS:ListDataStoresAsync("I")), "|", one.ClassName, one.CreatedTime > 0 and one.UpdatedTime >= one.CreatedTime)
  local ranks = DSS:GetOrderedDataStore("Ranks"); ranks:SetAsync("b", 7)
  local got = ranks:BatchGetAsync({"a", "b", "nope"})
  print("batch", got.a.value, got.b.value, got.nope, (pcall(function() inv:BatchGetAsync({"sword"}) end)), (pcall(function() ranks:BatchGetAsync({}) end)))
  local all = DSS:GetDataStore("Inventory", "", (function() local o = Instance.new("DataStoreOptions") o.AllScopes = true return o end)())
  DSS:GetDataStore("Inventory", "red"):SetAsync("gem", 1)
  print("allscopes", names(all:ListKeysAsync("red/")), names(all:ListKeysAsync("global/s")))
end)`);
C.step(60);
const cs = C.said;
check(cs('keys')[0] === 'axe,bow,shield,spear,sword | shield,spear,sword | axe,bow,shield,spear,sword | axe,shield,spear,sword', `ListKeysAsync: every key (a removed one too, unless excluded), by prefix, paged (${cs('keys')[0]})`);
check(cs('cursor')[0] === '2 false 2 shield,spear,sword', `a page's Cursor starts a later listing from where it left off (${cs('cursor')[0]})`);
check(cs('versions')[0] === '1,2,3 | 3,2,1 | 1,2x | 1 1 | nil', `ListVersionsAsync ascending and descending; a removal is a deleted version; GetVersionAsync reads an old one; a deleted version reads nil (${cs('versions')[0]})`);
check(cs('attime')[0] === '1 11 nil false false', `GetVersionAtTimeAsync: the version current then; nil before the first; 0 or an hour ahead is an error (${cs('attime')[0]})`);
check(cs('removed')[0] === 'nil', 'a removed key reads nil');
check(cs('stores')[0] === 'Bank,Inventory,Players | Inventory | DataStoreInfo true', `ListDataStoresAsync: standard stores with a live object (Players: the earlier session's, on the same storage) (not an emptied one or an ordered one), by prefix, with times (${cs('stores')[0]})`);
check(cs('batch')[0] === '5 7 nil false false', `BatchGetAsync on an OrderedDataStore: { value = } per key, missing ones left out; on a DataStore or with no keys, an error (${cs('batch')[0]})`);
check(cs('allscopes')[0] === 'red/gem global/shield,global/spear,global/sword', `an AllScopes store lists "scope/key" names (${cs('allscopes')[0]})`);
check(!C.out.some(l => l.startsWith('ERR')), `no script errors (${C.out.filter(l => l.startsWith('ERR')).join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
