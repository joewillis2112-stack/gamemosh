// Handles and ArcHandles (classes/Handles.yaml, ArcHandles.yaml; web/datamodel.js): drawn while Visible with an Adornee
// in the Workspace, when they're in the Workspace or the local player's PlayerGui (or CoreGui); they take the mouse only
// in a PlayerGui or CoreGui ("For handles to be interactive, they must be parented to a player's PlayerGui").
// - Handles: one handle beyond each face in Faces, at the same size on screen whatever the distance: a ball (Style
//   Resize) or an arrow (Movement) in Color3 and Transparency. MouseEnter / MouseLeave(face) as the pointer comes onto
//   and off one, MouseButton1Down(face) on a press, MouseDrag(face, distance) as it moves (the studs along the face's
//   normal from where it was grabbed), MouseButton1Up(face) on letting go.
// - ArcHandles: a ring about each axis in Axes; dragging a ring fires MouseDrag(axis, relativeAngle, deltaRadius): the
//   angle in radians about the axis from where it was grabbed (right-handed about the axis's positive direction), and
//   how far the pointer's distance from the centre has changed in studs.
// OURS: the shapes, sizes and the rings' colours (our palette, by axis) are our own; a press on a handle still reaches
// the rest of the game's input (UserInputService sees it).
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Vector3, Color3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.js';
import { isA, EnumItem, ENUMS } from '../datamodel.js';

