// VehicleSeat.HeadsUpDisplay (classes/VehicleSeat.yaml: "a UI speed bar will be displayed on screen that tells you what
// speed the vehicle is moving at"): while the local player sits in a VehicleSeat with it on, a card at the bottom of
// the screen gives the seat's speed (its AssemblyLinearVelocity, studs/s, rounded) and a bar of it against MaxSpeed,
// with the gear its Throttle gives (forward, reverse, none). Our own look (runtime/uikit.js: paper card, Lexend, the
// coral bar), nothing of Roblox's.
import { UI, injectKit } from './uikit.js';

export class VehicleHud {
  constructor(dm, players, root) {
    Object.assign(this, { dm, players });
    injectKit();
    const el = this.el = document.createElement('div');
    el.className = 'cs-ui cs-ui-card';
    el.id = 'cs-vehicle-hud';
    Object.assign(el.style, { position: 'absolute', left: '50%', bottom: '96px', transform: 'translateX(-50%)', width: '168px', padding: '10px 14px 12px', display: 'none', pointerEvents: 'none', zIndex: '1040' });
    el.innerHTML = `<div style="display:flex;align-items:baseline;gap:6px"><span data-k="speed" style="font-size:28px;font-weight:700;line-height:1;font-variant-numeric:tabular-nums">0</span>`
      + `<span style="font-size:12px;color:${UI.muted};font-weight:500">studs/s</span><span data-k="gear" style="margin-left:auto;min-width:22px;height:22px;font-size:12px" class="cs-ui-badge">N</span></div>`
      + `<div style="margin-top:8px;height:6px;border-radius:3px;background:${UI.line};overflow:hidden"><div data-k="bar" style="height:100%;width:0;background:${UI.accent};border-radius:3px"></div></div>`;
    this.speed = el.querySelector('[data-k=speed]'); this.bar = el.querySelector('[data-k=bar]'); this.gear = el.querySelector('[data-k=gear]');
    root.appendChild(el);
    this.shown = false; this.last = null;
  }

  // Each frame: shown while the player's Humanoid sits in a VehicleSeat with HeadsUpDisplay on.
  update() {
    const hum = this.players.humanoid, seat = hum && !hum.destroyed && !this.players.dead ? hum.props.SeatPart : null;
    const on = !!(seat && !seat.destroyed && seat.ClassName === 'VehicleSeat' && seat.props.HeadsUpDisplay !== false);
    if (on !== this.shown) { this.shown = on; this.el.style.display = on ? 'block' : 'none'; }
    if (!on) return;
    const v = seat.props.AssemblyLinearVelocity, sp = v ? Math.hypot(v.x, v.y, v.z) : 0, max = Math.max(1e-3, seat.props.MaxSpeed || 0);
    const th = seat.props.Throttle || 0, key = `${Math.round(sp)}|${Math.round(Math.min(1, sp / max) * 100)}|${th}`;
    if (key === this.last) return;
    this.last = key;
    this.speed.textContent = String(Math.round(sp));
    this.bar.style.width = (Math.min(1, sp / max) * 100).toFixed(0) + '%';
    this.gear.textContent = th > 0 ? 'D' : th < 0 ? 'R' : 'N';
    this.gear.style.background = th ? UI.accent : UI.muted;
  }
}
