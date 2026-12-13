// Animation curves (web/curves.js; web/datamodel.js FloatCurve and the rest; the key datatypes and methods in
// luau/lib_raycast.h and lib_callbacks.h; web/animation.js compileCurveAnimation), against their reference pages:
// - sampling: Constant, Linear and Cubic segments (Hermite with tangents), holds before the first key and after the last;
//   GetKeyIndicesAtTime's documented edge cases; SetKeys sorted and de-duplicated stably;
// - from Luau: FloatCurveKey's defaults, RightTangent only on a Cubic key (and cleared when it stops being one);
//   InsertKey ({added, index}, replacing at the same time), GetKeys, SetKeys, RemoveKeyAtIndex, Length, GetValueAtTime;
//   RotationCurve (identity when empty; spherical halfway); ValueCurve (one type; ValueType; InsertKeyValue);
//   Vector3Curve and EulerRotationCurve channels (made when asked), GetRotationAtTime equal to CFrame.fromEulerAngles in
//   the same order; CompositeValueCurve (HSV, UDim2); MarkerCurve; Clone and the place file keep keys and markers;
// - a CurveAnimation registered with AnimationClipProvider plays on an Animator: the joint's pose follows its curves, and
//   its MarkerCurve fires GetMarkerReachedSignal.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';
import { floatAt, keyIndicesAt, sortedKeys, rotationAt } from '../web/curves.js';
import { animatedJoints } from '../web/animation.js';
import { CF } from '../web/cframe.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;

// ---- Sampling (engine-free)
{
  const K = (t, v, mode = 'Cubic', lt = null, rt = null) => ({ t, v, mode, lt, rt });
  const lin = [K(0, 0, 'Linear'), K(2, 10, 'Linear')], con = [K(0, 3, 'Constant'), K(1, 7, 'Constant')];
  check(floatAt(lin, 0.5) === 2.5 && floatAt(lin, -1) === 0 && floatAt(lin, 5) === 10 && floatAt([], 1) === null, 'Linear interpolates; the ends hold; no keys: nil');
  check(floatAt(con, 0.99) === 3 && floatAt(con, 1) === 7, 'Constant holds its value to the next key');
  // Cubic, tangents 0: smoothstep; tangent 2 leaving (0,0) to (1,1): h10(0.5) * 2 = 0.125 * 2 more.
  check(near(floatAt([K(0, 0), K(1, 1)], 0.25), 0.15625) && near(floatAt([K(0, 0, 'Cubic', null, 2), K(1, 1)], 0.5), 0.75), `Cubic: a Hermite spline from RightTangent to the next LeftTangent (${floatAt([K(0, 0, 'Cubic', null, 2), K(1, 1)], 0.5)})`);
  const ks = [K(1, 0), K(2, 0), K(3, 0)];
  check(keyIndicesAt(ks, 2).join() === '2,2' && keyIndicesAt(ks, 2.5).join() === '2,3' && keyIndicesAt(ks, 0).join() === '1,1' && keyIndicesAt(ks, 9).join() === '3,3' && keyIndicesAt([], 1).join() === '0,0', `GetKeyIndicesAtTime: at a key, between, before, after, empty (${keyIndicesAt(ks, 0)} ${keyIndicesAt(ks, 9)})`);
  const s = sortedKeys([K(2, 'a'), K(1, 'b'), K(2, 'c')]);
  check(s.map(k => k.v).join() === 'b,a', 'SetKeys: sorted by time, a repeated time keeps the first');
  const r = rotationAt([K(0, new CF(), 'Linear'), K(1, CF.fromOrientation(0, 0, 0, 0, 90, 0), 'Linear')], 0.5).toOrientation();
  check(near(r[1], 45, 1e-3), `RotationCurve Linear: spherical, halfway is 45 degrees (${r[1]})`);
}