const FACES = [['Right', [1, 0, 0]], ['Top', [0, 1, 0]], ['Back', [0, 0, 1]], ['Left', [-1, 0, 0]], ['Bottom', [0, -1, 0]], ['Front', [0, 0, -1]]];
const AXES = [['X', [1, 0, 0], '#E36B45'], ['Y', [0, 1, 0], '#2B8C82'], ['Z', [0, 0, 1], '#4A5BA8']];
const SCREEN = 0.03; // a handle's radius, as a fraction of its distance from the camera
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const hex = h => new Color3(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export class HandleSet {
  constructor(scene, dm, canvas) {
    Object.assign(this, { scene, dm, canvas });
    this.items = new Map(); // handles -> { root, meshes: [{ mesh, key }] , mat }
    this.list = null; this.hover = null; this.drag = null;
    dm.watch((inst, key) => { if (key === 'Parent') this.list = null; });
    addEventListener('pointermove', e => this.move(e), { capture: true });
    addEventListener('pointerdown', e => this.down(e), { capture: true });
    addEventListener('pointerup', e => this.up(e), { capture: true });
  }
  all() {
    if (this.list) return this.list;
    const out = [], walk = (i, live) => { for (const c of i.children) { if (isA(c.ClassName, 'HandlesBase')) out.push([c, live]); walk(c, live); } };
    walk(this.dm.workspace, false);
    const lp = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, pg = lp && lp.children.find(c => c.ClassName === 'PlayerGui');
    if (pg) walk(pg, true);
    if (this.dm.services.CoreGui) walk(this.dm.services.CoreGui, true);
    return (this.list = out);
  }
  frameOf(h) {
    const a = h.props.Adornee;
    if (!a || a.destroyed || !isA(a.ClassName, 'BasePart') || !a.props.CFrame) return null;
    for (let p = a.parent; ; p = p.parent) { if (!p) return null; if (p === this.dm.workspace) break; }
    return { cf: a.props.CFrame, size: [a.props.Size.x, a.props.Size.y, a.props.Size.z] };
  }
  // ---- drawing (each frame)
  update() {
    const seen = new Set(), cam = this.scene.activeCamera, eye = cam && cam.globalPosition;
    for (const [h, live] of this.all()) {
      if (h.destroyed) continue;
      const f = h.props.Visible ? this.frameOf(h) : null;
      let e = this.items.get(h);
      const sig = h.ClassName === 'Handles' ? `H${h.props.Faces.mask}${h.props.Style}` : `A${h.props.Axes.mask}`;
      if (e && e.sig !== sig) { this.drop(e); this.items.delete(h); e = null; }
      if (!f) { if (e) e.root.setEnabled(false); continue; }
      seen.add(h);
      if (!e) { e = this.build(h, sig); this.items.set(h, e); }
      e.live = live; e.frame = f;
      const c = f.cf, centre = [c.x, c.y, c.z], d = eye ? Math.hypot(eye.x - c.x, eye.y - c.y, eye.z - c.z) : 20, r = Math.max(0.05, SCREEN * d);
      e.r = r;
      for (const m of e.meshes) {
        if (h.ClassName === 'Handles') {
          const n = this.worldDir(c, m.dir), half = Math.abs(dot(m.dir, [f.size[0] / 2, f.size[1] / 2, f.size[2] / 2])), off = half + r * 2.2;
          m.at = [centre[0] + n[0] * off, centre[1] + n[1] * off, centre[2] + n[2] * off]; m.n = n;
          m.mesh.position.set(...m.at); m.mesh.scaling.set(r, r, r);
          m.mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), new Vector3(...n), new Quaternion());
        } else {
          const n = this.worldDir(c, m.dir), R = Math.max(...f.size) * 0.5 + r * 3;
          m.n = n; m.R = R; m.at = centre;
          m.mesh.position.set(...centre); m.mesh.scaling.set(R, R, R);
          m.mesh.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), new Vector3(...n), new Quaternion());
        }
        const lit = this.hover && this.hover.h === h && this.hover.key === m.key;
        m.mat.alpha = 1 - Math.min(1, Math.max(0, +h.props.Transparency || 0));
        m.mat.emissiveColor = lit ? new Color3(0.25, 0.25, 0.25) : new Color3(0, 0, 0);
        if (h.ClassName === 'Handles') { const C = h.props.Color3; m.mat.albedoColor = new Color3(C.r, C.g, C.b).toLinearSpace(); }
      }
      e.root.setEnabled(true);
    }
    for (const [h, e] of this.items) if (!seen.has(h)) { e.root.setEnabled(false); if (h.destroyed || !this.all().some(([x]) => x === h)) { this.drop(e); this.items.delete(h); } }
  }
  worldDir(cf, d) { const m = cf.m; return [m[3] * d[0] + m[4] * d[1] + m[5] * d[2], m[6] * d[0] + m[7] * d[1] + m[8] * d[2], m[9] * d[0] + m[10] * d[1] + m[11] * d[2]]; }
  build(h, sig) {
    const s = this.scene, name = h.ClassName + '#' + h.handle, root = new TransformNode(name, s), meshes = [];
    const mat = (k, colour) => { const m = new PBRMaterial(name + ':' + k, s); m.unlit = true; m.metallic = 0; m.roughness = 1; m.backFaceCulling = false; if (colour) m.albedoColor = hex(colour).toLinearSpace(); m.disableDepthWrite = false; return m; };
    if (h.ClassName === 'Handles') {
      const arrow = h.props.Style === 'Movement';
      for (const [face, dir] of FACES) {
        if (!h.props.Faces.has(face)) continue;
        const m = arrow ? MeshBuilder.CreateCylinder(name + ':' + face, { diameterTop: 0, diameterBottom: 2, height: 2.6, tessellation: 20 }, s) : MeshBuilder.CreateSphere(name + ':' + face, { diameter: 2, segments: 12 }, s);
        const mt = mat(face); m.material = mt; m.parent = root; m.isPickable = true; m.renderingGroupId = 1; m.metadata = { handles: h, key: face };
        meshes.push({ mesh: m, mat: mt, key: face, dir });
      }
    } else {
      for (const [axis, dir, colour] of AXES) {
        if (!h.props.Axes.has(axis)) continue;
        const m = MeshBuilder.CreateTorus(name + ':' + axis, { diameter: 2, thickness: 0.06, tessellation: 64 }, s);
        const mt = mat(axis, colour); m.material = mt; m.parent = root; m.isPickable = true; m.renderingGroupId = 1; m.metadata = { handles: h, key: axis };
        meshes.push({ mesh: m, mat: mt, key: axis, dir });
      }
    }
    return { root, meshes, sig };
  }
  drop(e) { for (const m of e.meshes) { m.mesh.dispose(); m.mat.dispose(); } e.root.dispose(); }
  // ---- the mouse
  ray(ev) {
    const r = this.canvas.getBoundingClientRect(), eng = this.scene.getEngine();
    const x = (ev.clientX - r.left) * eng.getRenderWidth() / r.width, y = (ev.clientY - r.top) * eng.getRenderHeight() / r.height;
    const ray = this.scene.createPickingRay(x, y, Matrix.Identity(), this.scene.activeCamera);
    return { o: [ray.origin.x, ray.origin.y, ray.origin.z], d: [ray.direction.x, ray.direction.y, ray.direction.z], ray };
  }
  pick(ev) {
    const { ray } = this.ray(ev);
    const hit = this.scene.pickWithRay(ray, m => !!(m.metadata && m.metadata.handles && this.items.get(m.metadata.handles) && this.items.get(m.metadata.handles).live && m.isEnabled()));
    return hit && hit.hit ? { h: hit.pickedMesh.metadata.handles, key: hit.pickedMesh.metadata.key } : null;
  }
  fire(h, ev, args) { this.dm.fire(h, ev, args); }
  arg(h, key) { const t = h.ClassName === 'Handles' ? 'NormalId' : 'Axis'; return new EnumItem(t, key, ENUMS[t][key]); }
  move(ev) {
    if (this.drag) { this.dragTo(ev); return; }
    if (ev.target !== this.canvas) { this.setHover(null); return; }
    this.setHover(this.pick(ev));
  }
  setHover(p) {
    const was = this.hover;
    if (was && p && was.h === p.h && was.key === p.key) return;
    if (was && !was.h.destroyed) this.fire(was.h, 'MouseLeave', [this.arg(was.h, was.key)]);
    this.hover = p;
    if (p) this.fire(p.h, 'MouseEnter', [this.arg(p.h, p.key)]);
  }
  down(ev) {
    if ((ev.pointerType === 'mouse' && ev.button !== 0) || ev.target !== this.canvas) return;
    const p = this.pick(ev);
    if (!p) return;
    const e = this.items.get(p.h), m = e.meshes.find(x => x.key === p.key), { o, d } = this.ray(ev);
    this.drag = { ...p, m, start: p.h.ClassName === 'Handles' ? this.along(m, o, d) : this.onRing(m, o, d) };
    this.fire(p.h, 'MouseButton1Down', [this.arg(p.h, p.key)]);
  }
  dragTo(ev) {
    const g = this.drag, { o, d } = this.ray(ev);
    if (g.h.destroyed) { this.drag = null; return; }
    if (g.h.ClassName === 'Handles') {
      const t = this.along(g.m, o, d);
      if (t != null && g.start != null) this.fire(g.h, 'MouseDrag', [this.arg(g.h, g.key), t - g.start]);
    } else {
      const now = this.onRing(g.m, o, d);
      if (now && g.start) {
        const n = g.m.n, a = Math.atan2(dot(cross(g.start.v, now.v), n), dot(g.start.v, now.v));
        this.fire(g.h, 'MouseDrag', [this.arg(g.h, g.key), a, now.r - g.start.r]);
      }
    }
  }
  up(ev) {
    const g = this.drag;
    if (!g) return;
    this.drag = null;
    if (!g.h.destroyed) this.fire(g.h, 'MouseButton1Up', [this.arg(g.h, g.key)]);
  }
  // Where along a handle's normal line (from the handle) the pointer's ray passes closest, in studs.
  along(m, o, d) {
    const n = m.n, w = sub(o, m.at), a = dot(d, d), b = dot(d, n), c = dot(n, n), dd = dot(d, w), e = dot(n, w), den = a * c - b * b;
    if (Math.abs(den) < 1e-9) return null;
    return (a * e - b * dd) / den;
  }
  // Where the pointer's ray meets a ring's plane: the vector from the centre and its length.
  onRing(m, o, d) {
    const n = m.n, den = dot(d, n);
    if (Math.abs(den) < 1e-6) return null;
    const t = dot(sub(m.at, o), n) / den, p = [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t], v = sub(p, m.at);
    return { v, r: Math.hypot(...v) };
  }
}
