// The audio API in the DataModel (web/datamodel.js; runtime/audiograph.js makes it heard), from Luau, against
// classes/Audio*.yaml and Wire.yaml (mashup-research/ROBLOX_AUDIO_API_2026-12-12.md): the classes and their defaults,
// pins, Wire.Connected (pins that exist, no loops, an end destroyed), WiringChanged on both ends, GetConnectedWires;
// AudioPlayer's clock (Play from TimePosition, Stop keeps it, Ended, Looping and Looped, PlaybackRegion, LoopRegion,
// AutoPlay, Play(atTime) on GetMixerTime and Cancel); emitters and listeners (distance curves and presets, angle
// curves, interaction groups); AudioFilter:GetGainAt.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const step = (secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) { t += dt; dm.stepClock(dt); vm.step(t); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const ask = src => { vm.run('ask', `print("ask", ${src})`); return said('ask').pop(); };
const ready = (name, len) => { const a = dm.workspace.children.find(c => c.props.Name === name); a.props.TimeLength = len; a.props.IsReady = true; }; // (what the runtime does once it's decoded)

vm.run('setup', `
local function new(cls, name, parent) local i = Instance.new(cls); i.Name = name; i.Parent = parent or workspace; return i end
local p = new("AudioPlayer", "P")
print("pdefaults", p.Volume, p.AutoLoad, p.AutoPlay, p.Looping, p.PlaybackSpeed, p.PlaybackRegion.Min, p.PlaybackRegion.Max, p.IsPlaying, p.IsReady)
local w0 = Instance.new("Wire")
print("wdefaults", w0.SourceName, w0.TargetName, w0.Connected)
local e = new("AudioEmitter", "E")
print("edefaults", e.DistanceAttenuationMode.Name, e.DistanceAttenuationBounds.Min, e.DistanceAttenuationBounds.Max, e.PositionType.Name, e.AudioInteractionGroup == "")
local ok = 0
for _, c in ipairs({"AudioDeviceOutput", "AudioListener", "AudioFader", "AudioEqualizer", "AudioFilter", "AudioEcho", "AudioReverb", "AudioCompressor", "AudioDistortion",
  "AudioChorus", "AudioFlanger", "AudioPitchShifter", "AudioTremolo", "AudioLimiter", "AudioGate", "AudioAnalyzer"}) do if pcall(Instance.new, c) then ok += 1 end end
print("classes", ok)
local function pins(i) return table.concat(i:GetInputPins(), ",") .. "|" .. table.concat(i:GetOutputPins(), ",") end
print("pins", pins(p), pins(Instance.new("AudioDeviceOutput")), pins(Instance.new("AudioCompressor")), pins(Instance.new("AudioFader")), pins(Instance.new("AudioListener")))
print("fxdefaults", Instance.new("AudioFader").Volume, Instance.new("AudioReverb").WetLevel, Instance.new("AudioCompressor").Ratio, Instance.new("AudioFilter").FilterType.Name, Instance.new("AudioEcho").Bypass)
`);
check(said('pdefaults')[0] === '1 true false false 1 0 60000 false false', `AudioPlayer defaults: Volume 1, AutoLoad, PlaybackRegion 0 to 60000, not playing (${said('pdefaults')[0]})`);
check(said('wdefaults')[0] === 'Output Input false', `Wire defaults: SourceName Output, TargetName Input, not connected (${said('wdefaults')[0]})`);
check(said('edefaults')[0] === 'Custom 4 10000 Parent true', `AudioEmitter defaults: Custom, bounds 4 to 10000, Parent, group "" (${said('edefaults')[0]})`);
check(said('classes')[0] === '16', `every wirable class but AudioPlayer and AudioEmitter can be made too (${said('classes')[0]} of 16)`);
check(said('pins')[0] === '|Output Input| Input,Sidechain|Output Input|Output |Output', `pins: a player only Output, a device output only Input, a compressor's Sidechain (${said('pins')[0]})`);
check(said('fxdefaults')[0] === '1 -6 40 Peak false', `effect defaults from the API dump (${said('fxdefaults')[0]})`);

