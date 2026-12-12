// Instance selectors: Instance:QueryDescendants (classes/Instance.yaml) and CollectionService:CreateCollection's queries
// (datatypes/Collection.yaml), the grammar StyleRule uses too.
// - Filters on one instance, all of which must hold: ClassName (IsA), .Tag, #Name, [Property = value], [$Attribute],
//   [$Attribute = value]; numbers also compare with >, <, >= and <=. A value is true or false, a number, a quoted
//   string, or a bare word of letters, digits, _ and - (a string).
// - Combinators: A > B (B a child of A), A >> B (a descendant). A selector is anchored at the root it's asked of: its
//   first filter is ">>" from the root unless it starts with ">" (children of the root), and the instances it walks
//   through are the root's descendants. Commas list selectors (a union).
// - :not(list), :has(relative list: from the instance, ">>" unless it starts with ">"), :in-radius(studs, list).
// OURS:
// - Two filters with only spaces between them are A >> B, as in CSS (the docs list only > and >>; UNSURE).
// - A value compared with an Enum property matches its item's Name (or Value, for a number); a BrickColor its Name or
//   Number; a string property the value as text.
// - :in-radius measures between positions: a BasePart's, a Model's pivot, an Attachment's world position (others have
//   none and never match); an instance isn't within the radius of itself. UNSURE: whether Roblox measures to the
//   parts' boxes instead.
// - An invalid selector is an error naming where it went wrong (UNSURE: Roblox's words).

import { BrickColor } from './brickcolor.js';

const cache = new Map();
const isEnumItem = v => typeof v === 'object' && typeof v.type === 'string' && typeof v.name === 'string' && 'value' in v; // (datamodel.js EnumItem)
const IDENT = /[A-Za-z0-9_-]/;

