// Terrain's voxel methods from Luau (web/datamodel.js Terrain.__studio..., luau/lib_callbacks.h; classes/Terrain.yaml), on
// 4-stud cells, against grids worked out by hand: ReadVoxels and WriteVoxels (3D arrays [x][y][z], with their Size);
// FillRegion; ReplaceMaterial; ReadVoxelChannels and WriteVoxelChannels (water a liquid, the rest solid); CopyRegion and
// PasteRegion (TerrainRegion, SizeInCells; pasteEmptyCells); the checks (grid alignment, resolution 4, array sizes).
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = src => { vm.run('tv', src); vm.flush(); };

run(`local T = workspace.Terrain
local R = Region3.new(Vector3.new(0, 0, 0), Vector3.new(8, 4, 8))
local m, o = T:ReadVoxels(R, 4)
print("empty", #m, #m[1], #m[1][1], m[1][1][1].Name, o[1][1][1], tostring(m.Size), tostring(o.Size))
local mats, occ = {}, {}
for x = 1, 2 do mats[x], occ[x] = {}, {} for y = 1, 1 do mats[x][y], occ[x][y] = {}, {} for z = 1, 2 do
  mats[x][y][z] = (x == 1 and z == 1) and Enum.Material.Rock or Enum.Material.Grass
  occ[x][y][z] = (x == 2 and z == 2) and 0.5 or 1
end end end
T:WriteVoxels(R, 4, mats, occ)
local m2, o2 = T:ReadVoxels(R, 4)
print("back", m2[1][1][1].Name, m2[2][1][1].Name, o2[1][1][1], string.format("%.3f", o2[2][1][2]), T:CountCells())
-- The same arrays, read and written back unchanged (their Size along).
T:WriteVoxels(R, 4, m2, o2) print("again", T:CountCells())
print("bad", (pcall(T.ReadVoxels, T, Region3.new(Vector3.new(1, 0, 0), Vector3.new(8, 4, 8)), 4)), (pcall(T.ReadVoxels, T, R, 2)), (pcall(T.WriteVoxels, T, R, 4, { {} }, occ)), (pcall(T.ReadVoxels, T, "x", 4)))`);
check(said('empty')[0] === 'empty 2 1 2 Air 0 2, 1, 2 2, 1, 2', `ReadVoxels on nothing: 2 x 1 x 2 of Air, occupancy 0, with Size (${said('empty')[0]})`);
check(said('back')[0] === 'back Rock Grass 1 0.502 4' && said('again')[0] === 'again 4', `WriteVoxels then ReadVoxels: materials, occupancies (0.5 kept to 1/255), 4 cells; written back unchanged (${said('back')[0]}; ${said('again')[0]})`);
check(said('bad')[0] === 'bad false false false false', `off the grid, resolution 2, an array of the wrong size, not a Region3: errors (${said('bad')[0]})`);

run(`local T = workspace.Terrain T:Clear()
T:FillRegion(Region3.new(Vector3.new(0, 0, 0), Vector3.new(12, 4, 12)), 4, Enum.Material.Sand)
print("fill", T:CountCells())
T:ReplaceMaterial(Region3.new(Vector3.new(0, 0, 0), Vector3.new(8, 4, 12)), 4, Enum.Material.Sand, Enum.Material.Rock)
local m = T:ReadVoxels(Region3.new(Vector3.new(0, 0, 0), Vector3.new(12, 4, 12)), 4)
print("repl", m[1][1][1].Name, m[2][1][3].Name, m[3][1][1].Name)
T:ReplaceMaterial(Region3.new(Vector3.new(8, 0, 0), Vector3.new(12, 4, 12)), 4, Enum.Material.Sand, Enum.Material.Air) print("gone", T:CountCells())`);
check(said('fill')[0] === '9' && said('repl')[0] === 'Rock Rock Sand' && said('gone')[0] === '6', `FillRegion 3 x 1 x 3 of Sand; ReplaceMaterial Sand with Rock in 2 of the columns, then the third with Air (${said('fill')[0]}; ${said('repl')[0]}; ${said('gone')[0]})`);

