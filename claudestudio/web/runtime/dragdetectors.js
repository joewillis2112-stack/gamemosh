// DragDetectors (web/datamodel.js DragDetector; classes/DragDetector.yaml, ui/3D-drag-detectors.md), dragged with a mouse
// (the left button) or a finger (runtime/controls.js hands a touch on one over, so it doesn't turn the camera):
// - A press on a part with a DragDetector under it, or under a Model it's in (the nearest), Enabled, within
//   MaxActivationDistance of the character, starts a drag of the detector's parent, if PermissionPolicy allows
//   (Scriptable: the script's function decides, and with none, nobody).
// - The cursor's ray (from the camera through the pointer) proposes motion by DragStyle, in the world, from the point
//   pressed: TranslateLine along the Axis; TranslatePlane in the plane square to it; TranslatePlaneOrLine and
//   TranslateLineOrPlane switch between the two while KeyboardModeSwitchKeyCode is held; TranslateViewPlane in the plane
//   facing the camera; RotateAxis about the Axis through the pivot; RotateTrackball a turn of the pivot taking the
//   pressed point toward the cursor (OURS: TrackballRadialPullFactor and TrackballRollFactor aren't applied);
//   Scriptable: the script's function gives the pivot; BestForDevice: TranslatePlaneOrLine with a mouse, TranslatePlane
//   by touch. Axis is in the reference frame (datamodel.js dragReference, fixed for the drag).
// - DragFrame: the proposed pivot in the reference frame, held within MinDragTranslation..MaxDragTranslation on each
//   axis where Max > Min, and for RotateAxis its turn about the Axis within MinDragAngle..MaxDragAngle; then the
//   script's constraint functions, chained.
// - ResponseStyle Geometric (and any anchored object) goes there exactly (an unanchored one is anchored for the drag);
//   Physical moves an unanchored one toward it, its velocity Responsiveness x the distance per second, its change in a
//   frame within MaxForce (OURS: the docs give no law; the turn the same, for the rotating styles, without MaxTorque);
//   Custom doesn't move it.
// - DragStart(player, cursorRay, viewFrame, hitFrame, clickedPart, vrInputFrame nil, isModeSwitchKeyDown),
//   DragContinue(player, cursorRay, viewFrame, nil, isModeSwitchKeyDown) when the ray changes, DragEnd(player).
//   cursorRay: from the camera, 1000 studs long (OURS: the docs' own example raycasts along it, so it isn't a unit ray);
//   hitFrame at the point pressed, the world's axes (OURS).
import { CF } from '../cframe.js';
import { V3, RayV, isA, cameraRay, methodOf, dragReference, partMass } from '../datamodel.js';
import { KEYCODES } from './input.js';

const REACH = 1000;
const en = v => (v && v.name) || v;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a); return l > 1e-12 ? scale(a, 1 / l) : null; };
const arr = v => [v.x, v.y, v.z];
const at = p => new CF([p[0], p[1], p[2], 1, 0, 0, 0, 1, 0, 0, 0, 1]);
const turn = (axis, angle) => { const s = Math.sin(angle / 2); return CF.fromQuat(0, 0, 0, axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)); };
const rotate = (cf, v) => { const m = cf.m; return [m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2], m[9] * v[0] + m[10] * v[1] + m[11] * v[2]]; };
// (A CFrame turned about the world axis through point c.)
const turnAbout = (cf, c, axis, angle) => at(c).mul(turn(axis, angle)).mul(at(scale(c, -1))).mul(cf);

