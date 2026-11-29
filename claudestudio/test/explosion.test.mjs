// Explosion (web/datamodel.js detonate) from Luau, against classes/Explosion.yaml: goes off at the next step after it
// enters the Workspace, once; Hit(part, distance) for parts even partly within BlastRadius (BlastPressure 0 too);
// joints within DestroyJointRadiusPercent of it break, beyond it stay; a character there dies unless a ForceField
// guards it; loose parts are pushed away (the impulse queue); Terrain gets a crater, water doesn't; it's unparented
// after a few seconds, not destroyed. ForceField also stops TakeDamage.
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
vm.run('x', `
local function part(name, pos, size, anchored, parent) local p = Instance.new("Part"); p.Name = name; p.Size = size or Vector3.new(2, 2, 2); p.Anchored = anchored ~= false; p.CFrame = CFrame.new(pos); p.Parent = parent or workspace; return p end
local near = part("Near", Vector3.new(2, 0, 0), nil, false)
local edge = part("Edge", Vector3.new(0, 0, 9.5), Vector3.new(2, 2, 2)) -- (centre 9.5 away; its near face 8.5: partly within 9)
part("Far", Vector3.new(0, 0, 30))
local a = part("WA", Vector3.new(-3, 0, 0)); local b = part("WB", Vector3.new(-3, 2, 0), nil, false); local w = Instance.new("WeldConstraint"); w.Part0 = a; w.Part1 = b; w.Parent = a
local c = part("WC", Vector3.new(-8, 0, 0)); local d = part("WD", Vector3.new(-8, 2, 0)); local w2 = Instance.new("Weld"); w2.Part0 = c; w2.Part1 = d; w2.Parent = workspace
local function char(name, pos, ff) local m = Instance.new("Model"); m.Name = name; m.Parent = workspace; part("HumanoidRootPart", pos, nil, true, m); local h = Instance.new("Humanoid"); h.Parent = m; if ff then Instance.new("ForceField").Parent = m end return h end
local h1 = char("Victim", Vector3.new(0, 0, 3)); local h2 = char("Shielded", Vector3.new(0, 0, -3), true)
_G.hits = {}
local e = Instance.new("Explosion"); e.Position = Vector3.new(0, 0, 0); e.BlastRadius = 9; e.DestroyJointRadiusPercent = 0.5
e.Hit:Connect(function(p, dist) table.insert(_G.hits, p.Name .. "=" .. string.format("%.1f", dist)) end)
_G.e = e
e.Parent = workspace
print("before", #_G.hits, h1.Health)
`);
const pend0 = dm.pendingImpulses.length;
step(0.1);
vm.run('y', `table.sort(_G.hits) print("hits", table.concat(_G.hits, ","))
print("joints", workspace.WA:FindFirstChildOfClass("WeldConstraint") ~= nil, workspace:FindFirstChildOfClass("Weld") ~= nil)
print("hum", workspace.Victim.Humanoid.Health, workspace.Shielded.Humanoid.Health)
print("parent", _G.e.Parent and _G.e.Parent.Name)`);
step(0.1);
const imp = dm.pendingImpulses.slice();
check(said('before')[0] === '0 100', 'nothing happens until the next step');
const hits = said('hits')[0] || '';
check(/Near=2\.0/.test(hits) && /Edge=9\.5/.test(hits) && !/Far/.test(hits) && /HumanoidRootPart/.test(hits), `Hit for every part even partly in range, with its distance; not the far one (${hits})`);
check(said('joints')[0] === 'false true', `the weld 3 studs away (inside 9 x 0.5) breaks; the one 8 away stays (${said('joints')[0]})`);
check(said('hum')[0] === '0 100', `a character in range dies; one with a ForceField doesn't (${said('hum')[0]})`);
const push = imp.find(([p]) => p.props.Name === 'Near');
check(pend0 === 0 && push && push[1].x > 0 && Math.abs(push[1].y) < 1e-9 && imp.every(([p]) => !p.props.Anchored), `loose parts get a push away from it (Near: +X), anchored ones none (${push && push[1].x.toFixed(0)})`);
check(said('parent')[0] === 'Workspace', 'still parented right after');
dm.pendingImpulses.length = 0;
step(3.2);
vm.run('z', `print("later", _G.e.Parent, #_G.hits)`); step(0.1);
check(/^nil \d+$/.test(said('later')[0] || '') && +said('later')[0].split(' ')[1] === hits.split(',').length, `a few seconds on: unparented, and it didn't go off again (${said('later')[0]})`);
vm.run('p0', `_G.h0 = {} local e = Instance.new("Explosion"); e.BlastPressure = 0; e.Position = Vector3.new(2, 0, 0); e.Hit:Connect(function(p) table.insert(_G.h0, p.Name) end); e.Parent = workspace`);
step(0.1);
vm.run('p1', `print("p0", #_G.h0 > 0)`); step(0.05);
check(said('p0')[0] === 'true' && dm.pendingImpulses.length === 0, 'BlastPressure 0: Hit still fires, nothing is pushed');
vm.run('dmg', `local h = workspace.Shielded.Humanoid; h:TakeDamage(50) print("dmg", h.Health)`);
check(said('dmg')[0] === '100', 'TakeDamage does nothing under a ForceField');
// Terrain: a crater in rock, water kept.
vm.run('ter', `local T = workspace.Terrain; T:FillBlock(CFrame.new(0, -60, 0), Vector3.new(40, 12, 40), Enum.Material.Rock); T:FillBlock(CFrame.new(30, -60, 0), Vector3.new(12, 12, 12), Enum.Material.Water)
`);
const vox = dm.workspace.children.find(c => c.ClassName === 'Terrain').voxels, cell = 4;
const at = (x, y, z) => vox.get(Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell));
const water = [[30, -56, 0], [30, -60, 0], [26, -58, 2]].map(p => at(...p).occ);
vm.run('boom', `local e = Instance.new("Explosion"); e.Position = Vector3.new(0, -56, 0); e.BlastRadius = 6; e.Parent = workspace
local w = Instance.new("Explosion"); w.Position = Vector3.new(30, -56, 0); w.BlastRadius = 5; w.Parent = workspace`);
step(0.1);
const water2 = [[30, -56, 0], [30, -60, 0], [26, -58, 2]].map(p => at(...p).occ);
check(at(0, -56, 0).occ < 0.2 && at(0, -64, 14).occ > 0.9 && water.every((o, i) => o > 0.4 && o === water2[i]), `a crater where it went off, rock beyond it whole, the water untouched (${at(0, -56, 0).occ.toFixed(2)} / ${at(0, -64, 14).occ.toFixed(2)} / ${water.map(o => o.toFixed(2))} -> ${water2.map(o => o.toFixed(2))})`);
const errs = out.filter(l => l.startsWith('ERR '));
check(errs.length === 0, `no script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