// Wires.
vm.run('wires', `
_G.wc = {}
local function watch(i) i.WiringChanged:Connect(function(c, pin, w, other) table.insert(_G.wc, i.Name .. ":" .. tostring(c) .. ":" .. pin .. ":" .. w.Name .. ":" .. other.Name) end) end
local p = workspace.P
local f1 = Instance.new("AudioFader"); f1.Name = "F1"; f1.Parent = workspace
local f2 = Instance.new("AudioFader"); f2.Name = "F2"; f2.Parent = workspace
local out = Instance.new("AudioDeviceOutput"); out.Name = "Out"; out.Parent = workspace
watch(p); watch(f1); watch(out)
local w1 = Instance.new("Wire"); w1.Name = "W1"; w1.Parent = p; w1.SourceInstance = p; w1.TargetInstance = f1
local w2 = Instance.new("Wire"); w2.Name = "W2"; w2.Parent = f1; w2.SourceInstance = f1; w2.TargetInstance = f2
local w3 = Instance.new("Wire"); w3.Name = "W3"; w3.Parent = f2; w3.SourceInstance = f2; w3.TargetInstance = f1
local w4 = Instance.new("Wire"); w4.Name = "W4"; w4.Parent = f2; w4.SourceInstance = f2; w4.TargetInstance = out
local w5 = Instance.new("Wire"); w5.Name = "W5"; w5.Parent = p; w5.TargetName = "Sidechain"; w5.SourceInstance = p; w5.TargetInstance = out
print("connected", w1.Connected, w2.Connected, w3.Connected, w4.Connected, w5.Connected)
print("at", #p:GetConnectedWires("Output"), p:GetConnectedWires("Output")[1].Name, #f1:GetConnectedWires("Input"), #f1:GetConnectedWires("Output"), #out:GetConnectedWires("Input"))
print("ro", pcall(function() w1.Connected = false end))
`);
step(0.05);
check(said('connected')[0] === 'true true false true false', `Connected: player to fader, fader to fader, to the output; the wire closing a loop and one to a pin the output hasn't, not (${said('connected')[0]})`);
check(said('at')[0] === '1 W1 1 1 1', `GetConnectedWires per pin (${said('at')[0]})`);
check(/^false /.test(said('ro')[0]), `Wire.Connected is read-only (${said('ro')[0]})`);
const wc = () => dm.workspace.children.length && (vmGet('_G.wc'));
const vmGet = expr => { vm.run('g', `print("g", table.concat(${expr}, " "))`); return said('g').pop(); };
check(vmGet('_G.wc') === 'P:true:Output:W1:F1 F1:true:Input:W1:P F1:true:Output:W2:F2 Out:true:Input:W4:F2', `WiringChanged(true, pin, wire, other) on both ends as each connects (${vmGet('_G.wc')})`);
vm.run('rw', `_G.wc = {}; workspace.F1.W2.TargetName = "Sidechain"`);
vm.run('rw2', `print("after", workspace.F1.W2.Connected, workspace.F2.W3.Connected)`);
check(said('after')[0] === 'false true' && vmGet('_G.wc') === 'F1:false:Output:W2:F2 F1:true:Input:W3:F2', `a wire's pin renamed to one its target hasn't: disconnected (WiringChanged false); the loop now open, the other wire connects (${said('after')[0]}; ${vmGet('_G.wc')})`);
vm.run('d', `_G.wc = {}; workspace.Out:Destroy()`);
vm.run('d2', `print("gone", workspace.F2.W4.Connected)`);
check(said('gone')[0] === 'false', `the target destroyed: its wire disconnects (${said('gone')[0]})`);

