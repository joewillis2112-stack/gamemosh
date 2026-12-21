// TestService's test runner (luau/lib_test.h; classes/TestService.yaml and the Test* classes): registering tests and
// suites (tags, timeouts, the same suite again, the errors), running them (checks that pass and fail, Require stopping
// a test, errors, Skip, timeouts, yields), the filters, the run's result and summary, the objects' members (read only,
// IsA, typeof), failures' values shown for display, ListTests, ResetTestRegistry and TestRegistryChanged.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0;
const rs = dm.service('RunService');
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 0)); t += 1 / 60; dm.stepClock(1 / 60); dm.fire(rs, 'Heartbeat', [1 / 60]); dm.flushDeferred(); vm.step(t); vm.flush(); } }; // (Heartbeat as the page fires it: TestRegistryChanged waits for one)
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('ts', src); vm.flush(); };
const until = async (tag, max = 2000) => { for (let i = 0; i < max && said(tag) === undefined; i++) await frame(); };

run(`
local TS = game:GetService("TestService")
local function err(f, ...) local ok, e = pcall(f, ...) return ok and "no error" or tostring(e) end
_G.err = err
print("enabled", TS.Enabled)
local changes = 0
TS.TestRegistryChanged:Connect(function() changes += 1 end)
_G.changes = function() return changes end
local door = TS:RegisterSuite("Door", { Tags = { "gameplay" }, TimeoutSec = 5 })
print("suite", typeof(door), type(door), door.ClassName, door.SuiteName, door.TimeoutSec, table.concat(door:GetTestTags(), ","), door:IsA("TestSuite"), door:IsA("Object"), door:IsA("Instance"), tostring(door))
print("again", TS:RegisterSuite("Door") == door, TS:RegisterSuite("Door", {}) == door, TS:RegisterSuite("Door", { TimeoutSec = 5, Tags = { "gameplay" } }) == door, err(TS.RegisterSuite, TS, "Door", { TimeoutSec = 6 }))
print("members", err(function() door.SuiteName = "x" end), err(function() return door.Nope end), err(function() door.RegisterTest("x", print) end), err(function() return door:GetPropertyChangedSignal("Nope") end), typeof(door:GetPropertyChangedSignal("SuiteName")), typeof(door.Changed))
print("regerrs", table.concat({ err(TS.RegisterTest, TS, "", print), err(TS.RegisterTest, TS, "x", 5), err(TS.RegisterTest, TS, "x", print, { Tags = "a" }), err(TS.RegisterTest, TS, "x", print, { Tags = { 1 } }),
  err(TS.RegisterTest, TS, "x", print, { TimeoutSec = -1 }), err(TS.RegisterTest, TS, "x", print, { TimeoutSec = 90000 }), err(TS.RegisterSuite, TS, "") }, " | "))

local reached, late = {}, {}
local c1 = door:RegisterTest("starts closed", function(test)
  test:Check(1, 1)
  test:Check({ a = { 1, 2 }, b = "x" }, { b = "x", a = { 1, 2 } })
  test:Check(Vector3.new(1, 2, 3), Vector3.new(1, 2, 3), "vectors")
end)
door:RegisterTest("fails twice", function(test)
  test:Check(1, "1")
  test:Check(0 / 0, 0 / 0, "nan")
  test:Check(2, 2)
  test:Check({ 1, 2 }, { 1, 3 }, 7)
end, { Tags = { "x" } })
door:RegisterTest("requires", function(test)
  test:Require(nil, true, "need it")
  reached.require = true
end)
TS:RegisterTest("require caught", function(test)
  pcall(test.Require, test, 1, 2, "caught")
  reached.caught = true
  test:Check(true, true)
end, { Tags = { "x", "y" } })
TS:RegisterTest("throws", function() error("boom") end)
TS:RegisterTest("throws a table", function() error({}) end)
TS:RegisterTest("skips", function(test, ctx) ctx:Skip("no touch screen") reached.skip = true end)
TS:RegisterTest("skip caught then error", function(test, ctx) pcall(ctx.Skip, ctx, "x") error("other") end)
TS:RegisterTest("skip after a failed check", function(test, ctx) test:Check(1, 2) ctx:Skip("y") end)
TS:RegisterTest("times out", function(test) task.wait(5) reached.timeout = true end, { TimeoutSec = 0.5 })
TS:RegisterTest("yields", function(test) task.wait(0.2) test:Check(true, true) end)
TS:RegisterTest("checks after the end", function(test) task.spawn(function() task.wait(0.1) test:Check(1, 2) late.done = true end) end)
TS:RegisterTest("nested run", function(test) TS:RunTestsAsync() end)
TS:RegisterTest("display", function(test)
  local cyc = {} cyc.me = cyc
  test:Check({ 1, 2, extra = 3 }, { [5] = "five", [true] = "yes" })
  test:Check(cyc, 1)
  test:Check(workspace, coroutine.create(print))
end)
local own = door:RegisterTest("own timeout", function() end, { TimeoutSec = 30, Tags = { "slow", "gameplay" } })
print("dup", err(door.RegisterTest, door, "starts closed", print), err(TS.RegisterTest, TS, "throws", print))
print("case", typeof(c1), c1.ClassName, c1.SuiteName, c1.TestName, c1.TimeoutSec, c1.TestId ~= "", table.concat(c1:GetTestTags(), ","), own.TimeoutSec, table.concat(own:GetTestTags(), ","), c1:IsA("TestCase"))
local ids = {} for _, c in TS:ListTests() do table.insert(ids, c.TestName) end
print("list", #ids, ids[1], ids[4], ids[#ids])
task.wait() task.wait()
print("changed", changes)

local r = TS:RunTestsAsync()
local rows = {}
for _, x in r:GetTests() do table.insert(rows, x.TestName .. "=" .. x.Status.Name .. ":" .. x.PassedChecks .. "/" .. x.FailedChecks) end
print("rows", table.concat(rows, " "))
local by = {} for _, x in r:GetTests() do by[x.TestName] = x end
print("run", typeof(r), r.ClassName, r.Status.Name, r.Passed, r.Failed, r.Skipped, r.Total, r.Duration >= 0.7, r.Summary)
local f = by["fails twice"]:GetFailures()
print("failures", #f, f[1].Message, f[2].Message, f[3].Message, f[1].Matcher, f[1].StackTrace == "", f[1].Line > 0 and f[2].Line == f[1].Line + 1, typeof(f[1]), f[1]:GetActual(), f[1]:GetExpected(), f[1]:GetSource(), table.concat(f[3]:GetActual(), ","))
print("require", by["requires"].UncaughtError == "", reached.require, by["require caught"].Status.Name, reached.caught, by["require caught"].FailedChecks, by["require caught"]:GetFailures()[1].Message)
print("throws", (by["throws"].UncaughtError:find("boom")) ~= nil, by["throws a table"].UncaughtError)
print("skip", by["skips"].Status.Name, by["skips"].SkipReason, reached.skip, by["skip caught then error"].Status.Name, by["skip after a failed check"].Status.Name, by["skip after a failed check"].SkipReason == "", by["fails twice"].SkipReason == "")
print("timeout", by["times out"].Status.Name, reached.timeout, string.format("%.1f", by["times out"].Duration), by["yields"].Status.Name, by["yields"].Duration >= 0.2)
print("nested", by["nested run"].Status.Name, (by["nested run"].UncaughtError:find("another test run")) ~= nil)
local d = by["display"]:GetFailures()
local a, e = d[1]:GetActual(), d[1]:GetExpected()
print("display", #a, a.extra, e["5"], e["true"], d[2]:GetActual(), d[3]:GetActual() == workspace, d[3]:GetExpected())
print("tags", table.concat(by["require caught"]:GetTestTags(), ","), by["own timeout"].SuiteName, by["require caught"].SuiteName)
task.wait(0.3)
print("late", late.done, by["checks after the end"].FailedChecks, by["checks after the end"].Status.Name)

local function names(res) local n = {} for _, x in res:GetTests() do table.insert(n, x.TestName) end return table.concat(n, ",") end
print("f_suite", names(TS:RunTestsAsync({ Suite = "Door" })))
print("f_name", names(TS:RunTestsAsync({ NamePattern = "skip" })))
print("f_tags", names(TS:RunTestsAsync({ IncludeTags = { "y", "slow" } })))
print("f_id", names(TS:RunTestsAsync({ TestId = c1.TestId })), TS:RunTestsAsync({ Suite = "Door", NamePattern = "%a" }).Status.Name)
print("f_skipped", TS:RunTestsAsync({ TestId = by["skips"].TestId }).Status.Name)
print("f_errs", table.concat({ err(TS.RunTestsAsync, TS, { Bogus = 1 }), err(TS.RunTestsAsync, TS, { Suite = "" }), err(TS.RunTestsAsync, TS, { Suite = 5 }), err(TS.RunTestsAsync, TS, { IncludeTags = {} }), err(TS.RunTestsAsync, TS, 5) }, " | "))
TS:ResetTestRegistry()
print("reset", #TS:ListTests(), c1.TestName, TS:RunTestsAsync().Status.Name, TS:RunTestsAsync().Summary)
local d2 = door:RegisterTest("starts closed", function(test) test:Check(1, 1) end)
print("old suite", #TS:ListTests(), d2.SuiteName, d2.TimeoutSec, TS:RegisterSuite("Door") ~= door)
print("done", 1)
`);
await until('done', 6000);
const errs = out.filter(l => l.startsWith('ERR'));
check(!errs.length, 'the script ran (' + errs.join(' / ') + ')');
check(said('enabled') === 'true', `TestService.Enabled while playing (${said('enabled')})`);
check(said('suite') === 'Object userdata TestSuite Door 5 gameplay true true false TestSuite', `RegisterSuite: a TestSuite Object with its name, timeout and tags (${said('suite')})`);
check(/^true true true .*other options/.test(said('again') || ''), `the same suite again with no options, {} or the same options; other options an error (${said('again')})`);
const m = (said('members') || '').split(' ');
check(/read only/.test(said('members')) && /Nope is not a valid member of TestSuite/.test(said('members')) && /Expected ':' not '.'/.test(said('members')) && /not a valid property name/.test(said('members')) && /RBXScriptSignal RBXScriptSignal$/.test(said('members')),
  `its properties read only, unknown members errors, '.' an error, GetPropertyChangedSignal and Changed signals (${said('members')})`);
