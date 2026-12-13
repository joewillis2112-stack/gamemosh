// The Input Action System (classes/InputContext.yaml, InputAction.yaml, InputBinding.yaml): actions ("Jump", "Sprint",
// "Look") whose state InputBindings fill from the player's devices, grouped in InputContexts that run by Priority and
// can Sink what lower ones would hear. The page feeds the devices (runtime/input.js: keys, mouse buttons, mouse
// movement and position, gamepad buttons, triggers and sticks; runtime/gui.js: GuiButtons held); this works out every
// action's state from them and fires Pressed, Released and StateChanged. web/datamodel.js has the classes.
//
// - Which actions run: InputActions in the DataModel, outside the containers that hold templates or the server's own
//   things (StarterGui, StarterPack, StarterPlayer, ServerStorage, ServerScriptService; OURS, UNSURE: the reference
//   doesn't say). One with no InputContext ancestor is in "a default context" (OURS: Priority 0, no Sink).
//   A context or action not Enabled is out; turning one off resets its actions, firing the "end" signals.
// - Priority: contexts run highest first; a Sinking context keeps the inputs its enabled actions' bindings use from
//   contexts of lower Priority ("Contexts with the same priority will receive the input").
// - A binding's value, by its action's Type:
//   - Bool: its KeyCode held (a trigger or a stick direction past PressedThreshold, until below ReleasedThreshold), or
//     its UIButton held;
//   - Direction1D: KeyCode's analog value (a key: 1), or Up minus Down;
//   - Direction2D: a Thumbstick KeyCode's position (Deadzone and ResponseCurve applied), MouseDelta's movement this
//     frame, or the composite (Right - Left, Up - Down);
//   - Direction3D: the composite, Forward being -Z and Backward +Z;
//   - ViewportPosition: MousePosition's (or TouchPosition's) place in the window, in pixels.
//   Directions: ClampMagnitudeToOne caps a longer vector at 1; then Scale and Vector2Scale / Vector3Scale multiply it.
//   PrimaryModifier / SecondaryModifier / UIModifier must be held, the keys pressed before the binding's own.
//   A Scriptable binding takes only what its Fire gives it.
// - An action's state: Bool, any binding on; the others, the binding that most recently changed to non-zero (OURS,
//   UNSURE: the reference doesn't say how bindings combine), else zero. Events fire only on a change.
// OURS, UNSURE: Deadzone (in the API dump only) as a radial dead zone, rescaled between its Min and Max; ResponseCurve
// raises the stick's length to its power; input to a focused TextBox doesn't reach actions; Type CFrame isn't read.
import { V2, V3 } from './datamodel.js';

const en = v => (v && v.name) || v;
const TEMPLATES = new Set(['StarterGui', 'StarterPack', 'StarterPlayer', 'ServerStorage', 'ServerScriptService']);
const ZERO = { Bool: false, Direction1D: 0, Direction2D: [0, 0], Direction3D: [0, 0, 0], ViewportPosition: [0, 0] };
const isZero = (type, v) => type === 'Bool' ? !v : Array.isArray(v) ? v.every(c => Math.abs(c) < 1e-6) : Math.abs(v) < 1e-6;
const same = (a, b) => Array.isArray(a) ? a.every((c, i) => Math.abs(c - b[i]) < 1e-6) : a === b;
const STICK_DIR = { Thumbstick1Up: ['Thumbstick1', 1, 1], Thumbstick1Down: ['Thumbstick1', 1, -1], Thumbstick1Left: ['Thumbstick1', 0, -1], Thumbstick1Right: ['Thumbstick1', 0, 1], Thumbstick2Up: ['Thumbstick2', 1, 1], Thumbstick2Down: ['Thumbstick2', 1, -1], Thumbstick2Left: ['Thumbstick2', 0, -1], Thumbstick2Right: ['Thumbstick2', 0, 1] };

