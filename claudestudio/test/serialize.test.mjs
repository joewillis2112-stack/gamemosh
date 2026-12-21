// SerializationService (luau/lib_serialize.h; classes/SerializationService.yaml):
// - SerializeValue then DeserializeValue gives back every listed datatype (its type and value), booleans, numbers
//   (-0, huge, fractions), strings with zero bytes, buffers, and nested arrays and dictionaries;
// - a table appearing twice comes back as separate copies; each call returns new tables; metatables aren't saved;
// - a table mixing array and dictionary entries keeps only its array entries; an array loses the entries after a nil
//   gap; other key types become strings;
// - errors: nil, an Instance, a function, a table containing itself, DateTime, Content, Enum; nested more than 100
//   deep; more than 250,000 entries; more than 4 MiB of strings; DeserializeValue's empty, truncated, corrupted and
//   extra-byte buffers; a format other than Binary; '.' instead of ':';
// - SerializeInstancesAsync and DeserializeInstancesAsync error (a game's script lacks PluginOrOpenCloud).
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('s', src); vm.flush(); };

run(`
local S = game:GetService("SerializationService")
local function rt(v) return S:DeserializeValue(S:SerializeValue(v)) end
local vals = { true, false, 0, -0, 1.5, -2^53, 1e308, "", "a\\0b", Vector2.new(1.5, -2), Vector2int16.new(-3, 4),
  Vector3.new(1, 2.25, -3), Vector3int16.new(-1, 2, 300), CFrame.new(1, 2, 3) * CFrame.Angles(0.3, 0.2, 0.1),
  Ray.new(Vector3.new(1, 2, 3), Vector3.new(0, -5, 0)), Rect.new(1, 2, 30, 40), Region3.new(Vector3.new(-1, 0, 2), Vector3.new(3, 4, 8)),
  Region3int16.new(Vector3int16.new(-2, 0, 1), Vector3int16.new(5, 6, 7)), NumberRange.new(2, 9), Color3.new(0.2, 0.4, 1),
  BrickColor.new("Bright red"), ColorSequence.new({ ColorSequenceKeypoint.new(0, Color3.new(1, 0, 0)), ColorSequenceKeypoint.new(0.4, Color3.new(0, 1, 0)), ColorSequenceKeypoint.new(1, Color3.new(0, 0, 1)) }),
  ColorSequenceKeypoint.new(0.5, Color3.new(0.1, 0.2, 0.3)), NumberSequence.new({ NumberSequenceKeypoint.new(0, 1, 0.5), NumberSequenceKeypoint.new(1, 3, 0) }),
  NumberSequenceKeypoint.new(0.25, 2, 1), UDim.new(0.5, 12), UDim2.new(0.1, 2, 0.3, -4),
  Path2DControlPoint.new(UDim2.new(0, 10, 0.5, 0), UDim2.fromOffset(-5, 0), UDim2.fromOffset(5, 1)),
  Font.new("rbxasset://fonts/families/Arial.json", Enum.FontWeight.Bold, Enum.FontStyle.Italic), Enum.Material.Neon,
  Axes.new(Enum.Axis.X, Enum.Axis.Z), Faces.new(Enum.NormalId.Top, Enum.NormalId.Left, Enum.NormalId.Front),
  PhysicalProperties.new(2, 0.4, 0.6, 3, 4), TweenInfo.new(2, Enum.EasingStyle.Bounce, Enum.EasingDirection.InOut, 3, true, 0.5) }
local bad = {}
for i, v in vals do
  local ok, w = pcall(rt, v)
  local same = ok and typeof(w) == typeof(v) and tostring(w) == tostring(v)
  if typeof(v) == "number" then same = ok and w == v and (1 / w) == (1 / v) end
  if not same then table.insert(bad, i .. ":" .. typeof(v) .. "=" .. tostring(ok and w or w)) end
end
print("types", #vals, table.concat(bad, " | "))
local b = buffer.create(3) buffer.writeu8(b, 0, 7) buffer.writeu8(b, 2, 255)
local bb = rt(b) print("buffer", typeof(bb), buffer.len(bb), buffer.readu8(bb, 0), buffer.readu8(bb, 2), bb ~= b)

local shared = { 1, 2 }
local t = { list = { "a", "b", { deep = true } }, shared1 = shared, shared2 = shared, n = 3, v = Vector3.new(1, 2, 3) }
setmetatable(t, { __index = function() return "meta" end })
local r = rt(t)
print("nested", r.list[1], r.list[2], r.list[3].deep, r.n, r.v, r.shared1[2], r.shared1 ~= r.shared2, getmetatable(r) == nil, r.missing)
local buf = S:SerializeValue({ x = { 1 } })
local a1, a2 = S:DeserializeValue(buf), S:DeserializeValue(buf)
print("fresh", a1 ~= a2, a1.x ~= a2.x)
local mixed = rt({ 10, 20, name = "x" })
print("mixed", #mixed, mixed[2], mixed.name)
local gap = rt({ 1, 2, nil, 4 })
print("gap", #gap, gap[4])
local keys = rt({ [5] = "five", [true] = "yes", [2.5] = "half" })
print("keys", keys["5"], keys["true"], keys["2.5"], keys[5])
print("empty", typeof(rt({})), next(rt({})))

local function err(f) local ok, e = pcall(f) return ok and "no error" or tostring(e) end
local cyc = {} cyc.self = cyc
local cyc2 = { {} } cyc2[1][1] = cyc2
print("errs", table.concat({
  err(function() S:SerializeValue(nil) end), err(function() S:SerializeValue(workspace) end), err(function() S:SerializeValue({ f = print }) end),
  err(function() S:SerializeValue(cyc) end), err(function() S:SerializeValue(cyc2) end), err(function() S:SerializeValue(DateTime.now()) end),
  err(function() S:SerializeValue(Content.none) end), err(function() S:SerializeValue(Enum.Material) end) }, " | "))
local function nest(n) local v = 1 for _ = 1, n do v = { v } end return v end
print("depth", pcall(S.SerializeValue, S, nest(100)), err(function() S:SerializeValue(nest(101)) end))
local many = table.create(250000, 1)
local okMany = pcall(S.SerializeValue, S, many)
table.insert(many, 1)
print("entries", okMany, err(function() S:SerializeValue(many) end), err(function() S:SerializeValue({ table.create(125000, 1), table.create(125001, 1) }) end))
local big = string.rep("x", 4 * 1024 * 1024)
print("data", pcall(S.SerializeValue, S, big), err(function() S:SerializeValue({ big, "y" }) end), err(function() S:SerializeValue({ [big] = 1, z = 2 }) end))

local good = S:SerializeValue({ 1, "two", Vector3.one })
local function cut(n) local c = buffer.create(n) buffer.copy(c, 0, good, 0, n) return c end
local extra = buffer.create(buffer.len(good) + 1) buffer.copy(extra, 0, good, 0)
local corrupt = cut(buffer.len(good)) buffer.writeu8(corrupt, 1, 200)
print("derrs", table.concat({ err(function() S:DeserializeValue(buffer.create(0)) end), err(function() S:DeserializeValue(cut(buffer.len(good) - 1)) end),
  err(function() S:DeserializeValue(corrupt) end), err(function() S:DeserializeValue(extra) end), err(function() S:DeserializeValue("abc") end) }, " | "))
print("format", pcall(S.SerializeValue, S, 1, Enum.SerializationFormat.Binary), err(function() S:SerializeValue(1, Enum.SerializationFormat.Json) end),
  err(function() S:DeserializeValue(good, Enum.SerializationFormat.Luau) end), err(function() S.SerializeValue(1) end), err(function() workspace:SerializeValue(1) end))
print("instances", err(function() S:SerializeInstancesAsync({ workspace }) end), err(function() S:DeserializeInstancesAsync(good) end))
`);
const errs = out.filter(l => l.startsWith('ERR'));
check(!errs.length, 'the script ran (' + errs.join(' / ') + ')');
check(said('types') === '34 ', `34 values come back with their type and value (failed: ${said('types')})`);
check(said('buffer') === 'buffer 3 7 255 true', `a buffer comes back as a new buffer with its bytes (${said('buffer')})`);
check(said('nested') === 'a b true 3 1, 2, 3 2 true true nil', `nested tables: arrays, dictionaries, a shared table as two copies, no metatable (${said('nested')})`);
check(said('fresh') === 'true true', `each DeserializeValue returns new tables (${said('fresh')})`);
check(said('mixed') === '2 20 nil', `a table mixing array and dictionary entries keeps its array entries (${said('mixed')})`);
check(said('gap') === '2 nil', `an array loses the entries after a nil gap (${said('gap')})`);
check(said('keys') === 'five yes half nil', `other key types become strings (${said('keys')})`);
check(said('empty') === 'table nil', `an empty table comes back empty (${said('empty')})`);
const e = (said('errs') || '').split(' | ');
check(e.length === 8 && /nil/.test(e[0]) && /Instance/.test(e[1]) && /function/.test(e[2]) && /contains itself/.test(e[3]) && /contains itself/.test(e[4]) && /DateTime/.test(e[5]) && /Content/.test(e[6]) && /Enum\b/.test(e[7]),
  `errors for nil, an Instance, a function, a table containing itself (directly or deeper), DateTime, Content, Enum (${said('errs')})`);
