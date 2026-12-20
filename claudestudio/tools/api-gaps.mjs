// What a script can't reach yet: for each class, the members Roblox's API dump lists (scriptable, not deprecated or
// hidden, security None) that indexing an instance of it from Luau doesn't give (an error, or nil for a method or an
// event). Asks the Luau VM itself, so methods written in Luau (luau/lib_callbacks.h) count as there.
//   node tools/api-gaps.mjs <Full-API-Dump.json> [--deprecated] [Class ...]     (no classes: Instance, then every creatable class and service we have)
// --deprecated: only the members the dump tags Deprecated (old scripts and free models still use them: findFirstChild, Remove).
// Prints one line per class with gaps: "Class: Owner.Member(kind) ...", kind P property, F function, E event, C callback.
import fs from 'node:fs';
import createLuau from '../web/luau.mjs';
import { DataModel, allClasses } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const args = process.argv.slice(2), deprecated = args.includes('--deprecated');
const [dumpPath, ...wanted] = args.filter(a => a !== '--deprecated');
if (!dumpPath) { console.error('usage: node tools/api-gaps.mjs <Full-API-Dump.json> [Class ...]'); process.exit(2); }
const dump = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
const byName = Object.fromEntries(dump.Classes.map(c => [c.Name, c]));
const ours = allClasses();
// (Instance's own members are listed once, as "Instance", tried on a Folder; each class's line leaves them out.)
const classes = wanted.length ? wanted : ['Instance', ...ours.filter(c => (c.creatable || c.service) && byName[c.name]).map(c => c.name).sort()];
const skip = m => (m.Tags || []).some(t => (t === 'Deprecated') !== deprecated && t === 'Deprecated' || t === 'NotScriptable' || t === 'Hidden' || t === 'NotBrowsable') || (deprecated && !(m.Tags || []).includes('Deprecated'))
  || ((typeof m.Security === 'string' ? m.Security : m.Security && m.Security.Read) || 'None') !== 'None';
const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
const service = new Set(ours.filter(c => c.service).map(c => c.name));
for (const cls of classes) {
  const members = [];
  for (let c = byName[cls]; c && (cls === 'Instance' || c.Name !== 'Instance'); c = byName[c.Superclass]) for (const m of c.Members) if (!skip(m)) members.push([c.Name, m.Name, m.MemberType[0]]);
  if (!members.length) continue;
  // A Luau chunk that tries each member and prints the ones that fail.
  const list = members.map(([o, n, k]) => `{${JSON.stringify(o)},${JSON.stringify(n)},${JSON.stringify(k)}}`).join(',');
  const make = cls === 'Instance' ? 'Instance.new("Folder")' : service.has(cls) ? `game:GetService(${JSON.stringify(cls)})` : `Instance.new(${JSON.stringify(cls)})`;
  out.length = 0;
  vm.run('gaps', `local ok0, inst = pcall(function() return ${make} end)
    if not ok0 or not inst then print("GAPS ${cls} (cannot make)") return end
    local miss = {}
    for _, m in ipairs({${list}}) do
      local ok, v
      if m[3] == "C" then ok = pcall(function() inst[m[2]] = function() end inst[m[2]] = nil end) v = true -- (a callback can't be read, as in Roblox: set one)
      else ok, v = pcall(function() return inst[m[2]] end) end
      if not ok or ((m[3] == "F" or m[3] == "E") and v == nil) then table.insert(miss, m[1] .. "." .. m[2] .. "(" .. m[3] .. ")") end
    end
    print("GAPS ${cls} " .. table.concat(miss, " "))`);
  vm.step(0);
  const line = out.find(l => l.startsWith('GAPS '));
  if (line && line.trim() !== `GAPS ${cls}`) console.log(line.slice(5));
}
process.exit(0);
