// AnimatedImage content and AnimationPlayer (web/animatedimage.js; web/datamodel.js; classes/AnimationPlayer.yaml,
// AnimationClipProvider.yaml), with an Aseprite sheet export's JSON (a stub loader stands in for runtime/animatedimages.js):
// - the clips from its frameTags (forward, reverse, pingpong); with none, one clip of every frame;
// - AnimationClipProvider: the clip names, a clip's frames, the frame at a time, a clip added for the session; the
//   clips-changed signal (once loaded, and on an added clip);
// - AnimationPlayer: AutoPlay once loaded, the frame by time, Loop, Ended with Loop off, Pause and Play resuming, Stop
//   (Stopped; Play starts over), negative Speed from the end, the Clip and CurrentFrame parameters, Enabled off holding.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { parseAseprite, frameAt, clipLength } from '../web/animatedimage.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
// Four frames of 100 ms; tags: Walk 0-3 forward, Back 0-2 reverse, Bob 0-2 pingpong.
const sheet = { frames: Object.fromEntries([0, 1, 2, 3].map(i => [`coin ${i}.aseprite`, { frame: { x: i * 16, y: 0, w: 16, h: 16 }, duration: 100 }])),
  meta: { image: 'coin.png', frameTags: [{ name: 'Walk', from: 0, to: 3, direction: 'forward' }, { name: 'Back', from: 0, to: 2, direction: 'reverse' }, { name: 'Bob', from: 0, to: 2, direction: 'pingpong' }] } };
const rec = parseAseprite(sheet);
const names = c => rec.clips.get(c).map(f => f.FrameName.replace(/^coin (\d)\.aseprite$/, '$1')).join('');
check([...rec.clips.keys()].join() === 'Walk,Back,Bob' && names('Walk') === '0123' && names('Back') === '210' && names('Bob') === '0121', `frameTags become clips: forward, reverse, pingpong (${[...rec.clips.keys()]} ${names('Walk')} ${names('Back')} ${names('Bob')})`);
const plain = parseAseprite({ frames: [{ filename: 'a', duration: 50 }, { filename: 'b', duration: 150 }] });
check([...plain.clips.keys()].join() === 'Default' && clipLength(plain.clips.get('Default')) === 0.2 && frameAt(plain.clips.get('Default'), 0.06) === 2, 'no tags: one clip of every frame (an array export too)');