check(/^true .*100 levels/.test(said('depth') || ''), `tables nested 100 deep are fine, 101 an error (${said('depth')})`);
check(/^true .*250,000.*250,000/.test(said('entries') || ''), `250,000 table entries are fine, one more an error, counted across tables (${(said('entries') || '').slice(0, 200)})`);
check(/^true .*4 MiB.*4 MiB/.test(said('data') || ''), `4 MiB of strings is fine, more an error, keys counted (${(said('data') || '').slice(0, 200)})`);
const d = (said('derrs') || '').split(' | ');
check(d.length === 5 && /empty/.test(d[0]) && /truncated/.test(d[1]) && /corrupted/.test(d[2]) && /extra bytes/.test(d[3]) && /buffer/.test(d[4]),
  `DeserializeValue errors: empty, truncated, corrupted, extra bytes, not a buffer (${said('derrs')})`);
check(/^true .*Binary.*Binary.*Expected ':'.*not a valid member of Workspace/.test(said('format') || ''), `Binary is the one format; '.' and another class are errors (${said('format')})`);
check(/PluginOrOpenCloud.*PluginOrOpenCloud/.test(said('instances') || ''), `SerializeInstancesAsync and DeserializeInstancesAsync need a plugin's capability (${said('instances')})`);
console.log(fails ? `FAILED (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
