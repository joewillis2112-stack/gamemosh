// Random and DateTime (luau/time_types.h), and the ypcall / elapsedTime globals, from Luau, against the creator docs
// (datatypes/Random.yaml, DateTime.yaml). Local times use the process's time zone (TZ is set below so the checks don't
// depend on the machine's).
process.env.TZ = 'America/New_York';
const createLuau = (await import('../web/luau.mjs')).default;
const { DataModel } = await import('../web/datamodel.js');
const { startLuau } = await import('../web/luau.js');

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = src => { vm.run('dt', src); for (let i = 0; i < 3; i++) { dm.flushDeferred(); vm.step(i / 60); vm.flush(); } };

// Random.
run(`local a, b = Random.new(42), Random.new(42.9)
local same = true for i = 1, 50 do if a:NextNumber() ~= b:NextNumber() then same = false end end
print("seed", typeof(a), same, Random.new(1):NextInteger(1, 1e6) ~= Random.new(2):NextInteger(1, 1e6))
local r = Random.new(7)
local lo, hi, ok, seen = math.huge, -math.huge, true, {}
for i = 1, 4000 do local v = r:NextInteger(3, 8) if v % 1 ~= 0 then ok = false end lo = math.min(lo, v) hi = math.max(hi, v) seen[v] = true end
local n = 0 for _ in seen do n += 1 end
print("int", lo, hi, ok, n, r:NextInteger(5, 5), r:NextInteger(9.9, 1.2) >= 1 and true)
local sw = Random.new(3) local swapped = true for i = 1, 200 do local v = sw:NextInteger(10, -10) if v < -10 or v > 10 then swapped = false end end
local tr = Random.new(3) local trunc = true for i = 1, 200 do local v = tr:NextInteger(-2.7, 2.7) if v < -2 or v > 2 then trunc = false end end
print("swap", swapped, trunc)
local f, flo, fhi = Random.new(9), math.huge, -math.huge
for i = 1, 4000 do local v = f:NextNumber(-3, 5) flo = math.min(flo, v) fhi = math.max(fhi, v) end
local u = Random.new(9):NextNumber()
print("num", flo >= -3 and flo < -2.9, fhi <= 5 and fhi > 4.9, u >= 0 and u <= 1)
local uv, unit, sum = Random.new(11), true, Vector3.zero
for i = 1, 2000 do local v = uv:NextUnitVector() if math.abs(v.Magnitude - 1) > 1e-5 then unit = false end sum += v end
print("unit", typeof(Random.new(1):NextUnitVector()), unit, (sum / 2000).Magnitude < 0.06)
local t = { 1, 2, 3, 4, 5, 6, 7, 8 } t.key = "kept"
local s = Random.new(5) s:Shuffle(t)
local total, perm = 0, false for i, v in ipairs(t) do total += v if v ~= i then perm = true end end
local t2 = { 1, 2, 3, 4, 5, 6, 7, 8 } Random.new(5):Shuffle(t2)
local again = true for i = 1, 8 do if t[i] ~= t2[i] then again = false end end
print("shuf", #t, total, perm, t.key, again)
print("hole", pcall(function() local h = { 1, 2, 3 } h[2] = nil h[4] = 4 Random.new(1):Shuffle(h) end))
local c0 = Random.new(77) c0:NextNumber()
local c1 = c0:Clone()
local x0, x1 = c0:NextNumber(), c1:NextNumber()
c0:NextNumber()
print("clone", x0 == x1, c0:NextNumber() ~= c1:NextNumber(), typeof(c1))
print("rnd", Random.new():NextInteger(1, 100) >= 1, pcall(function() Random.new(1).Foo = 1 end))`);
check(said('seed')[0] === 'Random true true', `Random.new(seed): typeof Random; seeds "rounded down" (42 and 42.9 the same); other seeds differ (${said('seed')[0]})`);
check(said('int')[0] === '3 8 true 6 5 true', `NextInteger(3, 8): integers 3 to 8, every one drawn; (5, 5) is 5 (${said('int')[0]})`);
check(said('swap')[0] === 'true true', 'NextInteger swaps min > max and truncates both toward zero');
check(said('num')[0] === 'true true true', 'NextNumber(min, max) spans the range; NextNumber() is in 0..1');
check(said('unit')[0] === 'Vector3 true true', 'NextUnitVector: unit Vector3s, centred on the origin');
check(said('shuf')[0] === '8 36 true kept true', `Shuffle: the array permuted in place, the hash part left, the same seed the same order (${said('shuf')[0]})`);
check(/^false.*holes/.test(said('hole')[0] || ''), `Shuffle errors on nil holes (${said('hole')[0]})`);
check(said('clone')[0] === 'true true Random', `Clone: the same next value, then independent (${said('clone')[0]})`);
check(/^true false/.test(said('rnd')[0] || ''), 'no seed: still a generator; members are read-only');

