// UserInputService:CreateVirtualInput's VirtualInput (classes/VirtualInput.yaml): input a script makes up, sent as the
// browser's own events, so it goes the way a player's does: runtime/input.js (UserInputService and its InputObjects,
// ContextActionService, ProximityPrompt keys, the PlayerMouse), the game's GUI (runtime/gui.js: hover, presses,
// Activated) and the touch controls.
// - Positions come with the corner they're measured from (web/datamodel.js virtualSend: VirtualInput.ScreenInsets, or the
//   target LayerCollector's corner); by default below the top bar, where InputObject.Position and AbsolutePosition are.
// - Input that would reach Claude Studio's own UI (the menu, chat, the player list, the hotbar, purchase prompts,
//   notifications: what Roblox's CoreGui is) is an error, as the reference has it for "Roblox's built-in UI". Allowed:
//   the 3D view, the game's GUI and the touch controls. A key while one of our own text boxes has focus, and Escape
//   (it opens the menu), are errors too.
// - SendKey: keydown / keyup with the key's KeyboardEvent.code (runtime/input.js KEYCODES backwards); isRepeatedKey sets
//   `repeat`.
// - SendMouseButton: pointerdown / pointerup there (MouseButton1, 2 or 3), the buttons held kept between calls.
// - SendMousePosition: the pointer moves there (pointerover / enter and out / leave on what it moves onto and off).
//   SendMouseDelta: a pointermove with movementX/Y ("Only works while the player's cursor is locked").
// - SendPointerAction: { Wheel } a wheel turn (positive: forward), { Pan } a wheel with both deltas, { Pinch } a ctrl
//   wheel (OURS: the engine reads only which way the wheel turned).
// - SendTextInput: the text typed into the focused TextBox, as typing does (its input element's value and an input event).
// - SendTouch(touchId, state, position): a finger's pointer events (Begin: down, Change: move, End: up, Cancel: cancel).
import { KEYCODES } from './input.js';

const CODE_OF = Object.fromEntries(Object.entries(KEYCODES).map(([code, kc]) => [kc, code]));
const BUTTON = { MouseButton1: [0, 1], MouseButton2: [2, 2], MouseButton3: [1, 4] }; // [PointerEvent.button, buttons bit]
const en = v => (v && v.name) || v;

