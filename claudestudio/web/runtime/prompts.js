// ProximityPrompts for the local player (web/datamodel.js ProximityPrompt; mashup-research/ROBLOX_PROMPTS_2026-11-29.md):
// which are shown, their holds and triggers. The default look is Claude Studio's own (runtime/promptui.js).
// - Shown: Enabled, under a BasePart, an Attachment, or a Model with a PrimaryPart, in the Workspace, while the
//   service is Enabled and the character's HumanoidRootPart is within MaxActivationDistance of it; with
//   RequiresLineOfSight, only while nothing blocks a ray from the camera to it (its own part or model, and the
//   character, don't count). OURS where Roblox doesn't say: nearest first; Exclusivity OnePerButton shows only the
//   nearest of the prompts sharing a KeyboardKeyCode, OneGlobally only the nearest of the prompts that aren't
//   AlwaysShow, AlwaysShow always; at most MaxPromptsVisible. PromptShown(inputType) on the prompt and the service
//   (Keyboard, or Touch on a touch screen); PromptHidden when it stops.
// - Indicators: farther than MaxActivationDistance but within MaxIndicatorDistance (0: none), at most
//   MaxIndicatorsVisible (0 to 64): IndicatorShown / IndicatorHidden.
// - The input it's shown for: Touch on a touch screen, Gamepad while UserInputService.PreferredInput is Gamepad, else
//   Keyboard (PromptShown's inputType; OnePerButton compares GamepadKeyCode then).
// - A hold: the prompt's KeyboardKeyCode pressed while it's shown (not while typing), its GamepadKeyCode on the active
//   gamepad (runtime/input.js; default ButtonX), or InputHoldBegin (its UI's
//   click or tap). HoldDuration 0: Triggered at once. Otherwise PromptButtonHoldBegan, and Triggered once it has been
//   held HoldDuration seconds. Let go (or InputHoldEnd, or the prompt hidden): PromptButtonHoldEnded (with a
//   HoldDuration), and TriggerEnded if it triggered. Each with the local player, on the prompt and the service.
import { isA, EnumItem, ENUMS } from '../datamodel.js';

const en = v => (v && v.name) || v;

export class Prompts {
  constructor(dm, players, { isTouch = false } = {}) {
    Object.assign(this, { dm, players, isTouch });
    this.shown = new Set(); this.indicated = new Set();
    this.holds = new Map(); // prompt -> { t, triggered, key }
    this.list = null;
    dm.watch((inst, key) => { if (key === 'Parent' || (inst && inst.ClassName === 'ProximityPrompt')) this.list = null; });
    dm.hooks.prompts = this;
  }
  service() { return this.dm.service('ProximityPromptService'); }
  prompts() {
    if (this.list) return this.list;
    const out = [], walk = i => { for (const c of i.children) { if (c.ClassName === 'ProximityPrompt') out.push(c); walk(c); } };
    walk(this.dm.workspace);
    return (this.list = out);
  }
  // Where a prompt is: its part's or attachment's place, or its model's PrimaryPart's; null if nowhere.
  where(p) {
    const a = p.parent;
    if (!a) return null;
    if (isA(a.ClassName, 'Attachment')) { const w = this.dm.attachmentWorld(a).WorldPosition; return [w.x, w.y, w.z]; }
    if (isA(a.ClassName, 'BasePart') && a.props.CFrame) { const c = a.props.CFrame; return [c.x, c.y, c.z]; }
    if (a.ClassName === 'Model' && a.props.PrimaryPart && a.props.PrimaryPart.props.CFrame) { const c = a.props.PrimaryPart.props.CFrame; return [c.x, c.y, c.z]; }
    return null;
  }
  player() { const P = this.dm.services.Players; return P && P.props.LocalPlayer; }
  fire(p, ev, args, svcEv = ev, svcArgs = [p, ...args]) { this.dm.fire(p, ev, args); this.dm.fire(this.service(), svcEv, svcArgs); }

