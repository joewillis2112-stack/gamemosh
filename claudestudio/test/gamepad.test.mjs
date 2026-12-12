// Gamepads read from the browser's Gamepad API (web/runtime/gamepad.js), with a stand-in pad, and Roblox's PlayerModule
// curves on its sticks (mashup-research/ROBLOX_GAMEPAD_2026-12-07.md):
// - a pad appearing is Gamepad1 (its index + 1), connected once; its buttons in the standard layout are Roblox's
//   KeyCodes, each Beginning once while held and Ending once let go; a trigger reports its travel; a stick moved is a
//   change with Position (x, y up) and Delta; a pad gone ends what it held and is disconnected;
// - moving: Thumbstick1 as it is past a 0.2 dead zone; the camera: 0.1 dead zone, curvature 2, full tilt 240 degrees a second.
import { Gamepads, moveStick, thumbstickCurve, cameraTurn, PAD_BUTTONS } from '../web/runtime/gamepad.js';
const fail = [];
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
let pad = null;
const btns = (on = {}) => PAD_BUTTONS.map(k => ({ pressed: (on[k] ?? 0) >= 0.5, value: on[k] ?? 0 }));
const g = new Gamepads(() => pad ? [null, pad] : []);
check(JSON.stringify(g.poll()) === JSON.stringify({ connected: [], disconnected: [], began: [], ended: [], changed: [] }) && g.types().length === 0, 'no pad: nothing connected');
pad = { index: 1, connected: true, buttons: btns(), axes: [0, 0, 0, 0] };
let r = g.poll();
check(r.connected.join() === 'Gamepad2' && !r.began.length && !r.changed.length, `a pad at index 1 is Gamepad2, connected once (${JSON.stringify(r)})`);
pad.buttons = btns({ ButtonA: 1, ButtonR2: 0.8, DPadLeft: 1 });
r = g.poll();
check(r.began.map(b => b[1]).join() === 'ButtonA,ButtonR2,DPadLeft' && r.began[1][2] === 0.8 && g.isDown('Gamepad2', 'ButtonA'), `pressed: ButtonA, ButtonR2 (its travel 0.8), DPadLeft Begin (${JSON.stringify(r.began)})`);
r = g.poll();
check(!r.began.length && !r.ended.length, 'held: nothing again');
pad.buttons = btns({ ButtonR2: 0.6, DPadLeft: 1 });
r = g.poll();
check(r.ended.map(b => b[1]).join() === 'ButtonA' && r.changed.length === 1 && r.changed[0][1] === 'ButtonR2' && Math.abs(r.changed[0][2][2] - 0.6) < 1e-9, `ButtonA let go Ends; the trigger's travel changes (${JSON.stringify(r)})`);
pad.axes = [0.5, -0.8, 0, 0.3];
r = g.poll();
const t1 = r.changed.find(c => c[1] === 'Thumbstick1'), t2 = r.changed.find(c => c[1] === 'Thumbstick2');
check(t1 && t1[2].join() === '0.5,0.8,0' && t1[3].join() === '0.5,0.8,0' && t2 && t2[2].join() === '0,-0.3,0', `sticks: Position with Y up, Delta from the last frame (${JSON.stringify(r.changed)})`);
pad = null;
r = g.poll();
check(r.disconnected.join() === 'Gamepad2' && r.ended.map(b => b[1]).sort().join() === 'ButtonR2,DPadLeft' && !g.types().length, `the pad gone: what it held Ends, then it's disconnected (${JSON.stringify(r)})`);
check(moveStick([0.1, 0.15]).join() === '0,0' && moveStick([0.3, 0.1]).join() === '0.3,0.1', 'moving: nothing inside 0.2, the stick as it is past it');
check(thumbstickCurve(0.1) === 0 && thumbstickCurve(1) === 1 && Math.abs(thumbstickCurve(0.55) - (Math.exp(1) - 1) / (Math.exp(2) - 1)) < 1e-12 && thumbstickCurve(-1) === -1, 'the camera curve: 0 at the 0.1 dead zone, (e - 1)/(e² - 1) halfway, 1 at full tilt');
const [yaw, pitch] = cameraTurn([1, 1], 1);
check(Math.abs(yaw * 180 / Math.PI - 240) < 1e-9 && Math.abs(pitch * 180 / Math.PI + 0.77 * 240) < 1e-9, `full tilt for a second: ${(yaw * 180 / Math.PI).toFixed(1)} degrees round, ${(pitch * 180 / Math.PI).toFixed(1)} up and down`);
// Vibration (HapticService through the pad's vibrationActuator): Large and Small as dual-rumble, played again while on,
// reset when both are 0; triggers only where the pad has trigger-rumble; GetMotor nothing until set.
const calls = [];
const act = { effects: ['dual-rumble'], playEffect: (k, o) => { calls.push([k, o.strongMagnitude, o.weakMagnitude]); return Promise.resolve('complete'); }, reset: () => { calls.push(['reset']); return Promise.resolve(); } };
const h = new Gamepads(() => [{ index: 0, connected: true, buttons: btns(), axes: [0, 0, 0, 0], vibrationActuator: act }]);
h.poll();
check(h.motorSupported('Gamepad1', 'Large') && h.motorSupported('Gamepad1', 'Small') && !h.motorSupported('Gamepad1', 'LeftTrigger') && !h.motorSupported('Gamepad1', 'LeftHand') && h.getMotor('Gamepad1', 'Large') === undefined, 'motors: Large and Small (dual-rumble), no triggers or hands; GetMotor nothing before SetMotor');
h.setMotor('Gamepad1', 'Large', 0.8, 0); h.setMotor('Gamepad1', 'Small', 0.3, 0.1);
h.rumble('Gamepad1', 0.5); h.rumble('Gamepad1', 1.0);
check(calls.map(c => c.join(':')).join(' ') === 'dual-rumble:0.8:0 dual-rumble:0.8:0.3 dual-rumble:0.8:0.3' && h.getMotor('Gamepad1', 'Small') === 0.3, `SetMotor plays dual-rumble (strong Large, weak Small), again after 0.8 s while on (${calls.map(c => c.join(':')).join(' ')})`);
h.setMotor('Gamepad1', 'Large', 0, 1.1); h.setMotor('Gamepad1', 'Small', 0, 1.2);
check(calls[calls.length - 1][0] === 'reset' && calls.filter(c => c[0] === 'reset').length === 1, 'both at 0: reset, once');
if (fail.length) { console.log(fail.length + ' failed'); process.exit(1); }
console.log('PASS');
