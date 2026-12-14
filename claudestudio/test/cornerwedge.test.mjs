// CornerWedgePart and Part.Shape CornerWedge from Luau, without the renderer: a pyramid on the part's bottom face, its
// apex over the front-right corner, CFrame * (X/2, Y/2, -Z/2) (github.com/FrostDracony/Roblox,
// Tutorials/GetCornersOfAllBaseParts: markers at the part's CFrame times those corners sit on Roblox's drawn ones):
// - Mass: a third of its box's (a pyramid); CenterOfMass: a quarter of the way from the base's centre to the apex;
// - rays down meet its two slopes (low over the back-left, high near the apex), with their normals; rays from the
//   front meet its upright front triangle only where it stands; its upright right face likewise;
// - GetPartsInPart: a box in the empty part of its bounding box isn't in it, one at its centroid is;
// - a turned one: the same, turned.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
vm.run('cw', `
local function r(v) return math.round(v * 1000) / 1000 end
local function v(x) return r(x.X) .. "," .. r(x.Y) .. "," .. r(x.Z) end
-- 4 wide, 6 high, 8 deep, at (0, 3, 0): half sizes 2, 3, 4.
local cw = Instance.new("CornerWedgePart") cw.Name = "CW" cw.Anchored = true cw.Size = Vector3.new(4, 6, 8) cw.CFrame = CFrame.new(0, 3, 0) cw.Parent = workspace
local box = Instance.new("Part") box.Size = Vector3.new(4, 6, 8)
print("isa", cw:IsA("BasePart"), cw:IsA("FormFactorPart"), cw.ClassName)
print("mass", r(cw.Mass / box.Mass), v(cw.CenterOfMass))
local function down(x, z) local h = workspace:Raycast(Vector3.new(x, 20, z), Vector3.new(0, -40, 0)) return h and (h.Instance.Name .. " " .. r(h.Position.Y) .. " " .. v(h.Normal)) or "none" end
-- Over the back-left (-1.6, 3.2): both slopes give y = -0.8 x 3 (local): 0.6 world. Near the apex (1.6, -3.2): 0.8 x 3 up: 5.4.
-- On the left slope alone (-1, -3): its height 3 * x / 2 = -1.5 (the back one allows 2.25): 1.5 world, normal (-3, 2, 0)/|.|.
-- On the back slope alone (1, 2): -3 * z / 4 = -1.5 (the left allows 1.5): 1.5 world, normal (0, 4, 3)/5.
print("down", down(-1.6, 3.2), "|", down(1.6, -3.2), "|", down(-1, -3), "|", down(1, 2))
local function front(x, y) local h = workspace:Raycast(Vector3.new(x, y, -20), Vector3.new(0, 0, 40)) return h and (h.Instance.Name .. " " .. r(h.Position.Z) .. " " .. v(h.Normal)) or "none" end
-- The front triangle stands where local y <= 3 * x / 2: at x 1, up to 1.5 (world 4.5); at x -1, up to -1.5 (world 1.5).
print("front", front(1, 4), "|", front(-1, 2), "|", front(-1, 1))
local function right(y, z) local h = workspace:Raycast(Vector3.new(20, y, z), Vector3.new(-40, 0, 0)) return h and (h.Instance.Name .. " " .. r(h.Position.X) .. " " .. v(h.Normal)) or "none" end
-- The right triangle stands where local y <= -3 * z / 4: at z -2 up to 1.5 (world 4.5); at z 2 up to -1.5 (world 1.5).
print("right", right(4, -2), "|", right(2, 2))
local function inside(pos) local p = Instance.new("Part") p.Size = Vector3.new(0.5, 0.5, 0.5) p.CFrame = CFrame.new(pos) p.Anchored = true p.Parent = workspace
  local found = false for _, q in workspace:GetPartsInPart(p) do if q == cw then found = true end end p:Destroy() return found end
print("query", inside(Vector3.new(-1.5, 5.5, 3.5)), inside(Vector3.new(0.5, 1.5, -1)), #workspace:GetPartBoundsInBox(CFrame.new(-1.5, 5.5, 3.5), Vector3.new(0.5, 0.5, 0.5)))
-- A Part shaped CornerWedge, turned a half turn about Y at (20, 3, 0): its apex over world (-2 + 20, 6, 4).
local p = Instance.new("Part") p.Name = "PCW" p.Shape = Enum.PartType.CornerWedge p.Anchored = true p.Size = Vector3.new(4, 6, 8) p.CFrame = CFrame.new(20, 3, 0) * CFrame.Angles(0, math.pi, 0) p.Parent = workspace
local a = workspace:Raycast(Vector3.new(18.4, 20, 3.2), Vector3.new(0, -40, 0)) local b = workspace:Raycast(Vector3.new(21.6, 20, -3.2), Vector3.new(0, -40, 0))
print("shape", r(p.Mass / box.Mass), r(a.Position.Y), r(b.Position.Y), v(p.AssemblyCenterOfMass))
`);
check(said('isa')[0] === 'true false CornerWedgePart', `a BasePart, not a FormFactorPart (${said('isa')[0]})`);
check(said('mass')[0] === '0.333 0.5,-1.5,-1', `Mass a third of its box's; CenterOfMass (X/8, -Y/4, -Z/8) (${said('mass')[0]})`);
const down = (said('down')[0] || '').split(' | ');
check(/^CW 0\.6 /.test(down[0] || ''), `a ray down over the back-left corner meets it low (${down[0]})`);
check(/^CW 5\.4 /.test(down[1] || ''), `one near the apex meets it high (${down[1]})`);
check(down[2] === 'CW 1.5 -0.832,0.555,0', `the left slope: its height and normal (-3, 2, 0)/|.| (${down[2]})`);
check(down[3] === 'CW 1.5 0,0.8,0.6', `the back slope: its height and normal (0, 4, 3)/5 (${down[3]})`);
check(said('front')[0] === 'CW -4 0,0,-1 | none | CW -4 0,0,-1', `the upright front triangle, where it stands (${said('front')[0]})`);
check(said('right')[0] === 'CW 2 1,0,0 | none', `the upright right triangle likewise (${said('right')[0]})`);
check(said('query')[0] === 'false true 1', `GetPartsInPart: not in its empty top-back-left, in it at its centroid; the bounds query counts its box (${said('query')[0]})`);
check(said('shape')[0] === '0.333 5.4 0.6 19.5,1.5,1', `Shape CornerWedge on a Part, turned half round: the apex goes with it (${said('shape')[0]})`);
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).slice(0, 2).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
