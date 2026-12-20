// Message and Hint (web/datamodel.js; deprecated, still shown by Roblox). A Message "fills the entire screen with a
// semi-transparent grey background, with centered text in the middle of the screen" and "will not display if the Text
// field is empty"; a Hint is "a small black bar at the very top of the screen with text". Where they show (Hint.yaml):
// in the Workspace (to everyone), under the local player's PlayerGui (to them), or in CoreGui. Several at once: each
// is drawn, the newest on top.
// The look is Claude Studio's own (runtime/uikit.js), not Roblox's grey sheet and black bar: a Message is a warm ink
// scrim over the whole view with the text on a paper card in its middle; a Hint a paper strip across the view just
// under the top bar, with a coral rule beneath. Neither takes clicks. OURS: an empty Hint isn't drawn either; text
// keeps its line breaks.
import { UI, injectKit } from './uikit.js';

const KINDS = new Set(['Message', 'Hint']);
const TOP = 58; // (the top bar's height: runtime/gui.js)
export class Messages {
  constructor(dm, root) {
    Object.assign(this, { dm, root });
    injectKit();
    this.layer = document.createElement('div');
    Object.assign(this.layer.style, { position: 'absolute', inset: '0', pointerEvents: 'none', zIndex: '1040' });
    root.appendChild(this.layer);
    this.shown = new Map(); // instance -> { el, text }
    this.dirty = true;
    dm.watch((inst, key) => { if (!inst || key === 'Parent' || (KINDS.has(inst.ClassName) && key === 'Text')) this.dirty = true; });
  }
  // The Messages and Hints that show now, in the order first seen.
  visible() {
    const out = [], dm = this.dm;
    const walk = i => { for (const c of i.children) { if (KINDS.has(c.ClassName) && c.props.Text !== '') out.push(c); walk(c); } };
    const pl = dm.services.Players && dm.services.Players.props.LocalPlayer, gui = pl && pl.children.find(c => c.ClassName === 'PlayerGui');
    for (const r of [dm.workspace, gui, dm.services.CoreGui]) if (r) walk(r);
    return out;
  }
  make(inst) {
    const el = document.createElement('div'), card = document.createElement('div');
    card.className = 'cs-ui';
    if (inst.ClassName === 'Hint') {
      Object.assign(el.style, { position: 'absolute', left: '0', right: '0', top: TOP + 'px', display: 'flex', justifyContent: 'center' });
      Object.assign(card.style, { width: '100%', background: UI.paper, borderBottom: `3px solid ${UI.accent}`, boxShadow: '0 4px 10px rgba(20, 14, 8, 0.18)', padding: '7px 18px', fontSize: '15px', fontWeight: '500', textAlign: 'center', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: '1.35' });
    } else {
      Object.assign(el.style, { position: 'absolute', inset: '0', background: 'rgba(42, 36, 32, 0.42)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px', boxSizing: 'border-box' });
      card.classList.add('cs-ui-card');
      Object.assign(card.style, { maxWidth: 'min(560px, 100%)', padding: '20px 28px', fontSize: '20px', fontWeight: '500', textAlign: 'center', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: '1.4' });
    }
    el.appendChild(card);
    el.dataset.kind = inst.ClassName;
    return { el, card, text: null };
  }
  /** Each frame: the shown ones follow the DataModel. */
  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const now = this.visible(), keep = new Set(now);
    for (const [inst, s] of this.shown) if (!keep.has(inst)) { s.el.remove(); this.shown.delete(inst); }
    for (const inst of now) {
      let s = this.shown.get(inst);
      if (!s) { s = this.make(inst); this.shown.set(inst, s); this.layer.appendChild(s.el); }
      if (s.text !== inst.props.Text) { s.text = inst.props.Text; s.card.textContent = s.text; }
    }
  }
  /** What's drawn (tests): kind, text and box, bottom first. */
  state() {
    return [...this.shown.values()].map(s => { const r = s.card.getBoundingClientRect(); return { kind: s.el.dataset.kind, text: s.text, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; });
  }
}
