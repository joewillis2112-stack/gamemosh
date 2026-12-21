// UserInputService's engine half: the page's keys, mouse and touches as InputObjects and the service's events
// (classes/UserInputService.yaml, InputObject.yaml; mashup-research/ROBLOX_INPUT_2026-11-28.md).
// - InputBegan / InputChanged / InputEnded(input, gameProcessedEvent): keys (KeyCode, Begin then End, the same object),
//   mouse buttons (MouseButton1/2/3; Position where it was pressed, then where it was let go), mouse movement
//   (MouseMovement, one object, Change; Position and Delta), the wheel (MouseWheel, Change, Position.Z +1 forward and -1
//   back; InputChanged only, as "it does not capture mouse wheel movements" for InputBegan) and touches (Touch, one object
//   per finger, Begin, Change, End; with TouchStarted / TouchMoved / TouchEnded too). Position is in pixels under the top
//   bar ("the inset applied to GUI elements ... is accounted for"), GetMouseLocation the same from the window's corner.
// - gameProcessedEvent (OURS where the docs leave it): true when the page's own UI took the input — a key while a
//   TextBox has the keyboard or the menu is open, a press, move or wheel over a GUI button, TextBox, the hotbar, the
//   menu, the touch jump button or thumbstick (Roblox's TouchGui sinks those); false in the 3D view.
// - Delta of a MouseMovement, and GetMouseDelta, are the movement only while the mouse is locked (MouseBehavior not
//   Default), times MouseDeltaSensitivity (0 to 10); free, they are 0. (INFERRED: GetMouseDelta's docs say so for
//   itself; Roblox's camera adds every MouseMovement's Delta to its rotation, CameraInput.getRotation, and turns only
//   while the mouse is locked, so a free mouse's Delta must read 0.)
// - MouseBehavior LockCenter / LockCurrentPosition lock the pointer (the browser's pointer lock: asked for at once, and
//   again at the next press in the view, as browsers grant it only on a gesture) and hold the Mouse at the centre or
//   where it was; then mouse movement turns the camera, ROTATION_SPEED_MOUSE (1, 0.77) * 0.5 degrees per pixel, as
//   Roblox's camera does. The camera's own overrides, per frame (CameraModule:Update -> BaseCamera:UpdateMouseBehavior,
//   CameraUtils.setMouseBehaviorOverride / restoreMouseBehavior): LockCenter in first person, LockCurrentPosition while
//   the right button turns the view (OURS: that one doesn't lock the browser's pointer; the drag turns the view as it did).
// - MouseIconEnabled false hides the cursor over the view.
// - JumpRequest on a jump press (Space, the jump button; OURS: once per press, where Roblox fires "multiple times").
// - TouchTap(positions, processed) for a touch let go within TAP_TIME and TAP_SLOP of where it began (OURS), and
//   TouchTapInWorld(position, false) for one in the 3D view. PointerAction(wheel, pan, pinch, processed) on the wheel.
// - LastInputTypeChanged when the kind of input changes; WindowFocused / WindowFocusReleased with the window's focus
//   (keys and buttons held end then: OURS).
// - Gamepads (runtime/gamepad.js, read each frame): GamepadConnected / GamepadDisconnected; a button Begins and Ends (one
//   InputObject per pad and button, UserInputType Gamepad1..8, a trigger's travel its Position.Z), a stick or a trigger
//   moved is InputChanged (Position, Delta); PreferredInput Gamepad; ButtonA fires JumpRequest. The default controls
//   (runtime/controls.js; mashup-research/ROBLOX_GAMEPAD_2026-12-07.md) follow the active pad, the lowest connected.
// Not here: the accelerometer and gyro, TouchLongPress/Pan/Pinch/Rotate/Swipe/Drag, keyboard layouts.
import { V2, V3, Instance, EnumItem, ENUMS } from '../datamodel.js';
import { UI } from './uikit.js';
import { Gamepads, PAD_BUTTONS, PAD_STICKS, moveStick } from './gamepad.js';

