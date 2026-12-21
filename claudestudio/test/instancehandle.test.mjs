// InstanceHandle (datatypes/InstanceHandle.yaml; luau/lib_raycast.h, binding.cpp T_HANDLE, web/datamodel.js
// InstanceHandleV, web/placefile.js):
// - new(instance) / new(nil); Get; Wait (at once when there or empty; a timeout must be above zero; a destroyed
//   target: nil after the timeout); equal by target, all empty ones equal; new(other) an error;
// - an attribute set to an Instance (or a handle) holds a handle: GetAttribute and GetAttributes give one; its changed
//   signal fires for a new target or removal, not for the same target again nor for the target's destruction;
// - a handle through a BindableEvent comes back equal; SerializeValue refuses one;
// - saved and loaded: an attribute's target inside the saved tree points at the loaded copy, one outside is empty.
import createLuau from '../web/luau.mjs';
import { DataModel, InstanceHandleV } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { saveInstance, loadInstance } from '../web/placefile.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 0)); t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('h', src); vm.flush(); };

run(`
local function err(f, ...) local ok, e = pcall(f, ...) return ok and "no error" or tostring(e) end
local target = Instance.new("Part") target.Name = "TargetPart" target.Parent = workspace
local other = Instance.new("Part") other.Name = "Other" other.Parent = workspace
local a, b, c = InstanceHandle.new(target), InstanceHandle.new(target), InstanceHandle.new(other)
local e1, e2 = InstanceHandle.new(nil), InstanceHandle.new()
print("basic", typeof(a), a:Get() == target, e1:Get(), a == b, a == c, e1 == e2, e1 == a, rawequal(a, b), tostring(a))
print("wait", a:Wait() == target, a:Wait(1) == target, e1:Wait(), e1:Wait(5), err(a.Wait, a, 0), err(a.Wait, a, -1), err(a.Wait, a, "x"), err(InstanceHandle.new, "x"), err(function() return a.Nope end), err(function() a.X = 1 end))

local part = Instance.new("Part") part.Parent = workspace
local fired = 0
part:GetAttributeChangedSignal("Target"):Connect(function() fired += 1 end)
print("attr0", part:GetAttribute("Target"))
part:SetAttribute("Target", target)
local h = part:GetAttribute("Target")
print("attr1", typeof(h), h:Get() == target, h == a, typeof(part:GetAttributes().Target))
part:SetAttribute("Target", target) -- (the same target: no change)
part:SetAttribute("Target", InstanceHandle.new(target))
part:SetAttribute("Target", other)
part:SetAttribute("Empty", InstanceHandle.new(nil))
print("attr2", part:GetAttribute("Empty"):Get(), part:GetAttribute("Empty") ~= nil, part:GetAttribute("Target"):Get() == other)
task.wait()
print("fired1", fired)
other:Destroy()
task.wait()
print("destroyed", fired, part:GetAttribute("Target"):Get(), c:Get(), c == InstanceHandle.new(other))
local t0 = time()
print("waited", c:Wait(0.5), time() - t0 >= 0.5)
part:SetAttribute("Target", nil)
task.wait()
print("fired2", fired, part:GetAttribute("Target"))

local be = Instance.new("BindableEvent")
local got
be.Event:Connect(function(x) got = x end)
be:Fire(a)
task.wait() -- (handlers run deferred)
print("bindable", typeof(got), got == a, got:Get() == target)
print("serialize", err(function() game:GetService("SerializationService"):SerializeValue(a) end))

local m = Instance.new("Model") m.Name = "Saved"
local inside = Instance.new("Part") inside.Name = "Inside" inside.Parent = m
local holder = Instance.new("Part") holder.Name = "Holder" holder.Parent = m
holder:SetAttribute("In", inside) holder:SetAttribute("Out", target) holder:SetAttribute("None", InstanceHandle.new(nil))
_G.saved = m
print("done", 1)
`);
for (let i = 0; i < 120 && said('done') === undefined; i++) await frame();
const errs = out.filter(l => l.startsWith('ERR'));
check(!errs.length, 'the script ran (' + errs.join(' / ') + ')');
check(said('basic') === 'InstanceHandle true nil true false true false false InstanceHandle', `new, Get, equal by target, empty ones equal, each a distinct value (${said('basic')})`);
const w = (said('wait') || '').split(' ');
check(/^true true nil nil /.test(said('wait') || '') && (said('wait').match(/greater than zero/g) || []).length === 3 && /Instance or nil expected/.test(said('wait')) && /Nope is not a valid member of InstanceHandle/.test(said('wait')) && /cannot be assigned/.test(said('wait')),
  `Wait at once when there or empty; the timeout above zero; new() takes an Instance or nil; members (${said('wait')})`);
check(said('attr0') === 'nil', 'no attribute: nil');
check(said('attr1') === 'InstanceHandle true true InstanceHandle', `an attribute set to an Instance holds a handle, in GetAttributes too (${said('attr1')})`);
check(said('attr2') === 'nil true true', `an empty handle attribute is there, its Get nil (${said('attr2')})`);
check(said('fired1') === '2', `the changed signal fires for a new target (twice: target, other), not for the same one again (${said('fired1')})`);
check(said('destroyed') === '2 nil nil true', `a destroyed target: Get nil, no signal, the handle still equal by target (${said('destroyed')})`);
check(said('waited') === 'nil true', `Wait on a destroyed target: nil after the timeout (${said('waited')})`);
check(said('fired2') === '3 nil', `removing it fires the signal (${said('fired2')})`);
check(said('bindable') === 'InstanceHandle true true', `through a BindableEvent, an equal handle (${said('bindable')})`);
check(/can't serialize a value of type InstanceHandle/.test(said('serialize') || ''), `SerializeValue refuses a handle (${said('serialize')})`);
// Saved and loaded with the engine's place-file code.
const m = dm.byHandle.find(i => i && i.props.Name === 'Saved' && i.ClassName === 'Model');
const node = saveInstance(m), copy = loadInstance(dm, node);
const holder = copy.children.find(c => c.props.Name === 'Holder'), inside = copy.children.find(c => c.props.Name === 'Inside');
const A = holder && holder.attributes;
check(A && A.get('In') instanceof InstanceHandleV && A.get('In').target === inside && A.get('Out') instanceof InstanceHandleV && A.get('Out').target === null && A.get('None') instanceof InstanceHandleV && A.get('None').target === null,
  `saved and loaded: a target inside points at the copy, one outside (and an empty one) loads empty (${A && [...A].map(([k, v]) => k + ':' + (v.target ? v.target.props.Name : 'empty')).join(' ')})`);
console.log(fails ? `FAILED (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
