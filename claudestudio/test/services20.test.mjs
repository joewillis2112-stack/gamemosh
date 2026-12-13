// Batch 20's smaller services (web/datamodel.js; PLAN.md), from Luau, against the creator docs:
// - ExperienceNotificationService: CanPromptOptInAsync true at first; PromptOptIn shows the prompt card (kind
//   NotifyOptIn); "Not now" closes it and fires OptInPromptClosed, still promptable; "Turn on" keeps it on, so
//   CanPromptOptInAsync is false and another PromptOptIn shows nothing; with no local player, both are errors.
// - CaptureService (device hooks stood in for): CaptureBegan and CaptureEnded around each capture; CaptureScreenshot's
//   temporary id; TakeScreenshotCaptureAsync's result and ScreenshotCapture (read-only), UICaptureMode All reaching the
//   device; PromptSaveCapturesToGallery's card and result table; PromptShareCapture's card, its launch data, accepted and
//   denied; StartVideoCaptureAsync (CapturingAlready while one runs) and StopVideoCapture's VideoCapture.
// - Camera:Interpolate: an error unless Scriptable; halfway there at half the duration, facing Focus; another call stops
//   the first without InterpolationFinished; the second ends where asked and fires it once.
// - Players:GetProfileConfigurationFromUserIdAsync: an empty dictionary (no profile decorations here).
// - VideoFrame (batch 21; the playing is runtime/videoframes.js, test/scenarios/videoframe.mjs): Play / Pause and setting
//   Playing fire Played and Paused once per change, with the Video; VideoContent mirrors Video; the loaded state is
//   read-only.
// - ConfigService: a snapshot of the place's configs (numbers, text, JSON as tables; nil for a missing key); testing
//   values over them and cleared; Refresh reads them again and fires the changed key's signal only.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, buyPrompted, closePrompted } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const shared = new Map();
const store = { get: k => shared.has(k) ? shared.get(k) : null, set: (k, v) => shared.set(k, v), remove: k => shared.delete(k), keys: () => [...shared.keys()] };
const dm = new DataModel();
dm.hooks.storage = store;
let prompt = null, prompts = 0; dm.hooks.purchase = r => { prompt = r; prompts++; };
const shots = [], saved = [], sharedCaps = [];
let videoDone = null;
dm.hooks.capture = o => { shots.push(o.ui); return Promise.resolve({ url: 'blob:shot' + shots.length, mime: 'image/png', w: 4, h: 3, blob: null }); };
dm.hooks.videoStart = (limit, done) => { videoDone = [limit, done]; return 'Success'; };
dm.hooks.videoStop = r => videoDone[1](r, { url: 'blob:vid', mime: 'video/webm', seconds: 2.5, blob: null });
dm.hooks.saveCaptures = items => saved.push(...items.map(i => i.id));
dm.hooks.shareCapture = (c, data) => { sharedCaps.push([c.id, data]); return Promise.resolve(true); };
const tick = () => new Promise(r => setTimeout(r, 0));
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();

// With no local player (a server), both are errors.
vm.run('s', `local N = game:GetService("ExperienceNotificationService")
print("srv", pcall(function() return N:CanPromptOptInAsync() end))
print("srv2", pcall(function() N:PromptOptIn() end))
print("srv3", pcall(function() game:GetService("CaptureService"):CaptureScreenshot(function() end) end))`);
frame(4);
check(/^false.*client/.test(last('srv') || '') && /^false.*client/.test(last('srv2') || '') && /^false.*client/.test(last('srv3') || ''), `with no local player, CanPromptOptInAsync, PromptOptIn and CaptureScreenshot are errors (${last('srv')} | ${last('srv2')} | ${last('srv3')})`);

const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42;
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
dm.game.props.Name = 'Tide Pools';
vm.run('n', `local N = game:GetService("ExperienceNotificationService")
N.OptInPromptClosed:Connect(function(...) print("closed", select("#", ...)) end)
print("can", N:CanPromptOptInAsync())
N:PromptOptIn()`);
frame(4);
check(last('can') === 'true' && prompt && prompt.kind === 'NotifyOptIn' && prompt.name === 'Tide Pools' && prompt.player === pl, `CanPromptOptInAsync true; PromptOptIn shows the card for the local player (${last('can')}, ${prompt && prompt.kind}, ${prompt && prompt.name})`);
closePrompted(dm); frame(2);
check(said('closed').join() === '0', `"Not now": OptInPromptClosed fires, with no arguments (${said('closed')})`);
vm.run('n2', `local N = game:GetService("ExperienceNotificationService")
print("can2", N:CanPromptOptInAsync())
N:PromptOptIn()`);
frame(4);
check(last('can2') === 'true' && prompts === 2, `still promptable after "Not now" (${last('can2')}, ${prompts})`);
const turned = buyPrompted(dm); closePrompted(dm); frame(2);
vm.run('n3', `local N = game:GetService("ExperienceNotificationService")
print("can3", N:CanPromptOptInAsync())
N:PromptOptIn()`);
frame(4);
check(turned && said('closed').length === 2 && last('can3') === 'false' && prompts === 2, `"Turn on": closed again; then CanPromptOptInAsync is false and PromptOptIn shows nothing (${turned}, ${last('can3')}, ${prompts})`);

