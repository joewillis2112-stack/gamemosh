// The task scheduler's order (libraries/task.yaml; luau/binding.cpp task_defer, drain_deferred), without the page:
// - task.spawn runs at once; task.defer "at the end of the current resumption cycle": when the running thread yields
//   or ends, in the order deferred, before anything waiting for a later time (task.delay(0), task.wait()), in the
//   same frame; what a deferred thread defers runs in that same cycle, after the rest;
// - task.cancel stops a deferred thread; the legacy wait(), spawn() and delay() take at least 29 ms (globals/RobloxGlobals.yaml),
//   wait returning the time waited and elapsedTime(), spawn's and delay's function given the same two;
// - deferred event handlers and task.defer's threads share one queue, in the order queued (Roblox's deferred events);
// - a thread that defers itself again and again runs at most 10000 times a pass of the queue (OURS), so it can't hang
//   the page.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('sched', `
task.spawn(function()
  local log, t0 = {}, time()
  local function L(s) table.insert(log, s) end
  task.defer(function() L("defer1") task.defer(function() L("nested") end) end)
  task.spawn(function() L("spawn") end)
  task.delay(0, function() L("delay0") end)
  L("main")
  task.defer(function() L("defer2" .. (time() == t0 and "@same" or "@later")) end)
  local c = task.defer(function() L("cancelled") end) task.cancel(c)
  spawn(function() L("legacy" .. (time() == t0 and "@same" or "@later")) end)
  local b = Instance.new("BindableEvent") b.Event:Connect(function() L("event") end)
  b:Fire() task.defer(function() L("after-event") end)
  task.wait()
  L("waited")
  task.wait(0.1)
  print("order", table.concat(log, " "))
end)
task.spawn(function()
  local t0 = time()
  local a, b = wait()
  print("legacywait", a >= 0.029 and a < 0.05, type(b) == "number", time() - t0 >= 0.029)
  spawn(function(e, g) print("legacyspawn", e >= 0.029, type(g) == "number") end)
  delay(0, function(e, g) print("legacydelay", e >= 0.029, type(g) == "number") end)
  print("legacywait2", math.abs((wait(0.1)) - 0.1) < 0.02)
end)
_G.n = 0
local function loop() _G.n += 1 if _G.n < 200000 then task.defer(loop) end end
task.delay(0.2, function() loop() task.wait() print("loop", _G.n >= 10000 and _G.n < 200000) end)
`);
for (let i = 1; i <= 40; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); await new Promise(r => setImmediate(r)); }
const order = said('order')[0];
check(order === 'spawn main defer1 defer2@same event after-event nested delay0 waited legacy@later', `spawn at once; defers and a fired event's handler in the order queued when the thread yields, in the same frame, a nested defer after them; the cancelled one never; task.delay(0) and task.wait() on the next step, the legacy spawn at least 29 ms on, after them (${order})`);
check(said('legacywait')[0] === 'true true true' && said('legacywait2')[0] === 'true', `the legacy wait: at least 29 ms (two frames at 60), returning the time waited and elapsedTime() (${said('legacywait')[0]}; ${said('legacywait2')[0]})`);
check(said('legacyspawn')[0] === 'true true' && said('legacydelay')[0] === 'true true', `the legacy spawn and delay: at least 29 ms, the function given the time it waited and elapsedTime() (${said('legacyspawn')[0]}; ${said('legacydelay')[0]})`);
check(said('loop')[0] === 'true', `a thread deferring itself runs at most 10000 times a pass of the queue, so a frame ends (${said('loop')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no errors (${out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