  update(dt) {
    const svc = this.service(), S = svc.props, lp = this.player(), ch = lp && lp.props.Character, root = ch && ch.props.PrimaryPart;
    const want = new Set(), ind = new Set();
    if (S.Enabled && root && root.props.CFrame && !this.players.dead) {
      const rc = root.props.CFrame, cam = this.dm.workspace.props.CurrentCamera, eye = cam && cam.props.CFrame;
      const near = [];
      for (const p of this.prompts()) {
        if (!p.props.Enabled || p.destroyed) continue;
        const at = this.where(p);
        if (!at) continue;
        const d = Math.hypot(at[0] - rc.x, at[1] - rc.y, at[2] - rc.z), P = p.props;
        if (d <= P.MaxActivationDistance) {
          if (P.RequiresLineOfSight && eye) {
            const own = isA(p.parent.ClassName, 'Attachment') ? p.parent.parent : p.parent;
            const hit = this.dm.raycast({ x: eye.x, y: eye.y, z: eye.z }, { x: at[0] - eye.x, y: at[1] - eye.y, z: at[2] - eye.z }, { filter: [own, ch], group: P.CollisionGroup || 'Default' }); // (UNSURE: the prompt's CollisionGroup)
            if (hit.length && hit[4] < Math.hypot(at[0] - eye.x, at[1] - eye.y, at[2] - eye.z) - 1e-3) continue;
          }
          near.push([d, p]);
        } else if (P.MaxIndicatorDistance > 0 && d <= P.MaxIndicatorDistance) ind.add([d, p]);
      }
      near.sort((a, b) => a[0] - b[0]);
      const keys = new Set();
      let others = 0, global = false; // (prompts shown that aren't AlwaysShow; one of them OneGlobally)
      for (const [, p] of near) {
        if (want.size >= Math.max(0, S.MaxPromptsVisible)) break;
        const ex = en(p.props.Exclusivity), key = en(this.padMode() ? p.props.GamepadKeyCode : p.props.KeyboardKeyCode);
        if (ex === 'OneGlobally' ? others > 0 : ex === 'OnePerButton' ? global || keys.has(key) : false) continue;
        want.add(p);
        if (ex !== 'AlwaysShow') { others++; keys.add(key); }
        if (ex === 'OneGlobally') global = true;
      }
    }
    const indicators = new Set([...ind].sort((a, b) => a[0] - b[0]).slice(0, Math.min(64, Math.max(0, S.MaxIndicatorsVisible))).map(x => x[1]));
    for (const p of [...this.shown]) if (!want.has(p)) { this.shown.delete(p); if (this.holds.has(p)) this.holdEnd(p); this.fire(p, 'PromptHidden', []); }
    for (const p of want) if (!this.shown.has(p)) { this.shown.add(p); const it = this.inputType(); this.fire(p, 'PromptShown', [it], 'PromptShown', [p, it]); }
    for (const p of [...this.indicated]) if (!indicators.has(p)) { this.indicated.delete(p); this.fire(p, 'IndicatorHidden', []); }
    for (const p of indicators) if (!this.indicated.has(p)) { this.indicated.add(p); this.fire(p, 'IndicatorShown', []); }
    // Holds: Triggered once held long enough.
    for (const [p, h] of this.holds) {
      h.t += dt;
      if (!h.triggered && h.t >= p.props.HoldDuration) { h.triggered = true; this.fire(p, 'Triggered', [this.player()], 'PromptTriggered'); }
    }
  }
  padMode() { if (this.isTouch) return false; const s = this.dm.services.UserInputService, p = s && s.props.PreferredInput; return (en(p) || '') === 'Gamepad'; }
  inputType() { const n = this.isTouch ? 'Touch' : this.padMode() ? 'Gamepad' : 'Keyboard'; return new EnumItem('ProximityPromptInputType', n, ENUMS.ProximityPromptInputType[n]); }

  holdBegin(p, key = null) {
    if (this.holds.has(p) || !this.shown.has(p)) return;
    const lp = this.player(), h = { t: 0, triggered: false, key };
    this.holds.set(p, h);
    if (p.props.HoldDuration > 0) this.fire(p, 'PromptButtonHoldBegan', [lp]);
    else { h.triggered = true; this.fire(p, 'Triggered', [lp], 'PromptTriggered'); }
  }
  holdEnd(p) {
    const h = this.holds.get(p);
    if (!h) return;
    this.holds.delete(p);
    const lp = this.player();
    if (p.props.HoldDuration > 0) this.fire(p, 'PromptButtonHoldEnded', [lp]);
    if (h.triggered) this.fire(p, 'TriggerEnded', [lp], 'PromptTriggerEnded');
  }
  // A key (runtime/input.js): the shown prompts it's the KeyboardKeyCode of begin or end a hold.
  key(kc, down, typing) {
    if (down && typing) return;
    for (const p of this.shown) if (en(p.props.KeyboardKeyCode) === kc) { if (down) this.holdBegin(p, kc); else if (this.holds.has(p)) this.holdEnd(p); }
  }
  // A button on the active gamepad (runtime/input.js): the shown prompts it's the GamepadKeyCode of.
  padButton(kc, down, typing) {
    if (down && typing) return;
    for (const p of this.shown) if (en(p.props.GamepadKeyCode) === kc) { if (down) this.holdBegin(p, kc); else if (this.holds.has(p)) this.holdEnd(p); }
  }
}
