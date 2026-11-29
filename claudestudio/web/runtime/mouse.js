// The player's Mouse (Player:GetMouse; mashup-research/ROBLOX_TOOLS_2026-11-28.md): X and Y follow the pointer over the
// view, in pixels under the top bar (58 px, runtime/gui.js); ViewSizeX/Y the view below it (OURS: the docs say "the game
// window's size"); Hit, Target, TargetSurface and Origin are worked out when a script reads them (DataModel.readout):
// the camera's ray through X, Y (Camera:ScreenPointToRay's), 1000 studs long, skipping TargetFilter and its
// descendants (workspace:Raycast's ray, so terrain counts); Hit faces along the ray (no roll); nothing hit, it is 1000
// studs out from the camera, Target nil and TargetSurface Right. Events: Move as the pointer moves, Button1Down/Up and
// Button2Down/Up on the view's buttons, WheelForward/Backward, Idle on a frame it didn't move. A touch on the view
// moves it there and presses Button1 (OURS). While UserInputService.MouseBehavior locks the mouse it is held where
// the lock holds it (the centre, or where it was; runtime/input.js sets `pin`).
// ClickDetectors (classes/ClickDetector.yaml): under a BasePart, Model or Folder; the part under the pointer finds the
// deepest one (its own, then its ancestors'; the first of siblings); within MaxActivationDistance of the character
// (measured to the point under the pointer: OURS) it fires MouseHoverEnter/Leave(player) as the pointer comes and
// goes (the cursor a hand, or CursorIcon), MouseClick(player) for a left press and release on it (or a tap) and
// RightMouseClick(player) for a right one (OURS: press and release on the same detector).
import { CF, V3 } from '../datamodel.js';

const INSET = 58, REACH = 1000;
const FACES = [['Right', 0, 1], ['Left', 0, -1], ['Top', 1, 1], ['Bottom', 1, -1], ['Back', 2, 1], ['Front', 2, -1]]; // (NormalId by the part's own axes; Front is -Z)

