// MaterialService and MaterialVariant (web/datamodel.js; classes/MaterialService.yaml, MaterialVariant.yaml): the
// override names, Get/SetBaseMaterialOverride, GetMaterialVariant, which variant a part draws (variantOf), and the maps
// being Studio's to set (PluginSecurity): scripts can neither read nor write them.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, variantOf } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const run = (src, n = 3) => { vm.run('mv', src); frame(n); };

// A variant as the editor makes one (BaseMaterial and the maps are Studio's to set).
const svc = dm.service('MaterialService');
const v = new Instance(dm, 'MaterialVariant'); v.props.Name = 'RedBrick';
dm.set(v, 'BaseMaterial', 'Brick'); dm.set(v, 'ColorMap', 'assets/materials/Brick/albedo.jpg'); dm.setParent(v, svc);
const part = new Instance(dm, 'Part'); part.props.Name = 'Wall'; dm.set(part, 'Material', 'Brick'); dm.setParent(part, dm.workspace);

run(`local M = game:GetService("MaterialService")
print("names", M.BrickName, M.PlasticName, M:GetBaseMaterialOverride(Enum.Material.Brick), pcall(M.GetBaseMaterialOverride, M, "Nope"))
local v = M:GetMaterialVariant(Enum.Material.Brick, "RedBrick")
print("find", v and v.Name, v and v.BaseMaterial, M:GetMaterialVariant(Enum.Material.Wood, "RedBrick"), v.StudsPerTile, v.MaterialPattern)
print("hidden", pcall(function() return v.ColorMap end))
print("hidden2", pcall(function() v.NormalMap = "x" end))
print("hidden3", pcall(function() v.BaseMaterial = Enum.Material.Wood end))
v.StudsPerTile = 4
print("tile", v.StudsPerTile)`);
check(said('names')[0].startsWith('Brick Plastic Brick false'), `the override names default to the material's own; an unknown material errors (${said('names')[0]})`);
check(said('find')[0] === 'RedBrick Enum.Material.Brick nil 10 Enum.MaterialPattern.Regular', `GetMaterialVariant finds it by material and name (${said('find')[0]})`);
check(/^false .*cannot read 'ColorMap'/.test(said('hidden')[0] || '') && /^false .*cannot write 'NormalMap'/.test(said('hidden2')[0] || '') && /^false .*cannot write 'BaseMaterial'/.test(said('hidden3')[0] || ''), `the maps and BaseMaterial are Studio's (${said('hidden')[0]}; ${said('hidden2')[0]}; ${said('hidden3')[0]})`);
check(said('tile')[0] === '4', 'StudsPerTile is a script\'s to set');
check(variantOf(dm, part) === null, 'a Brick part draws no variant until it names one');
run(`workspace.Wall.MaterialVariant = "RedBrick"`);
check(variantOf(dm, part) === v, 'BasePart.MaterialVariant names it');
run(`workspace.Wall.MaterialVariant = "" game:GetService("MaterialService"):SetBaseMaterialOverride(Enum.Material.Brick, "RedBrick")`);
check(variantOf(dm, part) === v && svc.props.BrickName === 'RedBrick', 'SetBaseMaterialOverride makes it every Brick part\'s');
dm.set(part, 'Material', 'Wood');
check(variantOf(dm, part) === null, 'a variant only covers its BaseMaterial');
dm.set(part, 'Material', 'Brick'); dm.setParent(v, dm.workspace);
check(variantOf(dm, part) === null, 'a variant outside MaterialService does nothing ("only work as descendants of MaterialService")');
check(!out.some(l => l.startsWith('ERR')), `no script errors (${out.filter(l => l.startsWith('ERR')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
