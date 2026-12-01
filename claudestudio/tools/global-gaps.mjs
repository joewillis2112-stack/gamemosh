// What a script can't reach yet outside the classes: the globals (globals/LuaGlobals.yaml, RobloxGlobals.yaml), the
// library functions (libraries/*.yaml: math, string, table, task, debug, os, ...), and the datatypes (datatypes/*.yaml:
// their constructors and functions, as Datatype.fn) Roblox's creator docs list, asked of the Luau VM itself.
// tools/api-gaps.mjs does the same for classes; this one found Random and DateTime missing (2026-12-01).
//   node tools/global-gaps.mjs <creator-docs>/content/en-us/reference/engine
// Prints one line per kind with the names the VM doesn't have ("(deprecated)" marks the ones the docs deprecate).
import fs from 'node:fs';
import path from 'node:path';
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const root = process.argv[2];
if (!root) { console.error('usage: node tools/global-gaps.mjs <creator-docs>/content/en-us/reference/engine'); process.exit(2); }
// The docs' YAML is regular enough to read its names and deprecation without a YAML library: each entry starts with
// "  - name: X" and a deprecated one has a non-empty deprecation_message.
function entries(file) {
  const text = fs.readFileSync(file, 'utf8'), out = [];
  for (const m of text.matchAll(/^ {2}- name: (\S+)\n([\s\S]*?)(?=^ {2}- name: |^[a-z_]+:|(?![\s\S]))/gm)) {
    const dep = /^ {4}deprecation_message: (?!''|""|\s*$)/m.test(m[2]) || /^ {4}deprecation_message: [|>]/m.test(m[2]);
    out.push({ name: m[1], deprecated: dep });
  }
  return out;
}
const kinds = [];
for (const f of ['LuaGlobals.yaml', 'RobloxGlobals.yaml']) kinds.push({ kind: 'globals', items: entries(path.join(root, 'globals', f)) });
for (const f of fs.readdirSync(path.join(root, 'libraries')).filter(f => f.endsWith('.yaml'))) kinds.push({ kind: 'library ' + f.replace('.yaml', ''), items: entries(path.join(root, 'libraries', f)) });
const dt = [];
for (const f of fs.readdirSync(path.join(root, 'datatypes')).filter(f => f.endsWith('.yaml'))) {
  const name = f.replace('.yaml', ''), text = fs.readFileSync(path.join(root, 'datatypes', f), 'utf8');
  if (!/^(constructors|functions|constants):\n {2}- name:/m.test(text)) continue; // (no global table: EnumItem, RaycastResult)
  dt.push({ name: name, deprecated: false });
  // Its constructors and functions, as Name.fn ("constructors:" / "functions:" sections).
  for (const sec of ['constructors', 'functions']) {
    const m = new RegExp(`^${sec}:\\n([\\s\\S]*?)(?=^[a-z_]+:|(?![\\s\\S]))`, 'm').exec(text);
    if (m) for (const e of m[1].matchAll(/^ {2}- name: (\S+)/gm)) dt.push({ name: e[1].includes('.') ? e[1] : `${name}.${e[1]}`, deprecated: false });
  }
}
kinds.push({ kind: 'datatypes', items: dt });

const out = [];
const vm = await startLuau(createLuau, new DataModel(), s => out.push(s));
for (const { kind, items } of kinds) {
  const names = [...new Map(items.map(i => [i.name, i])).values()];
  out.length = 0;
  // A name is there when its path resolves to a non-nil value from a script's environment.
  vm.run('gaps', `local miss = {}
for _, n in { ${names.map(i => JSON.stringify(i.name)).join(', ')} } do
  local v = getfenv()
  for part in string.gmatch(n, "[^%.]+") do if type(v) ~= "table" and type(v) ~= "userdata" then v = nil break end local ok, x = pcall(function() return v[part] end) v = ok and x or nil if v == nil then break end end
  if v == nil then table.insert(miss, n) end
end
print(table.concat(miss, " "))`);
  const miss = (out[0] || '').split(' ').filter(Boolean);
  const dep = new Set(names.filter(i => i.deprecated).map(i => i.name));
  if (miss.length) console.log(`${kind}: ${miss.map(n => dep.has(n) ? n + ' (deprecated)' : n).join(' ')}`);
}