class Parser {
  constructor(src) { this.s = src; this.i = 0; }
  fail(why) { throw new Error(`Invalid selector "${this.s}": ${why} at character ${this.i + 1}`); }
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
  peek(k = 0) { return this.s[this.i + k]; }
  eat(str) { if (this.s.startsWith(str, this.i)) { this.i += str.length; return true; } return false; }
  word() {
    const q = this.peek();
    if (q === '"' || q === "'") return this.quoted();
    const a = this.i;
    while (this.i < this.s.length && IDENT.test(this.s[this.i])) this.i++;
    if (this.i === a) this.fail('a name was expected');
    return this.s.slice(a, this.i);
  }
  quoted() {
    const q = this.s[this.i++]; let out = '';
    while (this.i < this.s.length && this.s[this.i] !== q) { if (this.s[this.i] === '\\') this.i++; out += this.s[this.i++] ?? ''; }
    if (!this.eat(q)) this.fail('an unclosed string');
    return out;
  }
  value() {
    const q = this.peek();
    if (q === '"' || q === "'") return this.quoted();
    const num = /^[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?(?![A-Za-z0-9_-])/i.exec(this.s.slice(this.i));
    if (num) { this.i += num[0].length; return +num[0]; }
    const w = this.word();
    if (w === 'true') return true;
    if (w === 'false') return false;
    return w;
  }
  // selector-list: complex (, complex)*
  list(relative = false) {
    const out = [this.complex(relative)];
    for (this.ws(); this.eat(','); this.ws()) out.push(this.complex(relative));
    return out;
  }
  // complex: [> | >>] compound ((> | >> | spaces) compound)*
  complex() {
    this.ws();
    const steps = [];
    let comb = this.eat('>>') ? '>>' : this.eat('>') ? '>' : '>>';
    for (;;) {
      this.ws();
      steps.push({ comb, f: this.compound() });
      const at = this.i; this.ws();
      if (this.eat('>>')) comb = '>>';
      else if (this.eat('>')) comb = '>';
      else if (this.i > at && this.startsCompound()) comb = '>>';
      else { this.i = at; break; }
    }
    return steps;
  }
  startsCompound() { const c = this.peek(); return c !== undefined && (/[A-Za-z_.#[:]/.test(c)); }
  compound() {
    const f = { cls: null, tags: [], names: [], props: [], pseudo: [] };
    if (/[A-Za-z_]/.test(this.peek() || '')) f.cls = this.word();
    for (;;) {
      const c = this.peek();
      if (c === '.') { this.i++; f.tags.push(this.word()); }
      else if (c === '#') { this.i++; f.names.push(this.word()); }
      else if (c === '[') {
        this.i++; this.ws();
        const attr = this.eat('$'), key = this.word(); this.ws();
        let op = null, v;
        for (const o of ['>=', '<=', '=', '>', '<']) if (this.eat(o)) { op = o; break; }
        if (op) { this.ws(); v = this.value(); this.ws(); if (op !== '=' && typeof v !== 'number') this.fail(`${op} needs a number`); }
        else if (!attr) this.fail('a property filter needs a value');
        if (!this.eat(']')) this.fail('"]" was expected');
        f.props.push({ attr, key, op, v });
      } else if (c === ':') {
        this.i++;
        const name = this.word();
        if (!this.eat('(')) this.fail(`:${name} needs (...)`);
        let p;
        if (name === 'not') p = { kind: 'not', list: this.list() };
        else if (name === 'has') p = { kind: 'has', list: this.list() };
        else if (name === 'in-radius') {
          this.ws(); const r = this.value(); this.ws();
          if (typeof r !== 'number' || !this.eat(',')) this.fail(':in-radius needs (studs, selector)');
          p = { kind: 'radius', r, list: this.list() };
        } else this.fail(`unknown pseudo-class :${name}`);
        this.ws();
        if (!this.eat(')')) this.fail('")" was expected');
        f.pseudo.push(p);
      } else break;
    }
    if (!f.cls && !f.tags.length && !f.names.length && !f.props.length && !f.pseudo.length) this.fail('a selector was expected');
    return f;
  }
}

/** The parsed form of a selector string (cached): a list of complex selectors. Throws on an invalid one. */
export function compileSelector(src) {
  if (typeof src !== 'string') throw new Error('Invalid selector: a string was expected');
  let c = cache.get(src);
  if (c) return c;
  const p = new Parser(src);
  const list = p.list(); p.ws();
  if (p.i < src.length) p.fail(`unexpected "${src[p.i]}"`);
  c = { src, list, props: new Set(), dynamic: false };
  const visit = l => { for (const cx of l) for (const { f } of cx) { for (const q of f.props) if (!q.attr) c.props.add(q.key); for (const ps of f.pseudo) { if (ps.kind === 'radius') c.dynamic = true; visit(ps.list); } } };
  visit(list);
  if (cache.size > 500) cache.clear();
  cache.set(src, c);
  return c;
}

const within = (inst, root) => { for (let p = inst.parent; p; p = p.parent) if (p === root) return true; return false; };

function sameAs(have, v) {
  if (have === null || have === undefined) return false;
  if (typeof have === 'boolean') return typeof v === 'boolean' && have === v;
  if (typeof have === 'number') return typeof v === 'number' && have === v;
  if (typeof have === 'string') return typeof v !== 'boolean' && have === String(v);
  if (isEnumItem(have)) return typeof v === 'number' ? have.value === v : have.name === String(v);
  if (have instanceof BrickColor) return typeof v === 'number' ? have.number === v : have.name === String(v);
  return false;
}
function compare(have, op, v) {
  if (op === '=') return sameAs(have, v);
  const n = typeof have === 'number' ? have : have && isEnumItem(have) ? have.value : NaN;
  if (!Number.isFinite(n)) return false;
  return op === '>' ? n > v : op === '<' ? n < v : op === '>=' ? n >= v : n <= v;
}

// env: { isA(cls, other), positionOf(inst) -> {x, y, z} | null, prop(inst, key) -> value | undefined }
function matchFilter(inst, f, root, env, ctx) {
  if (f.cls && !env.isA(inst.ClassName, f.cls)) return false;
  for (const t of f.tags) if (!inst.tags || !inst.tags.has(t)) return false;
  for (const n of f.names) if (inst.props.Name !== n) return false;
  for (const q of f.props) {
    if (q.attr) {
      const A = inst.attributes;
      if (!A || !A.has(q.key)) return false;
      if (q.op && !compare(A.get(q.key), q.op, q.v)) return false;
    } else if (!compare(env.prop(inst, q.key), q.op, q.v)) return false;
  }
  for (const p of f.pseudo) {
    if (p.kind === 'not') { if (p.list.some(cx => matchComplex(inst, cx, root, env, ctx))) return false; }
    else if (p.kind === 'has') {
      let found = false;
      const walk = i => { for (const c of i.children) { if (found) return; if (p.list.some(cx => matchComplex(c, cx, inst, env, ctx))) { found = true; return; } walk(c); } };
      walk(inst);
      if (!found) return false;
    } else {
      const a = env.positionOf(inst);
      if (!a) return false;
      let near = ctx.radius.get(p);
      if (!near) { near = []; const walk = i => { for (const c of i.children) { if (p.list.some(cx => matchComplex(c, cx, root, env, ctx))) { const b = env.positionOf(c); if (b) near.push([c, b]); } walk(c); } }; walk(root); ctx.radius.set(p, near); }
      if (!near.some(([c, b]) => c !== inst && Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= p.r)) return false;
    }
  }
  return true;
}
// inst matches steps[0..k], anchored at root (inst a descendant of root).
function matchAt(inst, steps, k, root, env, ctx) {
  if (!matchFilter(inst, steps[k].f, root, env, ctx)) return false;
  const comb = steps[k].comb;
  if (k === 0) return comb === '>' ? inst.parent === root : within(inst, root);
  if (comb === '>') { const p = inst.parent; return !!p && p !== root && matchAt(p, steps, k - 1, root, env, ctx); }
  for (let a = inst.parent; a && a !== root; a = a.parent) if (matchAt(a, steps, k - 1, root, env, ctx)) return true;
  return false;
}
function matchComplex(inst, steps, root, env, ctx) { return matchAt(inst, steps, steps.length - 1, root, env, ctx); }

/** Does inst (a descendant of root) match the compiled selector, anchored at root? */
export function matchesSelector(inst, sel, root, env, ctx = { radius: new Map() }) {
  return !!inst && within(inst, root) && sel.list.some(cx => matchComplex(inst, cx, root, env, ctx));
}
/** root's descendants that match, in tree order (each once). */
export function queryDescendants(root, sel, env) {
  const out = [], ctx = { radius: new Map() };
  const walk = i => { for (const c of i.children) { if (sel.list.some(cx => matchComplex(c, cx, root, env, ctx))) out.push(c); walk(c); } };
  walk(root);
  return out;
}
