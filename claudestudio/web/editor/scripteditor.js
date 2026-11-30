// The script editor: a Script's, LocalScript's or ModuleScript's Source in a code editor, as Studio
// opens one in a tab. CodeMirror 6 (MIT) with Luau highlighting (luaumode.js), line numbers,
// bracket matching, search and its own undo; syntax errors as you type, from the same Luau
// compiler that runs the game (vm.check), marked on their line and shown under the editor.
// Several scripts open in tabs (each keeps its own text, undo and cursor; • marks unsaved changes;
// × writes and closes one). Close writes every open script (one undo step each that changed) and
// hides the editor, keeping its tabs; Ctrl+S writes the open one. Play reads the Source, so the
// editor writes it before a Play.
// Autocomplete (completions.js) offers what the engine really has: the VM's libraries, the class
// table's members, services, classes and enums, and the open place's own instances, each with its
// one-line summary beside the list (Roblox's creator-docs, apidocs.json). Hovering a word (on a
// phone, pressing and holding it) says what it is: its typed signature (Roblox's types), summary,
// owning class, read-only, Claude Studio's own, an instance's path.
// Script analysis (as Studio's): Luau's own type checker (web/luaucheck.mjs, loaded in the background
// the first time a script opens) in nonstrict mode against definitions generated from the engine and
// the open place (luautypes.js); its problems show as warnings on their lines.
import { EditorView, basicSetup } from 'codemirror';
import { EditorState, StateField, StateEffect } from '@codemirror/state';
import { keymap, hoverTooltip, showTooltip } from '@codemirror/view';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { linter, lintGutter, forceLinting } from '@codemirror/lint';
import { autocompletion } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { luau } from './luaumode.js';
import { complete, describe } from './completions.js';
import { definitions, readable } from './luautypes.js';

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const SCRIPT_CLASSES = ['Script', 'LocalScript', 'ModuleScript'];
const NEW_SOURCE = 'print("Hello world!")\n'; // what Studio puts in a new script
const HOLD_MS = 500, HOLD_SLOP = 10; // press and hold: how long, and how far the finger may drift (px)

// A phone has no hover: pressing and holding a word shows the same tooltip, until the next touch or edit.
let lastPointer = 'mouse';
const setHeld = StateEffect.define();
const heldTip = StateField.define({
  create: () => null,
  update(tip, tr) { for (const e of tr.effects) if (e.is(setHeld)) return e.value; return tr.docChanged ? null : tip; },
  provide: f => showTooltip.from(f),
});
function holdToDescribe(tipAt) {
  let timer = 0, start = null;
  const cancel = () => { clearTimeout(timer); timer = 0; };
  return [heldTip, EditorView.domEventHandlers({
    // Which pointer moved last: a touch also sends mouse events, and the hover tooltip is for a real mouse only.
    pointermove(e) { lastPointer = e.pointerType; return false; },
    pointerdown(e) { lastPointer = e.pointerType; return false; },
    touchstart(e, view) {
      cancel(); if (view.state.field(heldTip)) view.dispatch({ effects: setHeld.of(null) });
      if (e.touches.length !== 1) return false;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      timer = setTimeout(() => {
        timer = 0; const pos = view.posAtCoords(start), tip = pos == null ? null : tipAt(view, pos); if (!tip) return;
        // Touches go through it to the code beneath: the next tap or hold works wherever the tooltip lies.
        const create = tip.create; tip.create = v => { const t = create(v); return { ...t, mount: () => { t.dom.style.pointerEvents = 'none'; } }; };
        view.dispatch({ effects: setHeld.of(tip) });
      }, HOLD_MS);
      return false;
    },
    touchmove(e) { if (timer && Math.hypot(e.touches[0].clientX - start.x, e.touches[0].clientY - start.y) > HOLD_SLOP) cancel(); return false; },
    touchend() { cancel(); return false; },
    touchcancel() { cancel(); return false; },
  })];
}

// Claude Studio's own syntax colours (not Roblox Studio's): coral keywords, sage strings, gold numbers, teal built-ins.
const style = HighlightStyle.define([
  { tag: tags.keyword, color: '#f08a64' }, { tag: tags.string, color: '#a9c98b' }, { tag: tags.number, color: '#e8b65a' },
  { tag: tags.comment, color: '#8a7d70', fontStyle: 'italic' }, { tag: [tags.standard(tags.variableName), tags.special(tags.variableName)], color: '#6fc2b6' },
  { tag: tags.operator, color: '#d8ccbc' },
]);
const theme = EditorView.theme({
  '&': { height: '100%', background: '#1c1815', color: '#f1e9dd', fontSize: '14px' },
  '.cm-content': { fontFamily: 'ui-monospace, Menlo, Consolas, monospace', caretColor: '#f08a64' },
  '.cm-gutters': { background: '#161210', color: '#75685c', border: 'none' },
  '.cm-activeLine': { background: '#ffffff0a' }, '.cm-activeLineGutter': { background: '#ffffff10' },
  '&.cm-focused .cm-cursor': { borderLeftColor: '#f08a64' }, '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { background: '#e36b4547 !important' },
}, { dark: true });

