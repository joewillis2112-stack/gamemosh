// Tools (Roblox; mashup-research/ROBLOX_TOOLS_2026-11-28.md): a Tool in a character model is held in its right hand.
// - Equipping (a Tool parented into a character, by the hotbar, Humanoid:EquipTool, a pickup or a script): any other
//   tool it held goes to its Player's Backpack (OURS for a plain reparent; EquipTool's is Roblox's); a Weld "RightGrip"
//   in the hand (RightHand on R15, Right Arm on R6) joins it to the Handle, C0 the hand's grip (OURS, UNSURE: R6
//   CFrame.new(0, -1, 0), R15 the RightGripAttachment's place, both turned -90 degrees about X), C1 the Tool's Grip;
//   Equipped fires (not with RequiresHandle and no Handle). Unequipping (the tool leaves the character): the weld goes,
//   Unequipped fires.
// - Held, the tool's parts have no physics body (World: inst.held) and are placed every frame: the Handle at hand *
//   RightGrip.C0 * RightGrip.C1:Inverse() (so a script's C0 or C1 moves it), every other part kept where it was
//   relative to the Handle when equipped.
// - A Tool lying in the Workspace with a Handle is picked up when the player's character comes to touch its Handle
//   (their boxes meet, having not met the frame before, as a Touched begins): equipped at once, as the guide says. One
//   just dropped counts as touching already, so it isn't picked up until the character leaves it and comes back.
// - Backspace drops the held tool when CanBeDropped: parented to the Workspace where it is, then it falls.
// - Activation: a left click on the view (not with Ctrl) or a touch on it (not the stick or the jump button) while a
//   tool is held fires Activated, its release Deactivated; not when ManualActivationOnly, nor when Enabled is false.
//   Tool:Activate()/Deactivate() fire them when the tool is held and Enabled.
// - The hold and the swings (Roblox's Animate script, from memory, UNSURE; mashup-research/ROBLOX_TOOLS_2026-11-28.md):
//   holding a tool with a Handle, the right arm is raised forward (R6's RightShoulder.DesiredAngle 1.57, "toolnone");
//   a StringValue named "toolanim" in the tool is read and removed: "Slash" swings the arm down to 0 and "Lunge" lunges
//   (right shoulder and hip 1.57, left ones 1.0), for 0.3 s, then the hold again. The joints move at Animate's Motor
//   MaxVelocity, 0.5 rad a 60 Hz step for a swing and 0.15 back; R15 turns its upper arms and legs the same ways.
//   Given as joint Transforms under scripts' AnimationTracks (which win where they move the same joint).
import { isA, CF, V3 } from '../datamodel.js';

const TURN = new CF([0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -1, 0]); // (-90 degrees about X)

