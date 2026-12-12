// UI styling (classes/StyleSheet.yaml, StyleRule.yaml, StyleLink.yaml, StyleDerive.yaml, StyleQuery.yaml, StyleBase.yaml;
// Instance:GetStyled; the styling guide, mashup-research/ROBLOX_UI_STYLING_2026-12-12.md).
// - A StyleLink applies its StyleSheet to the tree whose root is the link's parent: the root and its descendants. Only
//   one sheet applies to a tree: an instance under a nearer linked root takes that one's (OURS: the nearest wins; two
//   links under one parent, the first). A sheet outside the DataModel applies nowhere.
// - A sheet's rules: its StyleRule children by Priority (higher wins), each with its nested rules; the sheets it derives
//   from (StyleDerive children, by their Priority) come before its own rules, so its own win. OURS: equal priorities, the
//   later child wins; a nested rule ranks just after its parent; derived sheets rank below the sheet's own rules.
// - Nested rules merge selectors: one starting with > or >> continues from the parent's matches; one starting with
//   :State or @Query narrows the parent's matches; "::Class" is a phantom under them. UNSURE: a nested selector starting
//   with a class, .Tag or #Name is taken as a descendant (>>), as CSS nesting does.
// - Tokens: a property value "$Name" is the attribute Name found first on the rule, its parent rules, the linked sheet,
//   then the sheets it derives from (highest priority first, depth first); a token's value may itself be a token.
//   OURS: a missing token leaves the property unstyled.
// - A style shows only on a property still at its default (Instance:IsPropertyModified false): "explicitly modifying a
//   property takes precedence over styling it". The shown value lives in props (what the renderer reads); the value a
//   script reads (the default or what it set) waits in inst.unstyled. A script's write releases the property
//   (datamodel.js set); ResetPropertyToDefault lets the style back. GetStyled reads what's shown.
// - Phantoms (A::UICorner, ::UIStroke #Outer): instances the rule makes under each match, outside the children (scripts
//   don't see them; the GUI draws them: runtime/gui.js comps). OURS: a real child of the same class is used first.
// - StyleQuery: IsActive when all its conditions hold (OURS: none set, active) against its parent's AbsoluteSize,
//   UserInputService.PreferredInput and GuiService. A rule "::StyleQuery #Name" makes one whose conditions are the
//   rule's properties. @Name matches an instance with an active StyleQuery child named Name, else a built-in query.
// - Transitions (SetPropertyTransition, "*" the default): a change in a styled value tweens to it (Time, EasingStyle,
//   EasingDirection, DelayTime; repeats and reverses ignored). OURS: the transition of the rule giving the new value
//   (or, when the style goes, the one that gave the old); numbers, colours, UDims and Vector2s tween, others snap.
// - StyledPropertiesChanged and GetStyledPropertyChangedSignal fire when a shown style value changes (OURS: once at a
//   transition's start, not each frame).
// - Styles are worked out once a frame when something they can see changed (play.js, before the layout), and when
//   GetStyled asks.
import { compileSelector, matchesSelector } from './selector.js';
import { ease, lerpValue } from './tween.js';

export const QUERY_CONDITIONS = { AspectRatioRange: 'NumberRange', MaxSize: 'Vector2', MinSize: 'Vector2', PreferredInput: 'Enum.PreferredInput', PreferredTextSize: 'Enum.PreferredTextSize', ReducedMotionEnabled: 'bool', ViewportDisplaySize: 'Enum.DisplaySize' };
const BUILT_IN = [
  ['ViewportDisplaySize', 'GuiService', 'ViewportDisplaySize', ['Small', 'Medium', 'Large']],
  ['PreferredInput', 'UserInputService', 'PreferredInput', ['KeyboardAndMouse', 'Touch', 'Gamepad']],
  ['PreferredTextSize', 'GuiService', 'PreferredTextSize', ['Medium', 'Large', 'Larger', 'Largest']],
  ['ReducedMotionEnabled', 'GuiService', 'ReducedMotionEnabled', ['True', 'False']],
];
const STYLE_CLASSES = new Set(['StyleSheet', 'StyleRule', 'StyleLink', 'StyleDerive', 'StyleQuery']);
const WATCHED = new Set(['Parent', 'Name', 'Tags', 'Attributes', 'GuiState', 'PreferredInput', 'ViewportDisplaySize', 'PreferredTextSize', 'ReducedMotionEnabled']);
const blends = (a, b) => (typeof a === 'number' && typeof b === 'number') || (!!a && !!b && typeof a === 'object' && a.constructor === b.constructor && lerpValue(a, b, 0.5) !== a);
const enumName = v => v && typeof v === 'object' && typeof v.name === 'string' && typeof v.type === 'string' ? v.name : v;
const byPriority = list => list.map((r, i) => [r, i]).sort((a, b) => (a[0].props.Priority || 0) - (b[0].props.Priority || 0) || a[1] - b[1]).map(x => x[0]);

