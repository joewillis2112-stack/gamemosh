// Spatial queries from Luau (luau/lib_raycast.h OverlapParams and the WorldRoot queries; web/datamodel.js overlap;
// web/overlap.js geometry): boxes vs shapes, filters, MaxParts, Tolerance, CanQuery / RespectCanCollide,
// GetTouchingParts, ArePartsTouchingOthers, CanCollideWith, and OverlapParams' checks.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('q', `
local function part(name, pos, size, props) local p = Instance.new("Part"); p.Name = name; p.Anchored = true; p.Size = size or Vector3.new(2, 2, 2); p.CFrame = CFrame.new(pos); for k, v in pairs(props or {}) do p[k] = v end; p.Parent = workspace; return p end
local function names(list) local o = {} for _, p in ipairs(list) do table.insert(o, p.Name) end table.sort(o) return table.concat(o, ",") end
part("A", Vector3.new(0, 0, 0)); part("B", Vector3.new(3, 0, 0)); part("C", Vector3.new(10, 0, 0))
part("Ghost", Vector3.new(0, 3, 0), nil, { CanQuery = false })
part("NoCollide", Vector3.new(-3, 0, 0), nil, { CanCollide = false })
local ball = part("Ball", Vector3.new(0, 0, 6), Vector3.new(4, 4, 4), { Shape = Enum.PartType.Ball })
print("box", names(workspace:GetPartBoundsInBox(CFrame.new(1.5, 0, 0), Vector3.new(2, 2, 2))))
print("boxturned", names(workspace:GetPartBoundsInBox(CFrame.new(5.3, 0, 0) * CFrame.Angles(0, math.rad(45), 0), Vector3.new(2, 2, 2))), names(workspace:GetPartBoundsInBox(CFrame.new(5.3, 0, 0), Vector3.new(2, 2, 2)))) -- (turned, its corner reaches x 3.89, inside B; square, its face stops at 4.3)
print("radius", names(workspace:GetPartBoundsInRadius(Vector3.new(0, 0, 0), 2.5)))
print("radius2", names(workspace:GetPartBoundsInRadius(Vector3.new(0, 4.5, 0), 0.6)))
local p = OverlapParams.new(); p.FilterDescendantsInstances = { workspace.B }
print("exclude", names(workspace:GetPartBoundsInRadius(Vector3.new(1.5, 0, 0), 2, p)))
p.FilterType = Enum.RaycastFilterType.Include
print("include", names(workspace:GetPartBoundsInRadius(Vector3.new(1.5, 0, 0), 2, p)))
local q = OverlapParams.new(); q.MaxParts = 1
print("max", names(workspace:GetPartBoundsInBox(CFrame.new(1.5, 0, 0), Vector3.new(6, 2, 2), q)))
local t = OverlapParams.new(); t.Tolerance = 0.6
print("tol", names(workspace:GetPartBoundsInBox(CFrame.new(5.5, 0, 0), Vector3.new(2, 2, 2))), names(workspace:GetPartBoundsInBox(CFrame.new(5.5, 0, 0), Vector3.new(2, 2, 2), t)))
local rc = OverlapParams.new(); rc.RespectCanCollide = true
print("respect", names(workspace:GetPartBoundsInBox(CFrame.new(-1.5, 0, 0), Vector3.new(2, 2, 2))), names(workspace:GetPartBoundsInBox(CFrame.new(-1.5, 0, 0), Vector3.new(2, 2, 2), rc)))
-- A probe at the ball's box corner: inside its box, outside its shape.
local probe = part("Probe", Vector3.new(1.7, 1.7, 7.7), Vector3.new(0.5, 0.5, 0.5))
print("shape", names(workspace:GetPartBoundsInBox(probe.CFrame, probe.Size)), names(workspace:GetPartsInPart(probe)))
probe.CFrame = CFrame.new(1, 0, 6.5)
print("shape2", names(workspace:GetPartsInPart(probe)))
local touchA = part("TA", Vector3.new(0, 20, 0)); local touchB = part("TB", Vector3.new(2, 20, 0)); local touchC = part("TC", Vector3.new(1.9, 21.5, 0), Vector3.new(1, 2, 1))
print("touching", names(touchA:GetTouchingParts()), names(touchC:GetTouchingParts()))
print("others", workspace:ArePartsTouchingOthers({ touchA }), workspace:ArePartsTouchingOthers({ touchC }), workspace:ArePartsTouchingOthers({ touchB, touchC }))
print("cancollide", workspace.A:CanCollideWith(workspace.B), workspace.A:CanCollideWith(workspace.NoCollide))
print("bad", pcall(function() p.MaxParts = "x" end), pcall(function() return p.Nope end), pcall(function() workspace:GetPartBoundsInBox(Vector3.new(), Vector3.new()) end))
print("api", typeof(OverlapParams.new()), pcall(function() return workspace.A:GetPartBoundsInBox(CFrame.new(), Vector3.one) end))
`);
const S = t => said(t)[0];
check(S('box') === 'A,B', `GetPartBoundsInBox between A and B: both (${S('box')})`);
check(S('boxturned') === 'B ' || /^B\s*$/.test(S('boxturned') || ''), `a box turned 45 degrees beside B reaches it with its corner; square, it doesn't (${JSON.stringify(S('boxturned'))})`);
check(S('radius') === 'A,NoCollide' || S('radius') === 'A,B,NoCollide', `GetPartBoundsInRadius 2.5 at A: A and its neighbours' boxes within reach (${S('radius')})`);
check(S('radius2') === '', `the CanQuery false part above A isn't found (${S('radius2')})`);
check(S('exclude') === 'A' && S('include') === 'B', `FilterType Exclude leaves B out, Include keeps only B (${S('exclude')} / ${S('include')})`);
check(S('max') === 'A' || S('max') === 'B', `MaxParts 1: one part (${S('max')})`);
check(S('tol') === ' B' || S('tol') === 'B' || /^\s*B$/.test(S('tol')) || S('tol') === ' B', `Tolerance 0.6 reaches B, 0.5 away, which the box alone misses (${JSON.stringify(S('tol'))})`);
check(S('respect') === 'A,NoCollide A', `RespectCanCollide leaves out the CanCollide false part (${S('respect')})`);
check(S('shape') === 'Ball,Probe Probe' || S('shape') === 'Ball,Probe ', `at the ball's box corner: the bounding-box query finds the ball, GetPartsInPart doesn't (${JSON.stringify(S('shape'))})`);
check(S('shape2') === 'Ball', `inside the ball's shape: GetPartsInPart finds it, not the probe itself (${S('shape2')})`);
check(S('touching') === ' TB' || S('touching') === ' ' + 'TB' || /^ ?TB$/.test(S('touching') || ''), `face to face isn't touching; overlapping is (${JSON.stringify(S('touching'))})`);
check(S('others') === 'false true false', `ArePartsTouchingOthers: face to face no; overlapping yes; two that overlap only each other no (the list's own parts aren't others) (${S('others')})`);
check(S('cancollide') === 'true false', `CanCollideWith (${S('cancollide')})`);
check(/^false .*false .*false/.test(S('bad') || ''), `OverlapParams rejects a wrong type and an unknown member; a Vector3 for the CFrame errors (${S('bad')})`);
check(/^OverlapParams false/.test(S('api') || ''), `typeof OverlapParams; the queries are Workspace's only (${S('api')})`);
vm.run('cast', `
local function part(name, pos, size, props) local p = Instance.new("Part"); p.Name = name; p.Anchored = true; p.Size = size or Vector3.new(2, 2, 2); p.CFrame = CFrame.new(pos); for k, v in pairs(props or {}) do p[k] = v end; p.Parent = workspace; return p end
local wall = part("Wall", Vector3.new(0, 100, 10), Vector3.new(8, 8, 0.2))
local far = part("Far", Vector3.new(0, 100, 20), Vector3.new(8, 8, 2))
local r = workspace:Blockcast(CFrame.new(0, 100, 0), Vector3.new(2, 2, 2), Vector3.new(0, 0, 50))
print("block", r.Instance.Name, string.format("%.3f %.3f", r.Distance, r.Position.Z), r.Normal.Z, r.Material.Name)
local s = workspace:Spherecast(Vector3.new(3.5, 100, 0), 1, Vector3.new(0, 0, 50))
print("sphere", s.Instance.Name, string.format("%.3f", s.Distance))
print("miss", workspace:Spherecast(Vector3.new(6, 100, 0), 1, Vector3.new(0, 0, 50)))
local ex = RaycastParams.new(); ex.FilterDescendantsInstances = { wall }
print("filtered", workspace:Blockcast(CFrame.new(0, 100, 0), Vector3.new(2, 2, 2), Vector3.new(0, 0, 50), ex).Instance.Name)
print("short", workspace:Blockcast(CFrame.new(0, 100, 0), Vector3.new(2, 2, 2), Vector3.new(0, 0, 5)))
local probe = part("Bullet", Vector3.new(0, 100, 9.95), Vector3.new(1, 1, 1))
print("inside", workspace:Shapecast(probe, Vector3.new(0, 0, 50)).Instance.Name) -- (it starts inside the wall: the wall is skipped)
probe.Shape = Enum.PartType.Ball probe.CFrame = CFrame.new(0, 100, 0)
local sh = workspace:Shapecast(probe, Vector3.new(0, 0, 50))
print("shcast", sh.Instance.Name, string.format("%.3f", sh.Distance))
`);
check(said('block')[0] === 'Wall 8.900 9.900 -1 Plastic', `Blockcast: the 2-stud box meets the thin wall after 8.9 studs, at its face, normal back along the cast (${said('block')[0]})`);
check(said('sphere')[0] === 'Wall 8.900', `Spherecast near the wall's edge (${said('sphere')[0]})`);
check(said('miss')[0] === 'nil' && said('short')[0] === 'nil', 'beside the wall, and too short: nil');
check(said('filtered')[0] === 'Far', `the wall excluded: the far block (${said('filtered')[0]})`);
check(said('inside')[0] === 'Far', `a shape starting inside the wall skips it (${said('inside')[0]})`);
check(said("shcast")[0] === "Wall 9.400", `Shapecast with a 1-stud ball (${said("shcast")[0]})`);
const errs = out.filter(l => l.startsWith('ERR '));
check(errs.length === 0, `no script errors (${errs.join(' / ').slice(0, 300)})`);
console.log(fails ? `FAIL (${fails})` : 'PASS');
process.exit(fails ? 1 : 0);
