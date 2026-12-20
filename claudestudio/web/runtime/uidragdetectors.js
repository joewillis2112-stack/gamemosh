// UIDragDetector (classes/UIDragDetector.yaml; web/datamodel.js): a press on a GuiObject holding an enabled detector (the
// innermost such object under the pointer) drags it, with the mouse or a finger.
// - DragStart(inputPosition), DragContinue(inputPosition) as it moves, DragEnd(inputPosition) on letting go. Positions are
//   AbsolutePosition's (below the top bar).
// - DragStyle: TranslatePlane follows the pointer; TranslateLine only along DragAxis (turned by ReferenceUIInstance's
//   Rotation, when there is one); Rotate turns about the object's centre (ReferenceUIInstance's, when set), clockwise
//   positive as GuiObject.Rotation; Scriptable asks SetDragStyleFunction's function.
// - MinDragTranslation / MaxDragTranslation clamp the translation when Max is above Min in both dimensions (offsets for
//   an Offset response, scales for a Scale one); MinDragAngle / MaxDragAngle clamp the rotation likewise.
// - BoundingUI keeps the object (EntireObject) or the grab point (HitPoint) inside its box; Automatic is EntireObject when
//   the object starts inside, else HitPoint.
// - ResponseStyle: Offset moves Position's offsets, Scale its scales (or Rotation, for Rotate); CustomOffset and
//   CustomScale move nothing. DragUDim2 and DragRotation always hold the drag's translation and rotation so far.
// - A style or constraint function (luau/lib_callbacks.h): the proposal goes to Luau (__DragProposal) and comes back
//   through apply(), a frame later.
// OURS: ancestors' rotations are ignored when translating; DragSpace Reference is read as Parent; setting DragUDim2 or
// DragRotation between drags doesn't move the object; the cursor icons and gamepad selection dragging aren't done.
// The deprecated GuiObject.Draggable is here too: a press on an Active, Draggable GuiObject (the innermost one under the
// pointer, or one holding a detector, whichever is nearer) drags it and its descendants, moving Position's offsets with
// the pointer; DragBegin(initialPosition) as the press lands, with the Position it started from, and DragStopped(x, y)
// on letting go, with the pointer's place (below the top bar, as Mouse.X and Y). UNSURE: that it needs Active (old
// Roblox's did) and that DragBegin waits for no movement.
import { V2, UDim2, isA } from '../datamodel.js';

const INSET = 58;
const en = v => (v && v.name) || v;