// A nested rule's selector under its parent's (compiled lists of complex selectors).
function mergeLists(parent, child) {
  if (!parent) return child;
  const out = [];
  for (const P of parent) for (const C of child) {
    let steps;
    if (!C.length) { steps = P.slice(); steps.phantom = (P.phantom || []).concat(C.phantom || []); out.push(steps); continue; }
    if (!P.length) { steps = C.slice(); steps.phantom = C.phantom; out.push(steps); continue; } // (under a phantom-only parent: OURS, as if top level)
    if (C.lead === null && (C.leadChar === ':' || C.leadChar === '@')) {
      const a = P[P.length - 1].f, b = C[0].f;
      const f = { cls: a.cls || b.cls, tags: [...a.tags, ...b.tags], names: [...a.names, ...b.names], props: [...a.props, ...b.props], pseudo: [...a.pseudo, ...b.pseudo] };
      steps = [...P.slice(0, -1), { comb: P[P.length - 1].comb, f }, ...C.slice(1)];
    } else steps = [...P, { comb: C.lead || '>>', f: C[0].f }, ...C.slice(1)];
    steps.phantom = C.phantom;
    out.push(steps);
  }
  return out;
}

export class StyleEngine {
  // h: { isA, defaultOf, typeOf, sameValue, readOnly, Instance, enumItem, attributeType, coupled(inst, key, v) -> [[k, v]] }
  constructor(dm, h) {
    this.dm = dm; this.h = h;
    this.dirty = true; this.applying = false;
    this.links = new Set(); // every StyleLink seen entering the DataModel (checked again each pass)
    this.styled = new Set(); // instances holding styles (inst.styleHold)
    this.trans = new Map(); // inst -> Map(key -> transition)
    this.sizeQueries = false; // (a StyleQuery with size conditions: looked at each frame, as AbsoluteSize changes after layout)
    this.propTypes = null;
    dm.watch((inst, key) => this.onChange(inst, key));
  }
  onChange(inst, key) {
    if (this.applying) return;
    if (key === 'Parent') { const walk = i => { if (i.ClassName === 'StyleLink') this.links.add(i); for (const c of i.children) walk(c); }; walk(inst); }
    // (styleWants: what a rule wants of it, shown or not: a property set back to its default can show the style again)
    if (STYLE_CLASSES.has(inst.ClassName) || WATCHED.has(key) || (inst.unstyled && key in inst.unstyled) || (inst.styleWants && inst.styleWants.has(key))) this.dirty = true;
  }
  touch() { this.dirty = true; }
  // The properties a rule can style: those of GUI objects and UI components (not read-only), and StyleQuery's conditions.
  types() {
    if (this.propTypes) return this.propTypes;
    const t = new Map(Object.entries(QUERY_CONDITIONS));
    for (const c of this.h.classes()) {
      if (!(this.h.isA(c.name, 'GuiBase2d') || this.h.isA(c.name, 'UIComponent'))) continue;
      for (const [k, d] of Object.entries(c.props)) if (!this.h.readOnly(c.name, k) && !t.has(k)) t.set(k, Array.isArray(d) ? d[0] : d);
    }
    return (this.propTypes = t);
  }
  // Does v fit property type ty? (Tokens, "$Name", always do: they're looked up when applied.)
  fits(ty, v) {
    if (typeof v === 'string' && v.startsWith('$')) return true;
    if (ty === 'number' || ty === 'int' || ty === 'float' || ty === 'double' || ty === 'int64') return typeof v === 'number';
    if (ty === 'bool') return typeof v === 'boolean';
    if (ty === 'string' || ty === 'Content') return typeof v === 'string';
    const at = this.h.attributeType(v);
    if (ty.startsWith('Enum.')) return at === ty;
    if (ty === 'Instance') return v === null || v instanceof this.h.Instance;
    return at === null ? true : at === ty;
  }
  // StyleRule:SetProperty and StyleQuery:SetCondition: invalid names silently fail; a value of the wrong type is an error
  // in the output (the call itself doesn't throw).
  setValue(map, name, value, what, conditions = false) {
    if (typeof name !== 'string') throw new Error(`${what}: a name was expected`);
    const ty = conditions ? QUERY_CONDITIONS[name] : this.types().get(name);
    if (!ty) return false;
    if (value === null || value === undefined) { map.delete(name); this.dirty = true; return true; }
    if (!this.fits(ty, value)) { this.dm.emit(`${what}: ${name} expects ${ty}`, 2); return false; }
    map.set(name, value); this.dirty = true;
    return true;
  }