// CaptureService.
prompt = null;
vm.run('c', `local C = game:GetService("CaptureService")
C.CaptureBegan:Connect(function(t) print("began", t.Name) end)
C.CaptureEnded:Connect(function(t) print("ended", t.Name) end)
C:CaptureScreenshot(function(id) _G.shot = id print("shot", id) end)
C:TakeScreenshotCaptureAsync(function(res, cap) _G.cap = cap print("take", res.Name, cap.ClassName, cap.CaptureType.Name, cap.LocalId, typeof(cap.CaptureTime)) end, { UICaptureMode = Enum.UICaptureMode.All })`);
frame(1); await tick(); frame(3);
check(said('began').join() === 'Screenshot,Screenshot' && said('ended').join() === 'Screenshot,Screenshot', `CaptureBegan and CaptureEnded around each screenshot (${said('began')} / ${said('ended')})`);
check(last('shot') === 'rbxtemp://1' && last('take') === 'Success ScreenshotCapture Screenshot rbxtemp://2 DateTime' && shots.join() === 'false,true', `CaptureScreenshot gives a temporary id; TakeScreenshotCaptureAsync a result and a ScreenshotCapture; UICaptureMode All reaches the device (${last('shot')} | ${last('take')} | ${shots})`);
check(dm.captures.get('rbxtemp://1').url === 'blob:shot1', 'the id names the device\'s picture (image properties show it)');
vm.run('c2', `local C = game:GetService("CaptureService")
print("ro", pcall(function() _G.cap.LocalId = "x" end))
C:PromptSaveCapturesToGallery({ _G.shot, _G.cap }, function(r) print("saveres", r[_G.shot], r[_G.cap]) end)`);
frame(3);
check(/^false/.test(last('ro') || ''), `a Capture's properties are read-only (${last('ro')})`);
check(prompt && prompt.kind === 'SaveCaptures' && prompt.items.length === 2, `PromptSaveCapturesToGallery shows the save card for both (${prompt && prompt.kind}, ${prompt && prompt.items.length})`);
buyPrompted(dm); closePrompted(dm); frame(3);
check(last('saveres') === 'true true' && saved.join() === 'rbxtemp://1,rbxtemp://2', `Save: both saved, and the callback says so for each (${last('saveres')} | ${saved})`);
vm.run('c3', `local C = game:GetService("CaptureService")
C:PromptShareCapture(Content.fromObject(_G.cap), "level=3", function() print("share", "accepted") end, function() print("share", "denied") end)`);
frame(2);
check(prompt && prompt.kind === 'ShareCapture' && prompt.launchData === 'level=3', `PromptShareCapture shows the share card with the launch data (${prompt && prompt.kind})`);
buyPrompted(dm); closePrompted(dm); await tick(); frame(3);
vm.run('c4', `game:GetService("CaptureService"):PromptShareCapture(Content.fromUri(_G.shot), "", nil, function() print("share", "denied") end)`);
frame(2); closePrompted(dm); frame(3);
check(said('share').join() === 'accepted,denied' && sharedCaps.length === 1 && sharedCaps[0].join() === 'rbxtemp://2,level=3', `Share: shared (accepted); Cancel: denied (${said('share')} | ${JSON.stringify(sharedCaps)})`);
vm.run('c5', `local C = game:GetService("CaptureService")
print("vstart", C:StartVideoCaptureAsync(function(r, v) print("video", r.Name, v.ClassName, v.TimeLength, v.CaptureType.Name) end).Name)
print("vagain", C:StartVideoCaptureAsync(function() end).Name)
task.wait()
C:StopVideoCapture()`);
frame(4);
check(last('vstart') === 'Success' && last('vagain') === 'CapturingAlready' && videoDone && videoDone[0] === 30, `StartVideoCaptureAsync: Success, then CapturingAlready while it records; a 30 s limit (${last('vstart')}, ${last('vagain')})`);
check(last('video') === 'Success VideoCapture 2.5 Video' && said('began').slice(-1)[0] === 'Video' && said('ended').slice(-1)[0] === 'Video', `StopVideoCapture: the callback gets Success and a VideoCapture with its length (${last('video')})`);