export class PlayerMouse {
  constructor(dm, canvas, players) {
    Object.assign(this, { dm, players });
    this.moved = false;
    dm.hooks.mouseRead = m => this.read(m);
    const mouse = () => { const p = this.players.player; return p && p.mouse; };
    this.pin = null; // [x, y] in window pixels while the mouse is locked (runtime/input.js), where it's held
    const at = e => this.pin || [e.clientX, e.clientY];
    canvas.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.move(...at(e)); });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') return; this.move(...at(e)); const m = mouse(); if (m && (e.button === 0 || e.button === 2)) this.dm.fire(m, e.button === 0 ? 'Button1Down' : 'Button2Down', []); });
    addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') return; const m = mouse(); if (m && (e.button === 0 || e.button === 2)) this.dm.fire(m, e.button === 0 ? 'Button1Up' : 'Button2Up', []); });
    this.canvas = canvas; this.hovered = null; this.pressed = [null, null, null];
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && (e.button === 0 || e.button === 2)) this.pressed[e.button] = this.detectorAt(...at(e)); });
    addEventListener('pointerup', e => {
      if (e.pointerType !== 'mouse' || (e.button !== 0 && e.button !== 2)) return;
      const d = this.pressed[e.button]; this.pressed[e.button] = null;
      if (d && d === this.detectorAt(...at(e)) && this.players.player) this.dm.fire(d, e.button === 0 ? 'MouseClick' : 'RightMouseClick', [this.players.player]);
    });
    canvas.addEventListener('wheel', e => { const m = mouse(); if (m && e.deltaY) this.dm.fire(m, e.deltaY < 0 ? 'WheelForward' : 'WheelBackward', []); });
  }
  /** A touch on the view (runtime/controls.js): the mouse there, Button1 down; then up (a tap on a ClickDetector clicks it). */
  touch(down, x, y) {
    const m = this.players.player && this.players.player.mouse;
    if (x !== undefined) this.move(x, y);
    if (m) this.dm.fire(m, down ? 'Button1Down' : 'Button1Up', []);
    if (down) this.pressed[0] = this.detectorAt(x, y);
    else { const d = this.pressed[0]; this.pressed[0] = null; if (d && d === this.detectorAt(x, y) && this.players.player) this.dm.fire(d, 'MouseClick', [this.players.player]); }
  }
  /** The ClickDetector the pointer at (clientX, clientY) is on and may use, or null. */
  detectorAt(cx, cy) {
    const h = this.under(cx, cy - INSET);
    if (!h || !h.inst || h.inst.ClassName === 'Terrain') return null;
    let d = null;
    for (let a = h.inst; a && a !== this.dm.workspace && !d; a = a.parent) d = a.children.find(c => c.ClassName === 'ClickDetector') || null;
    if (!d || !this.players.hasCharacter) return null;
    const r = this.players.root && this.players.root.props.CFrame;
    if (!r || Math.hypot(r.x - h.pos[0], r.y - h.pos[1], r.z - h.pos[2]) > d.props.MaxActivationDistance) return null;
    return d;
  }
  // Hovering: enter and leave as the detector under the pointer changes; the cursor shows it.
  hover() {
    if (this.x === undefined) return;
    const d = this.detectorAt(this.x, this.y + INSET), was = this.hovered;
    if (d === was) return;
    this.hovered = d;
    const pl = this.players.player;
    if (was && pl && !was.destroyed) this.dm.fire(was, 'MouseHoverLeave', [pl]);
    if (d && pl) this.dm.fire(d, 'MouseHoverEnter', [pl]);
    const icon = d && d.props.CursorIcon && !/^rbxasset/.test(d.props.CursorIcon) ? `url(${JSON.stringify(d.props.CursorIcon)}), pointer` : d ? 'pointer' : '';
    this.canvas.style.cursor = icon;
  }
  move(cx, cy) {
    this.x = cx; this.y = cy - INSET; this.moved = true;
    const m = this.players.player && this.players.player.mouse;
    if (!m) return;
    m.props.X = Math.round(this.x); m.props.Y = Math.round(this.y);
    this.dm.fire(m, 'Move', []);
  }
  /** Each frame: ClickDetectors hovered; the view's size; Idle when the pointer didn't move. */
  update() {
    if (this.pin && (this.x !== this.pin[0] || this.y !== this.pin[1] - INSET)) this.move(...this.pin);
    this.hover();
    const m = this.players.player && this.players.player.mouse;
    if (!m) return;
    m.props.ViewSizeX = innerWidth; m.props.ViewSizeY = innerHeight - INSET;
    if (!this.moved) this.dm.fire(m, 'Idle', []);
    this.moved = false;
  }
  // What's under (X, Y) (pixels under the top bar): the camera's ray (Camera.__studioPointToRay's pinhole), 1000 studs,
  // skipping `filter`: { o, u, inst, pos, normal } (inst null when nothing), or null without a camera.
  under(X, Y, filter = null) {
    const dm = this.dm, cam = dm.workspace.props.CurrentCamera;
    if (!cam || !cam.props.CFrame) return null;
    const P = cam.props, c = P.CFrame.m, W = P.ViewportSize.x, H = P.ViewportSize.y, t = Math.tan(P.FieldOfView * Math.PI / 360), a = W / H;
    const cx = (2 * X / W - 1) * t * a, cy = (1 - 2 * (Y + INSET) / H) * t;
    const d = [0, 1, 2].map(k => c[3 + k * 3] * cx + c[4 + k * 3] * cy - c[5 + k * 3]), l = Math.hypot(...d), u = d.map(v => v / l), o = [c[0], c[1], c[2]];
    const [inst, pos, normal] = dm.raycast(new V3(...o), new V3(u[0] * REACH, u[1] * REACH, u[2] * REACH), filter ? { filter: [filter] } : {});
    return { o, u, inst: inst || null, pos: pos ? [pos.x, pos.y, pos.z] : null, normal };
  }
  read(m) {
    const h = this.under(m.props.X, m.props.Y, m.props.TargetFilter);
    if (!h) return;
    const { o, u, inst, normal } = h, pos = h.pos && new V3(...h.pos);
    m.props.Origin = lookAlong(o, u);
    if (inst) {
      m.props.Hit = lookAlong([pos.x, pos.y, pos.z], u); m.props.Target = inst;
      const R = inst.props.CFrame ? inst.props.CFrame.m : null, n = [normal.x, normal.y, normal.z];
      const local = R ? [0, 1, 2].map(k => R[3 + k] * n[0] + R[6 + k] * n[1] + R[9 + k] * n[2]) : n; // (the normal in the part's frame)
      const ax = [0, 1, 2].reduce((b, i) => (Math.abs(local[i]) > Math.abs(local[b]) ? i : b), 0);
      m.props.TargetSurface = FACES.find(f => f[1] === ax && f[2] === (local[ax] < 0 ? -1 : 1))[0];
    } else {
      m.props.Hit = lookAlong(o.map((v, k) => v + u[k] * REACH), u); m.props.Target = null; m.props.TargetSurface = 'Right';
    }
  }
}
// A frame at p facing along the unit d, with no roll (up as near world up as it can be).
function lookAlong(p, d) {
  const up = Math.abs(d[1]) > 0.9999 ? [0, 0, -1] : [0, 1, 0];
  const r = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]], rl = Math.hypot(...r); for (let i = 0; i < 3; i++) r[i] /= rl;
  const y = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
  return new CF([p[0], p[1], p[2], r[0], y[0], -d[0], r[1], y[1], -d[1], r[2], y[2], -d[2]]);
}