export class VirtualInputs {
  constructor(dm, { canvas, gui }) {
    Object.assign(this, { dm, canvas, gui });
    this.mask = 0; this.at = null; this.over = null; this.touches = new Map();
    dm.hooks.virtualInput = (method, args, offset) => this.send(method, args, offset);
  }
  // The element at a point, if input may go there (the 3D view, the game's GUI, the touch controls); else an error.
  target(x, y, what) {
    const el = document.elementFromPoint(x, y);
    if (!el || el === document.body || el === document.documentElement) return this.canvas;
    for (let n = el; n; n = n.parentElement) if (n === this.canvas || n.classList.contains('cs-gui') || /^cs-(stick|jump|dot)/.test(n.className || '') || n.dataset.viewport) return el;
    throw new Error(`VirtualInput:${what}: the input would reach the built-in UI (at ${Math.round(x)}, ${Math.round(y)} in the window)`);
  }
  pointerInit(x, y, extra) { return { clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true, view: window, ...extra }; }
  // The mouse moves onto another element: out / leave there, over / enter here (enter and leave don't bubble: each
  // element left or entered gets its own, as the browser sends them).
  hover(el, x, y) {
    if (el === this.over) return;
    const init = this.pointerInit(x, y, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: this.mask });
    const chain = n => { const a = []; for (; n; n = n.parentElement) a.push(n); return a; };
    const from = chain(this.over), to = chain(el);
    if (this.over) { this.over.dispatchEvent(new PointerEvent('pointerout', init)); for (const n of from) if (!to.includes(n)) n.dispatchEvent(new PointerEvent('pointerleave', { ...init, bubbles: false })); }
    el.dispatchEvent(new PointerEvent('pointerover', init));
    for (const n of to.slice().reverse()) if (!from.includes(n)) n.dispatchEvent(new PointerEvent('pointerenter', { ...init, bubbles: false }));
    this.over = el;
  }
  send(method, args, [ox, oy] = [0, 0]) {
    const at = v => [v.x + ox, v.y + oy]; // (to window pixels)
    if (method === 'SendKey') {
      const [down, keyCode, repeat] = args, kc = en(keyCode), code = CODE_OF[kc];
      if (!code) throw new Error(`VirtualInput:SendKey: ${kc} isn't a key here`);
      const focus = document.activeElement;
      if (kc === 'Escape' || (focus && /^(INPUT|TEXTAREA)$/.test(focus.tagName) && !focus.closest('.cs-gui'))) throw new Error('VirtualInput:SendKey: the input would reach the built-in UI');
      const key = code.startsWith('Key') ? code.slice(3).toLowerCase() : code.startsWith('Digit') ? code.slice(5) : code === 'Space' ? ' ' : code;
      (focus && focus !== document.body ? focus : window).dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key, repeat: !!repeat, bubbles: true, cancelable: true, composed: true }));
      return;
    }
    if (method === 'SendMouseButton') {
      const [p, button, down, count] = args, b = BUTTON[en(button)];
      if (!b) throw new Error('VirtualInput:SendMouseButton: button must be MouseButton1, MouseButton2 or MouseButton3');
      const [x, y] = at(p), el = this.target(x, y, 'SendMouseButton');
      this.hover(el, x, y); this.at = [x, y];
      this.mask = down ? this.mask | b[1] : this.mask & ~b[1];
      el.dispatchEvent(new PointerEvent(down ? 'pointerdown' : 'pointerup', this.pointerInit(x, y, { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: b[0], buttons: this.mask, detail: Math.max(1, +count || 0) })));
      if (!down && b[0] === 0) el.dispatchEvent(new MouseEvent('click', this.pointerInit(x, y, { button: 0, buttons: this.mask, detail: Math.max(1, +count || 0) })));
      return;
    }
    if (method === 'SendMousePosition') {
      const [x, y] = at(args[0]), el = this.target(x, y, 'SendMousePosition');
      const [px, py] = this.at || [x, y];
      this.hover(el, x, y); this.at = [x, y];
      el.dispatchEvent(new PointerEvent('pointermove', this.pointerInit(x, y, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: this.mask, movementX: x - px, movementY: y - py })));
      return;
    }
    if (method === 'SendMouseDelta') {
      const d = args[0], [x, y] = this.at || [innerWidth / 2, innerHeight / 2];
      (document.pointerLockElement || this.canvas).dispatchEvent(new PointerEvent('pointermove', this.pointerInit(x, y, { pointerId: 1, pointerType: 'mouse', isPrimary: true, buttons: this.mask, movementX: d.x, movementY: d.y })));
      return;
    }
    if (method === 'SendPointerAction') {
      const [p, action] = args, [x, y] = at(p), el = this.target(x, y, 'SendPointerAction');
      const a = action || {}, wheel = +a.Wheel || 0, pan = a.Pan, pinch = +a.Pinch || 0;
      const init = this.pointerInit(x, y, { deltaMode: 0 });
      if (wheel) el.dispatchEvent(new WheelEvent('wheel', { ...init, deltaY: -wheel * 100 }));
      if (pan && (pan.x || pan.y)) el.dispatchEvent(new WheelEvent('wheel', { ...init, deltaX: -pan.x, deltaY: -pan.y }));
      if (pinch) el.dispatchEvent(new WheelEvent('wheel', { ...init, ctrlKey: true, deltaY: -pinch * 100 }));
      return;
    }
    if (method === 'SendTextInput') {
      const el = document.activeElement, text = String(args[0] ?? '');
      if (!el || !/^(INPUT|TEXTAREA)$/.test(el.tagName)) return; // (nothing focused to type into)
      if (!el.closest('.cs-gui')) throw new Error('VirtualInput:SendTextInput: the input would reach the built-in UI');
      const s = el.selectionStart ?? el.value.length, e = el.selectionEnd ?? s;
      el.value = el.value.slice(0, s) + text + el.value.slice(e);
      el.selectionStart = el.selectionEnd = s + text.length;
      el.dispatchEvent(new InputEvent('input', { data: text, inputType: 'insertText', bubbles: true }));
      return;
    }
    if (method === 'SendTouch') {
      const [id, state, p] = args, st = en(state), [x, y] = at(p), pid = 100 + (+id || 0);
      const type = { Begin: 'pointerdown', Change: 'pointermove', End: 'pointerup', Cancel: 'pointercancel' }[st];
      if (!type) throw new Error('VirtualInput:SendTouch: state must be Begin, Change, End or Cancel');
      const el = st === 'Begin' ? this.target(x, y, 'SendTouch') : (this.touches.get(pid) || this.canvas);
      if (st === 'Begin') this.touches.set(pid, el); else if (st === 'End' || st === 'Cancel') this.touches.delete(pid);
      el.dispatchEvent(new PointerEvent(type, this.pointerInit(x, y, { pointerId: pid, pointerType: 'touch', isPrimary: this.touches.size <= 1, button: st === 'Change' ? -1 : 0, buttons: st === 'End' || st === 'Cancel' ? 0 : 1, width: 20, height: 20, pressure: st === 'End' ? 0 : 0.5 })));
      return;
    }
    throw new Error(`VirtualInput: no method ${method}`);
  }
}
