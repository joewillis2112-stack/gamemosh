// Script lifecycle (web/luau.js runsHere and stop, luau/binding.cpp cs_stop, web/datamodel.js BaseScript), from Luau,
// against the creator docs (classes/BaseScript.yaml, Script.yaml, ReplicatedStorage.yaml, ServerStorage.yaml,
// enums/RunContext.yaml) and Roblox's API dump (the class tree):
// - LuaSourceContainer > BaseScript > Script > LocalScript; ModuleScript isn't a BaseScript;
// - Disabled is Enabled turned over; each fires its Changed;
// - disabling a running script: its waiting threads never resume, its connections end; the thread running goes on until
//   it yields; enabling it again starts a fresh run; destroying it (or an ancestor) stops it;
// - RunContext: Server and Client run in ReplicatedStorage, not in ServerStorage; Client not in ServerScriptService;
//   Plugin never; a new RunContext restarts it; a LocalScript's is ignored;
// - a handler's errors name its script (ScriptContext.Error); a Client script can't loadstring;
// - place files keep Enabled; Disabled follows it.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const count = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).length;
const run = (src, n = 4) => { vm.run('driver', src); frame(n); };

// The class tree.
run(`local ls, s, m = Instance.new("LocalScript"), Instance.new("Script"), Instance.new("ModuleScript")
print("tree", ls:IsA("Script"), ls:IsA("BaseScript"), s:IsA("LuaSourceContainer"), m:IsA("BaseScript"), m:IsA("LuaSourceContainer"),
  pcall(function() return m.Enabled end), (pcall(Instance.new, "BaseScript")), s.RunContext, s.Disabled)`);
check(/^true true true false true false .* false Enum\.RunContext\.Legacy false$/.test(said('tree')[0] || ''), `LocalScript is a Script, a BaseScript; ModuleScript has no Enabled; BaseScript not creatable (${said('tree')[0]})`);

// Disabled and Enabled.
run(`local s = Instance.new("Script")
local seen = {}
s.Changed:Connect(function(p) table.insert(seen, p) end)
s.Disabled = true
task.wait()
print("pair", s.Enabled, s.Disabled, table.concat(seen, ","))
s.Enabled = true
print("pair2", s.Disabled)`);
check(said('pair')[0] === 'false true Enabled,Disabled' && said('pair2')[0] === 'false', `Disabled is Enabled turned over; both fire Changed (${said('pair')[0]}; ${said('pair2')[0]})`);

// A running script: a loop, a connection, a delay. Disabled: they stop; the running thread goes on until it yields.
run(`local b = Instance.new("BindableEvent") b.Name = "Bell" b.Parent = workspace
local s = Instance.new("Script") s.Name = "Ticker"
s.Source = [[
print("start")
local bell = workspace:WaitForChild("Bell")
_G.conn = bell.Event:Connect(function(x) print("rang", x) end)
task.delay(0.5, function() print("delayed") end)
task.spawn(function() while true do task.wait(0.1) print("tick") end end)
]]
s.Parent = game:GetService("ServerScriptService")`, 3);
const ticks0 = count('tick');
run(`workspace.Bell:Fire(1)
task.wait()
game:GetService("ServerScriptService").Ticker.Enabled = false
print("connected", _G.conn.Connected)
workspace.Bell:Fire(2)`, 60);
check(count('start') === 1 && said('rang').join() === '1' && said('connected')[0] === 'false', `disabled: its connection ends (Connected false), a fire after that isn't heard (${said('rang')}; ${said('connected')})`);
check(count('tick') === ticks0 && !said('delayed').length, `disabled: its waiting threads (a loop, a task.delay) never resume (${ticks0} -> ${count('tick')}; delayed ${said('delayed').length})`);
run(`game:GetService("ServerScriptService").Ticker.Enabled = true`, 20);
check(count('start') === 2 && count('tick') > ticks0, `enabled again: a fresh run (${count('start')} starts)`);
run(`game:GetService("ServerScriptService").Ticker:Destroy()`, 2);
const ticks1 = count('tick');
frame(30);
check(count('tick') === ticks1, `destroyed: it stops (${ticks1} -> ${count('tick')})`);

// The thread running when its script is disabled goes on until it next yields; a fired handler of its stays quiet.
run(`local f = Instance.new("Folder") f.Name = "Box" f.Parent = workspace
local s = Instance.new("Script") s.Name = "Self"
s.Source = [[
script.Disabled = true
print("still")
task.wait()
print("never")
]]
s.Parent = workspace
local s2 = Instance.new("Script") s2.Name = "Boxed"
s2.Source = [[ while true do task.wait(0.1) print("boxed") end ]]
s2.Parent = f`, 20);
check(said('still').length === 1 && !said('never').length, `a script that disables itself runs on until it yields (${said('still').length}, ${said('never').length})`);
const boxed = count('boxed');
run(`workspace.Box:Destroy()`, 30);
check(boxed > 0 && count('boxed') === boxed, `destroying an ancestor stops it (${boxed} -> ${count('boxed')})`);