// DateTime.
run(`local d = DateTime.fromUnixTimestamp(1591870500)
print("unix", typeof(d), d.UnixTimestamp, d.UnixTimestampMillis, tostring(d))
local u = d:ToUniversalTime()
print("utc", u.Year, u.Month, u.Day, u.Hour, u.Minute, u.Second, u.Millisecond)
local l = d:ToLocalTime()
print("local", l.Year, l.Month, l.Day, l.Hour, l.Minute)
print("iso", d:ToIsoDate(), DateTime.fromUnixTimestampMillis(1591870500123):ToIsoDate())
local f = DateTime.fromUniversalTime(1986, 9, 4, 20, 30, 25, 7)
print("fmt1", f:FormatUniversalTime("LT", "en-us"), "|", f:FormatUniversalTime("LTS", "en-us"), "|", f:FormatUniversalTime("L", "en-us"), "|", f:FormatUniversalTime("l", "en-us"))
print("fmt2", f:FormatUniversalTime("LL", "en-us"), "|", f:FormatUniversalTime("ll", "en-us"), "|", f:FormatUniversalTime("LLL", "en-us"), "|", f:FormatUniversalTime("lll", "en-us"))
print("fmt3", f:FormatUniversalTime("LLLL", "en-us"), "|", f:FormatUniversalTime("llll", "en-us"))
print("fmt4", f:FormatUniversalTime("YYYY YY M MM MMM MMMM D DD DDD DDDD d dd ddd dddd H HH h hh m mm s ss S SS SSS A a", "en-us"))
print("fmt5", f:FormatUniversalTime("[Day] D [of] MMMM", "en-us"), "|", DateTime.fromUniversalTime(2020, 1, 1, 0, 5):FormatUniversalTime("h:mm a", "en-us"))
print("fmtl", d:FormatLocalTime("YYYY-MM-DD HH:mm", "en-us"))
local r = DateTime.fromUniversalTime(2020, 1, 31, 23, 90, -10, 2.9)
print("roll", r:ToIsoDate())
print("bad", pcall(function() return DateTime.fromUniversalTime(2021, 2, 29) end))
print("bad2", pcall(function() return DateTime.fromUniversalTime(2020, 13, 1) end))
print("leap", DateTime.fromUniversalTime(2020, 2, 29):ToIsoDate(), DateTime.fromUniversalTime().UnixTimestamp, DateTime.fromUniversalTime(2000):ToIsoDate())
local lt = DateTime.fromLocalTime(2020, 6, 11, 14, 33, 20)
local back = lt:ToLocalTime()
print("loc2", lt:ToIsoDate(), back.Hour, back.Minute, back.Second)
local wl = DateTime.fromLocalTime(2020, 1, 15, 9)
print("winter", wl:ToIsoDate())
local i = DateTime.fromIsoDate("2020-01-02T10:30:45Z")
print("piso", i.UnixTimestamp, DateTime.fromIsoDate("2020-01-02T10:30:45.250Z").UnixTimestampMillis % 1000, DateTime.fromIsoDate("2020-01-02T12:30:45+02:00") == i, DateTime.fromIsoDate("2020-01-02"):ToIsoDate(), DateTime.fromIsoDate("nope"), DateTime.fromIsoDate("2020-02-30T00:00:00Z"))
local now = DateTime.now()
print("now", math.abs(now.UnixTimestamp - os.time()) <= 2, now == DateTime.fromUnixTimestampMillis(now.UnixTimestampMillis), now ~= DateTime.fromUnixTimestampMillis(now.UnixTimestampMillis + 1))
print("rt", DateTime.fromIsoDate(DateTime.fromUnixTimestampMillis(1591870500123):ToIsoDate()).UnixTimestampMillis)
print("range", pcall(function() return DateTime.fromUnixTimestamp(-2e10) end), DateTime.fromUnixTimestamp(-17987443200):ToIsoDate())
print("ro", pcall(function() local x = DateTime.now() x.UnixTimestamp = 1 end), pcall(function() return DateTime.now().Nope end))
print("globals", ypcall(function() return 1 end), type(elapsedTime()), elapsedTime() >= 0)`);
check(said('unix')[0] === 'DateTime 1591870500 1591870500000 1591870500000', `fromUnixTimestamp; UnixTimestamp, UnixTimestampMillis; tostring the stored integer (${said('unix')[0]})`);
check(said('utc')[0] === '2020 6 11 10 15 0 0', `ToUniversalTime's table (${said('utc')[0]})`);
check(said('local')[0] === '2020 6 11 6 15', `ToLocalTime in the time zone (New York, EDT: UTC-4) (${said('local')[0]})`);
check(said('iso')[0] === '2020-06-11T10:15:00Z 2020-06-11T10:15:00.123Z', `ToIsoDate, the docs' form; milliseconds when there are some (${said('iso')[0]})`);
check(said('fmt1')[0] === '8:30 PM | 8:30:25 PM | 09/04/1986 | 9/4/1986', `LT, LTS, L, l: the docs' en-us examples (${said('fmt1')[0]})`);
check(said('fmt2')[0] === 'September 4, 1986 | Sep 4, 1986 | September 4, 1986 8:30 PM | Sep 4, 1986 8:30 PM', `LL, ll, LLL, lll (${said('fmt2')[0]})`);
check(said('fmt3')[0] === 'Thursday, September 4, 1986 8:30 PM | Thu, Sep 4, 1986 8:30 PM', `LLLL, llll (${said('fmt3')[0]})`);
check(said('fmt4')[0] === '1986 86 9 09 Sep September 4 04 247 247 4 Th Thu Thursday 20 20 8 08 30 30 25 25 0 00 007 PM pm', `every elemental token (${said('fmt4')[0]})`);
check(said('fmt5')[0] === 'Day 4 of September | 12:05 am', `[text] kept; midnight is 12 am (${said('fmt5')[0]})`);
check(said('fmtl')[0] === '2020-06-11 06:15', `FormatLocalTime in local time (${said('fmtl')[0]})`);
check(said('roll')[0] === '2020-02-01T00:29:50.002Z', `time units roll over; non-integers rounded down (${said('roll')[0]})`);
check(/^false/.test(said('bad')[0] || '') && /^false/.test(said('bad2')[0] || ''), 'an invalid date (February 29th 2021, month 13) is an error');
check(said('leap')[0] === '2020-02-29T00:00:00Z 0 2000-01-01T00:00:00Z', `a leap day; omitted values (1970-01-01) (${said('leap')[0]})`);
check(said('loc2')[0] === '2020-06-11T18:33:20Z 14 33 20' && said('winter')[0] === '2020-01-15T14:00:00Z', `fromLocalTime and back, summer and winter (${said('loc2')[0]}; ${said('winter')[0]})`);
check(said('piso')[0] === '1577961045 250 true 2020-01-02T00:00:00Z nil nil', `fromIsoDate: Z, fractions, offsets, a bare date; nil when it doesn't parse (${said('piso')[0]})`);
check(said('now')[0] === 'true true true', 'now is the clock; DateTimes are equal by their milliseconds');
check(said('rt')[0] === '1591870500123', 'ToIsoDate round-trips through fromIsoDate');
check(/^false.* 1400-01-01T00:00:00Z$/.test(said('range')[0] || ''), `out of range (before 1400) errors; the earliest is 1400-01-01 (${said('range')[0]})`);
check(/^false.*false/.test(said('ro')[0] || ''), 'members are read-only; an unknown member errors');
check(said('globals')[0] === 'true number true', `ypcall is pcall; elapsedTime (${said('globals')[0]})`);
check(!out.some(l => l.startsWith('ERR ')), `no errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