// AudioPlayer's clock.
vm.run('clock', `
_G.ev = {}
local p = workspace.P
p.Ended:Connect(function() table.insert(_G.ev, "Ended") end)
p.Looped:Connect(function() table.insert(_G.ev, "Looped") end)
p:Play()`);
step(0.5);
check(ask('workspace.P.IsPlaying, workspace.P.TimePosition') === 'true 0', 'Play before it is ready: playing, but its clock waits');
ready('P', 2); step(1);
const t1 = +ask('workspace.P.TimePosition');
vm.run('s', 'workspace.P:Stop()'); step(0.5);
const t2 = ask('workspace.P.IsPlaying, workspace.P.TimePosition');
check(Math.abs(t1 - 1) < 0.03 && /^false 1\.0/.test(t2) || /^false 0\.9/.test(t2), `ready: TimePosition moves 1 s a second (${t1.toFixed(2)}); Stop leaves it where it is (${t2})`);
vm.run('s2', 'workspace.P.PlaybackSpeed = 2; workspace.P:Play()'); step(0.25);
check(Math.abs(+ask('workspace.P.TimePosition') - 1.5) < 0.05, `Play goes on from there, at PlaybackSpeed (${ask('workspace.P.TimePosition')})`);
step(0.5);
check(vmGet('_G.ev') === 'Ended' && ask('workspace.P.IsPlaying, workspace.P.TimePosition') === 'false 0', `at the end: Ended, stopped, back to the start (${vmGet('_G.ev')}; ${ask('workspace.P.IsPlaying, workspace.P.TimePosition')})`);
vm.run('loop', `_G.ev = {}; local p = workspace.P; p.PlaybackSpeed = 1; p.Looping = true; p.LoopRegion = NumberRange.new(0.5, 1.5); p:Play()`);
step(3.2);
const tl = +ask('workspace.P.TimePosition');
check(vmGet('_G.ev') === 'Looped Looped' && tl >= 0.5 && tl < 1.5, `Looping over LoopRegion 0.5 to 1.5: Looped at each wrap, never Ended (${vmGet('_G.ev')}; at ${tl.toFixed(2)})`);
vm.run('reg', `_G.ev = {}; local p = workspace.P; p:Stop(); p.Looping = false; p.TimePosition = 0; p.PlaybackRegion = NumberRange.new(1, 1.5); p:Play()`);
const r0 = +ask('workspace.P.TimePosition');
step(0.6);
check(r0 === 1 && vmGet('_G.ev') === 'Ended' && ask('workspace.P.TimePosition') === '1', `PlaybackRegion 1 to 1.5: starts at 1, ends at 1.5, back to 1 (${r0}; ${vmGet('_G.ev')}; ${ask('workspace.P.TimePosition')})`);
vm.run('sch', `local p = workspace.P; p.PlaybackRegion = NumberRange.new(0, 60000)
  local now = game:GetService("SoundService"):GetMixerTime()
  _G.id1 = p:Play(now + 0.5); _G.id2 = p:Stop(now + 5)
  print("sch", typeof(_G.id1), p.IsPlaying)`);
step(0.3);
const midway = ask('workspace.P.IsPlaying');
step(0.3);
const after = ask('workspace.P.IsPlaying');
vm.run('cancel', `local p = workspace.P; print("cancel", p:Cancel(_G.id2), p:Cancel(_G.id2), p:Cancel(_G.id1))`);
check(said('sch')[0] === 'number false' && midway === 'false' && after === 'true' && said('cancel')[0] === 'true false false', `Play(atTime) on GetMixerTime: an id, playing once the mixer reaches it; Cancel takes back a pending Stop once (${said('sch')[0]}; ${midway} ${after}; ${said('cancel')[0]})`);
vm.run('auto', `local a = Instance.new("AudioPlayer"); a.AutoPlay = true; a.Name = "Auto"; print("auto0", a.IsPlaying); a.Parent = workspace; print("auto1", a.IsPlaying)`);
check(said('auto0')[0] === 'false' && said('auto1')[0] === 'true', 'AutoPlay: plays as it enters the DataModel');
const m0 = +ask('game:GetService("SoundService"):GetMixerTime()'); step(0.5);
check(Math.abs(+ask('game:GetService("SoundService"):GetMixerTime()') - m0 - 0.5) < 0.02, 'GetMixerTime moves with the clock');

