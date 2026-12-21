// A place as a file: the DataModel's saved services and their instances, as JSON.
// What's saved is what Roblox Studio saves: every service but the runtime ones'
// contents (Players' players, characters in Workspace), each instance's class,
// its properties that differ from the class's defaults, and its children.
// Engine-written properties (read-only to scripts) and ones derived from others
// (a part's Position, Orientation and Rotation, from its CFrame; its BrickColor, from its Color) aren't saved. References
// (a Model's PrimaryPart, Workspace.CurrentCamera) are saved as ids inside the
// file and come back pointing at the loaded copies; ones pointing outside the
// saved tree come back nil. Terrain's cells ride on its node as `voxels`. Attributes ride as `attributes` ([name,
// type, value] each) and tags as `tags` (CollectionService: "serialized when places are saved").
import { DataModel, Instance, InstanceHandleV, V3, V2, C3, UDim, UDim2, NumberRange, NumberSequence, ColorSequence, BrickColor, Font, PhysicalProperties, Rect, RayV, AxesV, FacesV, EnumItem, ENUMS, isA, propertiesOf, attributeType, emptyStore, scriptValue, TweenInfo } from './datamodel.js';
import { fontFromEnum, enumFromFont } from './fonts.js';
import { CF } from './cframe.js';

export const PLACE_FORMAT = 'claudestudio-place';
export const PLACE_VERSION = 1;
// Services saved, in Studio's Explorer order.
const SAVED = ['Workspace', 'Players', 'Lighting', 'ReplicatedFirst', 'ReplicatedStorage', 'ServerScriptService', 'ServerStorage', 'StarterGui', 'StarterPack', 'StarterPlayer', 'Teams', 'SoundService'];
// A text object's Font is a view of its FontFace (saved, as Roblox saves it); a file that has only Font
// (saved before FontFace) still loads (fontsAfterLoad).
const DERIVED = new Set(['Position', 'Orientation', 'Rotation', 'BrickColor', 'Font']);
// A Model's WorldPivot is its bounding box's centre until a script sets it: saved only once set. BodyColors' BrickColor
// views are their Color3s; a script's Disabled is its Enabled turned over; a text object's FontSize is a view of its TextSize, a UICorner's CornerRadius of its corners; an AlignOrientation's axes and LookAtPosition of its CFrame.
const derived = (inst, k) => (k === 'Disabled' && 'RunContext' in inst.props) || (k === 'ColorMap' && 'Shiny' in inst.props) || (k === 'FontSize' && 'TextSize' in inst.props) || (k === 'CornerRadius' && inst.ClassName === 'UICorner') || (inst.ClassName === 'AlignOrientation' && (k === 'PrimaryAxis' || k === 'SecondaryAxis' || k === 'LookAtPosition')) || (/^Attachment(Pos|Right|Up|Forward)$/.test(k) && 'AttachmentPoint' in inst.props) || (k === 'WorldPivot' && inst.ClassName === 'Model' && !inst.pivotSet) || (inst.ClassName === 'BodyColors' && /^(Head|Torso|LeftArm|RightArm|LeftLeg|RightLeg)Color$/.test(k))
  || (DERIVED.has(k) && (k === 'BrickColor' ? 'Color' in inst.props : k === 'Font' ? 'FontFace' in inst.props : !!inst.props.CFrame));
function fontsAfterLoad(inst, props) {
  if ('RunContext' in inst.props) inst.props.Disabled = !inst.props.Enabled; // (a script's Disabled: Enabled turned over)
  if ('Shiny' in inst.props && 'ColorMap' in inst.props) inst.props.ColorMap = inst.props.Texture; // (a Decal's ColorMap: its Texture)
  if ('ContentText' in inst.props) inst.dm.syncContentText(inst); // (worked out from Text and RichText, not saved)
  if (inst.ClassName === 'Model' && props && 'WorldPivot' in props) inst.pivotSet = true;
  if (!('FontFace' in inst.props) || !props) return;
  if ('FontFace' in props) inst.props.Font = enumFromFont(inst.props.FontFace);
  else if ('Font' in props) inst.props.FontFace = fontFromEnum(inst.props.Font) || inst.props.FontFace;
}
const RUNTIME_CHILDREN = new Set(['Players']); // its children are joined players, not place content
// Classes Instance.new refuses but a file may carry: the engine made them (connecting Touched makes a
// TouchInterest) and Clone copies them, so loading makes them too (Roblox's loader makes any class).
const ENGINE_MADE = new Set(['TouchTransmitter']);
const make = (dm, cls) => dm.create(cls) || (ENGINE_MADE.has(cls) ? new Instance(dm, cls) : null);

