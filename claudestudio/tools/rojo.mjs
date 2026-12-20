// Rojo projects (rojo.space's project format and sync rules) read into a DataModel, so a Luau library laid out for
// Rojo (most open-source Roblox code is) runs here as it would in Roblox:
// - a project's tree: $className, $path, $properties, $ignoreUnknownInstances, and children by name; a service by
//   its class name under the DataModel;
// - $path a folder: a Folder, or with init.lua(u) / init.server.lua(u) / init.client.lua(u) that script, the rest
//   its children; a nested default.project.json is followed;
// - files: *.server.lua(u) a Script, *.client.lua(u) a LocalScript, *.lua(u) a ModuleScript (also *.spec.lua: named
//   "x.spec"), *.json a ModuleScript returning it, *.txt a StringValue, *.model.json the instance it describes,
//   *.meta.json and init.meta.json a file's or folder's className and properties; others are left out.
// - property values: bool, number and string as they are; an array by the property's type (Vector2, Vector3,
//   Color3, UDim, UDim2, CFrame); {Enum: n}, {Vector3: [...]} and the like, Rojo's explicit form.
// - a node with no $className: a service under the DataModel by its name, or the child of that name already there
//   (StarterPlayer's StarterPlayerScripts), else a Folder.
//   node tools/rojo.mjs <project.json | folder>      the tree as built (names and classes)
import fs from 'node:fs';
import path from 'node:path';
import { V2, V3, C3, UDim, UDim2, CF, ENUMS, classInfo, propertiesOf } from '../web/datamodel.js';

const SCRIPT = /\.(server|client)?\.?(lua|luau)$/;

export function loadRojo(dm, file) {
  const stat = fs.statSync(file);
  const proj = stat.isDirectory() ? path.join(file, 'default.project.json') : file;
  if (stat.isDirectory() && !fs.existsSync(proj)) return fromPath(dm, file, path.basename(file));
  const P = JSON.parse(fs.readFileSync(proj, 'utf8'));
  return node(dm, P.tree, P.name || 'Project', path.dirname(proj), null, true);
}

// One node of a project's tree, made (or a service found) and parented.
function node(dm, N, name, base, parent, top = false) {
  let inst;
  if (N.$path) inst = fromPath(dm, path.resolve(base, N.$path), name);
  if (!inst) {
    // No $className: Rojo takes a service's (and StarterPlayerScripts' and the like, already there) from its name.
    const cls = N.$className || (parent === dm.game && isServiceClass(name) ? name : null);
    const existing = !N.$className && parent && parent.children.find(c => c.props.Name === name);
    if (cls === 'DataModel') inst = dm.game;
    else if (parent === dm.game && cls && isServiceClass(cls)) inst = dm.service(cls);
    else if (existing) inst = existing;
    else inst = make(dm, cls || 'Folder');
  }
  if (!inst) throw new Error(`rojo: can't make a ${N.$className || 'Folder'} (${name})`);
  if (N.$properties) props(dm, inst, N.$properties);
  for (const [k, v] of Object.entries(N)) if (!k.startsWith('$') && v && typeof v === 'object') node(dm, v, k, base, inst);
  if (inst !== dm.game && !isServiceClass(inst.ClassName)) { inst.props.Name = name; if (parent && inst.parent !== parent) dm.setParent(inst, parent); }
  return inst;
}
const isServiceClass = cls => !!(classInfo(cls) || {}).service;
function make(dm, cls) {
  const i = dm.create(cls);
  if (!i) throw new Error(`rojo: ${cls} can't be created`);
  return i;
}

