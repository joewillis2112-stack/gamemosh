// Batch 23's AudioDeviceInput (web/datamodel.js; the microphone itself is runtime/mic.js, checked in the browser:
// test/scenarios/micinput.mjs), from Luau, against classes/AudioDeviceInput.yaml and robloxapi.github.io's defaults:
// - defaults: AccessType Deny, Active false, IsReady false, Muted false, Player nil, Volume 1;
// - one Output pin and no inputs; it can be wired to an AudioAnalyzer (the wire Connects);
// - Active and IsReady can't be set by scripts (Active: "only set by Roblox core scripts");
// - SetUserIdAccessList / GetUserIdAccessList keep the list; a list of non-numbers is an error; Enum.AccessModifierType.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const last = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1)).pop();
vm.run('t', `
  local d = Instance.new("AudioDeviceInput")
  print("defaults", d.AccessType, d.Active, d.IsReady, d.Muted, d.Player, d.Volume)
  print("pins", #d:GetInputPins(), table.concat(d:GetOutputPins(), ","))
  d.Parent = workspace
  local a = Instance.new("AudioAnalyzer") a.Parent = workspace
  local w = Instance.new("Wire") w.SourceInstance = d w.TargetInstance = a w.Parent = workspace
  task.defer(function() print("wired", w.Connected, #d:GetConnectedWires("Output")) end)
  print("ro", pcall(function() d.Active = true end), pcall(function() d.IsReady = true end), d.Active, d.IsReady)
  d.Muted = true d.Volume = 2.5 d.AccessType = Enum.AccessModifierType.Allow
  print("set", d.Muted, d.Volume, d.AccessType)
  d:SetUserIdAccessList({ 1, 22, 333 })
  local l = d:GetUserIdAccessList()
  print("list", #l, l[1], l[2], l[3])
  print("badlist", pcall(function() d:SetUserIdAccessList({ "x" }) end))
  print("enum", Enum.AccessModifierType.Allow.Value, Enum.AccessModifierType.Deny.Value)
`);
frame(3);
check(last('defaults') === 'Enum.AccessModifierType.Deny false false false nil 1', `defaults (${last('defaults')})`);
check(last('pins') === '0 Output', `pins: no inputs, Output (${last('pins')})`);
check(last('wired') === 'true 1', `wires from its Output (${last('wired')})`);
check(last('ro') === 'false false false false', `Active and IsReady are read-only to scripts (${last('ro')})`);
check(last('set') === 'true 2.5 Enum.AccessModifierType.Allow', `Muted, Volume, AccessType are scriptable (${last('set')})`);
check(last('list') === '3 1 22 333', `the user ID list is kept (${last('list')})`);
check(/^false /.test(last('badlist') || ''), `a list of non-numbers is an error (${last('badlist')})`);
check(last('enum') === '0 1', `Enum.AccessModifierType (${last('enum')})`);
check(!out.some(l => l.startsWith('ERR')), 'no errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join('; ') : ''));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
