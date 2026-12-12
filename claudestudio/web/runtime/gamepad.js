// Gamepads (classes/UserInputService.yaml: GamepadEnabled, GetConnectedGamepads, GetGamepadState, IsGamepadButtonDown,
// GamepadSupports, GetSupportedGamepadKeyCodes, the navigation gamepads, GamepadConnected / GamepadDisconnected;
// InputObject.yaml), read from the browser's Gamepad API each frame. A pad in the "standard" layout (W3C Gamepad,
// §Remapping) is Gamepad1..8 by its index; its buttons and sticks are Roblox's KeyCodes:
//   0 ButtonA, 1 ButtonB, 2 ButtonX, 3 ButtonY, 4 ButtonL1, 5 ButtonR1, 6 ButtonL2, 7 ButtonR2, 8 ButtonSelect,
//   9 ButtonStart, 10 ButtonL3, 11 ButtonR3, 12 DPadUp, 13 DPadDown, 14 DPadLeft, 15 DPadRight;
//   axes 0-1 Thumbstick1, 2-3 Thumbstick2 (the browser's Y is down: Roblox's Position.Y is up).
// A button pressed is an InputObject that Begins and Ends (one object per button, as a key's), its Position.Z the
// trigger's travel for L2 and R2; a stick moved is InputChanged with Position (x, y, 0) and Delta from the last frame.
// This module only reads the pads and says what changed (`poll`); runtime/input.js fires the events and
// runtime/controls.js moves the character and the camera.
export const PAD_BUTTONS = ['ButtonA', 'ButtonB', 'ButtonX', 'ButtonY', 'ButtonL1', 'ButtonR1', 'ButtonL2', 'ButtonR2', 'ButtonSelect', 'ButtonStart', 'ButtonL3', 'ButtonR3', 'DPadUp', 'DPadDown', 'DPadLeft', 'DPadRight'];
export const PAD_STICKS = ['Thumbstick1', 'Thumbstick2'];
const PRESS = 0.5; // (a trigger counts as down past half its travel: OURS)