// Emitters and listeners.
vm.run('spatial', `
local function part(name, pos) local b = Instance.new("Part"); b.Name = name; b.Anchored = true; b.CFrame = CFrame.lookAt(pos, Vector3.new(0, 0, 0)); b.Parent = workspace; return b end
local src = part("Src", Vector3.new(0, 0, -0.001)); local ear = part("Ear", Vector3.new(0, 0, 20))
src.CFrame = CFrame.lookAt(Vector3.new(0, 0, 0), Vector3.new(0, 0, 20)) -- (facing the listener)
local e = Instance.new("AudioEmitter"); e.Parent = src; local l = Instance.new("AudioListener"); l.Parent = ear
_G.e, _G.l = e, l
local r = {}
local function a() return string.format("%.3f", e:GetAudibilityFor(l)) end
e:SetDistanceAttenuation({[0] = 1, [40] = 0}); table.insert(r, a())
e.DistanceAttenuationMode = Enum.DistanceAttenuationMode.Linear; e.DistanceAttenuationBounds = NumberRange.new(0, 40); table.insert(r, a())
e.DistanceAttenuationMode = Enum.DistanceAttenuationMode.Inverse; e.DistanceAttenuationBounds = NumberRange.new(10, 1000); table.insert(r, a())
e.DistanceAttenuationMode = Enum.DistanceAttenuationMode.LinearSquared; e.DistanceAttenuationBounds = NumberRange.new(0, 40); table.insert(r, a())
e.DistanceAttenuationMode = Enum.DistanceAttenuationMode.Custom; e:SetDistanceAttenuation({}); table.insert(r, a())
e:SetAngleAttenuation({[0] = 1, [180] = 0}); table.insert(r, a())
src.CFrame = CFrame.lookAt(Vector3.new(0, 0, 0), Vector3.new(20, 0, 0)); table.insert(r, a())
l:SetDistanceAttenuation({[0] = 1, [20] = 0.5}); table.insert(r, string.format("%.3f", l:GetAudibilityFor(e)))
e.AudioInteractionGroup = "Radio"; table.insert(r, a())
print("aud", table.concat(r, " "))
local c = e:GetDistanceAttenuation(); local n = 0; for _ in pairs(c) do n += 1 end
print("curve", n, #e:GetInteractingListeners(), #l:GetInteractingEmitters())
l.AudioInteractionGroup = "Radio"; print("group", #e:GetInteractingListeners(), l:GetInteractingEmitters()[1] == e)
`);
check(said('aud')[0] === '0.500 0.500 0.500 0.250 0.040 0.040 0.020 0.010 0.000', `audibility at 20 studs: a custom curve 1 to 0 over 40 (0.5); Linear 0..40 (0.5), Inverse from 10 (0.5), LinearSquared (0.25); no curve: inverse square from 4 (0.04); facing it, an angle curve keeps it; turned 90 degrees, half; the listener's own curve halves it again; another group, nothing (${said('aud')[0]})`);
check(said('curve')[0] === '0 0 1' && said('group')[0] === '1 true', `GetDistanceAttenuation after an empty curve: empty; in another group the listener isn't interacting (the listener still hears the first emitter, in ""); in one group, they are (${said('curve')[0]}; ${said('group')[0]})`);

// AudioFilter:GetGainAt.
vm.run('filter', `local f = Instance.new("AudioFilter"); f.Frequency = 1000; f.Gain = 6
local r = {string.format("%.3f", f:GetGainAt(1000)), string.format("%.3f", f:GetGainAt(20))}
f.FilterType = Enum.AudioFilterType.Lowpass12dB; table.insert(r, string.format("%.3f", f:GetGainAt(1000))); table.insert(r, string.format("%.3f", f:GetGainAt(50))); table.insert(r, string.format("%.4f", f:GetGainAt(16000)))
f.FilterType = Enum.AudioFilterType.Lowpass24dB; table.insert(r, string.format("%.3f", f:GetGainAt(1000)))
print("gain", table.concat(r, " "))`);
const g = (said('gain')[0] || '').split(' ').map(Number);
check(Math.abs(g[0] - 1.995) < 0.01 && Math.abs(g[1] - 1) < 0.01 && Math.abs(g[2] - 0.707) < 0.01 && Math.abs(g[3] - 1) < 0.01 && g[4] < 0.01 && Math.abs(g[5] - 0.5) < 0.01, `GetGainAt: a 6 dB Peak at 1 kHz is x2 there and x1 far off; a 12 dB low-pass is -3 dB at its frequency, 1 below, little far above; 24 dB is two (${said('gain')[0]})`);