export class UIDragDetectors {
  constructor(dm, gui) {
    Object.assign(this, { dm, gui });
    this.drags = new Map(); // pointerId -> drag
    gui.root.addEventListener('pointerdown', e => this.down(e), { capture: true });
    addEventListener('pointermove', e => this.move(e), { capture: true });
    addEventListener('pointerup', e => this.up(e), { capture: true });
    addEventListener('pointercancel', e => this.up(e), { capture: true });
    dm.hooks.uiDrag = this;
  }
  detectorOf(inst) { return inst.children.find(c => c.ClassName === 'UIDragDetector' && c.props.Enabled) || null; }
  down(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    for (let n = e.target; n && n !== this.gui.root; n = n.parentElement) {
      const inst = n._inst;
      if (!inst || !isA(inst.ClassName, 'GuiObject')) continue;
      const d = this.detectorOf(inst);
      if (!d && inst.props.Draggable && inst.props.Active) { // (the deprecated Draggable)
        this.drags.set(e.pointerId, { legacy: true, inst, p0: this.at(e), pos0: inst.props.Position });
        this.dm.fire(inst, 'DragBegin', [inst.props.Position]);
        return;
      }
      if (!d) continue;
      const P = inst.props, p = this.at(e), parent = inst.parent, ps = parent && parent.props.AbsoluteSize;
      const drag = { d, inst, p0: p, pos0: P.Position, rot0: +P.Rotation || 0, abs0: [P.AbsolutePosition.x, P.AbsolutePosition.y], size: [P.AbsoluteSize.x, P.AbsoluteSize.y], parentSize: ps ? [ps.x, ps.y] : [innerWidth, innerHeight - INSET] };
      const B = d.props.BoundingUI;
      if (B && B.props.AbsolutePosition) {
        const b = [B.props.AbsolutePosition.x, B.props.AbsolutePosition.y, B.props.AbsolutePosition.x + B.props.AbsoluteSize.x, B.props.AbsolutePosition.y + B.props.AbsoluteSize.y];
        const inside = drag.abs0[0] >= b[0] && drag.abs0[1] >= b[1] && drag.abs0[0] + drag.size[0] <= b[2] && drag.abs0[1] + drag.size[1] <= b[3];
        const mode = en(d.props.BoundingBehavior);
        drag.bound = { b, whole: mode === 'EntireObject' || (mode === 'Automatic' && inside) };
      }
      this.drags.set(e.pointerId, drag);
      this.dm.set(d, 'DragUDim2', new UDim2()); this.dm.set(d, 'DragRotation', 0);
      this.dm.fire(d, 'DragStart', [new V2(...p)]);
      return;
    }
  }
  at(e) { return [e.clientX, e.clientY - INSET]; }
  move(e) {
    const drag = this.drags.get(e.pointerId);
    if (drag && drag.legacy) { if (!drag.inst.destroyed) { const p = this.at(e), P = drag.pos0; this.dm.set(drag.inst, 'Position', new UDim2(P.xs, P.xo + Math.round(p[0] - drag.p0[0]), P.ys, P.yo + Math.round(p[1] - drag.p0[1]))); } return; }
    if (!drag || drag.d.destroyed || drag.inst.destroyed) return;
    const p = this.at(e), d = drag.d, D = d.props;
    this.dm.fire(d, 'DragContinue', [new V2(...p)]);
    const style = en(D.DragStyle);
    if (style === 'Scriptable' || d.scripted) { this.dm.fire(d, '__DragProposal', [new V2(...p), ...this.proposal(drag, p)]); return; }
    if (style === 'Rotate') this.rotate(drag, this.angle(drag, p));
    else this.translate(drag, this.delta(drag, p));
  }
  up(e) {
    const drag = this.drags.get(e.pointerId);
    if (!drag) return;
    this.drags.delete(e.pointerId);
    if (drag.legacy) { if (!drag.inst.destroyed) { const p = this.at(e); this.dm.fire(drag.inst, 'DragStopped', [Math.round(p[0]), Math.round(p[1])]); } return; }
    if (!drag.d.destroyed) this.dm.fire(drag.d, 'DragEnd', [new V2(...this.at(e))]);
  }
  // The translation in pixels the pointer asks for, limited.
  delta(drag, p) {
    const D = drag.d.props;
    let dx = p[0] - drag.p0[0], dy = p[1] - drag.p0[1];
    if (en(D.DragStyle) === 'TranslateLine') {
      const ref = D.ReferenceUIInstance, a = ((ref && +ref.props.Rotation) || 0) * Math.PI / 180, ax = D.DragAxis, l = Math.hypot(ax.x, ax.y) || 1;
      const ux = (ax.x * Math.cos(a) - ax.y * Math.sin(a)) / l, uy = (ax.x * Math.sin(a) + ax.y * Math.cos(a)) / l, t = dx * ux + dy * uy;
      dx = ux * t; dy = uy * t;
    }
    const lo = D.MinDragTranslation, hi = D.MaxDragTranslation, scale = /Scale/.test(en(D.ResponseStyle)), [W, H] = drag.parentSize;
    if (scale ? hi.xs > lo.xs && hi.ys > lo.ys : hi.xo > lo.xo && hi.yo > lo.yo) {
      if (scale) { dx = Math.min(hi.xs, Math.max(lo.xs, dx / W)) * W; dy = Math.min(hi.ys, Math.max(lo.ys, dy / H)) * H; }
      else { dx = Math.min(hi.xo, Math.max(lo.xo, dx)); dy = Math.min(hi.yo, Math.max(lo.yo, dy)); }
    }
    if (drag.bound) {
      const [x0, y0, x1, y1] = drag.bound.b;
      if (drag.bound.whole) {
        dx = Math.min(x1 - drag.abs0[0] - drag.size[0], Math.max(x0 - drag.abs0[0], dx));
        dy = Math.min(y1 - drag.abs0[1] - drag.size[1], Math.max(y0 - drag.abs0[1], dy));
      } else {
        dx = Math.min(x1 - drag.p0[0], Math.max(x0 - drag.p0[0], dx));
        dy = Math.min(y1 - drag.p0[1], Math.max(y0 - drag.p0[1], dy));
      }
    }
    return [dx, dy];
  }
  // The rotation in degrees the pointer asks for, about the centre, limited.
  angle(drag, p) {
    const D = drag.d.props, ref = D.ReferenceUIInstance, o = ref && ref.props.AbsolutePosition ? ref : drag.inst;
    const c = o === drag.inst ? [drag.abs0[0] + drag.size[0] / 2, drag.abs0[1] + drag.size[1] / 2] : [o.props.AbsolutePosition.x + o.props.AbsoluteSize.x / 2, o.props.AbsolutePosition.y + o.props.AbsoluteSize.y / 2];
    let a = (Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(drag.p0[1] - c[1], drag.p0[0] - c[0])) * 180 / Math.PI;
    a = ((a + 540) % 360) - 180;
    if (D.MaxDragAngle > D.MinDragAngle) a = Math.min(D.MaxDragAngle, Math.max(D.MinDragAngle, a));
    return a;
  }
  translate(drag, [dx, dy]) {
    const d = drag.d, D = d.props, rs = en(D.ResponseStyle), [W, H] = drag.parentSize, p0 = drag.pos0;
    const scale = rs === 'Scale' || rs === 'CustomScale';
    this.dm.set(d, 'DragUDim2', scale ? new UDim2(dx / W, 0, dy / H, 0) : new UDim2(0, dx, 0, dy));
    if (rs === 'Offset') this.dm.set(drag.inst, 'Position', new UDim2(p0.xs, p0.xo + dx, p0.ys, p0.yo + dy));
    else if (rs === 'Scale') this.dm.set(drag.inst, 'Position', new UDim2(p0.xs + dx / W, p0.xo, p0.ys + dy / H, p0.yo));
  }
  rotate(drag, a) {
    const d = drag.d, rs = en(d.props.ResponseStyle);
    this.dm.set(d, 'DragRotation', a);
    if (rs === 'Offset' || rs === 'Scale') this.dm.set(drag.inst, 'Rotation', drag.rot0 + a);
  }
  // What a style or constraint function is handed: the proposed motion, as DragRelativity and DragSpace say.
  proposal(drag, p) {
    const D = drag.d.props, rot = en(D.DragStyle) === 'Rotate', [dx, dy] = rot ? [0, 0] : this.delta(drag, p), a = rot ? this.angle(drag, p) : 0;
    const P = drag.inst.props, p0 = drag.pos0;
    if (en(D.DragRelativity) === 'Relative') { const cur = P.Position; return [new UDim2(0, p0.xo + dx - cur.xo, 0, p0.yo + dy - cur.yo), drag.rot0 + a - (+P.Rotation || 0)]; }
    return [new UDim2(p0.xs, p0.xo + dx, p0.ys, p0.yo + dy), drag.rot0 + a];
  }
  /** A style or constraint function's answer (UIDragDetector:__ApplyDrag): moves the object as the response says. */
  apply(d, pos, rot, rel, space) {
    const drag = [...this.drags.values()].find(x => x.d === d), inst = d.parent;
    if (!inst || !isA(inst.ClassName, 'GuiObject') || !(pos instanceof UDim2)) return;
    const P = inst.props, rs = en(d.props.ResponseStyle);
    let target = rel === 'Relative' ? new UDim2(P.Position.xs + pos.xs, P.Position.xo + pos.xo, P.Position.ys + pos.ys, P.Position.yo + pos.yo) : pos;
    if (space === 'LayerCollector' && inst.parent && inst.parent.props.AbsolutePosition && isA(inst.parent.ClassName, 'GuiObject')) {
      const pa = inst.parent.props.AbsolutePosition; target = new UDim2(target.xs, target.xo - pa.x, target.ys, target.yo - pa.y);
    }
    const r = rel === 'Relative' ? (+P.Rotation || 0) + (+rot || 0) : (rot == null ? +P.Rotation || 0 : +rot);
    const p0 = drag ? drag.pos0 : P.Position, r0 = drag ? drag.rot0 : +P.Rotation || 0;
    this.dm.set(d, 'DragUDim2', new UDim2(target.xs - p0.xs, target.xo - p0.xo, target.ys - p0.ys, target.yo - p0.yo));
    this.dm.set(d, 'DragRotation', r - r0);
    if (rs === 'Offset' || rs === 'Scale') { this.dm.set(inst, 'Position', target); this.dm.set(inst, 'Rotation', r); }
  }
}