const INSET = 58, TAP_TIME = 0.5, TAP_SLOP = 10, ROT = 0.5 * Math.PI / 180, ROT_Y = 0.77;
// KeyboardEvent.code -> Enum.KeyCode.
export const KEYCODES = {
  Backspace: 'Backspace', Tab: 'Tab', Enter: 'Return', Pause: 'Pause', Escape: 'Escape', Space: 'Space', Quote: 'Quote', Comma: 'Comma', Minus: 'Minus',
  Period: 'Period', Slash: 'Slash', Semicolon: 'Semicolon', Equal: 'Equals', BracketLeft: 'LeftBracket', Backslash: 'BackSlash', BracketRight: 'RightBracket',
  Backquote: 'Backquote', Delete: 'Delete', NumpadDecimal: 'KeypadPeriod', NumpadDivide: 'KeypadDivide', NumpadMultiply: 'KeypadMultiply',
  NumpadSubtract: 'KeypadMinus', NumpadAdd: 'KeypadPlus', NumpadEnter: 'KeypadEnter', NumpadEqual: 'KeypadEquals', ArrowUp: 'Up', ArrowDown: 'Down',
  ArrowRight: 'Right', ArrowLeft: 'Left', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', NumLock: 'NumLock',
  CapsLock: 'CapsLock', ScrollLock: 'ScrollLock', ShiftRight: 'RightShift', ShiftLeft: 'LeftShift', ControlRight: 'RightControl', ControlLeft: 'LeftControl',
  AltRight: 'RightAlt', AltLeft: 'LeftAlt', MetaRight: 'RightMeta', MetaLeft: 'LeftMeta', PrintScreen: 'Print', ContextMenu: 'Menu',
};
const DIGITS = ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
for (let i = 0; i < 10; i++) { KEYCODES['Digit' + i] = DIGITS[i]; KEYCODES['Numpad' + i] = 'Keypad' + DIGITS[i]; }
for (let i = 0; i < 26; i++) { const c = String.fromCharCode(65 + i); KEYCODES['Key' + c] = c; }
for (let i = 1; i <= 15; i++) KEYCODES['F' + i] = 'F' + i;
const MODIFIERS = { Shift: ['LeftShift', 'RightShift'], Ctrl: ['LeftControl', 'RightControl'], Alt: ['LeftAlt', 'RightAlt'], Meta: ['LeftMeta', 'RightMeta'] };
const BUTTONS = [[1, 'MouseButton1'], [2, 'MouseButton2'], [4, 'MouseButton3']]; // (PointerEvent.buttons bits)
const MOUSE_KC = { MouseButton1: 'MouseLeftButton', MouseButton2: 'MouseRightButton', MouseButton3: 'MouseMiddleButton' }; // (their KeyCodes, for InputBindings)
const en = v => v && v.name || v;

