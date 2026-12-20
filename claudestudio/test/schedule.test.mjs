// The task scheduler's order (libraries/task.yaml; luau/binding.cpp task_defer, drain_deferred), without the page:
// - task.spawn runs at once; task.defer "at the end of the current resumption cycle": when the running thread yields
//   or ends, in the order deferred, before anything waiting for a later time (task.delay(0), task.wait()), in the
//   same frame; what a deferred thread defers runs in that same cycle, after the rest;
// - task.cancel stops a deferred thread; the legacy spawn() still waits for the next step;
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
_G.n = 0
local function loop() _G.n += 1 if _G.n < 200000 then task.defer(loop) end end
task.delay(0.2, function() loop() task.wait() print("loop", _G.n >= 10000 and _G.n < 200000) end)
`);
for (let i = 1; i <= 40; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); await new Promise(r => setImmediate(r)); }
const order = said('order')[0];
check(order === 'spawn main defer1 defer2@same event after-event nested delay0 legacy@later waited', `spawn at once; defers and a fired event's handler in the order queued when the thread yields, in the same frame, a nested defer after them; the cancelled one never; legacy spawn and task.delay(0) on the next step (${order})`);
check(said('loop')[0] === 'true', `a thread deferring itself runs at most 10000 times a pass of the queue, so a frame ends (${said('loop')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no errors (${out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
