// require(ModuleScript) (globals/RobloxGlobals.yaml; luau/lib_callbacks.h lib.require), without the page:
// - a module runs once, its value kept by the instance (a clone runs again; a changed Source doesn't);
// - its `script` is the module, and it runs in a thread of its own; one that doesn't yield returns at once;
// - a module may yield while it loads (task.wait, WaitForChild on what isn't there yet): the requirer waits, and a
//   second thread requiring it meanwhile waits for the same value, the module running once;
// - errors: no value or two ("Module code did not return exactly one value"); a module's own error, or its syntax
//   error, reported as it is while require raises "Requested module experienced an error while loading" (also to the
//   threads waiting on a yielding one); a cycle ("Requested module was required recursively", also after a yield);
//   a non-module argument;
// - require by a string path, from the script that calls it (./, ../, @self/, @game/, ..), and its errors.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('req', `
local RS = game:GetService("ReplicatedStorage")
local function mod(name, src) local m = Instance.new("ModuleScript") m.Name = name m.Source = src m.Parent = RS return m end
_G.runs = 0
local a = mod("A", "_G.runs += 1 return { n = _G.runs }")
print("once", require(a) == require(a), _G.runs)
local cl = a:Clone() cl.Parent = RS
print("clone", require(cl) ~= require(a), _G.runs)
local chg = mod("Chg", "return 1") require(chg) chg.Source = "return 2"
print("source", require(chg))
print("script", require(mod("SP", "return script.Name .. ' ' .. script.Parent.Name")))
print("thread", require(mod("Th", "return coroutine.running()")) ~= coroutine.running())
local sync = false task.spawn(function() require(mod("Sync", "return 1")) sync = true end) print("sync", sync)
print("none", pcall(require, mod("Nil", "local x = 1")))
print("two", pcall(require, mod("Two", "return 1, 2")))
print("err", pcall(require, mod("Bad", "error('boom')")))
print("syntax", pcall(require, mod("Syn", "return {")))
mod("C1", "return require(script.Parent.C2)") mod("C2", "return require(script.Parent.C1)")
print("cycle", pcall(require, RS.C1))
print("arg", select(2, pcall(require, workspace)), select(2, pcall(require, 5)))
-- require-by-string: from the calling script ("./" its parent, "../" its grandparent, "@self/" itself, "@game/" game).
local lib = Instance.new("Folder") lib.Name = "Lib" lib.Parent = RS
local function lmod(name, src, parent) local m = Instance.new("ModuleScript") m.Name = name m.Source = src m.Parent = parent or lib return m end
lmod("Helper", "return 'helper'")
local util = lmod("Util", "return require('./Helper') .. '+util'")
local deep = Instance.new("Folder") deep.Name = "Deep" deep.Parent = lib
lmod("Inner", "return require('../Util') .. '+inner'", deep)
local own = lmod("Own", "return require('@self/Child') .. '+' .. require('./Deep/../Helper')")
lmod("Child", "return 'child'", own)
print("bystring", require(lib.Deep.Inner), require(own), require("@game/ReplicatedStorage/Lib/Helper"))
print("bystringerr", (select(2, pcall(require, lmod("NoPrefix", "return require('Helper')")))), (select(2, pcall(require, lmod("Missing", "return require('./Nope')")))))
-- Yielding while it loads.
_G.yruns = 0
local y = mod("Y", "_G.yruns += 1 task.wait(0.1) return { at = time() }")
local t0 = time()
task.spawn(function() local v = require(y) print("yield", typeof(v), time() - t0 >= 0.09) _G.first = v end)
task.spawn(function() local v = require(y) print("yield2", v == _G.first, _G.yruns) end)
local w = mod("W", "return script.Parent:WaitForChild('Later', 5).Value")
task.spawn(function() print("waitfor", require(w)) end)
task.delay(0.2, function() local v = Instance.new("StringValue") v.Name = "Later" v.Value = "arrived" v.Parent = RS end)
local yc = mod("YC", "task.wait(0.05) return require(script)")
task.spawn(function() print("ycycle", pcall(require, yc)) end)
local yb = mod("YB", "task.wait(0.05) error('late boom', 0)")
task.spawn(function() print("yerr", pcall(require, yb)) end)
task.spawn(function() print("yerr2", pcall(require, yb)) end)
`);
for (let i = 1; i <= 60; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); await new Promise(r => setImmediate(r)); }
const one = t => said(t)[0];
const FAILED = 'false Requested module experienced an error while loading';
const errs = out.filter(l => l.startsWith('ERR')).map(l => l.split('\n')[0]);
check(one('once') === 'true 1', `a module runs once, its value kept (${one('once')})`);
check(one('clone') === 'true 2', `a clone is another module: it runs again (${one('clone')})`);
check(one('source') === '1', `a changed Source doesn't run it again (${one('source')})`);
check(one('script') === 'SP ReplicatedStorage', `its script is the module (${one('script')})`);
check(one('thread') === 'true' && one('sync') === 'true', `it runs in a thread of its own; one that doesn't yield returns at once (${one('thread')}, ${one('sync')})`);
check(one('none') === 'false Module code did not return exactly one value' && one('two') === 'false Module code did not return exactly one value', `no value, or two: "Module code did not return exactly one value" (${one('none')}; ${one('two')})`);
check(one('err') === FAILED && errs.some(l => /ReplicatedStorage\.Bad:1: boom/.test(l)), `its error: reported as it is, named by its full name; require raises Roblox's message (${one('err')})`);
check(one('syntax') === FAILED && errs.some(l => /ReplicatedStorage\.Syn:1: /.test(l)), `a syntax error: the same (${one('syntax')})`);
check(one('cycle') === FAILED && errs.some(l => /ReplicatedStorage\.C2:1: Requested module was required recursively/.test(l)), `a cycle: the inner require raises "required recursively" (${one('cycle')}; ${errs.filter(l => /recursively/.test(l)).join(' | ')})`);
check(one('arg') === 'Attempted to call require with invalid argument(s). Attempted to call require with invalid argument(s).', `a non-module argument (${one('arg')})`);
check(one('bystring') === 'helper+util+inner child+helper helper', `require by a string path: ./, ../, @self/, @game/ and .. (${one('bystring')})`);
check(one('bystringerr') === FAILED.slice(6) + ' ' + FAILED.slice(6) && errs.some(l => /NoPrefix:1: require path must start with a valid prefix/.test(l)) && errs.some(l => /Missing:1: require: ".\/Nope" doesn't name an instance/.test(l)), `a path without a prefix, or naming nothing, is an error (${one('bystringerr')})`);
check(one('yield') === 'table true', `a module that yields while it loads: the requirer waits for its value (${one('yield')})`);
check(one('yield2') === 'true 1', `a second thread requiring it meanwhile gets the same value; it ran once (${one('yield2')})`);
check(one('waitfor') === 'arrived', `WaitForChild at a module's top, for what comes later (${one('waitfor')})`);
check(one('ycycle') === FAILED && errs.some(l => /ReplicatedStorage\.YC:1: Requested module was required recursively/.test(l)), `requiring itself after a yield is still a cycle (${one('ycycle')})`);
check(one('yerr') === FAILED && one('yerr2') === FAILED && errs.some(l => /late boom/.test(l)), `a yielding module's error: both waiting threads get Roblox's message (${one('yerr')}; ${one('yerr2')})`);
const expected = /Bad:1: boom|Syn:1: |required recursively|experienced an error while loading|late boom|valid prefix|doesn't name an instance/;
check(errs.every(l => expected.test(l)), `no other errors (${errs.filter(l => !expected.test(l)).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