// ---- From Luau
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
vm.run('c', `local k = FloatCurveKey.new(1, 5)
print("key", typeof(k), k.Time, k.Value, k.Interpolation.Name, k.LeftTangent, k.RightTangent)
k.RightTangent = 2 k.LeftTangent = -1
print("tan", k.RightTangent, k.LeftTangent)
k.Interpolation = Enum.KeyInterpolationMode.Linear
print("cleared", k.RightTangent, k.LeftTangent, pcall(function() k.RightTangent = 1 end))
local f = Instance.new("FloatCurve")
local a = f:InsertKey(FloatCurveKey.new(1, 10, Enum.KeyInterpolationMode.Linear))
local b = f:InsertKey(FloatCurveKey.new(0, 0, Enum.KeyInterpolationMode.Linear))
local c = f:InsertKey(FloatCurveKey.new(1, 20, Enum.KeyInterpolationMode.Linear))
print("ins", a[1], a[2], b[1], b[2], c[1], c[2], f.Length, f:GetValueAtTime(0.5))
local ks = f:GetKeys()
print("keys", #ks, ks[2].Value, f:GetKeyAtIndex(1) == FloatCurveKey.new(0, 0, Enum.KeyInterpolationMode.Linear), pcall(function() return f:GetKeyAtIndex(5) end))
print("set", f:SetKeys({ FloatCurveKey.new(3, 3), FloatCurveKey.new(1, 1), FloatCurveKey.new(3, 9), FloatCurveKey.new(2, 2) }), f.Length, f:GetKeyAtIndex(3).Value)
print("rm", f:RemoveKeyAtIndex(1, 2), f.Length, f:GetKeyAtIndex(1).Time, f:RemoveKeyAtIndex(4))
print("bad", pcall(function() f:InsertKey(RotationCurveKey.new(0, CFrame.new())) end))
local r = Instance.new("RotationCurve")
print("rot0", r:GetValueAtTime(1) == CFrame.identity)
r:InsertKey(RotationCurveKey.new(0, CFrame.new(5, 5, 5), Enum.KeyInterpolationMode.Linear))
r:InsertKey(RotationCurveKey.new(1, CFrame.Angles(0, math.rad(90), 0), Enum.KeyInterpolationMode.Linear))
local hr = r:GetValueAtTime(0.5)
local _, ry = hr:ToOrientation()
print("rot", math.round(math.deg(ry)), hr.Position == Vector3.zero)
local v = Instance.new("ValueCurve")
print("vt", v.ValueType)
v:InsertKeyValue(0, Vector3.new(0, 0, 0), Enum.KeyInterpolationMode.Linear)
v:InsertKey(ValueCurveKey.new(2, Vector3.new(4, 0, 0)))
print("vc", v.ValueType, v:GetValueAtTime(1), v:GetValueAtTime(3), pcall(function() v:InsertKeyValue(3, "text") end))
local vec = Instance.new("Vector3Curve")
vec:X():InsertKey(FloatCurveKey.new(0, 1)) vec:Z():InsertKey(FloatCurveKey.new(0, 3))
local s3 = vec:GetValueAtTime(0)
print("v3", s3[1], s3[2], s3[3], #vec:GetChildren(), vec:X() == vec:FindFirstChild("X"))
local e = Instance.new("EulerRotationCurve")
e:X():InsertKey(FloatCurveKey.new(0, 0.3)) e:Y():InsertKey(FloatCurveKey.new(0, 0.5)) e:Z():InsertKey(FloatCurveKey.new(0, 0.7))
local function same(a, b) for i, x in { a:GetComponents() } do if math.abs(x - select(i, b:GetComponents())) > 1e-5 then return false end end return true end
local xyz = same(e:GetRotationAtTime(0), CFrame.fromEulerAnglesXYZ(0.3, 0.5, 0.7))
e.RotationOrder = Enum.RotationOrder.YXZ
print("euler", xyz, same(e:GetRotationAtTime(0), CFrame.fromEulerAnglesYXZ(0.3, 0.5, 0.7)))
local cv = Instance.new("CompositeValueCurve") cv.CurveType = Enum.CompositeValueCurveType.ColorHSV
local comps = cv:GetComponentCurves()
comps[1]:InsertKey(FloatCurveKey.new(0, 1/3)) comps[2]:InsertKey(FloatCurveKey.new(0, 1)) comps[3]:InsertKey(FloatCurveKey.new(0, 1))
local col = cv:GetValueAtTime(0)
cv.CurveType = Enum.CompositeValueCurveType.UDim2
print("comp", #comps, comps[1].Name, math.round(col.R * 255), math.round(col.G * 255), math.round(col.B * 255), typeof(cv:GetValueAtTime(0)))
local m = Instance.new("MarkerCurve")
local i1 = m:InsertMarkerAtTime(1, "Hit") local i0 = m:InsertMarkerAtTime(0.5, "Step") local i2 = m:InsertMarkerAtTime(1, "Hit2")
print("mk", i1[1], i0[2], i2[1], i2[2], m.Length, m:GetMarkerAtIndex(2).Value, m:GetMarkers()[1].Time, pcall(function() m:InsertMarkerAtTime(2, string.rep("x", 65)) end))
print("mrm", m:RemoveMarkerAtIndex(1), m.Length)
local copy = f:Clone()
print("clone", copy.Length, copy:GetValueAtTime(0.5) == f:GetValueAtTime(0.5))
f.Parent = workspace m.Parent = workspace v.Parent = workspace r.Parent = workspace
f.Name = "F" m.Name = "M" v.Name = "V" r.Name = "R"`);
frame(2);
check(last('key') === 'FloatCurveKey 1 5 Cubic nil nil', `FloatCurveKey.new: Cubic, tangents nil (${last('key')})`);
check(last('tan') === '2 -1' && /^nil -1 false .*Cubic/.test(last('cleared') || ''), `tangents set; leaving Cubic clears RightTangent, which then can't be set (${last('cleared')})`);
check(last('ins') === 'true 1 true 1 false 2 2 10', `InsertKey: {added, index}; a same-time key replaces; Length; GetValueAtTime (${last('ins')})`);
check(/^2 20 true false .*out of range/.test(last('keys') || ''), `GetKeys, GetKeyAtIndex copies equal to their key; past the end an error (${last('keys')})`);
check(last('set') === '3 3 3' && last('rm') === '2 1 3 0', `SetKeys sorts and drops repeated times (3 kept, the first at 3); RemoveKeyAtIndex(1, 2) removes 2 (${last('set')} | ${last('rm')})`);
check(/^false .*FloatCurveKey/.test(last('bad') || ''), `a RotationCurveKey into a FloatCurve is an error (${last('bad')})`);
check(last('rot0') === 'true' && last('rot') === '45 true', `RotationCurve: identity when empty; halfway 45 degrees, position dropped (${last('rot')})`);
check(last('vt') === 'Nil' && /^Vector3 2, 0, 0 4, 0, 0 false .*Vector3/.test(last('vc') || ''), `ValueCurve: ValueType (Nil, then Vector3); Linear vectors; past the end it holds; one type only (${last('vc')})`);
check(last('v3') === '1 nil 3 2 true', `Vector3Curve: X() and Z() made when asked; a missing channel samples nil (${last('v3')})`);
check(last('euler') === 'true true', `EulerRotationCurve: XYZ and YXZ equal CFrame.fromEulerAngles in that order (${last('euler')})`);
check(last('comp') === '3 H 0 255 0 UDim2', `CompositeValueCurve: HSV components (pure green); UDim2 (${last('comp')})`);
check(/^true 1 false 2 2 Hit2 0\.5 false/.test(last('mk') || '') && last('mrm') === '1 1', `MarkerCurve: ordered, replaced at the same time, 64 characters at most, removed (${last('mk')} | ${last('mrm')})`);
check(last('clone') === '1 true', `Clone keeps the keys (${last('clone')})`);
{
  const back = new DataModel(); loadPlace(back, JSON.parse(JSON.stringify(savePlace(dm))));
  const w = n => back.workspace.children.find(c => c.props.Name === n);
  const F = w('F'), M = w('M'), V = w('V'), R = w('R');
  check(F && F.curveKeys.length === 1 && F.curveKeys[0].v === 3 && M.markers.length === 1 && V.curveKeys[1].v.x === 4 && R.curveKeys[1].v instanceof CF && R.curveKeys[0].mode === 'Linear', 'the place file keeps float, value and rotation keys and markers');
}