const out = [];
const dm = new DataModel();
dm.hooks.loadAnimatedImage = uri => uri === 'assets/coin.json' ? parseAseprite(sheet) : null;
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0;
const frame = async (n = 1) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 0)); t += 1 / 60; dm.stepClock(1 / 60); dm.stepAnimationPlayers(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } }; // (a turn of the event loop each frame: loads settle)
const said = tag => { const l = out.filter(x => x.startsWith(tag + ' ')).pop(); return l === undefined ? undefined : l.slice(tag.length + 1); };
const run = src => { vm.run('a', src); vm.flush(); };
run(`
local ACP = game:GetService("AnimationClipProvider")
local c = Content.fromUri("assets/coin.json")
ACP:GetAnimatedImageClipsChangedSignal(c):Connect(function(names) print("changed", table.concat(names, ",")) end)
task.spawn(function()
  print("clips", table.concat(ACP:GetAnimatedImageClipsAsync(c), ","))
  local fr = ACP:GetAnimatedImageClipFramesAsync(c, "Back")
  print("frames", #fr, fr[1].FrameName, fr[1].Duration)
  print("at", ACP:GetAnimatedImageFrameIndexAtTimeAsync(c, "Walk", 0.25))
  ACP:AddAnimatedImageClipAsync(c, "Blink", { { FrameName = fr[3].FrameName, Duration = 0.5 }, { FrameName = fr[1].FrameName, Duration = 0.1 } })
  print("added", table.concat(ACP:GetAnimatedImageClipsAsync(c), ","), #ACP:GetAnimatedImageClipFramesAsync(c, "Blink"))
  print("missing", (pcall(function() ACP:GetAnimatedImageClipFramesAsync(c, "Nope") end)))
end)
local img = Instance.new("ImageLabel") img.Parent = Instance.new("ScreenGui")
local ap = Instance.new("AnimationPlayer") ap.AnimationContent = c ap.Parent = img
img.Parent.Parent = game:GetService("StarterGui")
ap.Ended:Connect(function() print("ended", ap.TimePosition) end)
ap.Stopped:Connect(function() print("stopped") end)
_G.ap = ap
_G.show = function(tag) print(tag, ap.IsPlaying, string.format("%.2f", ap.TimePosition), ap:GetParameter("CurrentFrame"), tostring(ap:GetParameter("Clip"))) end`);
await frame(3);
run(`_G.show("auto")`);
check(said('clips') === 'Walk,Back,Bob' && said('frames') === '3 coin 2.aseprite 0.1' && said('at') === '3', `AnimationClipProvider: clip names, a clip's frames, the frame at 0.25 s (${said('clips')}; ${said('frames')}; ${said('at')})`);
check(/^true 0\.0[0-9] 1 Walk$/.test(said('auto') || ''), `AutoPlay: playing once loaded, the first clip, frame 1 (${said('auto')})`);
await frame(15); run(`_G.show("quarter")`);
const changed = out.filter(l => l.startsWith('changed ')).map(l => l.slice(8));
check(changed.join(' | ') === 'Walk,Back,Bob | Walk,Back,Bob,Blink', `GetAnimatedImageClipsChangedSignal fires once loaded and when a clip is added (${changed.join(' | ')})`);
check(said('added') === 'Walk,Back,Bob,Blink 2' && said('missing') === 'false', `a clip added for the session is listed; an unknown clip errors (${said('added')}; ${said('missing')})`);
check(/^true 0\.(2[5-9]|30) 3 Walk$/.test(said('quarter') || ''), `a quarter second on: frame 3 (${said('quarter')})`);
await frame(12); run(`_G.show("looped")`);
check(/^true 0\.0[0-9] 1 Walk$/.test(said('looped') || ''), `past the end (0.4 s), it loops (${said('looped')})`);
run(`_G.ap:Pause()`); await frame(10); run(`_G.show("paused") _G.ap:Play()`); await frame(1); run(`_G.show("resumed")`);
const p = (said('paused') || '').split(' '), r = (said('resumed') || '').split(' ');
check(p[0] === 'false' && r[0] === 'true' && Math.abs(+r[1] - +p[1] - 1 / 60) < 0.005, `Pause holds it; Play resumes from there (${said('paused')} -> ${said('resumed')})`);
run(`_G.ap:Stop() _G.show("stop")`); await frame(1);
run(`_G.ap.Loop = false _G.ap:Play()`); await frame(1); run(`_G.show("restart")`);
check(out.includes('stopped'), 'Stop fires Stopped');
check(/^true 0\.0[0-2] 1 Walk$/.test(said('restart') || ''), `after Stop, Play starts over (${said('restart')})`);
await frame(30); run(`_G.show("end")`);
check(out.some(l => l.startsWith('ended')) && /^false 0\.40 4 Walk$/.test(said('end') || ''), `Loop off: Ended at the end, the last frame showing (${said('end')})`);
run(`_G.ap:SetParameter("Clip", "Back") _G.ap.Speed = -1 _G.ap:Play()`); await frame(1); run(`_G.show("reverse")`);
check(/^true 0\.(28|29) 3 Back$/.test(said('reverse') || ''), `the Clip parameter; Speed -1 plays from the end (${said('reverse')})`);
run(`_G.ap.Speed = 1 _G.ap:SetParameter("CurrentFrame", 2)`); await frame(1); run(`_G.show("seek")`);
check(/^true 0\.1[0-2] 2 Back$/.test(said('seek') || ''), `CurrentFrame seeks to that frame (${said('seek')})`);
run(`_G.ap.Enabled = false`); await frame(10); run(`_G.show("held")`);
check(said('held') === said('seek'), `Enabled off holds it (${said('seek')} -> ${said('held')})`);
run(`print("ro", (pcall(function() _G.ap.IsPlaying = false end)))`);
check(said('ro') === 'false', 'IsPlaying is read only');
check(!out.some(l => l.startsWith('ERR')), 'no script errors' + (out.some(l => l.startsWith('ERR')) ? ': ' + out.filter(l => l.startsWith('ERR')).join(' | ') : ''));
console.log(fails ? `${fails} FAILED` : 'PASS');