export class ScriptEditor {
  constructor({ dm, commands, vm, panel, libs = {}, onState = () => {} }) {
    Object.assign(this, { dm, commands, vm, panel, libs, onState });
    this.tabs = []; this.cur = -1; this.view = null; this.error = null; this.warnings = [];
    // Script analysis: the checker (loaded on first open) and whether the place changed since its definitions.
    this.checker = null; this.defsStale = true;
    dm.watch((inst, key) => { if (key === 'Parent' || key === 'Name') this.defsStale = true; });
    // A Source changed from outside (the scene's Undo/Redo, a script): a tab with no unsaved edits follows it.
    dm.watch((inst, key) => { if (key === 'Source') this.sourceChanged(inst); });
    panel.innerHTML = `<div class="ie-head"><div class="se-tabs"></div><span class="grow"></span><button data-se="save" title="Write the Source (Ctrl+S)">Save</button><button data-se="close" class="primary" title="Write every open script and hide the editor (its tabs stay)">Close</button></div>` +
      `<div class="se-body"></div><div class="se-status"></div>`;
    this.tabBar = panel.querySelector('.se-tabs'); this.body = panel.querySelector('.se-body'); this.status = panel.querySelector('.se-status');
    panel.addEventListener('click', e => {
      const x = e.target.closest('[data-tab-close]'); if (x) return this.closeTab(+x.dataset.tabClose);
      const t = e.target.closest('[data-tab]'); if (t) return this.switchTo(+t.dataset.tab);
      const b = e.target.closest('[data-se]'); if (!b) return; if (b.dataset.se === 'close') this.close(); else this.save();
    });
  }
  get active() { return !this.panel.hidden && this.cur >= 0; }
  get inst() { return this.cur >= 0 ? this.tabs[this.cur].inst : null; }
  static isScript(inst) { return !!inst && SCRIPT_CLASSES.includes(inst.ClassName); }

