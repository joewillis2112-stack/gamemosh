// Properties in the class table that nothing in the engine reads: the name appears nowhere in web/ or luau/ beyond
// datamodel.js's own definition lines. A list to review, not a list of bugs: a property only scripts read (Name, a
// Value) is fine, and a name built at run time (`key + 'Color3'`) isn't seen. It found Workspace.Gravity, which Havok
// never followed (2026-12-07). api-gaps.mjs finds members that are missing; this finds ones that do nothing.
//   node tools/unread-props.mjs            (from claudestudio/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { allClasses, propertiesOf } = await import(path.join(root, 'web/datamodel.js'));
const files = [];
const walk = d => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(js|mjs|h|cpp)$/.test(f.name) && !/apidocs|^luau\.mjs$|\.min\./.test(f.name)) files.push(p); } };
walk(path.join(root, 'web')); walk(path.join(root, 'luau'));
const text = files.filter(f => !f.endsWith('datamodel.js')).map(f => fs.readFileSync(f, 'utf8')).join('\n');
// datamodel.js without its class definitions' prop lists and comments.
const own = fs.readFileSync(path.join(root, 'web/datamodel.js'), 'utf8').split('\n').filter(l => !/^\s*(defineClass|props:|\s+[A-Z]\w+: \[')/.test(l) && !/^\s*\/\//.test(l)).join('\n');
for (const c of allClasses()) {
  const unread = propertiesOf(c.name).filter(p => p.owner === c.name).map(p => p.name).filter(n => { const re = new RegExp(`\\b${n}\\b`); return !re.test(text) && !re.test(own); });
  if (unread.length) console.log(`${c.name}: ${[...new Set(unread)].join(' ')}`);
}
