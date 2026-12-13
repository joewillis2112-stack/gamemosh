// HapticEffects played on the device (web/datamodel.js HapticEffect; classes/HapticEffect.yaml), stepped each frame:
// - each playing effect's waveform (datamodel hapticKeys) sampled at the milliseconds since Play (web/curves.js);
//   Looped starts it again at its last key; otherwise at its end it stops and Ended fires;
// - the strongest of them on each gamepad's Large and Small motors (the Gamepad API's "dual-rumble", a short effect
//   played again each frame while one is on; runtime/gamepad.js), weighed by Position and Radius (datamodel's note);
// - a phone without a pad: navigator.vibrate for as long as the waveform is above a quarter (OURS: phones vibrate on
//   or off).
import { hapticKeys } from '../datamodel.js';
import { floatAt } from '../curves.js';

// A motor's weight for an effect: full within Radius of Position, fading to nothing a Radius further (OURS).
const MOTOR_X = { Large: -0.5, Small: 0.5 };
function weight(fx, motor) {
  const P = fx.props, r = Math.max(0, +P.Radius || 0), d = Math.hypot(P.Position.x - MOTOR_X[motor], P.Position.y);
  return r <= 0 ? 0 : Math.max(0, Math.min(1, 2 - d / r));
}

export class Haptics {
  constructor(dm, pads) { Object.assign(this, { dm, pads, last: '', vibrated: new WeakSet(), log: [] }); }
  update() {
    const dm = this.dm, now = dm.clock || 0, set = dm.haptics;
    let large = 0, small = 0;
    if (set) for (const fx of [...set]) {
      if (fx.destroyed || fx.hapticStart == null) { set.delete(fx); continue; }
      const keys = hapticKeys(fx), end = keys.length ? keys[keys.length - 1].t : 0;
      let ms = (now - fx.hapticStart) * 1000;
      if (ms > end) {
        if (fx.props.Looped && end > 0) { fx.hapticStart = now - ((ms % end) / 1000); ms %= end; }
        else { set.delete(fx); fx.hapticStart = null; dm.fire(fx, 'Ended', []); continue; }
      }
      const v = Math.max(0, Math.min(1, floatAt(keys, ms) ?? 0));
      large = Math.max(large, v * weight(fx, 'Large')); small = Math.max(small, v * weight(fx, 'Small'));
      if (!this.vibrated.has(fx) && typeof navigator !== 'undefined' && navigator.vibrate && !this.padActuator()) {
        this.vibrated.add(fx);
        const on = keys.filter(k => k.v >= 0.25).length ? end : 0;
        if (on) try { navigator.vibrate(Math.max(10, Math.round(on))); } catch { /* (no vibrator) */ }
      }
    }
    large = Math.round(large * 1000) / 1000; small = Math.round(small * 1000) / 1000; // (what's sent; a trace is nothing)
    const key = `${large},${small}`;
    if (key === this.last && !(large || small)) return;
    this.last = key;
    for (const type of this.pads.pads.keys()) {
      const a = this.pads.actuator(type);
      if (!a || !a.playEffect) continue;
      try {
        if (large || small) a.playEffect('dual-rumble', { startDelay: 0, duration: 100, strongMagnitude: large, weakMagnitude: small });
        else if (a.reset && !Object.values((this.pads.pads.get(type) || {}).motors || {}).some(m => m > 0)) a.reset(); // (HapticService's own motors kept)
      } catch { /* (a pad that refuses: nothing) */ }
    }
    this.log.push(key);
    if (this.log.length > 600) this.log.splice(0, 300);
  }
  padActuator() { for (const t of this.pads.pads.keys()) if (this.pads.actuator(t)) return true; return false; }
}