// GetWaveformAsync on a decoded Asset (a stand-in for the runtime's AudioBuffer: 1 s at 100 Hz sample rate, two channels).
const settle = () => { for (let i = 0; i < 8; i++) { dm.flushDeferred(); step(1 / 60); } }; // (an Async method's answer resumes its thread)
const fakeBuf = (fn, sr = 100, len = 100) => { const L = Float32Array.from({ length: len }, (_, i) => fn(i)), R = Float32Array.from(L); return { sampleRate: sr, length: len, duration: len / sr, numberOfChannels: 2, getChannelData: c => (c ? R : L) }; };
vm.run('wave0', `local w = Instance.new("AudioPlayer"); w.Name = "Wave"; w.Parent = workspace; w.Asset = "../assets/sounds/jump.mp3"
print("nowave", #w:GetWaveformAsync(NumberRange.new(0, 1), 10))`);
settle();
check(said('nowave')[0] === '0', `GetWaveformAsync before anything is loaded: an empty table (${said('nowave')[0]})`);
const wave = dm.workspace.children.find(c => c.props.Name === 'Wave');
wave.buf = fakeBuf(i => (i % 10 === 3 ? (i < 50 ? 0.8 : -0.6) : 0.1)); wave.props.IsReady = true; wave.props.TimeLength = 1; wave.loadingId = wave.props.Asset;
vm.run('wave1', `local w = workspace.Wave
local a = w:GetWaveformAsync(NumberRange.new(0, 1), 10)
local b = w:GetWaveformAsync(NumberRange.new(0.5, 1), 5)
local c = w:GetWaveformAsync(NumberRange.new(0, 1), 200)
local d = w:GetWaveformAsync(NumberRange.new(2, 3), 4)
local function s(t) local r = {} for _, v in ipairs(t) do table.insert(r, string.format("%.1f", v)) end return table.concat(r, ",") end
print("wave", s(a), "|", s(b), "|", #c, "|", #d)`);
settle();
check(said('wave')[0] === '0.8,0.8,0.8,0.8,0.8,-0.6,-0.6,-0.6,-0.6,-0.6 | -0.6,-0.6,-0.6,-0.6,-0.6 | 200 | 0', `GetWaveformAsync: each part's loudest moment with its sign, over the range asked; as many as asked; past the end, empty (${said('wave')[0]})`);
vm.run('wave2', `local w = workspace.Wave; w.Asset = "../assets/sounds/fall_wind.mp3"; print("reset", w.IsReady, w.TimeLength)
task.spawn(function() local r = w:GetWaveformAsync(NumberRange.new(0, 1), 2) print("waited", #r, string.format("%.1f", r[1] or 9)) end)`);
settle();
check(said('reset')[0] === 'false 0', `a new Asset isn't ready: IsReady false, TimeLength 0 until it loads (${said('reset')[0]})`);
wave.loadingId = wave.props.Asset; // (the runtime starts loading it)
vm.run('wave3', `task.spawn(function() local r = workspace.Wave:GetWaveformAsync(NumberRange.new(0, 1), 2) print("waited", #r, string.format("%.1f", r[1] or 9)) end)`);
settle();
const waitedBefore = said('waited').length;
wave.buf = fakeBuf(() => 0.5); dm.waveformReady(wave);
settle();
check(said('waited').join('|') === '0 9.0|2 0.5' && waitedBefore === 1, `a call while it loads waits for it, then reads it; with nothing loading, empty at once (${said('waited').join('|')})`);

const errs = out.filter(l => l.startsWith('ERR'));
check(!errs.length, `no script errors (${errs.slice(0, 3).join(' | ')})`);
if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('audio api test PASS');
