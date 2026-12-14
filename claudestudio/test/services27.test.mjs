// Batch 27's smaller members from Luau: Atmosphere.StartDistance (0 by default; drawn: test/scenarios/atmosphere.mjs),
// Terrain.Decoration and GrassLength (defaults robloxapi.github.io's), AnimationTrack's parameters (kept by key, a
// non-finite number as 0, no defaults without an animation graph).
import createLuau from '../web/luau.mjs';
import { DataModel, Instance } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
dm.output = (m, lvl) => out.push((lvl === 1 ? 'WARN ' : '') + m);
const T = new Instance(dm, 'Terrain'); T.props.Name = 'Terrain'; dm.setParent(T, dm.workspace);
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('s27', `
local a = Instance.new("Atmosphere") print("atmo", a.StartDistance) a.StartDistance = 250 print("atmo2", a.StartDistance)
local t = workspace.Terrain print("terrain", t.Decoration, math.round(t.GrassLength * 100) / 100) t.Decoration = true print("terrain2", t.Decoration)
local m = Instance.new("Model") local ac = Instance.new("AnimationController") ac.Parent = m local an = Instance.new("Animator") an.Parent = ac m.Parent = workspace
local anim = Instance.new("Animation") anim.AnimationId = "studio://none"
local tr = an:LoadAnimation(anim)
print("p0", tr:GetParameter("Speed"), next(tr:GetParameterDefaults()))
tr:SetParameter("Speed", 2.5) tr:SetParameter("Mode", "run") tr:SetParameter("Bad", 0/0)
print("p1", tr:GetParameter("Speed"), tr:GetParameter("Mode"), tr:GetParameter("Bad"))
`);
for (let i = 1; i <= 3; i++) { dm.stepClock(1 / 60); vm.step(i / 60); vm.flush(); }
check(said('atmo')[0] === '0' && said('atmo2')[0] === '250', `Atmosphere.StartDistance: 0, settable (${said('atmo')[0]}, ${said('atmo2')[0]})`);
check(said('terrain')[0] === 'false 0.7' && said('terrain2')[0] === 'true', `Terrain.Decoration false, GrassLength 0.7 (${said('terrain')[0]})`);
check(said('p0')[0] === 'nil nil', `GetParameter nil before set; no defaults (${said('p0')[0]})`);
check(said('p1')[0] === '2.5 run 0' && out.some(l => /^WARN .*Bad/.test(l)), `SetParameter keeps values by key; NaN becomes 0 with a warning (${said('p1')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
