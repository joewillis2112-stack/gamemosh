// VideoPlayer and VideoDisplay (web/datamodel.js; classes/VideoPlayer.yaml, VideoDisplay.yaml), with a stub loader standing
// in for runtime/videoplayers.js (clip.webm: 2 s, 160 x 96; long.webm: 5 s):
// - pins: a VideoPlayer's Output, a VideoDisplay's Input; a Wire joins them (WiringChanged on both) and a VideoPlayer to an
//   AudioDeviceOutput, but not an AudioPlayer to a VideoDisplay;
// - LoadAsync: Success, IsLoaded, TimeLength, Resolution (read only); Roblox's ids aren't fetched: Failure, and Play then
//   fires PlayFailed(Failure) and stops;
// - Play moves TimePosition at PlaybackSpeed (clamped to 1), Pause holds it, the end fires DidEnd (stopped, back to 0),
//   Looping fires DidLoop and goes on; Play on one not loaded loads it first; Unload: not loaded, 0, stopped;
// - a new VideoContent while playing loads again from 0; out of the game the clock holds.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const META = { 'clip.webm': { duration: 2, width: 160, height: 96 }, 'long.webm': { duration: 5, width: 320, height: 180 } };
dm.hooks.loadVideo = (v, uri) => new Promise(r => setTimeout(() => r(META[uri] || null), 5));
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 1)); t += 1 / 60; dm.stepClock(1 / 60); dm.stepVideo(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const all = tag => out.filter(x => x.startsWith(tag + ' ') || x === tag).length;
const run = src => { vm.run('v', src); vm.flush(); };
run(`
local v = Instance.new("VideoPlayer") v.VideoContent = Content.fromUri("clip.webm") v.Parent = workspace
local d = Instance.new("VideoDisplay") d.Parent = Instance.new("ScreenGui")
d.Parent.Parent = game:GetService("StarterGui")
local log = {}
v.WiringChanged:Connect(function(c, pin, w, other) table.insert(log, "v:" .. tostring(c) .. ":" .. pin .. ":" .. other.ClassName) end)
d.WiringChanged:Connect(function(c, pin, w, other) table.insert(log, "d:" .. tostring(c) .. ":" .. pin .. ":" .. other.ClassName) end)
v.DidEnd:Connect(function() print("didend", v.IsPlaying, v.TimePosition) end)
v.DidLoop:Connect(function() print("didloop") end)
v.PlayFailed:Connect(function(e) print("playfailed", tostring(e)) end)
local w = Instance.new("Wire") w.SourceInstance = v w.TargetInstance = d w.Parent = v
local ap = Instance.new("AudioPlayer") ap.Parent = workspace
local w2 = Instance.new("Wire") w2.SourceInstance = ap w2.TargetInstance = d w2.Parent = ap
local out = Instance.new("AudioDeviceOutput") out.Parent = workspace
local w3 = Instance.new("Wire") w3.SourceInstance = v w3.TargetInstance = out w3.Parent = v
_G.v, _G.d, _G.w = v, d, w
task.defer(function()
  print("pins", #v:GetInputPins(), v:GetOutputPins()[1], d:GetInputPins()[1], #d:GetOutputPins())
  print("wires", w.Connected, w2.Connected, w3.Connected, #v:GetConnectedWires("Output"), v:GetConnectedWires("Output")[1] == w, table.concat(log, ","))
  print("ro", (pcall(function() v.IsLoaded = true end)), (pcall(function() v.TimeLength = 3 end)))
  print("load", tostring(v:LoadAsync()), v.IsLoaded, v.TimeLength, v.Resolution.X, v.Resolution.Y)
end)
_G.show = function(tag) print(tag, v.IsPlaying, v.IsLoaded, string.format("%.2f", v.TimePosition)) end`);
await frame(12);
check(said('pins') === '0 Output Input 0', `pins: a VideoPlayer's Output, a VideoDisplay's Input (${said('pins')})`);
check(said('wires') === 'true false true 2 true v:true:Output:VideoDisplay,d:true:Input:VideoPlayer,v:true:Output:AudioDeviceOutput', `a Wire joins a VideoPlayer to a VideoDisplay and to an AudioDeviceOutput, not an AudioPlayer to a VideoDisplay (${said('wires')})`);
check(said('ro') === 'false false', `IsLoaded and TimeLength are read only (${said('ro')})`);
check(said('load') === 'Enum.AssetFetchStatus.Success true 2 160 96', `LoadAsync: Success; IsLoaded, TimeLength, Resolution (${said('load')})`);
run(`_G.v:Play()`); await frame(30); run(`_G.show("half")`);
check(said('half') === 'true true 0.50', `Play: half a second on (${said('half')})`);
run(`_G.v.PlaybackSpeed = 0.5`); await frame(30); run(`_G.show("slow") _G.v.PlaybackSpeed = 4`); await frame(30); run(`_G.show("fast")`);
check(said('slow') === 'true true 0.75' && said('fast') === 'true true 1.25', `PlaybackSpeed 0.5 half as fast; 4 no faster than 1 (${said('slow')}; ${said('fast')})`);
run(`_G.v:Pause()`); await frame(20); run(`_G.show("paused")`);
check(said('paused') === 'false true 1.25', `Pause holds it (${said('paused')})`);
run(`_G.v:Play()`); await frame(50);
check(said('didend') === 'false 0' && all('didloop') === 0, `the end: DidEnd, stopped, back to 0 (${said('didend')})`);
run(`_G.v.Looping = true _G.v.TimePosition = 1.9 _G.v:Play()`); await frame(12); run(`_G.show("looped")`);
check(all('didloop') === 1 && said('looped') === 'true true 0.10', `Looping: DidLoop and it goes on (${all('didloop')} ${said('looped')})`);
run(`_G.v:Unload() _G.show("unloaded")`); await frame(5); run(`_G.show("unloaded2")`);
check(said('unloaded') === 'false false 0.00' && said('unloaded2') === 'false false 0.00', `Unload: not loaded, back to 0, stopped (${said('unloaded')})`);
run(`_G.v:Play()`); await frame(1); run(`_G.show("reload")`); await frame(30); run(`_G.show("reloaded")`);
const rl = (said('reloaded') || '').split(' ');
check(said('reload') === 'true false 0.00' && rl[0] === 'true' && rl[1] === 'true' && +rl[2] > 0.3 && +rl[2] < 0.5, `Play when not loaded: loads first, then plays (${said('reload')}; ${said('reloaded')})`);
run(`_G.v.VideoContent = Content.fromUri("long.webm")`); await frame(1); run(`_G.show("swap")`); await frame(20); run(`_G.show("swapped") print("len", _G.v.TimeLength, _G.v.Resolution.X)`);
const sw = (said('swapped') || '').split(' ');
check(/^true false 0\.0/.test(said('swap') || '') && sw[0] === 'true' && sw[1] === 'true' && +sw[2] > 0.1 && +sw[2] < 0.33 && said('len') === '5 320', `a new VideoContent while playing loads again from 0 (${said('swap')}; ${said('swapped')}; ${said('len')})`);
run(`_G.v.Parent = nil _G.show("out")`); await frame(20); run(`_G.show("out2") _G.v.Parent = workspace`);
check(said('out') === said('out2'), `out of the game the clock holds (${said('out')} ${said('out2')})`);
run(`local b = Instance.new("VideoPlayer") b.VideoContent = Content.fromUri("rbxassetid://1234") b.Parent = workspace
  task.spawn(function() print("badload", tostring(b:LoadAsync())) end)
  local c = Instance.new("VideoPlayer") c.VideoContent = Content.fromUri("rbxassetid://99") c.Parent = workspace
  c.PlayFailed:Connect(function(e) print("cfailed", tostring(e), c.IsPlaying) end) c:Play()`);
await frame(10);
check(said('badload') === 'Enum.AssetFetchStatus.Failure' && said('cfailed') === 'Enum.AssetFetchStatus.Failure false', `Roblox's ids aren't fetched: LoadAsync Failure; Play fires PlayFailed and stops (${said('badload')}; ${said('cfailed')})`);
check(!out.some(l => l.startsWith('ERR')), 'no script errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join(' | ') : ''));
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