let defaultsDm = null;
const defaults = new Map();
function defaultsOf(cls) {
  // A fresh instance of the class (services and other non-creatable classes too).
  if (!defaults.has(cls)) { defaultsDm = defaultsDm || new DataModel(); defaults.set(cls, new Instance(defaultsDm, cls)); }
  return defaults.get(cls).props;
}

function encode(type, v, ids) {
  if (v === null || v === undefined) return null;
  switch (type) {
    case 'number': return Number.isFinite(v) ? v : undefined;
    case 'string': case 'bool': return v;
    case 'Vector3': return [v.x, v.y, v.z];
    case 'Vector2': return [v.x, v.y].map(n => Number.isFinite(n) ? n : String(n)); // UISizeConstraint.MaxSize's inf: 'Infinity' (JSON has no infinity)
    case 'Color3': return [v.r, v.g, v.b];
    case 'CFrame': return [...v.m];
    case 'UDim': return [v.s, v.o];
    case 'UDim2': return [v.xs, v.xo, v.ys, v.yo];
    case 'NumberRange': return [v.min, v.max];
    case 'Rect': return [v.x0, v.y0, v.x1, v.y1];
    case 'Axes': case 'Faces': return v.mask;
    case 'Ray': return [v.origin.x, v.origin.y, v.origin.z, v.direction.x, v.direction.y, v.direction.z];
    case 'BrickColor': return v.number;
    case 'Font': return [v.family, v.weight, v.style];
    case 'PhysicalProperties': return [v.density, v.friction, v.elasticity, v.frictionWeight, v.elasticityWeight, v.acousticAbsorption];
    case 'NumberSequence': case 'ColorSequence': return v.toString(); // Roblox's serialised form
    case 'Instance': return ids.has(v) ? { ref: ids.get(v) } : null;
    case 'InstanceHandle': return { ref: v.target && ids.has(v.target) ? ids.get(v.target) : null }; // (an attribute: its target inside the file, or empty)
    default: return type.startsWith('Enum.') ? (v.name || v) : undefined; // TweenInfo and other runtime-only types aren't saved
  }
}
function decode(type, v) {
  if (v === null) return null;
  switch (type) {
    case 'Vector3': return new V3(v[0], v[1], v[2]);
    case 'Vector2': return new V2(Number(v[0]), Number(v[1]));
    case 'Color3': return new C3(v[0], v[1], v[2]);
    case 'CFrame': return new CF(v);
    case 'UDim': return new UDim(v[0], v[1]);
    case 'UDim2': return new UDim2(v[0], v[1], v[2], v[3]);
    case 'NumberRange': return new NumberRange(v[0], v[1]);
    case 'Rect': return new Rect(...v);
    case 'Axes': return new AxesV(v);
    case 'Faces': return new FacesV(v);
    case 'Ray': return new RayV(new V3(v[0], v[1], v[2]), new V3(v[3], v[4], v[5]));
    case 'BrickColor': return BrickColor.byNumber(v);
    case 'Font': return new Font(v[0], v[1], v[2]);
    case 'PhysicalProperties': return new PhysicalProperties(...v);
    case 'NumberSequence': return NumberSequence.parse(v);
    case 'ColorSequence': return ColorSequence.parse(v);
    default: return v;
  }
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// InstanceHandle attributes, pointing at the loaded copies (empty when their target wasn't in the file).
const setHandles = (dm, handles, byId) => { for (const [inst, k, v] of handles) dm.setAttribute(inst, k, new InstanceHandleV(v && v.ref !== null && byId.has(v.ref) ? byId.get(v.ref) : null)); };
// An instance's attributes and tags onto its node, and back.
function extras(inst, n, ids = new Map()) {
  if (inst.attributes && inst.attributes.size) n.attributes = [...inst.attributes].map(([k, v]) => { const ty = attributeType(v); return [k, ty, encode(ty, v, ids)]; });
  if (inst.tags && inst.tags.size) n.tags = [...inst.tags];
  if (inst.path2d && inst.path2d.length) n.path2d = inst.path2d.map(cp => cp.map(u => [u.xs, u.xo, u.ys, u.yo])); // (a Path2D's control points)
  // A StyleRule's properties and transitions, a StyleQuery's conditions (web/uistyles.js): [name, type, value], as attributes.
  for (const m of ['styleProps', 'conditions']) if (inst[m] && inst[m].size) n[m] = [...inst[m]].map(([k, v]) => { const ty = attributeType(v); return [k, ty, ty ? encode(ty, v, new Map()) : null]; }).filter(x => x[1]);
  if (inst.transitions && inst.transitions.size) n.transitions = [...inst.transitions].map(([k, v]) => [k, v instanceof TweenInfo ? [v.time, v.style, v.dir, v.delay] : String(v)]);
  // A curve's keys ([time, type, value, mode, left tangent, right tangent]) and a MarkerCurve's markers ([time, string]).
  if (inst.curveKeys && inst.curveKeys.length) n.curveKeys = inst.curveKeys.map(k => { const ty = attributeType(k.v); return ty ? [k.t, ty, ty.startsWith('Enum.') ? k.v.name : encode(ty, k.v, new Map()), k.mode, k.lt, k.rt] : null; }).filter(Boolean);
  if (inst.markers && inst.markers.length) n.markers = inst.markers.map(m => [m.t, m.value]);
  return n;
}
function loadExtras(dm, inst, n, handles = []) {
  for (const [k, ty, v] of n.attributes || []) {
    if (ty === 'InstanceHandle') { handles.push([inst, k, v]); continue; } // (set once every instance is made: setHandles)
    try {
      const val = ty.startsWith('Enum.') ? (ENUMS[ty.slice(5)] && v in ENUMS[ty.slice(5)] ? new EnumItem(ty.slice(5), v, ENUMS[ty.slice(5)][v]) : null) : decode(ty, v);
      if (val !== null) dm.setAttribute(inst, k, val);
    } catch { /* a value the type refuses is left out */ }
  }
  for (const t of n.tags || []) dm.addTag(inst, t);
  for (const m of ['styleProps', 'conditions']) for (const [k, ty, v] of n[m] || []) {
    try {
      const val = ty.startsWith('Enum.') ? (ENUMS[ty.slice(5)] && v in ENUMS[ty.slice(5)] ? new EnumItem(ty.slice(5), v, ENUMS[ty.slice(5)][v]) : null) : decode(ty, v);
      if (val !== null) (inst[m] || (inst[m] = new Map())).set(k, val);
    } catch { /* a value the type refuses is left out */ }
  }
  for (const [k, v] of n.transitions || []) (inst.transitions || (inst.transitions = new Map())).set(k, Array.isArray(v) ? new TweenInfo(v[0], v[1], v[2], 0, false, v[3]) : String(v));
  if (Array.isArray(n.path2d)) inst.path2d = n.path2d.map(cp => cp.map(u => new UDim2(...u)));
  if (Array.isArray(n.curveKeys)) inst.curveKeys = n.curveKeys.map(([t, ty, v, mode, lt, rt]) => {
    try {
      const val = ty.startsWith('Enum.') ? (ENUMS[ty.slice(5)] && v in ENUMS[ty.slice(5)] ? new EnumItem(ty.slice(5), v, ENUMS[ty.slice(5)][v]) : null) : decode(ty, v);
      return val == null ? null : { t: +t, v: val, mode: ['Constant', 'Linear', 'Cubic'].includes(mode) ? mode : 'Cubic', lt: typeof lt === 'number' ? lt : null, rt: typeof rt === 'number' ? rt : null };
    } catch { return null; } // (a value the type refuses is left out)
  }).filter(Boolean).sort((a, b) => a.t - b.t);
  if (Array.isArray(n.markers)) inst.markers = n.markers.map(([t, value]) => ({ t: +t, value: String(value) })).sort((a, b) => a.t - b.t);
}

/** The place file (a JSON-ready object) for a DataModel. */
export function savePlace(dm) {
  // Ids for every saved instance first, so references can point forward.
  const ids = new Map(), order = [];
  const keep = inst => !inst.isCharacter && inst.props.Archivable !== false;
  const collect = (inst, top) => { ids.set(inst, ids.size); order.push(inst); if (!(top && RUNTIME_CHILDREN.has(inst.ClassName))) for (const c of inst.children) if (keep(c)) collect(c, false); };
  for (const name of SAVED) if (dm.services[name]) collect(dm.services[name], true);
  const props = inst => {
    const out = {}, d = defaultsOf(inst.ClassName);
    for (const p of propertiesOf(inst.ClassName)) {
      if (p.readOnly || derived(inst, p.name)) continue;
      const v = encode(p.type, scriptValue(inst, p.name), ids); // (under a style: the value set, not the style's)
      if (v === undefined) continue;
      const dv = p.name === 'Name' ? inst.ClassName : encode(p.type, d[p.name], new Map());
      if (!same(v, dv)) out[p.name] = v;
    }
    return out;
  };
  const node = (inst, top) => {
    const n = extras(inst, { class: inst.ClassName, id: ids.get(inst), props: props(inst) }, ids);
    if (inst.voxels && inst.voxels.chunks.size) n.voxels = inst.voxels.save(); // Terrain's cells (terrain/voxels.js)
    const kids = top && RUNTIME_CHILDREN.has(inst.ClassName) ? [] : inst.children.filter(c => ids.has(c));
    if (kids.length) n.children = kids.map(c => node(c, false));
    return n;
  };
  const out = { format: PLACE_FORMAT, version: PLACE_VERSION, services: SAVED.filter(n => dm.services[n]).map(n => node(dm.services[n], true)) };
  const store = saveStore(dm.store);
  if (store) out.store = store;
  return out;
}
// The place's products, passes and badges (MarketplaceService, BadgeService: Roblox keeps them on its site; here the place
// does): { products, passes, badges }, each item { id, name, description, price (products and passes), icon, enabled
// (badges), created }; saved only when there is one.
const STORE_LISTS = { products: ['price'], passes: ['price'], badges: ['enabled'], subscriptions: ['price', 'stringId'], configs: ['stringId', 'value'] }; // (a subscription's id is a string: "EXP-…"; a config's, its key)
function cleanItem(x, extra) {
  if (!x || typeof x !== 'object') return null;
  const str = extra.includes('stringId');
  if (str ? typeof x.id !== 'string' || !x.id : !Number.isFinite(+x.id)) return null;
  const o = { id: str ? x.id : +x.id, name: String(x.name ?? ''), description: String(x.description ?? ''), icon: String(x.icon ?? '') };
  if (extra.includes('price')) o.price = Math.max(0, Math.round(+x.price || 0));
  if (extra.includes('enabled')) o.enabled = x.enabled !== false;
  if (extra.includes('value')) { try { o.value = JSON.parse(JSON.stringify(x.value ?? null)); } catch { o.value = null; } } // (a config's: JSON's types)
  if (Number.isFinite(+x.created)) o.created = +x.created;
  return o;
}
export function loadStore(raw) {
  const out = emptyStore();
  for (const [k, extra] of Object.entries(STORE_LISTS)) for (const x of (raw && Array.isArray(raw[k]) ? raw[k] : [])) { const c = cleanItem(x, extra); if (c && !out[k].some(y => y.id === c.id)) out[k].push(c); }
  return out;
}
function saveStore(store) { const s = loadStore(store); return Object.values(s).some(l => l.length) ? s : null; }

/** One instance and its descendants as a place-file node (references inside it kept, others dropped). */
export function saveInstance(root) {
  const ids = new Map(), walk = i => { ids.set(i, ids.size); for (const c of i.children) if (!c.isCharacter && c.props.Archivable !== false) walk(c); };
  walk(root);
  const node = inst => {
    const props = {}, d = defaultsOf(inst.ClassName);
    for (const p of propertiesOf(inst.ClassName)) {
      if (p.readOnly || derived(inst, p.name)) continue;
      const v = encode(p.type, scriptValue(inst, p.name), ids); // (under a style: the value set, not the style's)
      if (v === undefined) continue;
      const dv = p.name === 'Name' ? inst.ClassName : encode(p.type, d[p.name], new Map());
      if (!same(v, dv)) props[p.name] = v;
    }
    const n = extras(inst, { class: inst.ClassName, id: ids.get(inst), props }, ids);
    const kids = inst.children.filter(c => ids.has(c));
    if (kids.length) n.children = kids.map(node);
    return n;
  };
  return node(root);
}
/** A node from saveInstance made again in `dm` (unparented), with its descendants. */
export function loadInstance(dm, n) {
  const byId = new Map(), refs = [], handles = [];
  const build = (n, parent) => {
    const inst = make(dm, n.class);
    if (!inst) throw new Error(`can't create a ${n.class}`);
    byId.set(n.id, inst);
    const types = new Map(propertiesOf(inst.ClassName).map(p => [p.name, p.type]));
    for (const [k, v] of Object.entries(n.props || {})) {
      const ty = types.get(k); if (!ty) continue;
      if (ty === 'Instance') { refs.push([inst, k, v]); continue; }
      try { inst.props[k] = decode(ty, v); } catch { /* keeps the default */ }
    }
    if (inst.props.CFrame && isA(inst.ClassName, 'BasePart')) { const cf = inst.props.CFrame; inst.props.Position = new V3(cf.x, cf.y, cf.z); inst.props.Orientation = new V3(...cf.toOrientation()); inst.props.Rotation = new V3(...cf.toEulerXYZ()); }
    fontsAfterLoad(inst, n.props);
    loadExtras(dm, inst, n, handles);
    if (parent) dm.setParent(inst, parent);
    for (const c of n.children || []) build(c, inst);
    return inst;
  };
  const root = build(n, null);
  for (const [inst, k, v] of refs) inst.props[k] = v && byId.has(v.ref) ? byId.get(v.ref) : null;
  setHandles(dm, handles, byId);
  return root;
}

/** Load a place file into a fresh DataModel (its services already exist). Returns the warnings. */
export function loadPlace(dm, file) {
  if (!file || file.format !== PLACE_FORMAT) throw new Error('not a Claude Studio place file');
  if (file.version > PLACE_VERSION) throw new Error(`place file version ${file.version} is newer than this studio's (${PLACE_VERSION})`);
  const warnings = [], byId = new Map(), refs = [], claimed = new Set(), handles = [];
  dm.store = loadStore(file.store);
  const apply = (inst, props) => {
    const types = new Map(propertiesOf(inst.ClassName).map(p => [p.name, p.type]));
    for (const [k, v] of Object.entries(props || {})) {
      const ty = types.get(k);
      if (!ty) { warnings.push(`${inst.ClassName}.${k} isn't a property (skipped)`); continue; }
      if (ty === 'Instance') { refs.push([inst, k, v]); continue; }
      try { inst.props[k] = decode(ty, v); } catch (e) { warnings.push(`${inst.ClassName}.${k}: ${e.message} (skipped)`); } // a value the type refuses keeps the default
    }
    fontsAfterLoad(inst, props);
    // A part's or an attachment's derived properties follow its CFrame (an attachment's axes are its X and Y).
    if (inst.props.CFrame && (isA(inst.ClassName, 'BasePart') || isA(inst.ClassName, 'Attachment'))) {
      const cf = inst.props.CFrame, R = cf.m;
      if (types.has('Position')) inst.props.Position = new V3(cf.x, cf.y, cf.z);
      if (types.has('Orientation')) inst.props.Orientation = new V3(...cf.toOrientation());
      if (types.has('Rotation')) inst.props.Rotation = new V3(...cf.toEulerXYZ());
      if (isA(inst.ClassName, 'Attachment')) { inst.props.Axis = new V3(R[3], R[6], R[9]); inst.props.SecondaryAxis = new V3(R[4], R[7], R[10]); }
    }
  };
  const build = (n, parent) => {
    // A new DataModel already has some children (the Workspace's Camera, StarterPlayer's
    // script folders): load onto the matching one rather than add a second.
    const name = (n.props && n.props.Name) || n.class;
    let inst = parent.children.find(c => !claimed.has(c) && c.ClassName === n.class && c.props.Name === name) || make(dm, n.class);
    if (inst) claimed.add(inst);
    if (!inst) { warnings.push(`can't create a ${n.class} (skipped with its children)`); return; }
    byId.set(n.id, inst);
    apply(inst, n.props);
    loadExtras(dm, inst, n, handles);
    if (n.voxels && inst.voxels) inst.voxels.load(n.voxels);
    if (inst.parent !== parent) dm.setParent(inst, parent); // parented complete, top-down, so watchers see each one whole
    for (const c of n.children || []) build(c, inst);
  };
  for (const s of file.services || []) {
    const svc = dm.service(s.class);
    if (!svc) { warnings.push(`no service ${s.class} (skipped)`); continue; }
    byId.set(s.id, svc);
    apply(svc, s.props);
    for (const c of s.children || []) build(c, svc);
  }
  for (const [inst, k, v] of refs) inst.props[k] = v && byId.has(v.ref) ? byId.get(v.ref) : null;
  setHandles(dm, handles, byId);
  return warnings;
}
