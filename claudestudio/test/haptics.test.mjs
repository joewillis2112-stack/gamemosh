// HapticEffect (web/datamodel.js; runtime/haptics.js; SetWaveformKeys / GetWaveformKeys in luau/lib_callbacks.h), with a
// stand-in gamepad whose vibrationActuator records its effects:
// - a preset (GameplayCollision): rumbles at Play, fading; Ended once at its end, then the pad is reset;
// - Custom: SetWaveformKeys (times in milliseconds) and GetWaveformKeys round trip; GetWaveformKeys on a preset is an error;
//   the pad follows the custom wave (half at 50 ms between 0 and 1);
// - Looped: no Ended, still playing past its end; Stop: quiet, no Ended;
// - Position and Radius: an effect at the Large motor's side, with a small radius, leaves the Small motor still.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { Haptics } from '../web/runtime/haptics.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const effects = [];
const actuator = { effects: ['dual-rumble'], playEffect: (type, p) => { effects.push([type, +p.strongMagnitude.toFixed(3), +p.weakMagnitude.toFixed(3)]); return Promise.resolve('complete'); }, reset: () => { effects.push(['reset']); } };
const pads = { pads: new Map([['Gamepad1', { motors: {} }]]), actuator: () => actuator };
const haptics = new Haptics(dm, pads);
let t = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); haptics.update(); } };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();

vm.run('h', `local h = Instance.new("HapticEffect") h.Type = Enum.HapticEffectType.GameplayCollision h.Parent = workspace
h.Ended:Connect(function() print("ended", "collision") end)
print("def", Instance.new("HapticEffect").Type.Name, pcall(function() return h:GetWaveformKeys() end))
h:Play()
_G.h = h`);
frame(3);
const early = effects.filter(e => e[0] === 'dual-rumble');
frame(20);
check(early.length >= 2 && early[0][1] > 0.7 && early[early.length - 1][1] <= early[0][1], `GameplayCollision: a strong rumble at Play, fading (${JSON.stringify(early.slice(0, 3))})`);
check(said('ended').join() === 'collision' && effects[effects.length - 1][0] === 'reset', `Ended once at its end; the pad reset (${said('ended')}, ${JSON.stringify(effects.slice(-1))})`);
check(/^UIClick false .*not Custom/.test(last('def') || ''), `default Type UIClick; GetWaveformKeys on a preset is an error (${last('def')})`);
effects.length = 0;
vm.run('c', `local h = Instance.new("HapticEffect") h.Type = Enum.HapticEffectType.Custom h.Parent = workspace
h:SetWaveformKeys({ FloatCurveKey.new(100, 1, Enum.KeyInterpolationMode.Linear), FloatCurveKey.new(0, 0, Enum.KeyInterpolationMode.Linear) })
local k = h:GetWaveformKeys()
print("keys", #k, k[1].Time, k[2].Value, typeof(k[1]))
h.Ended:Connect(function() print("ended", "custom") end)
h:Play()
_G.c = h`);
frame(3);
const at = effects.filter(e => e[0] === 'dual-rumble').map(e => e[1]);
check(last('keys') === '2 0 1 FloatCurveKey', `SetWaveformKeys sorted; GetWaveformKeys gives FloatCurveKeys back (${last('keys')})`);
check(at.length >= 2 && Math.abs(at[2] - 0.5) < 0.05, `the pad follows the custom wave: about half at 50 ms (${at.slice(0, 4)})`);
frame(10);
const customEnds = said('ended').filter(e => e === 'custom').length;
vm.run('l', `_G.c.Looped = true _G.c:Play()`);
frame(30);
const looping = [...(dm.haptics || [])].some(f => f.props.Type === 'Custom' || (f.props.Type && f.props.Type.name === 'Custom'));
check(customEnds === 1 && said('ended').filter(e => e === 'custom').length === 1 && looping, `the custom wave ended once; Looped, it keeps playing past its end with no Ended (${customEnds}, ${looping})`);
const endedBeforeStop = said('ended').length;
vm.run('s', `_G.c:Stop()`);
frame(10);
check(said('ended').length === endedBeforeStop && effects[effects.length - 1][0] === 'reset', 'Stop: quiet, and no Ended');
effects.length = 0;
vm.run('p', `local h = Instance.new("HapticEffect") h.Type = Enum.HapticEffectType.GameplayExplosion h.Position = Vector3.new(-0.5, 0, 0) h.Radius = 0.25 h.Parent = workspace h:Play()`);
frame(3);
const side = effects.filter(e => e[0] === 'dual-rumble');
check(side.length && side[0][1] > 0.9 && side.every(e => e[2] === 0), `Position at the Large motor, Radius 0.25: the Small motor stays still (${JSON.stringify(side.slice(0, 2))})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