// A file or folder by Rojo's sync rules (null for a file it skips).
function fromPath(dm, p, name) {
  if (!fs.existsSync(p)) throw new Error(`rojo: no such path ${p}`);
  if (fs.statSync(p).isDirectory()) {
    const sub = path.join(p, 'default.project.json');
    if (fs.existsSync(sub)) { const P = JSON.parse(fs.readFileSync(sub, 'utf8')); return node(dm, P.tree, name, p, null); }
    const files = fs.readdirSync(p).sort();
    const init = files.find(f => /^init(\.server|\.client)?\.luau?$/.test(f));
    const meta = path.join(p, 'init.meta.json'), M = fs.existsSync(meta) ? JSON.parse(fs.readFileSync(meta, 'utf8')) : null;
    const inst = init ? script(dm, path.join(p, init)) : make(dm, (M && M.className) || 'Folder'); // (init.meta.json's className: a folder made as that class)
    inst.props.Name = name;
    if (M && M.properties) props(dm, inst, M.properties);
    for (const f of files) {
      if (f === init || f === 'init.meta.json' || f === 'default.project.json' || f.startsWith('.')) continue;
      if (f.endsWith('.meta.json')) continue;
      const c = fromPath(dm, path.join(p, f), childName(f));
      if (c) dm.setParent(c, inst);
    }
    return inst;
  }
  const f = path.basename(p);
  let inst = null;
  if (f.endsWith('.model.json')) inst = modelJson(dm, JSON.parse(fs.readFileSync(p, 'utf8')));
  else if (/\.luau?$/.test(f)) inst = script(dm, p);
  else if (f.endsWith('.json')) { inst = make(dm, 'ModuleScript'); inst.props.Source = 'return game:GetService("HttpService"):JSONDecode(' + luaString(fs.readFileSync(p, 'utf8')) + ')'; }
  else if (f.endsWith('.txt')) { inst = make(dm, 'StringValue'); inst.props.Value = fs.readFileSync(p, 'utf8'); }
  if (!inst) return null;
  inst.props.Name = name;
  const meta = p.replace(/(\.server|\.client)?\.(luau?|json|txt)$/, '') + '.meta.json';
  if (meta !== p && fs.existsSync(meta)) { const M = JSON.parse(fs.readFileSync(meta, 'utf8')); if (M.properties) props(dm, inst, M.properties); }
  return inst;
}
function childName(f) { return f.replace(/\.model\.json$/, '').replace(/(\.server|\.client)?\.(luau?|json|txt)$/, ''); }
function script(dm, p) {
  const m = path.basename(p).match(/(?:\.(server|client))?\.luau?$/), kind = m && m[1];
  const inst = make(dm, kind === 'server' ? 'Script' : kind === 'client' ? 'LocalScript' : 'ModuleScript');
  inst.props.Source = fs.readFileSync(p, 'utf8');
  return inst;
}
function luaString(s) { let eq = ''; while (s.includes(']' + eq + ']')) eq += '='; return '[' + eq + '[' + (s.startsWith('\n') ? '\n' : '') + s + ']' + eq + ']'; }
function modelJson(dm, M) {
  const inst = make(dm, M.className || M.ClassName || 'Folder');
  if (M.name || M.Name) inst.props.Name = M.name || M.Name;
  if (M.properties || M.Properties) props(dm, inst, M.properties || M.Properties);
  for (const c of M.children || M.Children || []) dm.setParent(modelJson(dm, c), inst);
  return inst;
}

// $properties: implicit values by the property's current type, or Rojo's explicit {Type: value}.
function props(dm, inst, P) {
  for (const [k, raw] of Object.entries(P)) {
    if (k === 'Attributes' && raw && typeof raw === 'object') { for (const [a, v] of Object.entries(raw)) dm.setAttribute(inst, a, value(null, v)); continue; }
    if (k === 'Tags' && Array.isArray(raw)) { for (const t of raw) dm.addTag(inst, t); continue; }
    const cur = inst.props[k];
    dm.set(inst, k, value(cur, raw, inst.ClassName, k));
  }
}
function value(cur, v, cls, key) {
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    const [t, x] = Object.entries(v)[0] || [];
    switch (t) {
      case 'Vector2': return new V2(...x);
      case 'Vector3': return new V3(...x);
      case 'Color3': return new C3(...x);
      case 'Color3uint8': return new C3(...x.map(n => n / 255));
      case 'UDim': return new UDim(...x);
      case 'UDim2': return new UDim2(x[0][0], x[0][1], x[1][0], x[1][1]);
      case 'CFrame': return new CF([...x.position, ...x.orientation.flat()]);
      case 'Bool': case 'Float32': case 'Float64': case 'Int32': case 'Int64': case 'String': case 'Content': return x;
      case 'Enum': return enumOf(cur, x, cls, key);
      default: return x;
    }
  }
  if (Array.isArray(v)) {
    if (cur instanceof V3) return new V3(...v);
    if (cur instanceof V2) return new V2(...v);
    if (cur instanceof C3) return new C3(...v);
    if (cur instanceof UDim2) return new UDim2(...v.flat());
    if (cur instanceof UDim) return new UDim(...v);
    return v;
  }
  return v;
}
function propType(cls, key) { const p = cls && propertiesOf(cls).find(p => p.name === key); return p ? p.type : ''; }
function enumOf(cur, v, cls, key) {
  const en = propType(cls, key).replace(/^Enum\./, ''), items = en && ENUMS[en];
  if (!items) return v;
  return typeof v === 'number' ? Object.keys(items).find(k => items[k] === v) || v : v;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { DataModel } = await import('../web/datamodel.js');
  const dm = new DataModel();
  const root = loadRojo(dm, process.argv[2]);
  const show = (i, d = 0) => { console.log('  '.repeat(d) + i.props.Name + ' (' + i.ClassName + ')'); if (d < 6) for (const c of i.children) show(c, d + 1); };
  show(root);
}