const re = (said('regerrs') || '').split(' | ');
check(re.length === 7 && re.every(x => x !== 'no error'), `registering errors: empty name, no function, Tags not strings, TimeoutSec out of range, empty suite name (${said('regerrs')})`);
check(/already registered.*already registered/.test(said('dup') || ''), `a test name used twice in a suite is an error, in Default too (${said('dup')})`);
check(said('case') === 'Object TestCase Door starts closed 5 true gameplay 30 slow,gameplay true', `a TestCase: its suite, name, ID, the suite's timeout and tags; its own timeout and tags first (${said('case')})`);
check(said('list') === '15 starts closed require caught own timeout', `ListTests in registration order (${said('list')})`);
check(said('changed') === '1', `TestRegistryChanged once for many registrations in one Heartbeat (${said('changed')})`);
check(said('rows') === 'starts closed=Pass:3/0 fails twice=Fail:1/3 requires=Fail:0/1 require caught=Fail:1/1 throws=Fail:0/0 throws a table=Fail:0/0 skips=Skipped:0/0 skip caught then error=Fail:0/0 skip after a failed check=Fail:0/1 times out=TimedOut:0/0 yields=Pass:1/0 checks after the end=Pass:0/0 nested run=Fail:0/0 display=Fail:0/3 own timeout=Pass:0/0',
  `each test's status and checks (${said('rows')})`);