  // Each tab's own editor state (document, undo history, selection), all with the same extensions.
  makeState(inst) {
    const check = view => { // Luau's own compiler first (a syntax error); if it compiles, its type checker
      const src = view.state.doc.toString(), e = this.vm.check(src), doc = view.state.doc;
      const at = n => doc.line(Math.min(Math.max(n, 1), doc.lines));
      this.error = e; this.warnings = e ? [] : this.analyse(src); this.showStatus();
      if (e) { const line = at(e.line); return [{ from: line.from, to: Math.max(line.to, line.from), severity: 'error', message: e.message }]; }
      return this.warnings.map(w => { const a = at(w.line), b = at(w.endLine); return { from: Math.min(a.from + w.col - 1, a.to), to: Math.max(Math.min(b.from + w.endCol - 1, b.to), Math.min(a.from + w.col, a.to)), severity: 'warning', message: w.message }; });
    };
    const tipAt = (view, pos) => { // what the word at pos is, as a tooltip (hover, or press and hold)
      const d = describe(view.state.doc.toString(), pos, { libs: this.libs, dm: this.dm, script: this.inst }); if (!d) return null;
      return { pos: d.from, end: d.to, above: true, create: () => { const dom = document.createElement('div'); dom.className = 'se-hover'; dom.innerHTML = `<b>${esc(d.title)}</b>` + (d.doc ? `<p>${esc(d.doc)}</p>` : '') + d.lines.map(l => `<div>${esc(l)}</div>`).join(''); return { dom }; } };
    };
    return EditorState.create({
      doc: inst.props.Source,
      extensions: [basicSetup, StreamLanguage.define(luau),
        autocompletion({ override: [cx => complete(cx.state.doc.toString(), cx.pos, { libs: this.libs, dm: this.dm, script: this.inst })] }), syntaxHighlighting(style), theme, lintGutter(), linter(check, { delay: 300 }),
        hoverTooltip((view, pos) => lastPointer === 'mouse' ? tipAt(view, pos) : null, { hoverTime: 350 }), holdToDescribe(tipAt),
        keymap.of([{ key: 'Mod-s', preventDefault: true, run: () => { this.save(); return true; } }]),
        EditorView.updateListener.of(u => { if (u.docChanged) this.renderTabs(); })],
    });
  }
  // Load the checker once (outside the editor's bundle: it's only needed here), then re-check.
  loadChecker() {
    if (this.checkerLoading) return; this.checkerLoading = true;
    import(/* @vite-ignore */ new URL('../../web/luaucheck.mjs', import.meta.url).href).then(m => m.default()).then(M => {
      const call = (fn, str) => { const p = M.stringToNewUTF8(str); try { return M.UTF8ToString(M[fn](p)); } finally { M._free(p); } };
      this.checker = { init: defs => call('_lc_init', defs), check: src => call('_lc_check', src) };
      if (this.view) forceLinting(this.view); // check again, now with types
    }).catch(err => console.warn('script analysis unavailable:', err));
  }
  /** Type problems in `src` (nonstrict, as Studio): [{ line, col, endLine, endCol, message }]. */
  analyse(src) {
    if (!this.checker) return [];
    if (this.defsStale) { const r = this.checker.init(definitions(this.libs, {}, this.dm)); if (r) console.warn('script analysis definitions:', r); this.defsStale = false; }
    return this.checker.check(src).split('\n').filter(Boolean).map(l => { const [line, col, endLine, endCol, message] = l.split('\t'); return { line: +line, col: +col, endLine: +endLine, endCol: +endCol, message: readable(message) }; });
  }
  /** Open `inst` (a script) in its tab (a new one if it has none) and show the editor; false if it isn't a script. */
  open(inst) {
    if (!ScriptEditor.isScript(inst)) return false;
    this.loadChecker();
    let i = this.tabs.findIndex(t => t.inst === inst);
    if (i < 0) { this.tabs.push({ inst, state: this.makeState(inst), saved: inst.props.Source }); i = this.tabs.length - 1; }
    this.panel.hidden = false;
    this.switchTo(i);
    this.onState({ active: true });
    return true;
  }
  switchTo(i) {
    if (i < 0 || i >= this.tabs.length) return;
    if (this.cur >= 0 && this.view) this.tabs[this.cur].state = this.view.state;
    this.cur = i;
    if (!this.view) this.view = new EditorView({ parent: this.body, state: this.tabs[i].state });
    else this.view.setState(this.tabs[i].state);
    this.error = this.vm.check(this.text); this.warnings = this.error ? [] : this.analyse(this.text); this.showStatus();
    this.renderTabs(); this.view.focus();
  }
  /** Write tab i's script and close the tab; the last one closed hides the editor. */
  closeTab(i) {
    if (i < 0 || i >= this.tabs.length) return;
    if (this.cur >= 0) this.tabs[this.cur].state = this.view.state; // keep the open tab's edits, whichever tab closes
    this.write(this.tabs[i]);
    this.tabs.splice(i, 1);
    if (!this.tabs.length) { this.cur = -1; this.view.destroy(); this.view = null; this.panel.hidden = true; this.renderTabs(); this.onState({ active: false }); return; }
    const next = i < this.cur ? this.cur - 1 : Math.min(this.cur === i ? i : this.cur, this.tabs.length - 1);
    this.cur = -1; // the closed tab's state isn't kept
    this.switchTo(next);
  }
  docOf(i) { return (i === this.cur && this.view ? this.view.state : this.tabs[i].state).doc.toString(); }
  sourceChanged(inst) {
    this.tabs.forEach((t, i) => {
      if (t.inst !== inst) return;
      const doc = this.docOf(i), src = inst.props.Source;
      if (doc === src) { t.saved = src; return; }
      if (doc !== t.saved) return; // unsaved edits: they stay (they're what's on screen)
      t.state = this.makeState(inst); t.saved = src;
      if (i === this.cur && this.view) { this.view.setState(t.state); this.error = this.vm.check(src); this.showStatus(); }
    });
    this.renderTabs();
  }
  renderTabs() {
    this.tabBar.innerHTML = this.tabs.map((t, i) => {
      const dirty = this.docOf(i) !== t.saved;
      return `<span class="se-tab${i === this.cur ? ' on' : ''}" data-tab="${i}" title="${t.inst.ClassName} ${esc(t.inst.Name)}">${esc(t.inst.Name)}${dirty ? ' •' : ''}<button data-tab-close="${i}" title="Close (writes it)">×</button></span>`;
    }).join('');
  }
  /** Put the cursor at the start of line n and scroll it into view. */
  goToLine(n) {
    const d = this.view.state.doc, line = d.line(Math.min(Math.max(n, 1), d.lines));
    this.view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true }); this.view.focus();
  }
  showStatus() {
    const w = this.warnings || [];
    this.status.textContent = this.error ? `Line ${this.error.line}: ${this.error.message}` : w.length ? `Line ${w[0].line}: ${w[0].message}${w.length > 1 ? ` (and ${w.length - 1} more)` : ''}` : 'No errors';
    this.status.classList.toggle('bad', !!this.error); this.status.classList.toggle('warn', !this.error && w.length > 0);
  }
  get text() { return this.view ? this.view.state.doc.toString() : null; }
  write(tab) { // one undo step if the script changed
    const t = tab.state.doc.toString();
    if (t === tab.inst.props.Source) { tab.saved = t; return false; }
    tab.saved = t;
    this.commands.history.run('Edit Script', tx => tx.set(tab.inst, 'Source', t));
    return true;
  }
  /** Write the open tab's script if it changed: one undo step. */
  save() {
    if (this.cur < 0) return false;
    this.tabs[this.cur].state = this.view.state;
    const r = this.write(this.tabs[this.cur]); this.renderTabs(); return r;
  }
  /** Write every open script (one step each that changed) and hide the editor; the tabs stay for next time. */
  close() {
    if (this.panel.hidden) return;
    if (this.cur >= 0) this.tabs[this.cur].state = this.view.state;
    this.tabs.forEach(t => this.write(t));
    this.renderTabs();
    this.panel.hidden = true; this.onState({ active: false });
  }
  /** The Source a new script starts with (Studio's). */
  static get newSource() { return NEW_SOURCE; }
}