export class InputActions {
  constructor(dm) {
    this.dm = dm;
    this.held = new Map(); // KeyCode -> { v: 0..1, seq } (keys and buttons 1; triggers their travel)
    this.sticks = { Thumbstick1: [0, 0], Thumbstick2: [0, 0] };
    this.delta = [0, 0]; this.pending = [0, 0]; this.pointer = [0, 0]; this.touchAt = new Map(); // MouseDelta this frame, and what's moved since; MousePosition; touches
    this.ui = new Map(); // GuiButton held -> seq
    this.seq = 0;
    this.states = new Map(); // action -> its state (as fired)
    this.bind = new Map(); // binding -> { v, on (Bool hysteresis), at (seq it last went non-zero), fired (Scriptable) }
    this.actFired = new Map(); // action -> { v, at }: the deprecated InputAction:Fire's state, as one more binding
    this.list = null; this.dirty = true;
    dm.watch((inst, key) => {
      if (key === 'Parent') this.list = null;
      if (inst && (inst.ClassName === 'InputAction' || inst.ClassName === 'InputBinding' || inst.ClassName === 'InputContext' || key === 'Parent' || key === 'PreferredInput')) this.dirty = true;
    });
    dm.hooks.inputActions = this;
  }
  // ---- the devices (runtime/input.js, runtime/gui.js)
  key(kc, value) { const v = +value || 0, h = this.held.get(kc); if (v > 0) this.held.set(kc, { v, seq: h ? h.seq : ++this.seq }); else this.held.delete(kc); this.update(); }
  stick(kc, x, y) { this.sticks[kc] = [x, y]; this.update(); }
  mouseMove(dx, dy, x, y) { this.pending[0] += dx; this.pending[1] += dy; if (x != null && (x !== this.pointer[0] || y !== this.pointer[1])) { this.pointer = [x, y]; this.update(); } }
  touch(index, x, y) { if (x == null) this.touchAt.delete(index); else this.touchAt.set(index, [x, y]); this.update(); }
  uiButton(btn, down) { if (down) { if (!this.ui.has(btn)) this.ui.set(btn, ++this.seq); } else this.ui.delete(btn); this.update(); }
  /** Each frame, before scripts run (runtime/input.js update): MouseDelta becomes the movement since the last frame, held
   *  for this one; property changes are caught up. */
  step() {
    const d = this.pending, moved = d[0] !== this.delta[0] || d[1] !== this.delta[1];
    this.delta = d; this.pending = [0, 0];
    if (moved || this.dirty) this.update();
  }
  // ---- what runs
  actions() {
    if (this.list) return this.list;
    const out = [], walk = i => { for (const c of i.children) { if (TEMPLATES.has(c.ClassName)) continue; if (c.ClassName === 'InputAction') out.push([c, this.contextOf(c)]); walk(c); } };
    walk(this.dm.game);
    return (this.list = out);
  }
  contextOf(action) { for (let a = action.parent; a; a = a.parent) if (a.ClassName === 'InputContext') return a; return null; }
  live(action, ctx) {
    if (!action.props.Enabled || action.destroyed) return false;
    for (let a = action.parent; a; a = a.parent) if (a.ClassName === 'InputContext' && !a.props.Enabled) return false;
    return !ctx || ctx.props.Enabled;
  }
  bindingsOf(action) { return action.children.filter(c => c.ClassName === 'InputBinding'); }
  // The inputs a binding listens to (for Sink).
  usesOf(b) {
    const P = b.props, out = [];
    for (const k of ['KeyCode', 'Up', 'Down', 'Left', 'Right', 'Forward', 'Backward']) { const kc = en(P[k]); if (kc && kc !== 'None' && kc !== 'Unknown') out.push(STICK_DIR[kc] ? STICK_DIR[kc][0] : kc); }
    if (P.UIButton) out.push(P.UIButton);
    return out;
  }
  // ---- working it out
  update() {
    this.dirty = false;
    if (this.dm.hooks.typing && this.dm.hooks.typing()) return; // (OURS: a focused TextBox keeps the keys)
    const groups = new Map();
    for (const [a, c] of this.actions()) {
      const pr = c ? c.props.Priority : 0;
      if (!groups.has(pr)) groups.set(pr, []);
      groups.get(pr).push([a, c]);
    }
    const sunk = new Set();
    for (const pr of [...groups.keys()].sort((x, y) => y - x)) {
      const sinking = [];
      for (const [a, c] of groups.get(pr)) {
        this.preferred(a);
        if (!this.live(a, c)) { this.set(a, ZERO[en(a.props.Type)] ?? false); continue; }
        this.set(a, this.valueOf(a, sunk));
        if (c && c.props.Sink) sinking.push(a);
      }
      for (const a of sinking) for (const b of this.bindingsOf(a)) for (const u of this.usesOf(b)) sunk.add(u);
    }
    for (const [a] of this.states) if (a.destroyed || !this.actions().some(([x]) => x === a)) this.states.delete(a);
  }
  valueOf(action, sunk) {
    const type = en(action.props.Type) || 'Bool';
    if (!(type in ZERO)) return false;
    let best = null, any = false;
    for (const b of this.bindingsOf(action)) {
      const r = this.bind.get(b) || { v: ZERO[type], on: false, at: 0 };
      const v = en(b.props.Type) === 'Scriptable' ? (r.fired ?? ZERO[type]) : this.bindingValue(b, type, r, sunk);
      if (!isZero(type, v) && (isZero(type, r.v) || !same(v, r.v))) r.at = ++this.seq;
      r.v = v; this.bind.set(b, r);
      if (type === 'Bool') { if (v) any = true; } else if (!isZero(type, v) && (!best || r.at > best.at)) best = r;
    }
    const f = this.actFired.get(action);
    if (f) { if (type === 'Bool') any = any || !!f.v; else if (!isZero(type, f.v) && (!best || f.at > best.at)) best = f; }
    return type === 'Bool' ? any : best ? best.v : ZERO[type];
  }
  // One Automatic binding's value now.
  bindingValue(b, type, r, sunk) {
    const P = b.props, kc = en(P.KeyCode), has = k => k && k !== 'None' && k !== 'Unknown';
    const free = k => !sunk.has(STICK_DIR[k] ? STICK_DIR[k][0] : k);
    const amount = k => { if (!has(k) || !free(k)) return 0; if (STICK_DIR[k]) { const [s, i, sg] = STICK_DIR[k]; return Math.max(0, this.sticks[s][i] * sg); } const h = this.held.get(k); return h ? h.v : 0; };
    // Modifiers: held, and pressed before what they modify.
    const mods = [en(P.PrimaryModifier), en(P.SecondaryModifier)].filter(has);
    const modSeq = Math.max(0, ...mods.map(m => { const h = this.held.get(m); return h ? h.seq : Infinity; }));
    if (mods.some(m => !this.held.has(m))) return ZERO[type];
    if (P.UIModifier && !this.ui.has(P.UIModifier)) return ZERO[type];
    const after = k => { const h = this.held.get(k); return !mods.length || !h || h.seq > modSeq; };
    const dir = k => has(k) && after(k) ? amount(k) : 0;
    if (type === 'Bool') {
      if (P.UIButton && !sunk.has(P.UIButton) && this.ui.has(P.UIButton) && (!mods.length || this.ui.get(P.UIButton) > modSeq)) return true;
      if (!has(kc) || !after(kc)) { r.on = false; return false; }
      const v = amount(kc), hi = Math.max(+P.PressedThreshold, +P.ReleasedThreshold), lo = Math.min(+P.ReleasedThreshold, hi);
      r.on = r.on ? v > lo : v >= hi && v > 0;
      return r.on;
    }
    if (type === 'ViewportPosition') {
      if (kc === 'MousePosition' && free(kc)) return [...this.pointer];
      if (kc === 'TouchPosition' && free(kc)) { const t = this.touchAt.get(+P.PointerIndex || 0) || [...this.touchAt.values()][0]; return t ? [...t] : [0, 0]; }
      return [0, 0];
    }
    let v;
    if (type === 'Direction1D') v = [has(kc) && after(kc) ? amount(kc) : dir(en(P.Up)) - dir(en(P.Down))];
    else if (type === 'Direction2D') {
      if ((kc === 'Thumbstick1' || kc === 'Thumbstick2') && free(kc) && after(kc)) v = this.shaped(this.sticks[kc], P);
      else if (kc === 'MouseDelta' && free(kc)) v = [this.delta[0], -this.delta[1]]; // (Y up, as a stick's)
      else v = [dir(en(P.Right)) - dir(en(P.Left)), dir(en(P.Up)) - dir(en(P.Down))];
    } else v = [dir(en(P.Right)) - dir(en(P.Left)), dir(en(P.Up)) - dir(en(P.Down)), dir(en(P.Backward)) - dir(en(P.Forward))];
    if (P.ClampMagnitudeToOne && kc !== 'MouseDelta') { const m = Math.hypot(...v); if (m > 1) v = v.map(c => c / m); }
    const sc = +P.Scale, vs = type === 'Direction2D' ? [P.Vector2Scale.x, P.Vector2Scale.y] : type === 'Direction3D' ? [P.Vector3Scale.x, P.Vector3Scale.y, P.Vector3Scale.z] : [1];
    v = v.map((c, i) => c * sc * vs[i]);
    return type === 'Direction1D' ? v[0] : v;
  }
  // A stick's position through the dead zone and the response curve.
  shaped([x, y], P) {
    const m = Math.hypot(x, y), dz = P.Deadzone, lo = dz ? dz.min : 0.1, hi = dz ? dz.max : 1;
    if (m <= lo || m === 0) return [0, 0];
    let k = Math.min(1, (m - lo) / Math.max(1e-6, hi - lo));
    k = Math.pow(k, Math.max(1, Math.min(10, +P.ResponseCurve || 1)));
    return [x / m * k, y / m * k];
  }
  // InputAction.PreferredBinding: the first binding for the device UserInputService.PreferredInput names.
  preferred(a) {
    const uis = this.dm.services.UserInputService, dev = en(uis && uis.props.PreferredInput) || 'KeyboardAndMouse';
    const pad = k => /^(Button|DPad|Thumbstick)/.test(k || '');
    const fits = b => { const P = b.props, kc = en(P.KeyCode); if (dev === 'Touch') return !!P.UIButton; if (dev === 'Gamepad' || dev === 'MicroGamepad') return pad(kc) || ['Up', 'Down', 'Left', 'Right'].some(k => pad(en(P[k]))); return !P.UIButton && !pad(kc) && (kc !== 'None' || ['Up', 'Down', 'Left', 'Right', 'Forward', 'Backward'].some(k => en(P[k]) && en(P[k]) !== 'None' && !pad(en(P[k])))); };
    const b = this.bindingsOf(a).find(fits) || null;
    if (a.props.PreferredBinding !== b) this.dm.set(a, 'PreferredBinding', b);
  }
  // A new state: StateChanged, and Pressed / Released for a Bool.
  set(action, v) {
    const type = en(action.props.Type) || 'Bool', was = this.states.has(action) ? this.states.get(action) : ZERO[type];
    if (same(was, v) && this.states.has(action)) return;
    this.states.set(action, v);
    if (same(was, v)) return;
    const val = this.out(type, v);
    if (type === 'Bool') this.dm.fire(action, v ? 'Pressed' : 'Released', []);
    this.dm.fire(action, 'StateChanged', [val]);
  }
  out(type, v) { return type === 'Direction2D' || type === 'ViewportPosition' ? new V2(v[0], v[1]) : type === 'Direction3D' ? new V3(v[0], v[1], v[2]) : v; }
  /** InputAction:GetState. */
  stateOf(action) { if (this.dirty) this.update(); const type = en(action.props.Type) || 'Bool'; return this.out(type, this.states.has(action) ? this.states.get(action) : ZERO[type] ?? false); }
  /** InputBinding:Fire(state) (a Scriptable binding) and the deprecated InputAction:Fire(state). */
  fireBinding(b, v) { const r = this.bind.get(b) || { v: null, on: false, at: 0 }; r.fired = v; this.bind.set(b, r); this.update(); }
  fireAction(a, v) { const f = this.actFired.get(a); if (!f || !same(f.v, v)) this.actFired.set(a, { v, at: ++this.seq }); this.update(); }
}
export const inputValue = (type, v) => {
  if (type === 'Bool') return typeof v === 'boolean' ? v : undefined;
  if (type === 'Direction1D') return typeof v === 'number' ? v : undefined;
  if (type === 'Direction2D' || type === 'ViewportPosition') return v instanceof V2 ? [v.x, v.y] : undefined;
  if (type === 'Direction3D') return v instanceof V3 ? [v.x, v.y, v.z] : undefined;
  return undefined;
};