run(`local T = workspace.Terrain T:Clear()
T:FillBlock(CFrame.new(2, 2, 2), Vector3.new(4, 4, 4), Enum.Material.Water)
T:FillBlock(CFrame.new(6, 2, 2), Vector3.new(4, 4, 4), Enum.Material.Basalt)
local R = Region3.new(Vector3.new(0, 0, 0), Vector3.new(8, 4, 4))
local c = T:ReadVoxelChannels(R, 4, { "SolidMaterial", "SolidOccupancy", "LiquidOccupancy" })
print("chan", c.SolidMaterial[1][1][1].Name, c.SolidOccupancy[1][1][1], c.LiquidOccupancy[1][1][1], c.SolidMaterial[2][1][1].Name, c.SolidOccupancy[2][1][1], c.LiquidOccupancy[2][1][1], tostring(c.SolidMaterial.Size))
T:WriteVoxelChannels(Region3.new(Vector3.new(0, 4, 0), Vector3.new(4, 8, 4)), 4, { LiquidOccupancy = { { { 1 } } } })
local m = T:ReadVoxels(Region3.new(Vector3.new(0, 4, 0), Vector3.new(4, 8, 4)), 4)
print("liq", m[1][1][1].Name)
print("both", (pcall(T.WriteVoxelChannels, T, R, 4, { SolidMaterial = {}, SolidMaterialIndex = {} })))`);
check(said('chan')[0] === 'Air 0 1 Basalt 1 0 2, 1, 1', `ReadVoxelChannels: water as liquid (no solid), basalt as solid (${said('chan')[0]})`);
check(said('liq')[0] === 'Water' && said('both')[0] === 'false', `WriteVoxelChannels: LiquidOccupancy alone makes water; SolidMaterial with SolidMaterialIndex is an error (${said('liq')[0]}; ${said('both')[0]})`);

run(`local T = workspace.Terrain T:Clear()
T:FillRegion(Region3.new(Vector3.new(0, 0, 0), Vector3.new(8, 4, 8)), 4, Enum.Material.Grass)
local tr = T:CopyRegion(Region3int16.new(Vector3int16.new(0, 0, 0), Vector3int16.new(2, 0, 1)))
print("copy", tr.ClassName, tostring(tr.SizeInCells), tr.IsSmooth)
T:PasteRegion(tr, Vector3int16.new(10, 0, 0), false)
local m = T:ReadVoxels(Region3.new(Vector3.new(40, 0, 0), Vector3.new(52, 4, 8)), 4)
print("paste", m[1][1][1].Name, m[2][1][2].Name, m[3][1][1].Name, T:CountCells())
T:FillRegion(Region3.new(Vector3.new(48, 0, 0), Vector3.new(52, 4, 8)), 4, Enum.Material.Rock)
T:PasteRegion(tr, Vector3int16.new(10, 0, 0), false) print("keep", T:CountCells())
T:PasteRegion(tr, Vector3int16.new(10, 0, 0), true) print("empty", T:CountCells())`);
check(said('copy')[0] === 'TerrainRegion 3, 1, 2 true', `CopyRegion: a TerrainRegion of 3 x 1 x 2 cells (Max included) (${said('copy')[0]})`);
check(said('paste')[0] === 'Grass Grass Air 8', `PasteRegion at cell (10, 0, 0): the copied cells there, the copy's empty ones not written (${said('paste')[0]})`);
check(said('keep')[0] === '10' && said('empty')[0] === '8', `pasteEmptyCells false keeps what's under its empty cells; true empties them (${said('keep')[0]}; ${said('empty')[0]})`);
check(!out.some(l => l.startsWith('ERR ')), `no script errors (${out.filter(l => l.startsWith('ERR ')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
