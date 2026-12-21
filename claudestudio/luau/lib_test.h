// TestService's test runner (classes/TestService.yaml, TestSuite, TestCase, TestExecutionContext, TestFailure,
// TestResult, TestRunResult), written in Luau: tests are callbacks, so they stay here.
// - RegisterTest / RegisterSuite / TestSuite:RegisterTest with their Tags and TimeoutSec (0..86400, default 30; a suite's
//   tags added to its tests', its timeout their default); a suite registered again with no options (or {}) is the same
//   suite, with options they must match (tags in any order) or it's an error; a test name used twice in a suite is an
//   error; TestRegistryChanged at most once per Heartbeat; ResetTestRegistry (not during a run).
// - RunTestsAsync(filter: TestId, Suite, NamePattern (plain, case-sensitive), IncludeTags (any of)): the tests registered
//   when it starts, one at a time in registration order, each in its own thread with its TestCase and a
//   TestExecutionContext; one run at a time; a filter with another field, a field of the wrong type, or an empty
//   TestId, Suite or IncludeTags is an error. Prints the Summary, then each failed or timed-out test and why.
// - Check / Require: equal by the docs' rules (types must match; tables by contents unless one has __eq; Instances,
//   functions and threads only if the same; the rest with ==; NaN never equal); a failure records a TestFailure (Line
//   and script of the call, Matcher "equal", the message or "Values are not equal", the values converted for display);
//   Require then stops the test (no UncaughtError); checks outside the run are ignored; details kept for the first 1000.
// - Skip(reason) stops the test as Skipped, unless a check failed or the callback caught it and threw something else.
// - Status: TimedOut (its TimeoutSec passed while it was running, or the script timeout stopped it; a yielding test is
//   stopped there with task.cancel), else Fail (a failed check or an uncaught error), else Skipped, else Pass.
//   UncaughtError: the error's message; for a non-string error, an empty string or nil, Roblox's general message.
// - The run's Status: NoTests, Fail, Skipped (every test skipped), Pass.
// OURS: TestService.Enabled is true (every run here is a playtest); durations and timeouts go by the game's clock
// (time()), so a test that runs long without yielding is caught only by the script timeout; TestId is
// "<suite>/<test>" (made unique); the objects are userdata whose typeof is "Object" (UNSURE: Roblox's); the engine
// skips a test whose registering script has left the game ("The script that registered this test no longer exists").
#pragma once
static const char* TEST_LIB = R"LUA(
do
  local STOP, SKIP = {}, {} -- (thrown by Require and Skip)
  local GENERAL = "Error occurred, no output from Luau."
  local state = setmetatable({}, { __mode = "k" }) -- object -> { class, props, ... }
  local classes = {}
  local quiet
  local function quietSignal() if not quiet then quiet = Instance.new("BindableEvent") end return quiet.Event end
  local common = {}
  function common.IsA(self, name) local s = state[self] if not s then error("Expected ':' not '.' calling member function IsA", 2) end return name == s.class or name == "Object" end
  common.isA = common.IsA
  function common.GetPropertyChangedSignal(self, name)
    local s = state[self]
    if not s then error("Expected ':' not '.' calling member function GetPropertyChangedSignal", 2) end
    if not classes[s.class].isProp[name] and name ~= "ClassName" then error(tostring(name) .. " is not a valid property name.", 2) end
    return quietSignal() -- (the properties never change)
  end
  local function defineObject(class, props, methods)
    local isProp = {} for _, n in props do isProp[n] = true end
    classes[class] = { isProp = isProp, methods = methods }
  end
  local function new(class, props, extra)
    local p = newproxy(true)
    local mt, c = getmetatable(p), classes[class]
    local s = extra or {}
    s.class, s.props = class, props
    state[p] = s
    mt.__index = function(_, k)
      if k == "ClassName" or k == "className" then return class end
      if k == "Changed" then return quietSignal() end
      if c.isProp[k] then return props[k] end
      local m = c.methods[k] or common[k]
      if m then return m end
      error(tostring(k) .. " is not a valid member of " .. class, 2)
    end
    mt.__newindex = function(_, k)
      if c.isProp[k] or k == "ClassName" then error("Unable to assign property " .. tostring(k) .. ". Property is read only", 2) end
      error(tostring(k) .. " is not a valid member of " .. class, 2)
    end
    mt.__tostring = function() return class end
    mt.__type = "Object"
    mt.__metatable = "The metatable is locked"
    return p
  end
  local function this(self, class, name, level)
    local s = state[self]
    if s == nil or s.class ~= class then error("Expected ':' not '.' calling member function " .. name, level or 3) end
    return s
  end
  local function copy(t) return table.move(t, 1, #t, 1, {}) end

  -- The registry.
  local tests, suites, ids = {}, {}, {}
  local running = false
  local pending = false
  local svc -- TestService, once used
  local function changed()
    if pending then return end
    pending = true
    game:GetService("RunService").Heartbeat:Once(function() pending = false svc:__fireRegistryChanged() end)
  end
  local function enabled(self, name) -- (after member(), from the method the script called)
    svc = self
    if not self.Enabled then error(name .. ": TestService isn't enabled (tests run only while playtesting)", 3) end
  end
  local function options(o, name, level)
    if o == nil then return {} end
    if type(o) ~= "table" then error(name .. ": options must be a table", level) end
    local tags = rawget(o, "Tags")
    if tags ~= nil then
      if type(tags) ~= "table" then error(name .. ": Tags must be an array of strings", level) end
      local n = 0 for _ in next, tags do n += 1 end
      if n ~= #tags then error(name .. ": Tags must be an array of strings", level) end
      for _, t in tags do if type(t) ~= "string" then error(name .. ": Tags must be an array of strings", level) end end
    end
    local timeout = rawget(o, "TimeoutSec")
    if timeout ~= nil and (type(timeout) ~= "number" or not (timeout >= 0 and timeout <= 86400)) then error(name .. ": TimeoutSec must be a number from 0 to 86400", level) end
    return { Tags = tags and copy(tags), TimeoutSec = timeout }
  end
  local function newSuite(name, o)
    return new("TestSuite", { SuiteName = name, TimeoutSec = o.TimeoutSec or 30 }, { tags = o.Tags or {}, names = {} })
  end
  local function suiteNamed(name)
    local s = suites[name]
    if not s then s = newSuite(name, {}) suites[name] = s end
    return s
  end
  local function register(suite, testName, callback, o, level)
    local s = state[suite]
    if type(testName) ~= "string" or testName == "" then error("RegisterTest: testName must be a non-empty string", level) end
    if type(callback) ~= "function" then error("RegisterTest: callback must be a function", level) end
    o = options(o, "RegisterTest", level + 1)
    if s.names[testName] then error("RegisterTest: a test named \"" .. testName .. "\" is already registered in suite \"" .. s.props.SuiteName .. "\"", level) end
    local id = s.props.SuiteName .. "/" .. testName
    if ids[id] then local n = 2 while ids[id .. "#" .. n] do n += 1 end id ..= "#" .. n end
    local tags, seen = {}, {}
    for _, list in { o.Tags or {}, s.tags } do for _, t in list do if not seen[t] then seen[t] = true table.insert(tags, t) end end end
    local env = getfenv(level)
    local case = new("TestCase", { SuiteName = s.props.SuiteName, TestId = id, TestName = testName, TimeoutSec = o.TimeoutSec or s.props.TimeoutSec },
      { tags = tags, callback = callback, script = type(env) == "table" and rawget(env, "script") or nil })
    s.names[testName] = true ids[id] = true
    table.insert(tests, case)
    changed()
    return case
  end

  -- Comparing and showing values.
  local function hasEq(t) local mt = getmetatable(t) return type(mt) == "table" and rawget(mt, "__eq") ~= nil end
  local function equal(a, b, seen)
    local ta = typeof(a)
    if ta ~= typeof(b) then return false end
    if ta == "table" then
      if hasEq(a) or hasEq(b) then return a == b end
      if rawequal(a, b) then return true end
      seen[a] = seen[a] or {}
      if seen[a][b] then return true end
      seen[a][b] = true
      for k, v in next, a do local w = rawget(b, k) if w == nil or not equal(v, w, seen) then return false end end
      for k in next, b do if rawget(a, k) == nil then return false end end
      return true
    end
    if ta == "Instance" or ta == "function" or ta == "thread" then return rawequal(a, b) end
    return a == b
  end
  local function display(v)
    local open = {}
    local function conv(x)
      local t = type(x)
      if t == "thread" then return nil end
      if t ~= "table" then return x end
      if open[x] then error(STOP) end
      open[x] = true
      local out = {}
      if rawget(x, 1) ~= nil then local i = 1 while rawget(x, i) ~= nil do out[i] = conv(rawget(x, i)) i += 1 end
      else for k, w in next, x do out[if type(k) == "string" then k else tostring(k)] = conv(w) end end
      open[x] = nil
      return out
    end
    local ok, r = pcall(conv, v)
    if ok then return r end
    return "<" .. typeof(v) .. ">"
  end
  local function check(self, actual, expected, message, name)
    local s = this(self, "TestCase", name, 4)
    if message ~= nil and type(message) ~= "string" and type(message) ~= "number" then error(name .. ": message must be a string, a number or nil", 3) end
    local run = s.run
    local ok = equal(actual, expected, {})
    if not (run and run.running) then return ok end -- (outside its run: ignored)
    if ok then run.passed += 1 return true end
    run.failed += 1
    if #run.failures < 1000 then
      local env = getfenv(3)
      local src = type(env) == "table" and rawget(env, "script") or nil
      table.insert(run.failures, new("TestFailure",
        { Line = debug.info(3, "l") or 0, Matcher = "equal", Message = if message == nil then "Values are not equal" else tostring(message), StackTrace = "" },
        { actual = display(actual), expected = display(expected), source = src }))
    end
    return false
  end

  defineObject("TestSuite", { "SuiteName", "TimeoutSec" }, {
    GetTestTags = function(self) return copy(this(self, "TestSuite", "GetTestTags").tags) end,
    RegisterTest = function(self, testName, callback, o)
      this(self, "TestSuite", "RegisterTest")
      svc = game:GetService("TestService")
      if not svc.Enabled then error("RegisterTest: TestService isn't enabled (tests run only while playtesting)", 2) end
      return register(self, testName, callback, o, 3)
    end,
  })
  defineObject("TestCase", { "SuiteName", "TestId", "TestName", "TimeoutSec" }, {
    Check = function(self, actual, expected, message) check(self, actual, expected, message, "Check") end,
    Require = function(self, actual, expected, message) if not check(self, actual, expected, message, "Require") and state[self].run and state[self].run.running then error(STOP, 0) end end,
    GetTestTags = function(self) return copy(this(self, "TestCase", "GetTestTags").tags) end,
  })
  defineObject("TestExecutionContext", {}, {
    Skip = function(self, reason)
      local s = this(self, "TestExecutionContext", "Skip")
      if reason ~= nil and type(reason) ~= "string" and type(reason) ~= "number" then error("Skip: reason must be a string", 2) end
      if s.run.running then s.run.skipped = true s.run.reason = if reason == nil then "" else tostring(reason) end
      error(SKIP, 0)
    end,
  })
  defineObject("TestFailure", { "Line", "Matcher", "Message", "StackTrace" }, {
    GetActual = function(self) return this(self, "TestFailure", "GetActual").actual end,
    GetExpected = function(self) return this(self, "TestFailure", "GetExpected").expected end,
    GetSource = function(self) local s = this(self, "TestFailure", "GetSource").source if s and s.Parent ~= nil then return s end return nil end,
  })
  defineObject("TestResult", { "Duration", "FailedChecks", "PassedChecks", "SkipReason", "Status", "SuiteName", "TestId", "TestName", "UncaughtError" }, {
    GetFailures = function(self) return copy(this(self, "TestResult", "GetFailures").failures) end,
    GetTestTags = function(self) return copy(this(self, "TestResult", "GetTestTags").tags) end,
  })
  defineObject("TestRunResult", { "Duration", "Failed", "Passed", "Skipped", "Status", "Summary", "Total" }, {
    GetTests = function(self) return copy(this(self, "TestRunResult", "GetTests").tests) end,
  })

  function lib.methods.RegisterTest(self, testName, callback, o)
    member(self, "TestService", "RegisterTest") enabled(self, "RegisterTest")
    return register(suiteNamed("Default"), testName, callback, o, 3)
  end
  function lib.methods.RegisterSuite(self, name, o)
    member(self, "TestService", "RegisterSuite") enabled(self, "RegisterSuite")
    if type(name) ~= "string" or name == "" then error("RegisterSuite: suiteName must be a non-empty string", 2) end
    local given = type(o) == "table" and next(o) ~= nil
    o = options(o, "RegisterSuite", 3)
    local s = suites[name]
    if s then
      if given then
        local st = state[s]
        local want, have = table.clone(o.Tags or {}), table.clone(st.tags)
        table.sort(want) table.sort(have)
        if (o.TimeoutSec or 30) ~= s.TimeoutSec or table.concat(want, "\0") ~= table.concat(have, "\0") then
          error("RegisterSuite: suite \"" .. name .. "\" is already registered with other options", 2)
        end
      end
      return s
    end
    s = newSuite(name, o)
    suites[name] = s
    changed()
    return s
  end
  function lib.methods.ListTests(self) member(self, "TestService", "ListTests") enabled(self, "ListTests") return copy(tests) end
  function lib.methods.ResetTestRegistry(self)
    member(self, "TestService", "ResetTestRegistry") enabled(self, "ResetTestRegistry")
    if running then error("ResetTestRegistry: a test run is in progress", 2) end
    for _, s in suites do state[s].names = {} end -- (an old suite still registers tests, its names free again)
    tests, suites, ids = {}, {}, {}
    changed()
  end

  local function runOne(case)
    local c = state[case]
    local run = { running = true, passed = 0, failed = 0, failures = {}, skipped = false, reason = "" }
    c.run = run
    local start = time()
    local engineSkip = c.script ~= nil and not c.script:IsDescendantOf(game)
    local ok, thrown, finished, timedOut = true, nil, engineSkip, false
    if not engineSkip then
      local ctx = new("TestExecutionContext", {}, { run = run })
      local th = task.spawn(function()
        ok, thrown = xpcall(c.callback, function(e) return e end, case, ctx)
        finished = true
      end)
      local limit = case.TimeoutSec
      while not finished do
        if limit > 0 and time() - start >= limit then timedOut = true task.cancel(th) break end
        task.wait()
      end
      if limit > 0 and time() - start > limit then timedOut = true end
    end
    run.running = false
    local uncaught = ""
    if not ok and thrown ~= STOP and thrown ~= SKIP then
      uncaught = if (type(thrown) == "string" and thrown ~= "") or type(thrown) == "number" then tostring(thrown) else GENERAL
      if string.find(uncaught, "Script timeout", 1, true) then timedOut = true end
    end
    local status = if timedOut then Enum.TestCaseStatus.TimedOut
      elseif run.failed > 0 or uncaught ~= "" then Enum.TestCaseStatus.Fail
      elseif engineSkip or run.skipped then Enum.TestCaseStatus.Skipped
      else Enum.TestCaseStatus.Pass
    return new("TestResult", {
      Duration = time() - start, FailedChecks = run.failed, PassedChecks = run.passed,
      SkipReason = if status ~= Enum.TestCaseStatus.Skipped then "" elseif engineSkip then "The script that registered this test no longer exists" else run.reason,
      Status = status, SuiteName = case.SuiteName, TestId = case.TestId, TestName = case.TestName, UncaughtError = uncaught,
    }, { failures = run.failures, tags = c.tags })
  end
  local FILTER = { TestId = "string", Suite = "string", NamePattern = "string", IncludeTags = "table" }
  function lib.methods.RunTestsAsync(self, filter)
    member(self, "TestService", "RunTestsAsync") enabled(self, "RunTestsAsync")
    if running then error("RunTestsAsync: another test run is in progress", 2) end
    if filter ~= nil and type(filter) ~= "table" then error("RunTestsAsync: filter must be a table", 2) end
    filter = filter or {}
    for k, v in next, filter do
      if FILTER[k] == nil then error("RunTestsAsync: filter has no field " .. tostring(k), 2) end
      if type(v) ~= FILTER[k] then error("RunTestsAsync: filter." .. k .. " must be a " .. (if k == "IncludeTags" then "array of strings" else "string"), 2) end
    end
    if filter.TestId == "" or filter.Suite == "" then error("RunTestsAsync: filter.TestId and filter.Suite can't be empty", 2) end
    local want = filter.IncludeTags
    if want then
      if #want == 0 then error("RunTestsAsync: filter.IncludeTags can't be empty", 2) end
      for _, t in want do if type(t) ~= "string" then error("RunTestsAsync: filter.IncludeTags must be an array of strings", 2) end end
    end
    local chosen = {}
    for _, case in tests do
      local c = state[case]
      local match = (filter.TestId == nil or case.TestId == filter.TestId) and (filter.Suite == nil or case.SuiteName == filter.Suite)
        and (filter.NamePattern == nil or string.find(case.TestName, filter.NamePattern, 1, true) ~= nil)
      if match and want then
        match = false
        for _, t in want do if table.find(c.tags, t) then match = true break end end
      end
      if match then table.insert(chosen, case) end
    end
    running = true
    local start = time()
    local results, passed, failed, skipped = {}, 0, 0, 0
    local ok, err = pcall(function()
      for _, case in chosen do
        local r = runOne(case)
        table.insert(results, r)
        if r.Status == Enum.TestCaseStatus.Pass then passed += 1
        elseif r.Status == Enum.TestCaseStatus.Skipped then skipped += 1
        else failed += 1 end
      end
    end)
    running = false
    if not ok then error(err, 2) end
    local duration = time() - start
    local status = if #chosen == 0 then Enum.TestRunStatus.NoTests elseif failed > 0 then Enum.TestRunStatus.Fail
      elseif passed == 0 then Enum.TestRunStatus.Skipped else Enum.TestRunStatus.Pass
    local summary = string.format("%d passed, %d failed, %d skipped (%d total) in %dms", passed, failed, skipped, #chosen, math.round(duration * 1000))
    print(summary)
    for _, r in results do
      if r.Status == Enum.TestCaseStatus.TimedOut then
        warn(r.TestId .. ": timed out" .. (if r.UncaughtError ~= "" then " (" .. r.UncaughtError .. ")" else ""))
      elseif r.Status == Enum.TestCaseStatus.Fail then
        local f = state[r].failures[1]
        warn(r.TestId .. ": " .. (if r.UncaughtError ~= "" then r.UncaughtError elseif f then f.Message .. " (line " .. f.Line .. ")" else "failed"))
      end
    end
    return new("TestRunResult", { Duration = duration, Failed = failed, Passed = passed, Skipped = skipped, Status = status, Summary = summary, Total = #chosen }, { tests = results })
  end
end
)LUA";
