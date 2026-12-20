// tools/rojo.mjs: a Rojo project (test/fixtures/rojo, written for this) read into a DataModel by Rojo's rules, and its
// scripts run: services by name, $path folders (init.luau a ModuleScript whose siblings are its children, a nested
// default.project.json followed), .server/.client scripts, .lua/.luau modules, .json and .txt files, .model.json and
// init.meta.json (a folder made as its className), .meta.json properties, and $properties (implicit arrays,
// Color3uint8, Enum numbers, Attributes, Tags). The server script requires through the tree and prints what it found.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { loadRojo } from '../tools/rojo.mjs';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
loadRojo(dm, new URL('./fixtures/rojo', import.meta.url).pathname);
let t = 0;
for (let i = 0; i < 10; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); }
const tree = [];
const walk = (i, d) => { for (const c of i.children) { if (['Camera', 'Terrain', 'StarterCharacterScripts'].includes(c.ClassName)) continue; tree.push('  '.repeat(d) + c.props.Name + ':' + c.ClassName); walk(c, d + 1); } };
for (const s of ['ReplicatedStorage', 'ServerScriptService', 'StarterPlayer', 'Workspace']) { const svc = dm.services[s]; tree.push(svc.props.Name + ':' + svc.ClassName); walk(svc, 1); }
const want = ['ReplicatedStorage:ReplicatedStorage', '  Shared:Folder', '    Config:Configuration', '      Lives:IntValue', '    Readme:StringValue', '    Settings:ModuleScript', '    Strings:ModuleScript', '    Util:ModuleScript', '      Answer:ModuleScript', '  Lib:ModuleScript',
  'ServerScriptService:ServerScriptService', '  Server:Folder', '    Main:Script', 'StarterPlayer:StarterPlayer', '  StarterPlayerScripts:StarterPlayerScripts', '    Client:Folder', '      Hello:LocalScript', 'Workspace:Workspace', '  Floor:Part'];
check(tree.join('|') === want.join('|'), `the tree, by Rojo's rules (${tree.join(' ').replace(/\s+/g, ' ')})`);
const floor = dm.workspace.children.find(c => c.props.Name === 'Floor'), P = floor.props, C = P.Color;
check(P.Anchored === true && P.Size.x === 20 && P.Size.y === 1 && Math.round(C.r * 255) === 255 && Math.round(C.g * 255) === 128 && P.Material === 'Neon', `$properties: bool, an implicit Vector3, Color3uint8, an Enum by number (${P.Anchored} ${P.Size.x},${P.Size.y} ${Math.round(C.g * 255)} ${P.Material})`);
check(floor.attributes instanceof Map && floor.attributes.get('Kind') === 'floor', 'Attributes');
check(floor.tags && floor.tags.has('Ground'), 'Tags');
check(dm.services.Lighting.props.ClockTime === 6, `a service's $properties (${dm.services.Lighting.props.ClockTime})`);
const cfg = dm.services.ReplicatedStorage.children[0].children.find(c => c.props.Name === 'Config');
check(cfg.props.Archivable === false, `init.meta.json's properties (${cfg.props.Archivable})`);
const server = out.find(l => l.startsWith('server '));
check(server === 'server 42 42 hi b hello text\n Configuration 3 nested', `the server script ran and required through the tree: init.luau and its child, a .lua module, a .json, a .txt, a model.json, a nested project (${JSON.stringify(server)})`);
check(!out.includes('client'), 'a LocalScript in StarterPlayerScripts waits for a player');
check(!out.some(l => l.startsWith('ERR')), `no errors (${out.filter(l => l.startsWith('ERR')).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'PASS');
process.exit(fails ? 1 : 0);