check(/^Object TestRunResult Fail 4 10 1 15 true 4 passed, 10 failed, 1 skipped \(15 total\) in \d+ms$/.test(said('run') || ''), `the run's result: Fail, the counts, the Summary (${said('run')})`);
check(out.includes((said('run') || '').replace(/^.* true /, '')), 'the Summary printed');
check(out.some(l => /^WARN .*fails twice: Values are not equal \(line \d+\)/.test(l)) && out.some(l => /^WARN .*times out: timed out/.test(l)) && out.some(l => /^WARN .*throws: .*boom/.test(l)), 'each failed test printed with why');
check(said('failures') === '3 Values are not equal nan 7 equal true true Object 1 1 nil 1,2', `TestFailures: message (or "Values are not equal"), Matcher, Line, values shown (${said('failures')})`);
check(said('require') === 'true nil Fail true 1 caught', `Require stops the test without an UncaughtError; caught in pcall, the failure still counts (${said('require')})`);
check(said('throws') === 'true Error occurred, no output from Luau.', `an error is the UncaughtError; a table thrown, the general message (${said('throws')})`);
check(said('skip') === 'Skipped no touch screen nil Fail Fail true true', `Skip: Skipped with its reason; caught then another error, or after a failed check, Fail (${said('skip')})`);
check(said('timeout') === 'TimedOut nil 0.5 Pass true', `a test past its TimeoutSec is stopped where it yields: TimedOut; one that yields within it passes (${said('timeout')})`);
check(said('nested') === 'Fail true', `RunTestsAsync during a run is an error (${said('nested')})`);
check(said('display') === '2 nil five yes <table> true nil', `values shown: an array loses its other keys, keys become strings, a table in itself "<table>", Instances as themselves, threads nil (${said('display')})`);
check(said('tags') === 'x,y Door Default', `tags; Default suite (${said('tags')})`);
check(said('late') === 'true 0 Pass', `a check after the test ended is ignored (${said('late')})`);
check(said('f_suite') === 'starts closed,fails twice,requires,own timeout', `filter Suite (${said('f_suite')})`);
check(said('f_name') === 'skips,skip caught then error,skip after a failed check', `filter NamePattern: plain text (${said('f_name')})`);
check(said('f_tags') === 'require caught,own timeout', `filter IncludeTags: any of them (${said('f_tags')})`);
check(said('f_id') === 'starts closed NoTests', `filter TestId; every field must match; NamePattern isn't a pattern (${said('f_id')})`);
check(said('f_skipped') === 'Skipped', `every test skipped: the run is Skipped (${said('f_skipped')})`);
const fe = (said('f_errs') || '').split(' | ');
check(fe.length === 5 && fe.every(x => x !== 'no error'), `filter errors: another field, an empty Suite, a wrong type, empty IncludeTags, not a table (${said('f_errs')})`);
check(/^0 starts closed NoTests 0 passed, 0 failed, 0 skipped \(0 total\) in \d+ms$/.test(said('reset') || ''), `ResetTestRegistry: no tests, an old TestCase still readable, NoTests (${said('reset')})`);
check(said('old suite') === '1 Door 5 true', `a suite from before the reset still registers tests with its settings, but isn't the registered one (${said('old suite')})`);
console.log(fails ? `FAILED (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