export class Gamepads {
  constructor(source = () => (typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [])) {
    this.source = source;
    this.pads = new Map(); // 'Gamepad1' -> { index, buttons: Map(KeyCode -> { down, z }), sticks: { Thumbstick1: [x, y], ... } }
  }
  // The pads now: [{ type: 'GamepadN', index, pad }] for each connected one in the standard layout (OURS: others too,
  // read as if they were).
  connected() {
    const out = [];
    let list = [];
    try { list = Array.from(this.source() || []); } catch { list = []; }
    for (const p of list) if (p && p.connected !== false && p.index < 8) out.push({ type: 'Gamepad' + (p.index + 1), index: p.index, pad: p });
    return out;
  }
  // Reads every pad and returns what changed since the last poll:
  // { connected: [type], disconnected: [type], began: [[type, kc, z]], ended: [[type, kc]], changed: [[type, kc, [x, y, z], [dx, dy, dz]]] }.
  poll() {
    const now = this.connected(), seen = new Set(now.map(c => c.type));
    const out = { connected: [], disconnected: [], began: [], ended: [], changed: [] };
    for (const [type, st] of this.pads) if (!seen.has(type)) {
      for (const [kc, b] of st.buttons) if (b.down) out.ended.push([type, kc]);
      this.pads.delete(type); out.disconnected.push(type);
    }
    for (const { type, index, pad } of now) {
      let st = this.pads.get(type);
      if (!st) { st = { index, buttons: new Map(PAD_BUTTONS.map(k => [k, { down: false, z: 0 }])), sticks: { Thumbstick1: [0, 0], Thumbstick2: [0, 0] } }; this.pads.set(type, st); out.connected.push(type); }
      st.pad = pad; // (its vibrationActuator: HapticService)
      const btn = pad.buttons || [];
      PAD_BUTTONS.forEach((kc, i) => {
        const b = btn[i], v = b ? (typeof b === 'number' ? b : +b.value || (b.pressed ? 1 : 0)) : 0, down = b ? (typeof b === 'object' && 'pressed' in b ? !!b.pressed || v >= PRESS : v >= PRESS) : false;
        const s = st.buttons.get(kc), z = (kc === 'ButtonL2' || kc === 'ButtonR2') ? v : (down ? 1 : 0);
        if (down && !s.down) out.began.push([type, kc, z]);
        else if (!down && s.down) out.ended.push([type, kc]);
        else if (down && Math.abs(z - s.z) > 1e-3 && (kc === 'ButtonL2' || kc === 'ButtonR2')) out.changed.push([type, kc, [0, 0, z], [0, 0, z - s.z]]);
        s.down = down; s.z = z;
      });
      const ax = pad.axes || [];
      for (const [k, i] of [['Thumbstick1', 0], ['Thumbstick2', 2]]) {
        const x = +ax[i] || 0, y = -(+ax[i + 1] || 0), was = st.sticks[k];
        if (Math.abs(x - was[0]) > 1e-4 || Math.abs(y - was[1]) > 1e-4) { out.changed.push([type, k, [x, y, 0], [x - was[0], y - was[1], 0]]); st.sticks[k] = [x, y]; }
      }
    }
    return out;
  }
  // HapticService (classes/HapticService.yaml, enums/VibrationMotor.yaml): a pad's motors through the Gamepad API's
  // vibrationActuator, Large and Small as "dual-rumble" (strong, weak), LeftTrigger and RightTrigger as "trigger-rumble"
  // where the pad has it; no hand motors (VR). An effect lasts a second and is played again while a motor is on (OURS).
  actuator(type) { const st = this.pads.get(type); return st && st.pad && st.pad.vibrationActuator || null; }
  motorSupported(type, motor) {
    const a = this.actuator(type); if (!a) return false;
    const fx = Array.isArray(a.effects) ? a.effects : null;
    if (motor === 'Large' || motor === 'Small') return !fx || fx.includes('dual-rumble');
    if (motor === 'LeftTrigger' || motor === 'RightTrigger') return !!fx && fx.includes('trigger-rumble');
    return false;
  }
  setMotor(type, motor, v, now = 0) {
    const st = this.pads.get(type); if (!st) return;
    st.motors = st.motors || {}; st.motors[motor] = Math.max(0, Math.min(1, +v || 0));
    this.rumble(type, now, true);
  }
  getMotor(type, motor) { const st = this.pads.get(type); return st && st.motors && motor in st.motors ? st.motors[motor] : undefined; }
  rumble(type, now, force = false) {
    const st = this.pads.get(type), a = this.actuator(type); if (!st || !a || !st.motors) return;
    const M = st.motors, on = Object.values(M).some(v => v > 0);
    if (!on) { if (st.rumbling) { st.rumbling = false; try { a.reset && a.reset(); } catch { /* (gone) */ } } return; }
    if (!force && st.rumbling && now - st.rumbleAt < 0.8) return;
    st.rumbling = true; st.rumbleAt = now;
    try {
      if ((M.Large || M.Small) && a.playEffect) a.playEffect('dual-rumble', { startDelay: 0, duration: 1000, strongMagnitude: M.Large || 0, weakMagnitude: M.Small || 0 });
      if ((M.LeftTrigger || M.RightTrigger) && this.motorSupported(type, 'LeftTrigger')) a.playEffect('trigger-rumble', { startDelay: 0, duration: 1000, leftTrigger: M.LeftTrigger || 0, rightTrigger: M.RightTrigger || 0 });
    } catch { /* (a pad that refuses: nothing) */ }
  }
  isDown(type, kc) { const st = this.pads.get(type), b = st && st.buttons.get(kc); return !!(b && b.down); }
  stick(type, k) { const st = this.pads.get(type); return st ? st.sticks[k] : [0, 0]; }
  types() { return [...this.pads.keys()].sort((a, b) => this.pads.get(a).index - this.pads.get(b).index); }
}

// Roblox's PlayerModule on the sticks (mashup-research/ROBLOX_GAMEPAD_2026-12-07.md):
// - moving (ControlModule/Gamepad.lua): Thumbstick1's Position as it is, once its length passes 0.2 ("thumbstickDeadzone");
// - the camera (CameraModule/CameraInput.lua): each axis through thumbstickCurve (a 0.1 dead zone, then an exponential of
//   curvature 2), turning at ROTATION_SPEED_GAMEPAD = (1, 0.77) x 4 degrees x 60 per second, times
//   GamepadCameraSensitivity (UNSURE: its default isn't given; OURS 1) and the Y invert value.
export const MOVE_DEADZONE = 0.2;
export const ROTATION_SPEED_GAMEPAD = [4 * Math.PI / 180 * 60, 0.77 * 4 * Math.PI / 180 * 60];
export function moveStick([x, y]) { return Math.hypot(x, y) > MOVE_DEADZONE ? [x, y] : [0, 0]; }
export function thumbstickCurve(x) {
  const K_CURVATURE = 2, K_DEADZONE = 0.1;
  const f = (Math.abs(x) - K_DEADZONE) / (1 - K_DEADZONE), c = (Math.exp(K_CURVATURE * f) - 1) / (Math.exp(K_CURVATURE) - 1);
  return Math.sign(x) * Math.min(1, Math.max(0, c));
}
// The camera's turn this frame from Thumbstick2: [yaw, pitch] in radians (Roblox stores (curve(X), -curve(Y))).
export function cameraTurn([x, y], dt, sensitivity = 1, invertY = 1) {
  return [thumbstickCurve(x) * sensitivity * dt * ROTATION_SPEED_GAMEPAD[0], -thumbstickCurve(y) * invertY * sensitivity * dt * ROTATION_SPEED_GAMEPAD[1]];
}