export class DragDetectors {
  constructor(dm, players, controls, canvas) {
    Object.assign(this, { dm, players, controls });
    this.drag = null; this.pending = null; this.held = null;
    dm.hooks.dragAnswer = (d, cf) => { const g = this.drag; if (g && g.det === d && cf) this.apply(g, cf); };
    dm.hooks.dragPermit = (d, ok) => { const p = this.pending; if (!p || p.det !== d) return; this.pending = null; if (ok && this.held === p.input) this.start(p); };
    dm.hooks.dragReference = d => (this.drag && this.drag.det === d ? this.drag.ref : dragReference(d));
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) this.grab(e.clientX, e.clientY, 'mouse'); });
    addEventListener('pointermove', e => { if (e.pointerType === 'mouse') this.point(e.clientX, e.clientY, 'mouse'); });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) this.release('mouse'); });
    controls.onGrab = (x, y) => this.grab(x, y, 'touch');
    controls.onGrabMove = (x, y) => this.point(x, y, 'touch');
    controls.onGrabEnd = () => this.release('touch');
  }
  player() { return this.players.player || null; }
  camera() { const c = this.dm.workspace.props.CurrentCamera; return c && c.props.CFrame ? c : null; }
  ray(p) { const c = this.camera(); return c ? cameraRay(c, p[0], p[1]) : null; }
  rayValue(r) { return new RayV(new V3(...r.o), new V3(...scale(r.u, REACH))); }
  switchDown(det) { const name = en(det.props.KeyboardModeSwitchKeyCode), keys = this.controls.keys; for (const [code, k] of Object.entries(KEYCODES)) if (k === name && keys.has(code)) return true; return false; }
  pivot(t) { const g = methodOf(t.ClassName, 'GetPivot'); return g ? g(t)[0] : t.props.CFrame; }
  parts(t) { const out = []; if (isA(t.ClassName, 'BasePart')) out.push(t); const walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'BasePart')) out.push(c); walk(c); } }; walk(t); return out; }

  // A press at (x, y) (window pixels): true when a DragDetector takes it.
  grab(x, y, input) {
    if (this.drag || this.pending) return false;
    const r = this.ray([x, y]); if (!r) return false;
    const [inst, pos] = this.dm.raycast(new V3(...r.o), new V3(...scale(r.u, REACH)));
    if (!inst || inst.ClassName === 'Terrain') return false;
    let det = null;
    for (let a = inst; a && a !== this.dm.workspace && !det; a = a.parent) det = a.children.find(c => c.ClassName === 'DragDetector' && c.props.Enabled) || null;
    if (!det || !det.parent || !(isA(det.parent.ClassName, 'BasePart') || isA(det.parent.ClassName, 'Model'))) return false;
    const root = this.players.root, rc = root && root.props.CFrame;
    if (rc && Math.hypot(rc.x - pos.x, rc.y - pos.y, rc.z - pos.z) > det.props.MaxActivationDistance) return false;
    const policy = en(det.props.PermissionPolicy), h = { det, part: inst, hit: arr(pos), input, at: [x, y] };
    if (policy === 'Nobody') return false;
    this.held = input;
    if (policy === 'Scriptable') {
      if (!det.dragFns || !det.dragFns.permit) return false;
      this.pending = h;
      this.dm.fire(det, '__DragPermit', [this.player(), inst]);
      return true;
    }
    this.start(h);
    return true;
  }
  start(h) {
    const det = h.det, target = det.parent, pivot0 = this.pivot(target), ref = dragReference(det);
    let style = en(det.props.DragStyle);
    if (style === 'BestForDevice') style = h.input === 'touch' ? 'TranslatePlane' : 'TranslatePlaneOrLine';
    const d = { ...h, target, pivot0, ref, style, axis: norm(rotate(ref, arr(det.props.Axis))) || [0, 1, 0], viewT: [0, 0, 0], frame0: ref.inverse().mul(pivot0), anchored: [] };
    // Geometric on an unanchored object: anchored for the drag.
    if (en(det.props.ResponseStyle) === 'Geometric') for (const p of this.parts(target)) if (!p.props.Anchored) { d.anchored.push(p); this.dm.set(p, 'Anchored', true); }
    this.drag = d;
    this.dm.set(det, 'DragFrame', d.frame0);
    const r = this.ray(h.at), cam = this.camera();
    d.lastRay = r && [...r.o, ...r.u].join();
    if (r) this.dm.fire(det, 'DragStart', [this.player(), this.rayValue(r), cam.props.CFrame, at(h.hit), h.part, null, this.switchDown(det)]);
  }
  point(x, y, input) { if (this.drag && this.drag.input === input) this.drag.at = [x, y]; if (this.pending && this.pending.input === input) this.pending.at = [x, y]; }
  release(input, force = false) {
    if (this.held === input) this.held = null;
    if (this.pending && this.pending.input === input) this.pending = null;
    const d = this.drag;
    if (!d || (d.input !== input && !force)) return;
    this.drag = null;
    for (const p of d.anchored) if (!p.destroyed) this.dm.set(p, 'Anchored', false);
    if (!d.det.destroyed) this.dm.fire(d.det, 'DragEnd', [this.player()]);
  }

  // The pivot's world CFrame the cursor's ray proposes, or null (the ray misses the line or plane).
  propose(d, r, sw) {
    const { hit, axis, pivot0 } = d, o = r.o, u = r.u;
    const plane = (p0, n) => { const den = dot(u, n); if (Math.abs(den) < 1e-6) return null; const s = dot(sub(p0, o), n) / den; return s >= 0 ? add(o, scale(u, s)) : null; };
    const moved = T => pivot0.withPosition(pivot0.x + T[0], pivot0.y + T[1], pivot0.z + T[2]);
    let style = d.style;
    if (style === 'TranslatePlaneOrLine') style = sw ? 'TranslateLine' : 'TranslatePlane';
    if (style === 'TranslateLineOrPlane') style = sw ? 'TranslatePlane' : 'TranslateLine';
    if (style === 'TranslateLine') {
      // The point of the line (through the pressed point, along the Axis) nearest the ray.
      const w = sub(hit, o), b = dot(axis, u), den = 1 - b * b;
      if (den < 1e-6) return null;
      const t = (b * dot(u, w) - dot(axis, w)) / den;
      return moved(scale(axis, t));
    }
    if (style === 'TranslatePlane') { const p = plane(hit, axis); return p && moved(sub(p, hit)); }
    if (style === 'TranslateViewPlane') {
      // The plane facing the camera through where the pressed point is now.
      const c = this.camera().props.CFrame.m, look = [-c[5], -c[8], -c[11]], p = plane(add(hit, d.viewT), look);
      if (!p) return null;
      d.viewT = sub(p, hit);
      return moved(d.viewT);
    }
    const c = [pivot0.x, pivot0.y, pivot0.z];
    if (style === 'RotateAxis') {
      const p = plane(hit, axis); if (!p) return null;
      const flat = v => sub(v, scale(axis, dot(v, axis))), v0 = flat(sub(hit, c)), v1 = flat(sub(p, c));
      if (len(v0) < 1e-6 || len(v1) < 1e-6) return null;
      return turnAbout(pivot0, c, axis, Math.atan2(dot(axis, cross(v0, v1)), dot(v0, v1)));
    }
    if (style === 'RotateTrackball') {
      // A sphere about the pivot through the pressed point; where the ray meets it (or comes nearest).
      const R = len(sub(hit, c)); if (R < 1e-6) return null;
      const w = sub(o, c), b = dot(w, u), disc = b * b - (dot(w, w) - R * R);
      const p = disc >= 0 ? add(o, scale(u, -b - Math.sqrt(disc))) : add(c, scale(norm(sub(add(o, scale(u, -b)), c)) || [0, 1, 0], R));
      const v0 = norm(sub(hit, c)), v1 = norm(sub(p, c)), ax = norm(cross(v0, v1));
      if (!ax) return pivot0;
      return turnAbout(pivot0, c, ax, Math.acos(Math.max(-1, Math.min(1, dot(v0, v1)))));
    }
    return null;
  }
  // DragFrame held within the limits (in the reference frame).
  limit(d, f) {
    const P = d.det.props, lo = P.MinDragTranslation, hi = P.MaxDragTranslation, p = [f.x, f.y, f.z];
    [['x', 0], ['y', 1], ['z', 2]].forEach(([k, i]) => { if (hi[k] > lo[k]) p[i] = Math.min(hi[k], Math.max(lo[k], p[i])); });
    f = f.withPosition(p[0], p[1], p[2]);
    if (d.style === 'RotateAxis' && P.MaxDragAngle > P.MinDragAngle) {
      // Its turn about the Axis: how far the SecondaryAxis has turned from where the reference frame has it.
      const a = norm(arr(P.Axis)) || [0, 1, 0], s0 = arr(P.SecondaryAxis), s = norm(sub(s0, scale(a, dot(s0, a)))) || [1, 0, 0], v = rotate(f, s);
      const th = Math.atan2(dot(a, cross(s, v)), dot(s, v)) * 180 / Math.PI, k = Math.min(P.MaxDragAngle, Math.max(P.MinDragAngle, th));
      if (k !== th) f = at(p).mul(turn(a, (k - th) * Math.PI / 180)).mul(at(scale(p, -1))).mul(f);
    }
    return f;
  }
  apply(d, frame) {
    this.dm.set(d.det, 'DragFrame', frame);
    const goal = d.ref.mul(frame), resp = en(d.det.props.ResponseStyle);
    d.goal = goal;
    if (resp === 'Custom') return;
    if (resp === 'Geometric' || this.parts(d.target).every(p => p.props.Anchored)) { const pv = methodOf(d.target.ClassName, 'PivotTo'); if (pv) pv(d.target, goal); }
  }
  // Physical, unanchored: velocities toward the goal (each frame, so gravity's pull during one is taken back the next).
  follow(d, dt) {
    if (!d.goal || en(d.det.props.ResponseStyle) !== 'Physical') return;
    const parts = this.parts(d.target);
    if (!parts.length || parts.every(p => p.props.Anchored)) return;
    const P = d.det.props, k = Math.max(0, P.Responsiveness), now = this.pivot(d.target), mass = parts.reduce((s, p) => s + partMass(p), 0) || 1;
    const body = parts.find(p => !p.props.Anchored), v0 = arr(body.props.AssemblyLinearVelocity || new V3(0, 0, 0));
    let v = scale(sub([d.goal.x, d.goal.y, d.goal.z], [now.x, now.y, now.z]), k);
    const dv = sub(v, v0), cap = Math.max(0, P.MaxForce) / mass * Math.max(dt, 1e-3);
    if (len(dv) > cap) v = add(v0, scale(dv, cap / len(dv)));
    this.dm.set(body, 'AssemblyLinearVelocity', new V3(...v));
    if (d.style === 'RotateAxis' || d.style === 'RotateTrackball' || d.style === 'Scriptable') {
      const q = d.goal.mul(now.inverse()).toQuat(), sn = Math.hypot(q[0], q[1], q[2]);
      let ang = 2 * Math.atan2(sn, q[3]); if (ang > Math.PI) ang -= 2 * Math.PI;
      const w = sn > 1e-9 ? scale([q[0], q[1], q[2]], ang / sn * k) : [0, 0, 0];
      this.dm.set(body, 'AssemblyAngularVelocity', new V3(...w));
    }
  }
  /** Each frame, before physics. */
  update(dt) {
    const d = this.drag;
    if (!d) return;
    const det = d.det;
    if (det.destroyed || !det.props.Enabled || det.parent !== d.target || !d.target.parent) return this.release(d.input, true);
    if (det.restart) { det.restart = false; const h = { det, part: d.part, hit: d.goal ? add(d.hit, sub([d.goal.x, d.goal.y, d.goal.z], [d.pivot0.x, d.pivot0.y, d.pivot0.z])) : d.hit, input: d.input, at: d.at }; this.release(d.input, true); this.held = h.input; this.start(h); return; }
    const r = this.ray(d.at); if (!r) return;
    const key = [...r.o, ...r.u].join(), sw = this.switchDown(det);
    if (key !== d.lastRay || sw !== d.sw) {
      d.lastRay = key; d.sw = sw;
      this.dm.fire(det, 'DragContinue', [this.player(), this.rayValue(r), this.camera().props.CFrame, null, sw]);
      if (d.style === 'Scriptable') { if (det.dragFns && det.dragFns.style) this.dm.fire(det, '__DragPropose', [this.rayValue(r), null]); }
      else {
        const world = this.propose(d, r, sw);
        if (world) {
          const frame = this.limit(d, d.ref.inverse().mul(world));
          if (det.dragFns && det.dragFns.constraints) this.dm.fire(det, '__DragPropose', [this.rayValue(r), frame]); else this.apply(d, frame);
        }
      }
    }
    this.follow(d, dt);
  }
}