// RunContext.
run(`local function mk(name, ctx, where, cls)
  local s = Instance.new(cls or "Script") s.Name = name
  if ctx then s.RunContext = Enum.RunContext[ctx] end
  s.Source = 'print("ran", script.Name)'
  s.Parent = where
  return s
end
local RS, SS, SSS = game:GetService("ReplicatedStorage"), game:GetService("ServerStorage"), game:GetService("ServerScriptService")
mk("LegacyRS", nil, RS) mk("ServerRS", "Server", RS) mk("ClientRS", "Client", RS) mk("ServerSS", "Server", SS)
mk("ClientSSS", "Client", SSS) mk("ServerSSS", "Server", SSS) mk("PluginWS", "Plugin", workspace) mk("ClientWS", "Client", workspace)
mk("ServerSG", "Server", game:GetService("StarterGui")) mk("LocalRS", "Server", RS, "LocalScript")`, 4);
const ran = said('ran').sort().join(',');
check(ran === 'ClientRS,ClientWS,ServerRS,ServerSSS', `RunContext: Server/Client run in ReplicatedStorage and the Workspace; not ServerStorage, a template, Client in ServerScriptService, Plugin; Legacy and a LocalScript's ignored one not in ReplicatedStorage (${ran})`);
run(`local s = game:GetService("ReplicatedStorage").ServerRS
s.Source = 'print("ctx", script.RunContext.Name) while true do task.wait(0.1) print("ctxtick", script.RunContext.Name) end'
s.Enabled = false s.Enabled = true`, 10);
run(`game:GetService("ReplicatedStorage").ServerRS.RunContext = Enum.RunContext.Client`, 10);
const ct = said('ctxtick'), lastServer = ct.lastIndexOf('Server'), firstClient = ct.indexOf('Client');
check(said('ctx').join() === 'Server,Client' && lastServer < firstClient, `a new RunContext: the run stops and a fresh one starts (${said('ctx')}; ticks ${ct.length})`);
run(`game:GetService("ReplicatedStorage").ServerRS.RunContext = Enum.RunContext.Legacy`, 2);
const ct1 = count('ctxtick');
frame(20);
check(count('ctxtick') === ct1, `back to Legacy in ReplicatedStorage: it stops and doesn't start again (${ct1} -> ${count('ctxtick')})`);

// A handler's error names its script (its thread takes the script's environment); a Client script can't loadstring.
run(`game:GetService("ScriptContext").Error:Connect(function(msg, trace, s) print("scerr", s and s.Name) end)
game:GetService("ServerScriptService").LoadStringEnabled = true
local b = Instance.new("BindableEvent") b.Name = "Oops" b.Parent = workspace
local s = Instance.new("Script") s.Name = "Handler"
s.Source = [[ workspace.Oops.Event:Connect(function() task.wait() error("in a handler") end) ]]
s.Parent = workspace
local c = Instance.new("Script") c.Name = "Cli" c.RunContext = Enum.RunContext.Client
c.Source = [[ print("ls", loadstring("return 1")) ]]
c.Parent = workspace`, 3);
run(`workspace.Oops:Fire()`, 4);
check(said('scerr').includes('Handler'), `an error in a handler (after it yields) names its script (${said('scerr')})`);
check(said('ls')[0] === 'nil loadstring() is not available', `a Client script can't loadstring (${said('ls')[0]})`);

// Place files: Enabled kept, Disabled follows.
run(`local s = Instance.new("Script") s.Name = "Saved" s.Disabled = true s.RunContext = Enum.RunContext.Client s.Parent = game:GetService("ServerStorage")`, 1);
const file = savePlace(dm);
const saved = JSON.stringify(file);
const dm2 = new DataModel(); loadPlace(dm2, JSON.parse(saved));
const s2 = dm2.service('ServerStorage').children.find(c => c.props.Name === 'Saved');
check(!/"Disabled"/.test(saved) && s2 && s2.props.Enabled === false && s2.props.Disabled === true && String(s2.props.RunContext.name || s2.props.RunContext) === 'Client', `place file: Enabled and RunContext saved, Disabled worked out (${s2 && [s2.props.Enabled, s2.props.Disabled, s2.props.RunContext]})`);

check(!out.some(l => l.startsWith('ERR ') && !l.includes('in a handler')), `no other errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