// ---- A CurveAnimation on an Animator
vm.run('a', `local hum = Instance.new("Humanoid") hum.Parent = workspace
local clip = Instance.new("CurveAnimation") clip.Loop = false
local hip = Instance.new("Folder") hip.Name = "HumanoidRootPart" hip.Parent = clip
local j = Instance.new("Folder") j.Name = "Arm" j.Parent = hip
local pos = Instance.new("Vector3Curve") pos.Name = "Position" pos.Parent = j
pos:Y():SetKeys({ FloatCurveKey.new(0, 0, Enum.KeyInterpolationMode.Linear), FloatCurveKey.new(1, 2, Enum.KeyInterpolationMode.Linear) })
local rot = Instance.new("EulerRotationCurve") rot.Name = "Rotation" rot.Parent = j
rot:X():SetKeys({ FloatCurveKey.new(0, 0, Enum.KeyInterpolationMode.Linear), FloatCurveKey.new(1, math.rad(90), Enum.KeyInterpolationMode.Linear) })
local mk = Instance.new("MarkerCurve") mk.Name = "Footstep" mk.Parent = clip
mk:InsertMarkerAtTime(0.25, "left")
local anim = Instance.new("Animation") anim.AnimationId = game:GetService("AnimationClipProvider"):RegisterAnimationClip(clip)
local tr = hum:LoadAnimation(anim)
tr:GetMarkerReachedSignal("Footstep"):Connect(function(v) print("marker", v) end)
print("clip", typeof(anim.AnimationId), tr.Length, clip.Length)
tr:Play(0)
_G.tr = tr`);
frame(2);
const hum = dm.workspace.children.find(c => c.ClassName === 'Humanoid'), animator = hum && hum.children.find(c => c.ClassName === 'Animator');
for (let i = 0; i < 30; i++) dm.stepAnimations(1 / 60);
frame(2);
const pose = animator && animatedJoints(animator).get('Arm');
const ang = pose ? Math.atan2(pose.cf.m[10], pose.cf.m[11]) * 180 / Math.PI : NaN;
check(last('clip') === 'string 1 1', `RegisterAnimationClip gives an id; the track's Length is the curves' last key (${last('clip')})`);
check(pose && near(pose.cf.y, 1, 0.05) && near(ang, 45, 1), `halfway, the joint's pose: 1 stud up, turned 45 degrees about X (${pose && pose.cf.y.toFixed(3)}, ${ang.toFixed(2)})`);
check(said('marker').join() === 'left', `the MarkerCurve fires GetMarkerReachedSignal("Footstep") with its value (${said('marker')})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