// Camera:Interpolate.
vm.run('ci', `local cam = workspace.CurrentCamera
cam.CameraType = Enum.CameraType.Custom
print("cust", pcall(function() cam:Interpolate(CFrame.new(), CFrame.new(), 1) end))
cam.CameraType = Enum.CameraType.Scriptable
cam.CFrame = CFrame.new(0, 10, 0)
cam.Focus = CFrame.new(0, 10, -20)
cam.InterpolationFinished:Connect(function() print("ifin", cam.CFrame.Position.Z) end)
cam:Interpolate(CFrame.new(0, 10, 100), CFrame.new(0, 0, 200), 1)`);
frame(30);
vm.run('ci2', `local cam = workspace.CurrentCamera
local p, l = cam.CFrame.Position, cam.CFrame.LookVector
local toF = (cam.Focus.Position - p).Unit
print("half", math.round(p.Z), math.round(p.Y), l:Dot(toF) > 0.999)
cam:Interpolate(CFrame.new(50, 10, 0), CFrame.new(50, 10, -100), 0.5)`);
frame(40);
check(/^false.*Scriptable/.test(last('cust') || ''), `Interpolate with CameraType Custom is an error (${last('cust')})`);
check(last('half') === '50 10 true', `halfway at half the duration, facing Focus (${last('half')})`);
check(said('ifin').join() === '0', `the second Interpolate stopped the first (no event) and fired InterpolationFinished once at its end (${said('ifin')})`);
vm.run('pr', `local c = game:GetService("Players"):GetProfileConfigurationFromUserIdAsync(42)
print("prof", typeof(c), next(c) == nil)`);
frame(3);
check(last('prof') === 'table true', `GetProfileConfigurationFromUserIdAsync gives an empty dictionary (${last('prof')})`);
dm.store = { configs: [{ id: 'MaxPlayers', value: 12 }, { id: 'Greeting', value: 'hi' }, { id: 'Tuning', value: { speed: 2, tags: ['a', 'b'] } }] };
vm.run('cfg', `local S = game:GetService("ConfigService")
local c = S:GetConfigAsync()
print("cfg", c.ClassName, c:GetValue("MaxPlayers"), c:GetValue("Greeting"), c:GetValue("Tuning").speed, c:GetValue("Tuning").tags[2], c:GetValue("Nope"), c.Outdated, c.Error.Name)
S:SetTestingValue("Greeting", "test!")
print("cfgt", c:GetValue("Greeting"), S:GetConfigForPlayerAsync(game.Players.LocalPlayer):GetValue("Greeting"))
S:ClearTestingValue("Greeting")
print("cfgc", c:GetValue("Greeting"))
c:GetValueChangedSignal("MaxPlayers"):Connect(function() print("cfgchg", "MaxPlayers", c:GetValue("MaxPlayers")) end)
c:GetValueChangedSignal("Greeting"):Connect(function() print("cfgchg", "Greeting") end)
_G.cfg = c`);
frame(4);
dm.store.configs[0].value = 20;
vm.run('cfg2', `_G.cfg:Refresh()`);
frame(3);
check(last('cfg') === 'ConfigSnapshot 12 hi 2 b nil false None', `GetConfigAsync: the place's configs; JSON as tables; nil for a missing key (${last('cfg')})`);
check(last('cfgt') === 'test! test!' && last('cfgc') === 'hi', `SetTestingValue overrides GetValue (any snapshot); ClearTestingValue (${last('cfgt')} | ${last('cfgc')})`);
check(said('cfgchg').join() === 'MaxPlayers 20', `Refresh: the changed key's signal fires, with the new value; the others don't (${said('cfgchg')})`);
vm.run('vf', `local v = Instance.new("VideoFrame")
v.Video = "assets/video/testcard.webm"
for _, e in { "Played", "Paused" } do v[e]:Connect(function(id) print("vfev", e, id) end) end
v:Play() v.Playing = true v.Playing = false v:Pause() v.Playing = true
print("vfc", v.VideoContent.Uri, v.IsLoaded, v.TimeLength, pcall(function() v.TimeLength = 3 end))`);
frame(3);
check(said('vfev').join() === 'Played assets/video/testcard.webm,Paused assets/video/testcard.webm,Played assets/video/testcard.webm', `VideoFrame: Played and Paused once per change, with the Video (${said('vfev')})`);
check(/^assets\/video\/testcard\.webm false 0 false/.test(last('vfc') || ''), `VideoContent mirrors Video; TimeLength read-only (${last('vfc')})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
