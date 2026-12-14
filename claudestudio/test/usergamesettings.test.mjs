// UserGameSettings (classes/UserGameSettings.yaml) from Luau, without the page: the control settings and their enums,
// VignetteEnabled and VRSmoothRotationEnabled read-only, InStudioMode false, onboarding "DynamicThumbstick" only and
// one-way, FullscreenChanged and StudioModeChanged as events. (Shift-lock and RotationType in play:
// test/scenarios/shiftlock.mjs.)
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('ugs', `
local g = UserSettings():GetService("UserGameSettings")
print("modes", g.RotationType.Name, g.ComputerMovementMode.Name, g.ComputerCameraMovementMode.Name, g.ControlMode.Name, g.TouchMovementMode.Name, g.TouchCameraMovementMode.Name, g.VignetteEnabled, g.VRSmoothRotationEnabled)
g.RotationType = Enum.RotationType.CameraRelative g.ControlMode = Enum.ControlMode.Classic
print("set", g.RotationType.Name, g.ControlMode.Name)
print("ro", pcall(function() g.VignetteEnabled = false end))
print("studio", g:InStudioMode(), g:InFullScreen())
print("onb", g:GetOnboardingCompleted("DynamicThumbstick"), pcall(function() g:GetOnboardingCompleted("Nope") end))
g:SetOnboardingCompleted("DynamicThumbstick")
print("onb2", g:GetOnboardingCompleted("DynamicThumbstick"))
print("ev", typeof(g.FullscreenChanged), typeof(g.StudioModeChanged))
print("enums", #Enum.RotationType:GetEnumItems(), #Enum.TouchMovementMode:GetEnumItems(), Enum.ComputerCameraMovementMode.CameraToggle.Value)
`);
for (let i = 1; i <= 3; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); }
check(said('modes')[0] === 'MovementRelative Default Default MouseLockSwitch Default Default true false', `defaults (${said('modes')[0]})`);
check(said('set')[0] === 'CameraRelative Classic', `scripts can set RotationType and ControlMode (${said('set')[0]})`);
check(/^false .*VignetteEnabled/.test(said('ro')[0] || ''), `VignetteEnabled is read-only to scripts (${said('ro')[0]})`);
check(said('studio')[0] === 'false false', `InStudioMode false; InFullScreen false without a page (${said('studio')[0]})`);
check(/^false false /.test(said('onb')[0] || '') && said('onb2')[0] === 'true', `onboarding: DynamicThumbstick only, then completed (${said('onb')[0]}; ${said('onb2')[0]})`);
check(said('ev')[0] === 'RBXScriptSignal RBXScriptSignal', `FullscreenChanged and StudioModeChanged (${said('ev')[0]})`);
check(said('enums')[0] === '2 6 4', `the enums (${said('enums')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
