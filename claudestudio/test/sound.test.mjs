// Sound's clock in the DataModel (web/datamodel.js; runtime/soundplayer.js makes it heard), from Luau, against
// classes/Sound.yaml: Play / Pause / Resume / Stop and their events, TimePosition at PlaybackSpeed per second, Ended,
// Looped and DidLoop, PlaybackRegion, Play from the last TimePosition a script set, the Playing property, Destroy,
// PlayOnRemove; and the roll-off curves of Enum.RollOffMode.
import createLuau from '../web/luau.mjs';
import { DataModel, soundGain } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const shots = [];
dm.hooks.sound = { oneShot: s => shots.push(s.props.Name) };
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let t = 0, fails = 0;
const step = (secs, dt = 1 / 60) => { for (let i = 0; i < Math.round(secs / dt); i++) { t += dt; dm.stepClock(dt); vm.step(t); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const load = (name, len) => { const s = dm.workspace.children.find(c => c.props.Name === name); s.props.TimeLength = len; s.props.IsLoaded = true; }; // (what the runtime does once it's decoded)
const ask = src => { vm.run('ask', `print("ask", ${src})`); return said('ask').pop(); };

vm.run('setup', `
_G.ev = {}
local function snd(name) local s = Instance.new("Sound"); s.Name = name; s.SoundId = "sounds/" .. name .. ".mp3"; s.Parent = workspace
  for _, e in ipairs({"Played", "Paused", "Resumed", "Stopped", "Ended", "Loaded"}) do s[e]:Connect(function(id) table.insert(_G.ev, name .. "." .. e .. ":" .. id) end) end
  s.DidLoop:Connect(function(id, n) table.insert(_G.ev, name .. ".DidLoop:" .. n) end)
  return s end
snd("A"); snd("B"); snd("C"); snd("D"); snd("E")
print("defaults", workspace.A.Volume, workspace.A.IsPlaying, workspace.A.IsPaused, workspace.A.RollOffMode.Name, workspace.A.RollOffMinDistance, workspace.A.RollOffMaxDistance)
workspace.A:Play()
`);
step(0.5);
check(said('defaults')[0] === '0.5 false true Inverse 10 10000', `defaults: Volume 0.5, not playing, Inverse 10 to 10000 (${said('defaults')[0]})`);
check(ask('workspace.A.IsPlaying, workspace.A.TimePosition') === 'true 0', 'Play before it has loaded: playing, but its clock waits');
load('A', 2); step(1);
const a1 = +ask('workspace.A.TimePosition');
vm.run('p', 'workspace.A.PlaybackSpeed = 2'); step(0.25);
const a2 = +ask('workspace.A.TimePosition');
check(Math.abs(a1 - 1) < 0.03 && Math.abs(a2 - 1.5) < 0.04, `loaded, TimePosition moves at PlaybackSpeed per second (${a1.toFixed(2)} after 1 s, ${a2.toFixed(2)} after 0.25 s more at 2x)`);
vm.run('p2', 'workspace.A:Pause()'); step(0.5);
const a3 = ask('workspace.A.TimePosition, workspace.A.IsPaused');
vm.run('p3', 'workspace.A:Resume()'); step(0.4);
check(Math.abs(parseFloat(a3) - a2) < 0.04 && / true$/.test(a3), `Pause keeps TimePosition, IsPaused (${a3})`);
const evA = (vm.run('e', 'print("ev", table.concat(_G.ev, " ")) _G.ev = {}'), said('ev').pop());
check(/A\.Played:sounds\/A\.mp3/.test(evA) && /A\.Paused/.test(evA) && /A\.Resumed/.test(evA) && /A\.Ended/.test(evA) && ask('workspace.A.IsPlaying, workspace.A.TimePosition') === 'false 0', `Played, Paused, Resumed with the soundId; at the end Ended, not playing, back to 0 (${evA})`);

load('B', 1);
vm.run('b', 'workspace.B.Looped = true; workspace.B:Play()'); step(2.5);
vm.run('b2', 'workspace.B:Stop()'); step(0.1);
const evB = (vm.run('e', 'print("ev", table.concat(_G.ev, " ")) _G.ev = {}'), said('ev').pop());
check(/B\.DidLoop:1 B\.DidLoop:2 B\.Stopped/.test(evB) && !/B\.Ended/.test(evB) && ask('workspace.B.TimePosition') === '0', `Looped: DidLoop 1, 2, no Ended; Stop: Stopped, TimePosition 0 (${evB})`);

load('C', 3);
vm.run('c', 'workspace.C.TimePosition = 1.5; workspace.C:Play()'); step(0.5);
const c1 = +ask('workspace.C.TimePosition');
vm.run('c2', 'workspace.C:Stop(); workspace.C:Play()'); step(0.1);
const c2 = +ask('workspace.C.TimePosition');
vm.run('c3', 'workspace.C.Playing = false'); step(0.3);
const c3 = +ask('workspace.C.TimePosition');
vm.run('c4', 'workspace.C.Playing = true'); step(0.3);
const c4 = +ask('workspace.C.TimePosition');
const evC = (vm.run('e', 'print("ev", table.concat(_G.ev, " ")) _G.ev = {}'), said('ev').pop());
check(Math.abs(c1 - 2) < 0.03 && Math.abs(c2 - 1.6) < 0.03, `Play starts at the TimePosition a script last set, after a Stop too (${c1.toFixed(2)}, ${c2.toFixed(2)})`);
check(Math.abs(c3 - c2) < 0.001 && Math.abs(c4 - c2 - 0.3) < 0.03 && !/C\.Paused|C\.Resumed/.test(evC), `Playing = false pauses, true goes on, with no events (${c3.toFixed(2)} -> ${c4.toFixed(2)})`);

load('D', 4);
vm.run('d', 'workspace.D.PlaybackRegionsEnabled = true; workspace.D.PlaybackRegion = NumberRange.new(1, 1.5); workspace.D:Play()'); step(0.1);
const d1 = +ask('workspace.D.TimePosition');
step(0.6);
const evD = (vm.run('e', 'print("ev", table.concat(_G.ev, " ")) _G.ev = {}'), said('ev').pop());
check(d1 >= 1 && d1 < 1.2 && /D\.Ended/.test(evD), `PlaybackRegion 1 to 1.5: starts at 1, ends at 1.5 (${d1.toFixed(2)}; ${evD})`);

load('E', 5);
vm.run('x', 'workspace.E:Play(); task.wait(0.2); workspace.E:Destroy()'); step(0.5);
const evE = (vm.run('e', 'print("ev", table.concat(_G.ev, " ")) _G.ev = {}'), said('ev').pop());
check(/E\.Played/.test(evE) && !/E\.Stopped/.test(evE) && !dm.playingSounds.size, `Destroy while playing: it stops, without Stopped (${evE})`);

vm.run('r', `local s = Instance.new("Sound"); s.Name = "Pop"; s.PlayOnRemove = true; s.Parent = workspace; local f = Instance.new("Folder"); f.Parent = workspace; s.Parent = f; f.Parent = nil`);
check(shots.join() === 'Pop', `PlayOnRemove: its ancestor leaving the game plays a copy once (${shots.join()})`);

const g = (m, d) => soundGain(m, d, 10, 100);
check(g('Inverse', 5) === 1 && g('Inverse', 20) === 0.5 && g('Linear', 55) === 0.5 && g('LinearSquare', 55) === 0.25 && Math.abs(g('InverseTapered', 55) - 10 / 55) < 1e-9 && Math.abs(g('InverseTapered', 90) - 0.01234567901) < 1e-6 && g('Inverse', 100) === 0,
  'roll-off: 1 inside RollOffMinDistance; Inverse min/d; Linear and LinearSquare between the distances; InverseTapered the lesser; 0 past the max');
check(soundGain('Inverse', 20, 10, 100, 2) === 10 / 30, 'RolloffScale 2 steepens Inverse (min / (min + 2 (d - min)))');
const errs = out.filter(l => l.startsWith('ERR '));
check(errs.length === 0, `no script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
