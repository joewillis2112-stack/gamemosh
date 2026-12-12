// CollectionService:CreateCollection / GetCollections and the Collection datatype (luau/lib_callbacks.h, web/selector.js,
// datatypes/Collection.yaml), and RunService:BindToSimulation / BindToAnimation (classes/RunService.yaml), from Luau:
// - a collection's members: those under its root that match, joining and leaving as tags, attributes, properties,
//   names and parents change (each frame); OnAdded (and for the members already there when assigned), OnRemoved;
// - callbacks: OnX on members with event X (others skipped), OnPropertyChanged.X, OnAttributeChanged.X, OnHeartbeat with
//   deltaTime; each assigned once; a name no class has is an error; a callback whose instance stopped matching is
//   skipped and the instance leaves;
// - Enabled, Query and Root (read-only), ForEach (a snapshot), GetCount, Destroy, GetCollections, :in-radius followed
//   each frame, a destroyed root;
// - fixed bindings: Hz60 and Hz30 with deltaTime, priorities in order, animation before simulation, Disconnect, errors.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const run = dm.service('RunService');
let t = 0, fails = 0;
const fire = (ev, args) => { dm.fire(run, ev, args); vm.flush(); };
// A frame in play.js's order.
const frame = (n = 1, dt = 1 / 60) => { for (let i = 0; i < n; i++) { t += dt; fire('__Collections', []); fire('PreAnimation', [dt]); fire('__Animation', [dt]); fire('PreSimulation', [dt]); fire('__Simulation', [dt]); dm.stepClock(dt); fire('PostSimulation', [dt]); fire('Heartbeat', [dt]); vm.step(t); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const lua = src => { vm.run('t', src); vm.flush(); };
const ask = src => { out.length = 0; lua(`print(${src})`); return out.join('\n'); };
const log = () => ask('table.concat(_G.log, " ")');
const clear = () => lua('table.clear(_G.log)');

lua(`_G.log = {}
local CS = game:GetService("CollectionService")
local function new(cls, name, parent, tag) local i = Instance.new(cls); i.Name = name; if tag then i:AddTag(tag) end; i.Parent = parent; return i end
_G.new = new
new("Part", "A", workspace, "Kill"); new("Part", "B", workspace, "Kill"); new("Part", "C", workspace)
_G.kill = CS:CreateCollection("Part.Kill")`);
check(ask('typeof(_G.kill), _G.kill.Query, _G.kill.Root == workspace, _G.kill.Enabled, _G.kill:GetCount()') === 'Collection Part.Kill true true 2', 'a new collection: typeof Collection, Query, Root Workspace, Enabled, its members already counted');
lua(`function _G.kill.OnAdded(p) table.insert(_G.log, "+" .. p.Name) end
function _G.kill.OnRemoved(p) table.insert(_G.log, "-" .. p.Name) end`);
check(log() === '+A +B', `assigning OnAdded runs it for the members already there (${log()})`);
clear();
lua(`workspace.C:AddTag("Kill")`);
check(log() === '' && ask('_G.kill:GetCount()') === '2', 'a tag added: not a member until the collection looks again (each frame)');
frame();
check(log() === '+C' && ask('_G.kill:GetCount(), #game:GetService("CollectionService"):GetCollections(workspace.C), game:GetService("CollectionService"):GetCollections(workspace.C)[1] == _G.kill') === '3 1 true', `then it joins: OnAdded, GetCount 3, GetCollections names it (${log()})`);
clear();
lua(`workspace.A:RemoveTag("Kill"); workspace.B.Parent = nil; _G.new("Part", "D", workspace, "Kill"); _G.new("WedgePart", "W", workspace, "Kill"); _G.new("Folder", "F", workspace, "Kill")`);
frame();
check(log() === '-A -B +D' && ask('_G.kill:GetCount()') === '2', `untagged and unparented leave (OnRemoved), a new tagged Part joins, a WedgePart and a Folder don't (Part: IsA) (${log()})`);
clear();

// Callbacks.
check(/already been assigned/.test(ask('pcall(function() _G.kill.OnAdded = function() end end)')), 'a callback can be assigned only once');
check(/no class has an event named Tuched/.test(ask('pcall(function() function _G.kill.OnTuched() end end)')), 'a misspelled event (OnTuched) is an error');
check(/no class has a property named Colr/.test(ask('pcall(function() _G.kill.OnPropertyChanged.Colr = function() end end)')), 'a property no class has is an error');
lua(`_G.mixed = game:GetService("CollectionService"):CreateCollection(".Mix")
_G.new("Part", "P1", workspace, "Mix"); local f = _G.new("Folder", "F1", workspace, "Mix")
function _G.mixed.OnChildAdded(inst, child) table.insert(_G.log, inst.Name .. "<" .. child.Name) end
function _G.mixed.OnTouched(inst, other) table.insert(_G.log, "touch") end
function _G.mixed.OnPropertyChanged.Transparency(inst) table.insert(_G.log, inst.Name .. ".T=" .. inst.Transparency) end
function _G.mixed.OnAttributeChanged.Hp(inst) table.insert(_G.log, inst.Name .. ".Hp=" .. tostring(inst:GetAttribute("Hp"))) end`);
frame();
lua(`_G.new("Part", "kid", workspace.F1); workspace.P1.Transparency = 0.5; workspace.F1:SetAttribute("Hp", 3); workspace.C.Transparency = 0.25`);
frame();
check(log() === 'F1<kid P1.T=0.5 F1.Hp=3', `OnChildAdded(inst, child), OnPropertyChanged.Transparency (only on members: C isn't one), OnAttributeChanged.Hp; OnTouched on a Folder member is skipped, not an error (${log()})`);
clear();
lua(`_G.clear = game:GetService("CollectionService"):CreateCollection("Part#Glass[Transparency = 0]")
local p = _G.new("Part", "Glass", workspace)
function _G.clear.OnPropertyChanged.Transparency(inst) table.insert(_G.log, "changed " .. inst.Name) end
function _G.clear.OnRemoved(inst) table.insert(_G.log, "left " .. inst.Name) end`);
frame();
lua('workspace.Glass.Transparency = 1');
frame();
check(log() === 'left Glass', `a callback whose instance stopped matching first is skipped, and it leaves (${log()})`);
clear();
lua(`_G.beats = 0; function _G.kill.OnHeartbeat(inst, dt) _G.beats += 1; _G.dt = dt end`);
frame(3);
check(ask('_G.beats, string.format("%.4f", _G.dt)') === '6 0.0167', 'OnHeartbeat: once a step for each member (2 members, 3 frames), with deltaTime');
// A member that stops matching after the frame's look (a script on PreSimulation untags it) gets no OnHeartbeat: it leaves first.
lua(`_G.beats = 0; _G.untag = game:GetService("RunService").PreSimulation:Connect(function() workspace.D:RemoveTag("Kill") _G.untag:Disconnect() end)`);
frame();
check(ask('_G.beats') === '1' && log() === '-D', `one that stops matching mid-frame leaves before OnHeartbeat (${ask('_G.beats')}, ${log()})`);
lua('workspace.D:AddTag("Kill")'); frame(); clear();

// Enabled, read-only members, ForEach, Destroy.
lua('_G.kill.Enabled = false');
check(log() === '-C -D' && ask('_G.kill:GetCount()') === '0', `Enabled false: OnRemoved for each member, empty (${log()})`);
clear(); const beatsBefore = ask('_G.beats'); frame();
check(ask('_G.beats') === beatsBefore, 'and no callbacks while disabled');
lua('_G.kill.Enabled = true');
check(log() === '+C +D' && ask('_G.kill:GetCount()') === '2', `Enabled true: the members found again, OnAdded for each (${log()})`);
clear();
check(/boolean/.test(ask('pcall(function() _G.kill.Enabled = 1 end)')) && /read%-only|read.only/.test(ask('pcall(function() _G.kill.Query = "Part" end)')) && /read.only/.test(ask('pcall(function() _G.kill.Root = workspace end)')), 'Enabled must be a boolean; Query and Root are read-only');
check(/not a valid member of Collection/.test(ask('pcall(function() return _G.kill.Nope end)')), 'an unknown member is an error');
lua(`_G.seen = {}; _G.kill:ForEach(function(p) table.insert(_G.seen, p.Name); p:Destroy() end)`);
check(ask('table.concat(_G.seen, ",")') === 'C,D', 'ForEach visits each member, from a snapshot (destroying them as it goes is safe)');
frame();
check(log() === '-C -D', `destroyed members leave (${log()})`);
clear();
lua('_G.kill:Destroy()');
check(/destroyed/.test(ask('pcall(function() _G.kill:ForEach(print) end)')) && ask('_G.kill:GetCount()') === '0', 'after Destroy, ForEach is an error');
lua('_G.new("Part", "E", workspace, "Kill")'); frame();
check(log() === '', 'a destroyed collection takes no new members');
check(/Invalid selector/.test(ask('pcall(function() game:GetService("CollectionService"):CreateCollection("Part[") end)')), 'an invalid query is an error');

// A root, and :in-radius.
lua(`local box = _G.new("Folder", "Box", workspace)
_G.boxed = game:GetService("CollectionService"):CreateCollection("Part", box)
function _G.boxed.OnAdded(p) table.insert(_G.log, "in " .. p.Name) end
function _G.boxed.OnRemoved(p) table.insert(_G.log, "out " .. p.Name) end
_G.new("Part", "Inside", box)`);
frame();
lua('workspace.Box.Inside.Parent = workspace');
frame();
check(log() === 'in Inside out Inside' && ask('_G.boxed.Root == workspace.Box') === 'true', `only the root's descendants: one moved out of it leaves (${log()})`);
clear();
lua('workspace.Box:Destroy()'); frame();
check(ask('_G.boxed:GetCount()') === '0', 'a destroyed root: nothing tracked');
lua(`local beacon = _G.new("Part", "Beacon", workspace); beacon.Anchored = true; beacon.Position = Vector3.new(0, 50, 0)
local rock = _G.new("Part", "Rock", workspace); rock.Anchored = true; rock.Position = Vector3.new(30, 50, 0)
_G.near = game:GetService("CollectionService"):CreateCollection("Part:in-radius(10, #Beacon)")
function _G.near.OnAdded(p) table.insert(_G.log, "near " .. p.Name) end`);
frame();
check(!log().includes('Rock'), 'a part 30 studs off isn\'t within 10');
lua('workspace.Rock.CFrame = CFrame.new(5, 50, 0)');
frame();
check(log().includes('near Rock'), `moved within 10 studs: it joins (positions are looked at each frame) (${log()})`);
clear();

// Fixed bindings.
lua(`local RS = game:GetService("RunService")
_G.order = {}
_G.c60 = RS:BindToSimulation(function(dt) table.insert(_G.order, "s60:" .. string.format("%.4f", dt)) end)
RS:BindToSimulation(function(dt) table.insert(_G.order, "s30:" .. string.format("%.4f", dt)) end, Enum.StepFrequency.Hz30)
RS:BindToSimulation(function() table.insert(_G.order, "p3000") end, Enum.StepFrequency.Hz60, 3000)
RS:BindToSimulation(function() table.insert(_G.order, "p1000") end, Enum.StepFrequency.Hz60, 1000)
RS:BindToAnimation(function() table.insert(_G.order, "anim") end)`);
check(ask('typeof(_G.c60), _G.c60.Connected') === 'RBXScriptConnection true', 'BindToSimulation returns a connection');
frame();
check(ask('table.concat(_G.order, " ")') === 'anim p1000 s60:0.0167 p3000', `a frame: the animation binding first, then simulation by priority (1000, the default 2000, 3000); Hz30 not yet (${ask('table.concat(_G.order, " ")')})`);
lua('table.clear(_G.order)'); frame();
check(ask('table.concat(_G.order, " ")') === 'anim p1000 s60:0.0167 s30:0.0333 p3000', `the next: Hz30 runs, with deltaTime 1/30 (${ask('table.concat(_G.order, " ")')})`);
lua('table.clear(_G.order); _G.c60:Disconnect()'); frame(2);
check(!ask('table.concat(_G.order, " ")').includes('s60') && ask('_G.c60.Connected') === 'false', 'Disconnect unbinds it');
lua('table.clear(_G.order)'); frame(1, 1 / 20);
check((ask('table.concat(_G.order, " ")').match(/p1000/g) || []).length === 3, `a 1/20 s frame owes a Hz60 binding three steps (${ask('table.concat(_G.order, " ")')})`);
check(/StepFrequency/.test(ask('pcall(function() game:GetService("RunService"):BindToSimulation(print, 60) end)')) && /function expected/.test(ask('pcall(function() game:GetService("RunService"):BindToSimulation(5) end)')), 'a frequency that isn\'t an Enum.StepFrequency, or no function: errors');
check(/descendant of an Actor/.test(ask('pcall(function() game:GetService("RunService"):BindToSimulationParallel(print) end)')), 'BindToSimulationParallel outside an Actor is an error');

console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