export class Input {
  // gui: its root holds the page's UI; menu: the in-game menu (open); mouse: the PlayerMouse (pin).
  constructor(dm, { canvas, controls, camera, camSync, gui, menu, mouse }) {
    Object.assign(this, { dm, canvas, controls, camera, camSync, gui, menu, mouse });
    this.keys = new Map(); // KeyCode -> its InputObject while held
    this.casSunk = new Set(); // KeyCodes an action sank while held (fireInput)
    controls.casSunk = this.casSunk;
    this.buttons = new Map(); // MouseButtonN -> its InputObject while held
    this.touches = new Map(); // pointerId -> { obj, x, y, t, processed, world }
    this.mask = 0; // the mouse buttons held (PointerEvent.buttons)
    this.at = [innerWidth / 2, innerHeight / 2]; // the pointer, in window pixels
    this.frameMove = [0, 0]; this.lastMove = [0, 0]; // locked movement this frame, and the last frame's (GetMouseDelta)
    this.last = 'None'; this.current = null; this.override = null; this.saved = 'Default'; this.lockAt = null;
    dm.hooks.input = this;
    dm.hooks.typing = () => this.typing(); // (web/inputactions.js: keys typed into a TextBox don't reach actions)
    this.pads = new Gamepads(); this.padObjs = new Map(); this.navPads = new Map(); // ('Gamepad1|ButtonA' -> InputObject; type -> navigation on)
    controls.pad = dt => this.padControl(dt);
    const cap = { capture: true };
    addEventListener('keydown', e => this.key(e, true), cap);
    addEventListener('keyup', e => this.key(e, false), cap);
    addEventListener('pointerdown', e => this.pointer(e, 'down'), cap);
    addEventListener('pointermove', e => this.pointer(e, 'move'), cap);
    addEventListener('pointerup', e => this.pointer(e, 'up'), cap);
    addEventListener('pointercancel', e => this.pointer(e, 'up'), cap);
    addEventListener('wheel', e => this.wheel(e), { capture: true, passive: true });
    addEventListener('blur', () => { this.endAll(); this.fireSvc('WindowFocusReleased', []); });
    addEventListener('focus', () => this.fireSvc('WindowFocused', []));
    addEventListener('pointerout', e => { if (e.pointerType === 'mouse' && !e.relatedTarget) { this.out = true; this.hoverAt(-1e9, -1e9, false, []); } }, cap);
    addEventListener('pointerover', e => { if (e.pointerType === 'mouse') this.out = false; }, cap);
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== canvas) this.lockAt = null; });
    dm.watch((inst, key) => { if (inst === this.svc && (key === 'MouseBehavior' || key === 'MouseIconEnabled')) this.applyBehavior(); });
    const touch = !!controls.isTouch, s = this.service();
    Object.assign(s.props, { TouchEnabled: touch, KeyboardEnabled: !touch, MouseEnabled: !touch, PreferredInput: touch ? 'Touch' : 'KeyboardAndMouse' }); // (OURS: a touch device has no keyboard or mouse)
  }
  service() { return this.svc || (this.svc = this.dm.service('UserInputService')); }
  fireSvc(ev, args) { this.dm.fire(this.service(), ev, args); }
  // InputBegan / InputChanged / InputEnded: through ContextActionService first when an action is bound to that input
  // (its Luau side runs the actions, then fires the service's event: datamodel.js UserInputService.__FireInput).
  fireInput(ev, o, processed) {
    const cas = this.dm.services.ContextActionService, b = cas && cas.bound, P = o.props, type = en(P.UserInputType);
    const bound = b && b.size && (type === 'Keyboard' ? b.has('K:' + en(P.KeyCode)) : b.has('T:' + type) || (/^Gamepad/.test(type) && b.has('K:' + en(P.KeyCode)))); // (a gamepad's input: by its KeyCode or its pad)
    if (bound) this.dm.fire(cas, '__Input', [ev, o, processed]);
    else this.fireSvc(ev, [o, processed]);
  }
  // A key an action sank doesn't move the character (as Roblox's own control scripts, themselves bound actions, don't
  // hear it): runtime/controls.js asks casSunk.
  casSink(kc, ev, sunk) { if ((ev === 'InputBegan' || ev === 'InputChanged') && sunk) this.casSunk.add(kc); else if (ev === 'InputEnded' || ev === 'InputChanged') this.casSunk.delete(kc); if (ev === 'InputBegan' && sunk && this.lockPress && this.lockPress.kc === kc) this.lockPress.sunk = true; } // (a stick: only InputChanged, sunk or not)
  behavior() { return en(this.service().props.MouseBehavior) || 'Default'; }
  sensitivity() { return Math.min(10, Math.max(0, +this.service().props.MouseDeltaSensitivity || 0)); }
  obj(type, key = 'None') { const o = new Instance(this.dm, 'InputObject'); Object.assign(o.props, { UserInputType: type, KeyCode: key, UserInputState: 'Begin' }); return o; }
  set(o, props) { for (const [k, v] of Object.entries(props)) this.dm.set(o, k, v); }
  pos(x, y, z = 0) { return new V3(x, y - INSET, z); }
  // The input being handled now: a TextBox it makes let go hears it (TextBox.FocusLost's second argument).
  get focusInput() { return this.current; }
  began(o, processed) { this.current = o; queueMicrotask(() => { if (this.current === o) this.current = null; }); this.lastType(o.props.UserInputType); }
  lastType(t) {
    if (t === this.last) return; this.last = t; const p = this.service().props;
    const want = /^Gamepad/.test(t) ? 'Gamepad' : !this.controls.isTouch && t !== 'Touch' ? 'KeyboardAndMouse' : null;
    if (want && en(p.PreferredInput) !== want) { p.PreferredInput = want; this.fireSvc('Changed', ['PreferredInput']); } this.fireSvc('LastInputTypeChanged', [new EnumItem('UserInputType', t, ENUMS.UserInputType[t])]); }
  // The page's own UI took this event: anything but the 3D view under it.
  overUi(e) { const t = e.target; return !!t && t !== this.canvas && t !== document.body && t !== document.documentElement && t !== window; }
  // The GuiObjects under a window point (runtime/gui.js hitTest) hear the input too (GuiObject.InputBegan/Changed/Ended).
  guiAt(x, y) { return this.gui && this.gui.hitTest ? this.gui.hitTest(x, y) : []; }
  fireGui(list, ev, args) { for (const g of list) if (!g.destroyed) this.dm.fire(g, ev, args); }
  // The mouse over GuiObjects: MouseEnter / MouseLeave(x, y) as the set under it changes, MouseMoved(x, y) as it moves
  // over them (window pixels, "screen coordinates that include" the inset).
  hoverAt(x, y, moved, hits = this.guiAt(x, y)) {
    if (this.controls.isTouch) return;
    const now = new Set(hits), was = this.hovered || new Set(), X = Math.round(x), Y = Math.round(y);
    for (const g of was) if (!now.has(g) && !g.destroyed) this.dm.fire(g, 'MouseLeave', [X, Y]);
    for (const g of now) if (!was.has(g)) this.dm.fire(g, 'MouseEnter', [X, Y]);
    if (moved) this.fireGui(now, 'MouseMoved', [X, Y]);
    this.hovered = now;
  }
  typing() { const a = document.activeElement; return !!this.dm.focusedTextBox || (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA')) || !!(this.menu && this.menu.open); }

  // An input let go in the frame it went down (a quick tap or click, or a slow frame) is let go a frame later: scripts
  // hear input in the frame after it happens (luau/lib_callbacks.h, UserInputService's events) and must see it held,
  // its InputObject's UserInputState Begin, then (OURS: Roblox runs those handlers in its input step, before the
  // release). Whatever comes after it waits its turn behind it, in order (late(); update() plays them).
  late(kind, e, arg) {
    if (this.replaying) return false;
    const q = this.lateQ || (this.lateQ = []);
    if (!q.length && !this.releasesNew(kind, e, arg)) return false;
    q.push({ kind, arg, tick: this.tick || 0, e: { code: e.code, repeat: e.repeat, target: e.target, type: e.type, pointerType: e.pointerType, pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, movementX: e.movementX, movementY: e.movementY, buttons: e.buttons } });
    return true;
  }
  // Does this event let go of something that went down this frame?
  releasesNew(kind, e, arg) {
    const now = this.tick || 0, fresh = o => o && o.downTick === now;
    if (kind === 'key') return !arg && fresh(this.keys.get(KEYCODES[e.code]));
    if (e.pointerType === 'touch' || e.pointerType === 'pen') { const t = arg === 'up' && this.touches.get(e.pointerId); return !!t && fresh(t.obj); }
    if (e.pointerType !== 'mouse') return false;
    for (const [bit, type] of BUTTONS) if ((this.mask & bit) && !(e.buttons & bit) && fresh(this.buttons.get(type))) return true;
    return false;
  }
  key(e, down) {
    const kc = KEYCODES[e.code];
    if (!kc || (down && e.repeat)) return;
    if (this.late('key', e, down)) return;
    const processed = this.typing() || e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA');
    if (this.dm.hooks.prompts && (!down || !this.keys.has(kc))) this.dm.hooks.prompts.key(kc, down, processed); // (a shown ProximityPrompt's key: runtime/prompts.js)
    if (this.dm.hooks.inputActions && (!down || !this.keys.has(kc))) this.dm.hooks.inputActions.key(kc, down ? 1 : 0); // (the Input Action System: web/inputactions.js)
    if (down) {
      if (this.keys.has(kc)) return;
      const o = this.obj('Keyboard', kc);
      o.downTick = this.tick || 0;
      this.keys.set(kc, o); this.began(o, processed);
      this.fireInput('InputBegan', o, processed);
      if (!this.controls.isTouch) this.fireGui(this.guiAt(...this.mouseAt()), 'InputBegan', [o]); // (OURS: a key goes to the GuiObjects under the mouse)
      if (kc === 'Space' && !processed) this.fireSvc('JumpRequest', []);
      if (!processed) this.mouseKey('KeyDown', kc);
      if ((kc === 'LeftShift' || kc === 'RightShift') && !processed) this.lockPress = { kc, frames: 0 }; // (Shift-lock: decided in update)
    } else {
      const o = this.keys.get(kc);
      if (!o) return;
      this.keys.delete(kc); this.current = o;
      this.set(o, { UserInputState: 'End' });
      this.fireInput('InputEnded', o, processed);
      if (!this.controls.isTouch) this.fireGui(this.guiAt(...this.mouseAt()), 'InputEnded', [o]);
      if (!processed) this.mouseKey('KeyUp', kc);
    }
  }
  // The deprecated Mouse.KeyDown/KeyUp(key): the key as one character, its KeyCode's value's low byte, so a letter is
  // itself in lower case, Return "\r", and the keys past 255 fold down as Roblox's did (LeftShift 304 is "0", Up 273
  // is "\17"; the docs: "Some keys generate the same string as other keys"). Not while typing in a TextBox.
  mouseKey(ev, kc) {
    const pl = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, m = pl && pl.mouse;
    if (m) this.dm.fire(m, ev, [String.fromCharCode(ENUMS.KeyCode[kc] % 256)]);
  }
  pointer(e, phase) {
    if (this.late('pointer', e, phase)) return;
    if (e.pointerType === 'touch' || e.pointerType === 'pen') return this.touch(e, phase);
    if (e.pointerType !== 'mouse') return;
    const processed = this.overUi(e);
    if (!document.pointerLockElement) this.at = [e.clientX, e.clientY];
    if (phase === 'down' && this.behavior() !== 'Default' && this.wantsLock() && !document.pointerLockElement && e.target === this.canvas) this.lock();
    // Movement first, then the buttons that changed (a second button pressed with one held comes as a move).
    if (phase === 'move' || e.movementX || e.movementY) {
      const mx = e.movementX || 0, my = e.movementY || 0, locked = this.behavior() !== 'Default', k = this.sensitivity();
      if (locked) { this.frameMove[0] += mx; this.frameMove[1] += my; }
      if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.mouseMove(mx, my, ...this.mouseAt()); // (MouseDelta, MousePosition)
      const m = this.moveObj || (this.moveObj = this.obj('MouseMovement'));
      const [x, y] = this.mouseAt();
      this.set(m, { UserInputState: 'Change', Position: this.pos(x, y), Delta: locked ? new V3(mx * k, my * k, 0) : new V3(0, 0, 0) });
      this.lastType('MouseMovement');
      this.fireInput('InputChanged', m, processed);
      const hits = this.guiAt(x, y);
      this.fireGui(hits, 'InputChanged', [m]); this.hoverAt(x, y, true, hits);
      if (locked && this.turnsCamera()) this.camera.turn(-mx * k * ROT, my * k * ROT * ROT_Y);
    }
    const mask = e.buttons;
    for (const [bit, type] of BUTTONS) {
      const was = this.mask & bit, is = mask & bit, [x, y] = this.mouseAt();
      if (is && !was) {
        const o = this.obj(type); o.props.Position = this.pos(x, y); o.downTick = this.tick || 0;
        this.buttons.set(type, o); this.began(o, processed);
        if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.key(MOUSE_KC[type], 1);
        this.fireInput('InputBegan', o, processed); this.fireGui(this.guiAt(x, y), 'InputBegan', [o]);
      } else if (was && !is) {
        const o = this.buttons.get(type); this.buttons.delete(type);
        if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.key(MOUSE_KC[type], 0);
        if (o) { this.current = o; this.set(o, { UserInputState: 'End', Position: this.pos(x, y) }); this.fireInput('InputEnded', o, processed); this.fireGui(this.guiAt(x, y), 'InputEnded', [o]); }
      }
    }
    this.mask = mask;
  }
  touch(e, phase) {
    const id = e.pointerId, x = e.clientX, y = e.clientY;
    if (phase === 'down') {
      const c = this.controls, jump = c.jumpBtn && c.jumpBtn.contains(e.target);
      const processed = this.overUi(e) || jump || (c.isTouch && c.wouldStick && c.wouldStick(x, y));
      const o = this.obj('Touch'); o.props.Position = this.pos(x, y); o.downTick = this.tick || 0;
      this.touches.set(id, { obj: o, x, y, t: performance.now(), processed, world: !processed });
      if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.touch([...this.touches.keys()].indexOf(id), x, y); // (TouchPosition, by PointerIndex)
      this.began(o, processed);
      this.fireInput('InputBegan', o, processed); this.fireSvc('TouchStarted', [o, processed]); this.fireGui(this.guiAt(x, y), 'InputBegan', [o]);
      if (jump) this.fireSvc('JumpRequest', []);
      return;
    }
    const s = this.touches.get(id);
    if (!s) return;
    const o = s.obj, p = o.props.Position, now = this.pos(x, y);
    if (phase === 'move') {
      if (now.x === p.x && now.y === p.y) return;
      this.set(o, { UserInputState: 'Change', Delta: new V3(now.x - p.x, now.y - p.y, 0), Position: now });
      if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.touch([...this.touches.keys()].indexOf(id), x, y);
      this.fireInput('InputChanged', o, s.processed); this.fireSvc('TouchMoved', [o, s.processed]); this.fireGui(this.guiAt(x, y), 'InputChanged', [o]);
      return;
    }
    if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.touch([...this.touches.keys()].indexOf(id), null);
    this.touches.delete(id); this.current = o;
    this.set(o, { UserInputState: 'End', Delta: new V3(now.x - p.x, now.y - p.y, 0), Position: now });
    const hits = this.guiAt(x, y);
    this.fireInput('InputEnded', o, s.processed); this.fireSvc('TouchEnded', [o, s.processed]); this.fireGui(hits, 'InputEnded', [o]);
    if (e.type !== 'pointercancel' && (performance.now() - s.t) / 1000 <= TAP_TIME && Math.hypot(x - s.x, y - s.y) <= TAP_SLOP) {
      this.fireSvc('TouchTap', [[new V2(now.x, now.y)], s.processed]); this.fireGui(hits, 'TouchTap', [[new V2(now.x, now.y)]]);
      if (s.world) this.fireSvc('TouchTapInWorld', [new V2(now.x, now.y), false]);
    }
  }
  wheel(e) {
    if (!e.deltaY) return;
    const processed = this.overUi(e), z = e.deltaY < 0 ? 1 : -1, [x, y] = this.mouseAt();
    const o = this.obj('MouseWheel'); Object.assign(o.props, { UserInputState: 'Change', Position: this.pos(x, y, z) });
    this.lastType('MouseWheel');
    this.fireInput('InputChanged', o, processed);
    this.fireSvc('PointerAction', [z, new V2(0, 0), 0, processed]);
    const hits = this.guiAt(x, y);
    this.fireGui(hits, 'InputChanged', [o]); this.fireGui(hits, z > 0 ? 'MouseWheelForward' : 'MouseWheelBackward', [Math.round(x), Math.round(y)]);
  }
  endAll() {
    for (const [kc, o] of this.keys) { this.set(o, { UserInputState: 'End' }); this.fireInput('InputEnded', o, false); }
    for (const [, o] of this.buttons) { this.set(o, { UserInputState: 'End' }); this.fireInput('InputEnded', o, false); }
    this.keys.clear(); this.buttons.clear(); this.mask = 0; this.lateQ = [];
  }

  // Where the Mouse is (window pixels): the centre when LockCenter, held where it was when locked, else the pointer.
  mouseAt() {
    const b = this.behavior();
    if (b === 'LockCenter') return [innerWidth / 2, innerHeight / 2];
    if (b === 'LockCurrentPosition' && this.lockAt) return this.lockAt;
    return this.at;
  }
  // The browser's pointer is locked for a script's lock or first person, not for the right-drag (OURS).
  wantsLock() { const b = this.behavior(); return b !== 'Default' && !this.modalFree && !(this.override === 'LockCurrentPosition' && b === 'LockCurrentPosition' && this.saved === 'Default'); }
  // GuiButton.Modal (classes/GuiButton.yaml): "If true while the GUI element is visible, the mouse will not be locked
  // unless the right mouse button is down." MouseBehavior keeps its value; only the lock lets go (OURS: looked at once a
  // frame, and only while something locks the mouse).
  modalShown() {
    const pl = this.dm.service('Players').props.LocalPlayer, pg = pl && pl.children.find(c => c.ClassName === 'PlayerGui');
    if (!pg) return false;
    const shown = i => { for (let p = i; p; p = p.parent) { if (p === pg) return true; if (p.props.Visible === false || ((p.ClassName === 'ScreenGui' || p.ClassName === 'GuiMain') && p.props.Enabled === false)) return false; } return false; };
    const walk = i => { for (const c of i.children) { if (c.props.Modal === true && 'AutoButtonColor' in c.props && shown(c)) return true; if (walk(c)) return true; } return false; };
    return walk(pg);
  }
  turnsCamera() { return this.wantsLock() && !(this.camSync && this.camSync.scriptable()); }
  lock() {
    if (!this.canvas.requestPointerLock) return;
    try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* (no gesture yet: the next press asks again) */ }
  }
  applyBehavior() {
    const b = this.behavior();
    if (b !== 'Default' && !this.lockAt) this.lockAt = this.at.slice();
    if (b === 'Default') this.lockAt = null;
    if (this.wantsLock()) { if (!document.pointerLockElement) this.lock(); }
    else if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.cursor();
  }
  cursor() {
    const hide = this.service().props.MouseIconEnabled === false;
    this.canvas.classList.toggle('cs-nocursor', hide);
    if (!this.cursorCss) { this.cursorCss = document.createElement('style'); this.cursorCss.textContent = '.cs-nocursor{cursor:none !important}'; document.head.appendChild(this.cursorCss); }
  }
  // CameraUtils.setMouseBehaviorOverride / restoreMouseBehavior (Roblox's camera scripts), word for word.
  setOverride(v) { const p = this.service().props; if (en(p.MouseBehavior) !== this.override) this.saved = en(p.MouseBehavior); if (en(p.MouseBehavior) !== v) this.dm.set(this.svc, 'MouseBehavior', v); this.override = v; }
  restore() { const p = this.service().props; if (this.override && en(p.MouseBehavior) === this.override) this.dm.set(this.svc, 'MouseBehavior', this.saved); this.override = null; }

  // Each frame, before scripts: the camera's mouse behaviour; the frame's locked movement becomes GetMouseDelta's;
  // the Mouse held where the lock holds it.
  update() {
    this.tick = (this.tick || 0) + 1;
    if (this.lateQ && this.lateQ.length && this.tick - this.lateQ[0].tick >= 2) {
      const q = this.lateQ; this.lateQ = []; this.replaying = true;
      try { for (const u of q) { if (u.kind === 'key') this.key(u.e, u.arg); else this.pointer(u.e, u.arg); } } finally { this.replaying = false; }
    }
    const scriptable = !!(this.camSync && this.camSync.scriptable()), firstPerson = this.camera.z < 1 && !scriptable;
    // Shift-lock (Roblox's MouseLockController): available on keyboard and mouse while the Player's DevEnableMouseLock is
    // on, UserGameSettings.ControlMode is MouseLockSwitch, and neither ComputerMovementMode ClickToMove nor
    // DevComputerMovementMode Scriptable; LeftShift or RightShift toggles it, unless a ContextActionService action sank
    // the press (its Luau side runs later in the frame, so the press is decided a frame on; OURS: any action that sinks
    // it, where Roblox's own is bound at Medium priority and a game's later binding at that priority wins).
    const avail = this.mouseLockAvailable();
    if (this.lockPress && ++this.lockPress.frames > 1) { const p = this.lockPress; this.lockPress = null; if (avail && !p.sunk) this.mouseLocked = !this.mouseLocked; }
    if (!avail) this.mouseLocked = false;
    this.camera.mouseLocked = !!this.mouseLocked;
    // The mouse icon (UserInputService.MouseIcon, else the Mouse's Icon): over the 3D view the cursor (its centre where
    // it points, as the docs say); off a ClickDetector (runtime/mouse.js) and not over GUI buttons and boxes (their own
    // cursors), as Roblox's are. Locked at the centre, it's drawn there; Shift-lock with none draws our mark.
    const icon = this.iconUrl(), css = icon ? this.iconCss(icon) : '';
    if (this.mouse) { this.mouse.iconCss = css; if (!this.mouse.hovered && this.canvas.style.cursor !== css) this.canvas.style.cursor = css; }
    const centred = this.behavior() === 'LockCenter' || firstPerson || (this.mouseLocked && !scriptable);
    this.lockMark(this.service().props.MouseIconEnabled !== false && centred && (icon ? 'icon' : this.mouseLocked && !firstPerson && !scriptable ? 'ring' : null), icon);
    if (firstPerson || (this.mouseLocked && !scriptable)) this.setOverride('LockCenter');
    else if (this.controls.rmbDown) this.setOverride('LockCurrentPosition');
    else this.restore();
    const free = this.behavior() !== 'Default' && !this.controls.rmbDown && this.modalShown();
    if (free !== !!this.modalFree) { this.modalFree = free; this.applyBehavior(); }
    else if (free && document.pointerLockElement === this.canvas) document.exitPointerLock(); // (a lock granted late)
    this.lastMove = this.frameMove; this.frameMove = [0, 0];
    if (this.mouse) this.mouse.pin = this.behavior() === 'Default' ? null : this.mouseAt();
    if (!this.out && this.hovered) this.hoverAt(...this.mouseAt(), false); // (the GUI changed under a still mouse)
    this.pollPads();
    if (this.dm.hooks.inputActions) this.dm.hooks.inputActions.step(); // (MouseDelta for this frame: web/inputactions.js)
  }

  mouseLockAvailable() {
    const P = this.dm.services.Players, pl = P && P.props.LocalPlayer, g = this.dm.userGameSettings && this.dm.userGameSettings();
    if (!pl || !g) return false;
    return en(this.service().props.PreferredInput) === 'KeyboardAndMouse' && pl.props.DevEnableMouseLock !== false && en(g.props.ControlMode) === 'MouseLockSwitch'
      && en(g.props.ComputerMovementMode) !== 'ClickToMove' && en(pl.props.DevComputerMovementMode) !== 'Scriptable';
  }
  // The icon's URL (one this page can load: Roblox's asset ids can't be fetched here), or ''.
  iconUrl() {
    const u = this.service().props.MouseIcon, pl = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, m = pl && pl.mouse;
    const url = u || (m && m.props.Icon) || '';
    return url && !/^rbxasset/.test(url) ? url : '';
  }
  // Its CSS cursor, the hotspot its centre once its size is known (CSS cursors over 128 pixels fall back to the arrow).
  iconCss(url) {
    const sizes = this.iconSizes || (this.iconSizes = new Map());
    if (!sizes.has(url)) { sizes.set(url, null); const im = new Image(); im.onload = () => sizes.set(url, { w: im.naturalWidth, h: im.naturalHeight }); im.src = url; }
    const s = sizes.get(url);
    return s ? `url(${JSON.stringify(url)}) ${Math.round(s.w / 2)} ${Math.round(s.h / 2)}, auto` : 'auto';
  }
  // What's drawn at the screen's centre while the mouse is locked there: the icon, or Shift-lock's mark (ours,
  // runtime/uikit.js's colours: a coral ring round an ink dot; Roblox draws its own cursor image there), or nothing.
  lockMark(kind, url) {
    const on = !!kind;
    if (this.markImg) { const show = kind === 'icon'; this.markImg.style.display = show ? 'block' : 'none'; if (show && this.markImg.src !== new URL(url, location.href).href) this.markImg.src = url; }
    else if (kind === 'icon') {
      const im = this.markImg = document.createElement('img');
      Object.assign(im.style, { position: 'fixed', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none', zIndex: '40' });
      im.src = url; document.body.appendChild(im);
    }
    if (kind === 'icon') { if (this.mark) this.mark.style.display = 'none'; return; }
    if (!this.mark) {
      if (!on) return;
      const m = this.mark = document.createElement('div');
      Object.assign(m.style, { position: 'fixed', left: '50%', top: '50%', width: '14px', height: '14px', margin: '-7px 0 0 -7px', borderRadius: '50%', border: `2px solid ${UI.accent}`, boxSizing: 'border-box', pointerEvents: 'none', zIndex: '40', display: 'none' });
      const dot = document.createElement('div');
      Object.assign(dot.style, { position: 'absolute', left: '50%', top: '50%', width: '4px', height: '4px', margin: '-2px 0 0 -2px', borderRadius: '50%', background: UI.ink });
      m.appendChild(dot); document.body.appendChild(m);
    }
    this.mark.style.display = on ? 'block' : 'none';
  }

  // ---- gamepads (runtime/gamepad.js)
  padType(t) { return new EnumItem('UserInputType', t, ENUMS.UserInputType[t]); }
  // A pad's one InputObject for a button or stick (GetGamepadState's, InputBegan's and the rest).
  padObj(t, kc) {
    const k = t + '|' + kc;
    let o = this.padObjs.get(k);
    if (!o) { o = this.obj(t, kc); Object.assign(o.props, { UserInputState: 'None', Position: new V3(0, 0, 0), Delta: new V3(0, 0, 0) }); this.padObjs.set(k, o); }
    return o;
  }
  // The pad the default controls follow: the lowest connected (Roblox's GetHighestPriorityGamepad).
  activePad() { return this.pads.types()[0] || null; }
  pollPads() {
    const r = this.pads.poll();
    for (const t of this.pads.types()) this.pads.rumble(t, this.dm.clock || 0); // (a motor left on keeps rumbling)
    if (!r.connected.length && !r.disconnected.length && !r.began.length && !r.ended.length && !r.changed.length) return;
    // (while a GuiObject is selected, the buttons and stick that drive the selection are the GUI's: game-processed)
    const navKey = kc => /^(ButtonA|ButtonB|DPad|Thumbstick1)/.test(kc) && this.navigating();
    const typing = this.typing();
    for (const t of r.connected) { if (!this.navPads.has(t)) this.navPads.set(t, true); this.fireSvc('GamepadConnected', [this.padType(t)]); }
    for (const [t, kc, z] of r.began) {
      const o = this.padObj(t, kc), processed = typing || navKey(kc);
      this.set(o, { UserInputState: 'Begin', Position: new V3(0, 0, z), Delta: new V3(0, 0, z) });
      this.began(o, processed);
      if (this.dm.hooks.inputActions && t === this.activePad()) this.dm.hooks.inputActions.key(kc, kc === 'ButtonL2' || kc === 'ButtonR2' ? z : 1);
      this.fireInput('InputBegan', o, processed);
      if (kc === 'ButtonA' && !processed && t === this.activePad() && !this.navigating()) this.fireSvc('JumpRequest', []);
      if (this.onPadButton && t === this.activePad()) this.onPadButton(kc, true, processed || (this.casSunk && this.casSunk.has(kc)));
      if (this.dm.hooks.prompts && t === this.activePad() && !navKey(kc)) this.dm.hooks.prompts.padButton(kc, true, typing); // (a shown prompt's GamepadKeyCode)
    }
    for (const [t, kc, pos, d] of r.changed) {
      const o = this.padObj(t, kc), processed = typing || navKey(kc);
      this.set(o, { UserInputState: 'Change', Position: new V3(...pos), Delta: new V3(...d) });
      this.lastType(t);
      const iaH = this.dm.hooks.inputActions;
      if (iaH && t === this.activePad()) { if (kc === 'Thumbstick1' || kc === 'Thumbstick2') iaH.stick(kc, pos[0], pos[1]); else iaH.key(kc, pos[2]); }
      this.fireInput('InputChanged', o, processed);
    }
    for (const [t, kc] of r.ended) {
      const o = this.padObj(t, kc), processed = typing || navKey(kc);
      this.current = o;
      this.set(o, { UserInputState: 'End', Position: new V3(0, 0, 0), Delta: new V3(0, 0, 0) });
      this.fireInput('InputEnded', o, processed);
      const iaE = this.dm.hooks.inputActions;
      if (iaE) { if (kc === 'Thumbstick1' || kc === 'Thumbstick2') iaE.stick(kc, 0, 0); else iaE.key(kc, 0); }
      if (this.onPadButton && (t === this.activePad() || r.disconnected.includes(t))) this.onPadButton(kc, false, processed);
      if (this.dm.hooks.prompts && (t === this.activePad() || r.disconnected.includes(t))) this.dm.hooks.prompts.padButton(kc, false, typing);
    }
    for (const t of r.disconnected) {
      for (const k of [...this.padObjs.keys()]) if (k.startsWith(t + '|')) this.padObjs.delete(k);
      this.navPads.delete(t);
      this.fireSvc('GamepadDisconnected', [this.padType(t)]);
    }
    this.service().props.GamepadEnabled = this.pads.types().length > 0;
  }
  // A GuiObject selected for gamepad navigation (runtime/guinav.js; play.js sets navActive).
  navigating() { return !!(this.navActive && this.navActive()); }
  // HapticService's (datamodel.js): a connected pad's motors.
  vibrationSupported(t) { return !!this.pads.actuator(t); }
  motorSupported(t, m) { return this.pads.motorSupported(t, m); }
  setMotor(t, m, v) { this.pads.setMotor(t, m, v, this.dm.clock || 0); }
  getMotor(t, m) { return this.pads.getMotor(t, m); }
  // For runtime/controls.js each frame: the active pad's move (Thumbstick1 past its dead zone), jump (ButtonA held) and
  // camera stick, unless an action sank them or the page's UI has the input.
  padControl() {
    const t = this.activePad();
    if (!t || this.typing()) return null;
    const sunk = kc => this.casSunk && this.casSunk.has(kc);
    if (this.onPadStick && this.onPadStick(this.pads.stick(t, 'Thumbstick1'))) return { move: [0, 0], jump: false, look: sunk('Thumbstick2') ? [0, 0] : this.pads.stick(t, 'Thumbstick2') }; // (the stick moves the GUI selection)
    return { move: sunk('Thumbstick1') ? [0, 0] : moveStick(this.pads.stick(t, 'Thumbstick1')), jump: !sunk('ButtonA') && this.pads.isDown(t, 'ButtonA'), look: sunk('Thumbstick2') ? [0, 0] : this.pads.stick(t, 'Thumbstick2') };
  }
  // What the service's gamepad methods ask (datamodel.js UserInputService).
  connectedPads() { return this.pads.types(); }
  padState(t) { return this.pads.types().includes(t) ? [...PAD_BUTTONS, ...PAD_STICKS].map(kc => this.padObj(t, kc)) : []; }
  padDown(t, kc) { return this.pads.isDown(t, kc); }
  padKeyCodes(t) { return this.pads.types().includes(t) ? [...PAD_BUTTONS, ...PAD_STICKS] : []; }
  navigationPads() { return this.pads.types().filter(t => this.navPads.get(t) !== false); }
  setNavigationPad(t, on) { if (this.pads.types().includes(t)) this.navPads.set(t, !!on); }

  // ---- what the service's methods ask (datamodel.js)
  isKeyDown(kc) { return this.keys.has(kc === 'Unknown' ? 'None' : kc); }
  keysPressed() { return [...this.keys.values()]; }
  isButtonDown(t) { return this.buttons.has(t); }
  buttonsPressed() { return [...this.buttons.values()]; }
  mouseLocation() { const [x, y] = this.mouseAt(); return new V2(x, y); }
  mouseDelta() { if (this.behavior() === 'Default') return new V2(0, 0); const k = this.sensitivity(); return new V2(this.lastMove[0] * k, this.lastMove[1] * k); }
  lastInputType() { return this.last; }
  modifierDown(m) { return (MODIFIERS[m] || []).some(k => this.keys.has(k)); }
}