export class Tools {
  constructor(dm, world, players) {
    Object.assign(this, { dm, world, players });
    this.held = new Map(); // tool -> { model, hand, handle, weld, offsets: Map(part -> CF from the Handle), live }
    this.touching = new Set(); // lying tools the character touched last frame
    this.poses = new Map(); // character model -> { anim, until, a: { RS, LS, RH, LH } (current angles) }
    this.t = 0;
    dm.watch((inst, key) => { if (key === 'Parent' || key === 'Name') this.dirty = true; });
    dm.hooks.toolActivate = (tool, down, manual) => this.activate(tool, down, manual);
    this.dirty = true;
  }
  // A character model: a model the players or NPCs drive, with a Humanoid.
  isCharacter(m) { return !!m && m.isCharacter && m.ClassName === 'Model' && m.children.some(c => c.ClassName === 'Humanoid'); }
  handOf(m) { return m.children.find(c => c.props.Name === 'RightHand' && isA(c.ClassName, 'BasePart')) || m.children.find(c => c.props.Name === 'Right Arm' && isA(c.ClassName, 'BasePart')); }
  handleOf(tool) { return tool.children.find(c => c.props.Name === 'Handle' && isA(c.ClassName, 'BasePart')) || null; }
  playerOf(m) { return this.dm.service('Players').children.find(p => p.ClassName === 'Player' && p.props.Character === m) || null; }
  parts(tool) { const out = []; const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart')) out.push(c); walk(c); } }; walk(tool); return out; }
  setHeld(tool, on) {
    for (const p of this.parts(tool)) {
      if (!!p.held === on) continue;
      p.held = on;
      const e = this.world.parts.get(p);
      if (e) this.world.body(p, e); // (held: its body goes; let go: it gets one again)
    }
  }

  // Tools that came into or left a character since the last look.
  scan() {
    this.dirty = false;
    for (const [tool, h] of this.held) if (tool.parent !== h.model || tool.destroyed) this.unequip(tool);
    const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'Tool') && this.isCharacter(i) && !this.held.has(c)) this.equip(c, i); else if (c.ClassName === 'Model' || c.ClassName === 'Folder') walk(c); } };
    walk(this.dm.workspace);
  }
  equip(tool, model) {
    // (another tool in the same hand goes to the Backpack)
    for (const [t, h] of [...this.held]) if (h.model === model && t !== tool) { const pl = this.playerOf(model), pack = pl && pl.children.find(c => c.ClassName === 'Backpack'); if (pack) { this.unequip(t); this.dm.setParent(t, pack); } } // (put away first: its Unequipped before this one's Equipped)
    const handle = this.handleOf(tool), hand = this.handOf(model);
    const h = { model, hand, handle, weld: null, offsets: new Map(), live: !!handle || !tool.props.RequiresHandle };
    this.held.set(tool, h);
    if (handle && hand) {
      const hc = handle.props.CFrame.inverse();
      for (const p of this.parts(tool)) h.offsets.set(p, hc.mul(p.props.CFrame));
      this.setHeld(tool, true);
      const att = hand.children.find(c => isA(c.ClassName, 'Attachment') && c.props.Name === 'RightGripAttachment');
      const c0 = att ? new CF([att.props.CFrame.x, att.props.CFrame.y, att.props.CFrame.z, 1, 0, 0, 0, 1, 0, 0, 0, 1]).mul(TURN) : new CF([0, -hand.props.Size.y / 2, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]).mul(TURN);
      const w = this.dm.create('Weld');
      this.dm.set(w, 'Name', 'RightGrip'); this.dm.set(w, 'Part0', hand); this.dm.set(w, 'Part1', handle); this.dm.set(w, 'C0', c0); this.dm.set(w, 'C1', tool.props.Grip);
      this.dm.setParent(w, hand);
      h.weld = w;
      this.place(h);
    }
    if (h.live) this.dm.fire(tool, 'Equipped', [this.mouseFor ? this.mouseFor(model) : null]);
  }
  unequip(tool) {
    const h = this.held.get(tool);
    this.held.delete(tool);
    if (h.weld && !h.weld.destroyed) this.dm.destroy(h.weld);
    if (h.active) { h.active = false; }
    this.setHeld(tool, false);
    if (h.live) this.dm.fire(tool, 'Unequipped', []);
  }
  // A held tool's parts where the hand has them.
  place(h) {
    if (!h.handle || !h.hand || !h.weld) return;
    const W = h.weld.props, hcf = h.hand.props.CFrame.mul(W.C0).mul(W.C1.inverse());
    for (const [p, off] of h.offsets) {
      if (p.destroyed) continue;
      const cf = p === h.handle ? hcf : hcf.mul(off), [ox, oy, oz] = cf.toOrientation();
      Object.assign(p.props, { CFrame: cf, Position: new V3(cf.x, cf.y, cf.z), Orientation: new V3(Math.fround(ox), Math.fround(oy), Math.fround(oz)) });
      this.dm.notify(p, 'CFrame');
    }
  }

  /** Each frame, after the characters have moved. */
  update(dt) {
    this.t += dt;
    if (this.dirty) this.scan();
    for (const [, h] of this.held) this.place(h);
    this.animate(dt);
    this.pickups();
  }
  // The hold pose and toolanim's swings, per character holding a tool with a Handle.
  animate(dt) {
    const holding = new Map();
    for (const [tool, h] of this.held) if (h.handle && h.live) holding.set(h.model, tool);
    for (const m of [...this.poses.keys()]) if (!holding.has(m)) this.poses.delete(m);
    for (const [m, tool] of holding) {
      let st = this.poses.get(m);
      if (!st) this.poses.set(m, st = { anim: 'None', until: 0, a: { RS: 0, LS: 0, RH: 0, LH: 0 } });
      const sv = tool.children.find(c => c.ClassName === 'StringValue' && c.props.Name === 'toolanim');
      if (sv) { st.anim = sv.props.Value; this.dm.setParent(sv, null); st.until = this.t + 0.3; }
      if (this.t > st.until) st.anim = 'None';
      const want = st.anim === 'Slash' ? { RS: 0, LS: 0, RH: 0, LH: 0 } : st.anim === 'Lunge' ? { RS: 1.57, LS: 1.0, RH: 1.57, LH: 1.0 } : { RS: 1.57, LS: 0, RH: 0, LH: 0 };
      const speed = (st.anim === 'None' ? 0.15 : 0.5) * 60 * dt;
      for (const k of Object.keys(want)) { const d = want[k] - st.a[k]; st.a[k] += Math.max(-speed, Math.min(speed, d)); }
    }
  }
  /** The joint Transforms the tool pose gives a character (by part name, as AnimationTracks give them), or none. */
  pose(model) {
    const st = this.poses.get(model), out = new Map();
    if (!st) return out;
    const r15 = model.children.some(c => c.props.Name === 'RightUpperArm'), a = st.a;
    // (Pose offsets here are in the character's frame, animation.js: a turn about its X swings a limb forward. R6's
    // left Motors turn the other way to their right ones, so Animate's angles there are negated.)
    const x = t => ({ cf: CF.fromOrientation(0, 0, 0, t * 180 / Math.PI, 0, 0), w: 1 });
    const N = r15 ? ['RightUpperArm', 'LeftUpperArm', 'RightUpperLeg', 'LeftUpperLeg'] : ['Right Arm', 'Left Arm', 'Right Leg', 'Left Leg'];
    out.set(N[0], x(a.RS)); if (a.LS) out.set(N[1], x(-a.LS)); if (a.RH) out.set(N[2], x(a.RH)); if (a.LH) out.set(N[3], x(-a.LH));
    return out;
  }
  /** Scripts' AnimationTracks' joints with the tool pose under them. */
  withPose(model, joints) {
    const p = this.pose(model);
    for (const [k, v] of p) if (!joints.has(k)) joints.set(k, v);
    return joints;
  }
  // The player's character touching a lying tool's Handle picks it up.
  pickups() {
    const ch = this.players.hasCharacter ? this.players.model : null, c = this.players.char;
    if (!ch || !c || !c.holder || this.players.humanoid && this.players.humanoid.props.Health <= 0) return;
    const p = c.holder.position, H = c.p.Height || 5, r = (c.p.Radius || 1) + 0.1, foot = c.footY;
    const now = new Set();
    const walk = i => {
      for (const t of i.children) {
        if (isA(t.ClassName, 'Tool')) {
          const hd = this.handleOf(t);
          if (!hd) continue;
          const m = hd.props.CFrame.m, s = hd.props.Size, h = [s.x / 2, s.y / 2, s.z / 2];
          const ext = [0, 1, 2].map(a => Math.abs(m[3 + a * 3]) * h[0] + Math.abs(m[4 + a * 3]) * h[1] + Math.abs(m[5 + a * 3]) * h[2]);
          const touch = Math.abs(m[0] - p.x) <= ext[0] + r && Math.abs(m[2] - p.z) <= ext[2] + r && m[1] + ext[1] >= foot && m[1] - ext[1] <= foot + H;
          if (touch && !this.touching.has(t)) { this.touching.delete(t); this.dm.setParent(t, ch); this.scan(); continue; }
          if (touch) now.add(t);
        } else if ((t.ClassName === 'Model' || t.ClassName === 'Folder') && !t.isCharacter) walk(t);
      }
    };
    walk(this.dm.workspace);
    this.touching = now;
  }
  /** Backspace: the player's held tool, if it may be, falls where it is. */
  drop() {
    const ch = this.players.hasCharacter ? this.players.model : null;
    for (const [t, h] of this.held) if (h.model === ch && t.props.CanBeDropped) { this.touching.add(t); this.dm.setParent(t, this.dm.workspace); this.scan(); return true; }
    return false;
  }
  /** The player's input (click or touch on the view: down, then up), or a script's Activate/Deactivate (manual). */
  activate(tool, down, manual = false) {
    const ch = this.players.hasCharacter ? this.players.model : null, list = tool ? [tool] : [...this.held.keys()].filter(t => this.held.get(t).model === ch);
    for (const t of list) {
      const h = this.held.get(t);
      if (!h || !h.live || !t.props.Enabled || (!manual && t.props.ManualActivationOnly)) continue;
      if (down) { h.active = true; this.dm.fire(t, 'Activated', []); }
      else if (h.active || manual) { h.active = false; this.dm.fire(t, 'Deactivated', []); }
    }
  }
}