  // ---- working styles out
  env() {
    const base = this.dm.selectorEnv(), dm = this.dm;
    return this._env || (this._env = {
      ...base,
      prop: (i, key) => { if (i.unstyled && key in i.unstyled) return i.unstyled[key]; return base.prop(i, key); },
      state: i => enumName(i.props.GuiState) || 'Idle',
      query: (i, name) => {
        for (const q of [...i.children, ...(i.phantoms || [])]) if (q.ClassName === 'StyleQuery' && q.props.Name === name) return !!q.props.IsActive;
        for (const [pre, svc, key, vals] of BUILT_IN) {
          if (!name.startsWith(pre)) continue;
          const want = name.slice(pre.length), S = dm.services[svc];
          if (!vals.includes(want) || !S) continue;
          const have = S.props[key];
          return typeof have === 'boolean' ? String(have) === want.toLowerCase() : enumName(have) === want;
        }
        return false;
      },
    });
  }
  // A sheet's rules in rank order (lowest first), with each one's merged selector and token scope.
  flatten(sheet, seen = new Set()) {
    if (!sheet || seen.has(sheet) || sheet.ClassName !== 'StyleSheet') return [];
    seen.add(sheet);
    const out = [];
    const derives = byPriority(sheet.children.filter(c => c.ClassName === 'StyleDerive' && c.props.StyleSheet && this.dm.inGame(c.props.StyleSheet)));
    for (const d of derives) out.push(...this.flatten(d.props.StyleSheet, seen));
    const add = (rule, parentList, chain) => {
      let list;
      try { list = compileSelector(String(rule.props.Selector || ''), { style: true }).list; this.selectorError(rule, ''); } catch (e) { this.selectorError(rule, String(e.message).replace(/^Invalid selector "[^"]*": /, '')); return; }
      if (!String(rule.props.Selector || '').trim()) return;
      const merged = mergeLists(parentList, list), scope = [rule, ...chain];
      out.push({ rule, sel: { list: merged, style: true }, scope });
      for (const c of byPriority(rule.children.filter(c => c.ClassName === 'StyleRule'))) add(c, merged, scope);
    };
    for (const r of byPriority(sheet.children.filter(c => c.ClassName === 'StyleRule'))) add(r, null, []);
    return out;
  }
  selectorError(rule, msg) { if (rule.props.SelectorError !== msg) { rule.props.SelectorError = msg; this.dm.fire(rule, 'Changed', ['SelectorError']); } }
  // "$Name" through the rule chain, the linked sheet, then the sheets it derives from.
  token(v, scope, sheet, depth = 0) {
    if (typeof v !== 'string' || !v.startsWith('$')) return v;
    if (depth > 16) return undefined;
    const name = v.slice(1), seen = new Set();
    const inSheet = s => {
      if (!s || seen.has(s)) return undefined; seen.add(s);
      if (s.attributes && s.attributes.has(name)) return s.attributes.get(name);
      const ds = byPriority(s.children.filter(c => c.ClassName === 'StyleDerive' && c.props.StyleSheet)).reverse();
      for (const d of ds) { const r = inSheet(d.props.StyleSheet); if (r !== undefined) return r; }
      return undefined;
    };
    let r;
    for (const s of scope) if (s.attributes && s.attributes.has(name)) { r = s.attributes.get(name); break; }
    if (r === undefined) r = inSheet(sheet);
    return r === undefined ? undefined : this.token(r, scope, sheet, depth + 1);
  }
  // The trees: [root, sheet, instances (root first, then descendants not under a nearer linked root)].
  trees() {
    const roots = new Map();
    for (const l of [...this.links]) {
      if (l.destroyed) { this.links.delete(l); continue; }
      const root = l.parent, sheet = l.props.StyleSheet;
      if (!root || !this.dm.inGame(l) || !sheet || sheet.ClassName !== 'StyleSheet' || !this.dm.inGame(sheet)) continue;
      const prev = roots.get(root);
      if (!prev || root.children.indexOf(l) < root.children.indexOf(prev)) roots.set(root, l);
    }
    const out = [];
    for (const [root, link] of roots) {
      const insts = [root];
      const walk = i => { for (const c of i.children) { if (roots.has(c)) continue; insts.push(c); walk(c); } };
      walk(root);
      out.push({ root, sheet: link.props.StyleSheet, insts });
    }
    return out;
  }
  restyle(force = false) {
    if (!this.dirty && !force && !this.sizeQueries) return;
    this.dirty = false;
    const was = this.applying; this.applying = true; // (its own changes don't make it dirty again)
    try { this.pass(); } finally { this.applying = was; }
  }
  pass() {
    const env = this.env(), want = new Map(), phWant = new Map();
    let sizeQ = false;
    const trees = this.trees();
    // Each instance's styles: key -> { v, rule }, later (higher) rules over earlier.
    const put = (target, entry, sheet) => {
      if (target.ClassName === 'StyleQuery') { // (a phantom query: the rule's properties are its conditions)
        const c = target.ruleConditions || (target.ruleConditions = new Map());
        for (const [k, raw] of entry.rule.styleProps || []) { const v = this.token(raw, entry.scope, sheet); if (QUERY_CONDITIONS[k] && v !== undefined && this.fits(QUERY_CONDITIONS[k], v)) c.set(k, v); }
        return;
      }
      let m = want.get(target); if (!m) want.set(target, m = new Map());
      for (const [k, raw] of entry.rule.styleProps || []) {
        if (!this.h.typeOf(target.ClassName, k)) continue;
        const v = this.token(raw, entry.scope, sheet);
        if (v === undefined || !this.fits(this.h.typeOf(target.ClassName, k), v) || (typeof v === 'string' && v.startsWith('$'))) continue;
        m.set(k, { v, rule: entry.rule });
      }
    };
    // A phantom chain under target: the instance for each link of it (made or found), the last one styled by the entry.
    const phantom = (target, chain, entry, sheet) => {
      let owner = target;
      for (const { cls, name } of chain) {
        if (!this.h.classOk(cls)) return;
        const id = cls + '#' + (name || '');
        let ph = (owner.phantoms || []).find(p => p.phantomId === id);
        if (!ph) {
          ph = new this.h.Instance(this.dm, cls);
          ph.phantomId = id; ph.phantom = true; ph.props.Name = name || cls; ph.parent = owner;
          (owner.phantoms || (owner.phantoms = [])).push(ph);
          this.dm.notify(ph, 'Parent');
        }
        let keep = phWant.get(owner); if (!keep) phWant.set(owner, keep = new Set());
        keep.add(ph);
        owner = ph;
      }
      if (owner !== target) put(owner, entry, sheet);
    };
    for (const { root, sheet, insts } of trees) {
      const entries = this.flatten(sheet);
      // StyleQueries first (they decide @ matches): the phantom ones, then every query's IsActive.
      const ctx0 = { radius: new Map(), matched: [] };
      for (const e of entries) if (e.sel.list.some(cx => cx.phantom && cx.phantom.length && cx.phantom[cx.phantom.length - 1].cls === 'StyleQuery')) {
        for (const inst of insts) if (matchesSelector(inst, e.sel, root, env, ctx0)) for (const i of ctx0.matched) { const ch = e.sel.list[i].phantom; if (ch && ch.length) phantom(inst, ch, e, sheet); }
        for (const cx of e.sel.list) if (!cx.length && cx.phantom && cx.phantom.length) phantom(root, cx.phantom, e, sheet); // (a top-level "::StyleQuery #X": under the root)
      }
      for (const inst of insts) for (const q of [...inst.children, ...(inst.phantoms || [])]) if (q.ClassName === 'StyleQuery') { sizeQ = this.evalQuery(q, q.phantom ? q.ruleConditions || new Map() : null) || sizeQ; if (q.phantom) q.ruleConditions = null; }
      const ctx = { radius: new Map(), matched: [] };
      for (const e of entries) {
        if (e.sel.list.every(cx => cx.phantom && cx.phantom.length && cx.phantom[cx.phantom.length - 1].cls === 'StyleQuery')) continue;
        for (const inst of insts) {
          if (!matchesSelector(inst, e.sel, root, env, ctx)) continue;
          const plain = ctx.matched.some(i => !(e.sel.list[i].phantom && e.sel.list[i].phantom.length));
          if (plain) put(inst, e, sheet);
          for (const i of ctx.matched.slice()) { const ch = e.sel.list[i].phantom; if (ch && ch.length && ch[ch.length - 1].cls !== 'StyleQuery') phantom(inst, ch, e, sheet); }
        }
        for (const cx of e.sel.list) if (!cx.length && cx.phantom && cx.phantom.length && cx.phantom[cx.phantom.length - 1].cls !== 'StyleQuery') phantom(root, cx.phantom, e, sheet);
      }
    }
    this.sizeQueries = sizeQ;
    // Phantoms no rule made this time go.
    for (const owner of [...this.phantomOwners || []]) {
      const keep = phWant.get(owner) || new Set();
      const gone = (owner.phantoms || []).filter(p => !keep.has(p));
      if (!gone.length) continue;
      owner.phantoms = owner.phantoms.filter(p => keep.has(p));
      for (const p of gone) { this.dropTree(p); p.parent = null; this.dm.notify(owner, 'Phantoms'); }
    }
    this.phantomOwners = new Set(phWant.keys());
    // Apply: what's wanted now, and release what was held and isn't.
    for (const inst of [...this.styled]) if (!want.has(inst)) this.apply(inst, new Map());
    for (const [inst, m] of want) this.apply(inst, m);
  }
  dropTree(p) { for (const c of p.phantoms || []) this.dropTree(c); this.styled.delete(p); this.trans.delete(p); }
  // A StyleQuery's IsActive from its conditions (a phantom's: its rule's properties). Returns whether it looks at sizes.
  evalQuery(q, fromRule) {
    const conds = fromRule || q.conditions || new Map();
    const owner = q.parent, size = owner && owner.props.AbsoluteSize, dm = this.dm;
    const svc = (s, k) => dm.services[s] && dm.services[s].props[k];
    let ok = true, sized = false;
    for (const [k, v] of conds) {
      if (k === 'AspectRatioRange' || k === 'MaxSize' || k === 'MinSize') {
        sized = true;
        if (!size) { ok = false; continue; }
        if (k === 'AspectRatioRange') { const r = size.y > 0 ? size.x / size.y : Infinity; ok = ok && r >= v.min && r < v.max; }
        else if (k === 'MaxSize') ok = ok && size.x < v.x && size.y < v.y;
        else ok = ok && size.x >= v.x && size.y >= v.y;
      } else if (k === 'PreferredInput') ok = ok && enumName(svc('UserInputService', 'PreferredInput')) === enumName(v);
      else if (k === 'PreferredTextSize') ok = ok && enumName(svc('GuiService', 'PreferredTextSize')) === enumName(v);
      else if (k === 'ViewportDisplaySize') ok = ok && enumName(svc('GuiService', 'ViewportDisplaySize')) === enumName(v);
      else if (k === 'ReducedMotionEnabled') ok = ok && !!svc('GuiService', 'ReducedMotionEnabled') === v;
    }
    if (q.props.IsActive !== ok) { q.props.IsActive = ok; this.dm.notify(q, 'IsActive'); this.dm.fire(q, 'Changed', ['IsActive']); }
    return sized;
  }
  // Show what m wants on inst where the property is still at its default; give back what's no longer wanted.
  apply(inst, m) {
    if (inst.destroyed) { this.styled.delete(inst); return; }
    const full = new Map();
    for (const [k, w] of m) {
      const v = this.h.typeOf(inst.ClassName, k).startsWith('Enum.') ? enumName(w.v) : w.v;
      for (const [k2, v2] of this.h.coupled(inst, k, v)) full.set(k2, { v: v2, rule: w.rule });
    }
    const hold = inst.styleHold || (inst.styleHold = new Map()), U = inst.unstyled || (inst.unstyled = {});
    for (const k of new Set([...hold.keys(), ...full.keys()])) {
      const w = full.get(k), base = k in U ? U[k] : inst.props[k];
      if (w && this.h.sameValue(base, this.h.defaultOf(inst.ClassName, k))) {
        if (!(k in U)) U[k] = inst.props[k];
        const prev = hold.get(k);
        hold.set(k, w);
        if (!prev || !this.h.sameValue(prev.v, w.v)) this.show(inst, k, w.v, w.rule, inst.styledBefore);
      } else if (hold.has(k) || k in U) {
        const prev = hold.get(k); hold.delete(k);
        if (k in U) { const back = U[k]; delete U[k]; this.show(inst, k, back, prev && prev.rule, true); }
      }
    }
    inst.styledBefore = true; // (from now on its style changes can transition; not the first styles it gets)
    inst.styleWants = full.size ? new Set(full.keys()) : null;
    if (hold.size || full.size) this.styled.add(inst); else { this.styled.delete(inst); inst.styleHold = null; }
    if (!Object.keys(U).length) inst.unstyled = null;
  }
  transitionOf(rule, k) { const T = rule && rule.transitions; return T && (T.get(k) || T.get('*')); }
  show(inst, k, v, rule, animate) {
    const T = animate && this.transitionOf(rule, k), from = inst.props[k];
    let tr = this.trans.get(inst);
    if (tr) tr.delete(k);
    if (T && typeof T === 'object' && (T.time > 0 || T.delay > 0) && blends(from, v) && !this.h.sameValue(from, v)) {
      if (!tr) this.trans.set(inst, tr = new Map());
      tr.set(k, { from, to: v, t: 0, T });
    } else this.write(inst, k, v);
    this.dm.fire(inst, 'StyledPropertiesChanged', []);
    this.dm.fire(inst, 'StyledChanged:' + k, []);
  }
  write(inst, k, v) {
    if (this.h.sameValue(inst.props[k], v)) return;
    inst.props[k] = v;
    const was = this.applying; this.applying = true;
    try { this.dm.notify(inst, k); } finally { this.applying = was; }
  }
  // A script set k: it no longer shows a style (until it's back at its default and the styles are worked out again).
  release(inst, k) {
    const U = inst.unstyled;
    if (!U || !(k in U)) return;
    const tr = this.trans.get(inst); if (tr) tr.delete(k);
    const back = U[k]; delete U[k];
    if (inst.styleHold) inst.styleHold.delete(k);
    this.write(inst, k, back);
    this.dm.fire(inst, 'StyledPropertiesChanged', []);
    this.dm.fire(inst, 'StyledChanged:' + k, []);
    this.dirty = true;
  }
  // Transitions, each frame.
  step(dt) {
    for (const [inst, tr] of this.trans) {
      if (inst.destroyed) { this.trans.delete(inst); continue; }
      for (const [k, x] of tr) {
        x.t += dt;
        const T = x.T, t = x.t - (T.delay || 0);
        if (t < 0) continue;
        const a = T.time > 0 ? Math.min(1, t / T.time) : 1;
        this.write(inst, k, a >= 1 ? x.to : lerpValue(x.from, x.to, ease(a, T.style, T.dir)));
        if (a >= 1) tr.delete(k);
      }
      if (!tr.size) this.trans.delete(inst);
    }
  }
}
