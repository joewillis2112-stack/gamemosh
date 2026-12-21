// The default look of ProximityPrompts (Style Default), Claude Studio's own (runtime/uikit.js; not Roblox's prompt art):
// a paper card over its part's top (UIOffset pixels from there; nudged onto the screen when partly off, not drawn when off), its key in a coral badge (on a touch screen, a tap mark),
// ActionText above ObjectText; while it's held, a coral bar fills along the card's foot over HoldDuration. A click or
// tap on the card holds it (ClickablePrompt). Indicators (MaxIndicatorDistance): a small coral dot at the prompt.
// It fades in and out over 0.15 s. runtime/prompts.js decides which are shown and runs the holds.
import { UI, injectKit, esc } from './uikit.js';
import { isA } from '../datamodel.js';

const en = v => (v && v.name) || v;
// A gamepad button's label (OURS: the button's own letter or a short name, in our badge; no console artwork).
const PAD_LABEL = { ButtonA: 'A', ButtonB: 'B', ButtonX: 'X', ButtonY: 'Y', ButtonL1: 'LB', ButtonR1: 'RB', ButtonL2: 'LT', ButtonR2: 'RT', ButtonL3: 'LS', ButtonR3: 'RS', ButtonStart: 'Start', ButtonSelect: 'Back', DPadUp: 'Up', DPadDown: 'Down', DPadLeft: 'Left', DPadRight: 'Right' };
// Key labels (OURS).
const KEY_LABEL = { Return: 'Enter', LeftShift: 'Shift', RightShift: 'Shift', LeftControl: 'Ctrl', RightControl: 'Ctrl', LeftAlt: 'Alt', RightAlt: 'Alt', Space: 'Space', Tab: 'Tab', Backspace: 'Bksp', Escape: 'Esc', Delete: 'Del', PageUp: 'PgUp', PageDown: 'PgDn', Home: 'Home', End: 'End', Insert: 'Ins',
  One: '1', Two: '2', Three: '3', Four: '4', Five: '5', Six: '6', Seven: '7', Eight: '8', Nine: '9', Zero: '0', Minus: '-', Equals: '=', Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'", LeftBracket: '[', RightBracket: ']', BackSlash: '\\', Backquote: '`' };
export const keyLabel = k => KEY_LABEL[k] || (String(k).startsWith('KeypadF') ? String(k).slice(6) : String(k).replace(/^Keypad/, 'Num '));
const TAP = '<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true"><circle cx="9" cy="9" r="7" fill="none" stroke="#fff" stroke-width="2"/><circle cx="9" cy="9" r="3" fill="#fff"/></svg>';

export class PromptUI {
  constructor(prompts, gui, root) {
    Object.assign(this, { prompts, gui, root });
    injectKit();
    this.cards = new Map(); // prompt -> { el, bar, out: seconds left fading out, key }
    this.dots = new Map(); // prompt -> el
  }
  card(p) {
    const el = document.createElement('div');
    el.className = 'cs-ui cs-ui-card';
    Object.assign(el.style, { position: 'absolute', display: 'flex', alignItems: 'center', gap: '10px', padding: '7px 14px 7px 7px', pointerEvents: 'auto', cursor: 'pointer',
      transform: 'translate(-50%, -50%) scale(0.92)', opacity: '0', transition: 'opacity 0.15s, transform 0.15s', overflow: 'hidden', whiteSpace: 'nowrap', userSelect: 'none', touchAction: 'none', zIndex: '2' });
    el.innerHTML = `<div data-p="key" class="cs-ui-badge" style="min-width:32px;height:32px;padding:0 8px;font-size:16px"></div>`
      + `<div style="display:flex;flex-direction:column;line-height:1.15"><div data-p="action" style="font-weight:600;font-size:16px"></div><div data-p="object" style="font-size:12px;color:${UI.muted}"></div></div>`
      + `<div data-p="bar" style="position:absolute;left:0;bottom:0;height:4px;width:0;background:${UI.accent}"></div>`;
    const c = { el, key: el.querySelector('[data-p=key]'), action: el.querySelector('[data-p=action]'), object: el.querySelector('[data-p=object]'), bar: el.querySelector('[data-p=bar]'), out: 0 };
    const down = e => { e.stopPropagation(); e.preventDefault(); if (p.props.ClickablePrompt) this.prompts.holdBegin(p); };
    const up = e => { e.stopPropagation(); if (this.prompts.holds.has(p)) this.prompts.holdEnd(p); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up); el.addEventListener('pointerleave', up); el.addEventListener('pointercancel', up);
    this.root.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; el.style.transform = 'translate(-50%, -50%) scale(1)'; });
    return c;
  }
  // A shown prompt's screen place: over the top of its part (or at its attachment), UIOffset pixels from there, kept
  // inside the screen (OURS); null behind the camera.
  place(p, el = null) {
    let at = this.prompts.where(p);
    const a = p.parent, V = this.gui.view;
    if (at && a && a.props && a.props.Size && a.props.CFrame && !isA(a.ClassName, 'Attachment')) at = [at[0], at[1] + a.props.Size.y / 2, at[2]];
    const s = at && V && V.project(at);
    if (!s) return null;
    const o = p.props.UIOffset, hw = el ? el.offsetWidth / 2 : 0, hh = el ? el.offsetHeight / 2 : 0;
    const x = s.x + (o ? o.x : 0), y = s.y - (o ? o.y : 0) - hh - 6;
    // Off the screen, as a BillboardGui would be: not drawn. Partly off: nudged in.
    if (x + hw < 0 || x - hw > innerWidth || y + hh < 0 || y - hh > innerHeight) return null;
    return { x: Math.max(8 + hw, Math.min(innerWidth - 8 - hw, x)), y: Math.max(8 + hh, Math.min(innerHeight - 8 - hh, y)) };
  }
  /** Each frame, after the prompts and the camera. */
  update(dt) {
    const want = new Set([...this.prompts.shown].filter(p => en(p.props.Style) !== 'Custom' && !p.destroyed));
    for (const [p, c] of this.cards) if (!want.has(p) && !c.out) { c.out = 0.15; c.el.style.opacity = '0'; c.el.style.transform = 'translate(-50%, -50%) scale(0.92)'; c.el.style.pointerEvents = 'none'; }
    for (const [p, c] of [...this.cards]) if (c.out) { c.out -= dt; if (c.out <= 0) { c.el.remove(); this.cards.delete(p); } }
    for (const p of want) {
      let c = this.cards.get(p);
      if (c && c.out) { c.el.remove(); this.cards.delete(p); c = null; }
      if (!c) this.cards.set(p, c = this.card(p));
      const P = p.props, touch = this.prompts.isTouch, pad = !touch && this.prompts.padMode && this.prompts.padMode();
      const key = touch ? 'tap' : pad ? PAD_LABEL[en(P.GamepadKeyCode)] || String(en(P.GamepadKeyCode)) : keyLabel(en(P.KeyboardKeyCode));
      if (c.keyShown !== key) { c.keyShown = key; if (touch) c.key.innerHTML = TAP; else c.key.textContent = key; }
      if (c.action.textContent !== P.ActionText) c.action.textContent = P.ActionText;
      if (c.object.textContent !== P.ObjectText) { c.object.textContent = P.ObjectText; c.object.style.display = P.ObjectText ? '' : 'none'; }
      c.el.style.cursor = P.ClickablePrompt ? 'pointer' : 'default';
      const h = this.prompts.holds.get(p), frac = h && P.HoldDuration > 0 ? Math.min(1, h.t / P.HoldDuration) : 0;
      c.bar.style.width = (frac * 100).toFixed(1) + '%';
      const s = this.place(p, c.el);
      c.el.style.display = s ? 'flex' : 'none';
      if (s) { c.el.style.left = s.x + 'px'; c.el.style.top = s.y + 'px'; }
    }
    // Indicators.
    const dots = new Set(this.prompts.indicated);
    for (const [p, el] of [...this.dots]) if (!dots.has(p)) { el.remove(); this.dots.delete(p); }
    for (const p of dots) {
      let el = this.dots.get(p);
      if (!el) { el = document.createElement('div'); Object.assign(el.style, { position: 'absolute', width: '12px', height: '12px', borderRadius: '50%', background: UI.accent, boxShadow: `0 0 0 2px ${UI.paperSolid}, 0 2px 6px rgba(0,0,0,0.3)`, transform: 'translate(-50%, -50%)', pointerEvents: 'none' }); this.root.appendChild(el); this.dots.set(p, el); }
      const s = this.place(p);
      el.style.display = s ? 'block' : 'none';
      if (s) { el.style.left = s.x + 'px'; el.style.top = s.y + 'px'; }
    }
  }
  /** What's drawn (tests): each card's prompt, texts, key, box; the indicator count. */
  state() {
    const prompts = [...this.cards].filter(([, c]) => !c.out).map(([p, c]) => {
      const r = c.el.getBoundingClientRect(), a = p.parent && (isA(p.parent.ClassName, 'Attachment') ? p.parent.parent : p.parent);
      return { adornee: a && a.props.Name, action: c.action.textContent, object: c.object.textContent, key: c.keyShown, w: Math.round(r.width), h: Math.round(r.height), progress: parseFloat(c.bar.style.width) / 100 };
    });
    return { prompts, indicators: this.dots.size };
  }
}
export { esc };
