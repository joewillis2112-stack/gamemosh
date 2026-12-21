// 3D adornments (web/datamodel.js GuiBase3d and its classes; classes/SelectionBox.yaml, SelectionSphere.yaml,
// HandleAdornment.yaml and the shapes): drawn while Visible, with an Adornee in the Workspace, when they are under the
// Workspace or where GUI is drawn (the local player's PlayerGui, CoreGui). Colours are the script's (Color3,
// Transparency, SurfaceColor3, SurfaceTransparency); the shapes and how they're built are OURS.
// - SelectionBox: the adornee's box (a Model's bounding box) as twelve edge bars LineThickness thick, centred on its
//   edges, and six faces in SurfaceColor3.
// - SelectionSphere: a sphere through the box's corners in SurfaceColor3, and a ring of Color3 around it facing the
//   camera.
// - Handles, at Adornee * (SizeRelativeOffset x half its size) * CFrame: a box (Size), a sphere (Radius), a cylinder
//   (Radius, Height, a pie slice of Angle; OURS: along the CFrame's Z, and InnerRadius isn't hollowed yet), a cone
//   (Radius at the CFrame's origin, its tip Height along the LookVector; OURS: the axis), a pyramid (Sides, base Size,
//   tip along the LookVector), a line (Length along the LookVector, Thickness pixels), an image (Size studs, facing the
//   camera), a wireframe (its lines as rods Thickness pixels wide, the points times Scale; OURS: texts not drawn yet).
// - SurfaceSelection: a panel over its Adornee's TargetSurface face (a part's box), a hair off it, in Color3.
// - SelectionPartLasso and SelectionPointLasso (deprecated): a cord from the Humanoid's torso (Torso, UpperTorso or its
//   root) to the part's centre or the point, with a loop at that end, in Color3. FloorWire (deprecated): a wire
//   WireRadius thick from From's centre to To's, beads StudsBetweenTextures apart flowing along it at Velocity studs a
//   second (CycleOffset shifting them). OURS: the shapes, the straight route, and the beads standing for its Texture
//   (not drawn).
// - Shading: Default and XRay unlit, Shaded and XRayShaded lit; XRay ones, AlwaysOnTop ones (unless ZIndex is -1) and
//   AdornShading.AlwaysOnTop draw over the world, higher ZIndex over lower.
// - OURS: not culled by distance (AdornCullingMode); handles don't take input yet (MouseButton1Down and the rest).
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Vector3, Color3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.js';
import { isA, methodOf } from '../datamodel.js';
import { CF } from '../cframe.js';
import { viewHalfHeight } from './camera.js';

const en = v => v && v.name || v;
const SURFACE_FACES = { Right: [0, 1], Left: [0, -1], Top: [1, 1], Bottom: [1, -1], Back: [2, 1], Front: [2, -1] }; // NormalId: [axis, sign]
const quat = cf => new Quaternion(...cf.toQuat());

export class Adornments {
  constructor(scene, dm) {
    Object.assign(this, { scene, dm });
    this.items = new Map(); // adornment -> { root, parts: {...}, sig }
    this.list = null;
    dm.watch((inst, key) => { if (key === 'Parent' && isA(inst.ClassName, 'GuiBase3d')) this.list = null; if (key === 'Parent' && inst.children.length) this.list = null; if (this.items.has(inst) && key !== 'Parent') this.items.get(inst).dirty = true; });
  }
  // Every adornment where adornments are drawn.
  adornments() {
    if (this.list) return this.list;
    const out = [], walk = i => { for (const c of i.children) { if (isA(c.ClassName, 'GuiBase3d') && !isA(c.ClassName, 'HandlesBase')) out.push(c); walk(c); } }; // (Handles and ArcHandles: runtime/handles.js)
    walk(this.dm.workspace);
    const lp = this.dm.services.Players && this.dm.services.Players.props.LocalPlayer, pg = lp && lp.children.find(c => c.ClassName === 'PlayerGui');
    if (pg) walk(pg);
    if (this.dm.services.CoreGui) walk(this.dm.services.CoreGui);
    return (this.list = out);
  }
  // The adornee's frame and size: a part's, a Model's bounding box; null when it isn't drawn.
  frameOf(a) {
    const t = a && !a.destroyed && a.props;
    if (!t || !this.dm.workspace || !inWorkspace(a, this.dm.workspace)) return null;
    if (isA(a.ClassName, 'BasePart') && t.CFrame) return { cf: t.CFrame, size: [t.Size.x, t.Size.y, t.Size.z] };
    if (a.ClassName === 'Model' || a.ClassName === 'Workspace') { try { const [cf, s] = methodOf('Model', 'GetBoundingBox')(a); return { cf, size: [s.x, s.y, s.z] }; } catch { return null; } }
    return null;
  }
  // A lasso's or a FloorWire's two ends (world points), or null when either is missing.
  ends(ad) {
    const P = ad.props, c = ad.ClassName, at = i => { const f = this.frameOf(i); return f && [f.cf.x, f.cf.y, f.cf.z]; };
    if (c === 'FloorWire') { const a = at(P.From), b = at(P.To); return a && b ? [a, b] : null; }
    const h = P.Humanoid, m = h && !h.destroyed && h.ClassName === 'Humanoid' ? h.parent : null;
    const torso = m && (['Torso', 'UpperTorso', 'HumanoidRootPart'].map(n => m.children.find(x => x.props.Name === n && isA(x.ClassName, 'BasePart'))).find(Boolean));
    const a = torso && at(torso);
    if (!a) return null;
    if (c === 'SelectionPartLasso') { const b = at(P.Part); return b ? [a, b] : null; }
    const q = P.Point; return [a, [q.x, q.y, q.z]];
  }
  // (PBR, as the rest of the scene: unlit draws the colour flat; lit, a matte surface under the scene's light.)
  material(name, lit) {
    const m = new PBRMaterial(name, this.scene);
    m.unlit = !lit; m.metallic = 0; m.roughness = 0.6; m.backFaceCulling = false;
    return m;
  }
  paint(m, rgb, transparency, lit) {
    m.unlit = !lit;
    m.albedoColor = new Color3(rgb.r, rgb.g, rgb.b).toLinearSpace();
    m.alpha = 1 - Math.min(1, Math.max(0, transparency));
  }
  update() {
    const seen = new Set();
    for (const ad of this.adornments()) {
      if (ad.destroyed) continue;
      const P = ad.props, f = !P.Visible ? null : isLine(ad) ? this.ends(ad) : this.frameOf(P.Adornee);
      let e = this.items.get(ad);
      if (!f) { if (e) e.root.setEnabled(false); continue; }
      seen.add(ad);
      const sig = this.signature(ad);
      if (e && e.sig !== sig) { this.drop(ad, e); e = null; }
      if (!e) { e = this.build(ad, sig); this.items.set(ad, e); }
      this.place(ad, e, f);
      if (e.dirty || e.fresh) { this.style(ad, e); e.dirty = false; e.fresh = false; }
      e.root.setEnabled(true);
    }
    for (const [ad, e] of this.items) if (!seen.has(ad) && (ad.destroyed || !this.adornments().includes(ad))) { this.drop(ad, e); this.items.delete(ad); }
  }
  // What the meshes are built from (a change rebuilds them).
  signature(ad) {
    const P = ad.props, c = ad.ClassName;
    if (c === 'CylinderHandleAdornment') return `${c}|${P.Angle}`;
    if (c === 'ConeHandleAdornment') return `${c}|${P.Hollow}`;
    if (c === 'PyramidHandleAdornment') return `${c}|${Math.round(Math.min(32, Math.max(3, P.Sides)))}`;
    if (c === 'ImageHandleAdornment') return `${c}|${P.Image}`;
    if (c === 'WireframeHandleAdornment') return `${c}|${ad.wireVersion || 0}`;
    return c;
  }
  build(ad, sig) {
    const s = this.scene, c = ad.ClassName, name = c + '#' + ad.handle, root = new TransformNode(name, s), parts = {};
    const lit = ['Shaded', 'XRayShaded'].includes(en(ad.props.Shading));
    const mesh = (m, mat) => { m.parent = root; m.isPickable = false; m.material = mat; m.metadata = { adornment: ad }; return m; };
    const zAxis = m => { m.bakeTransformIntoVertices(Matrix.RotationX(Math.PI / 2)); return m; }; // (Babylon's shapes stand on Y; these run along Z)
    if (isLine(ad)) {
      parts.mat = this.material(name, false);
      parts.cord = mesh(MeshBuilder.CreateCylinder(name + ':c', { diameter: 1, height: 1, tessellation: 10 }, s), parts.mat);
      if (c === 'FloorWire') parts.beads = Array.from({ length: BEADS }, (_, i) => mesh(MeshBuilder.CreateSphere(name + ':b' + i, { diameter: 1, segments: 8 }, s), parts.mat));
      else parts.loop = mesh(MeshBuilder.CreateTorus(name + ':l', { diameter: 1, thickness: 0.12, tessellation: 24 }, s), parts.mat);
    } else if (c === 'SelectionBox') {
      parts.lineMat = this.material(name + ':line', false); parts.faceMat = this.material(name + ':face', false);
      parts.edges = Array.from({ length: 12 }, (_, i) => mesh(MeshBuilder.CreateBox(name + ':e' + i, { size: 1 }, s), parts.lineMat));
      parts.faces = mesh(MeshBuilder.CreateBox(name + ':f', { size: 1 }, s), parts.faceMat);
    } else if (c === 'SurfaceSelection') {
      parts.mat = this.material(name, false);
      parts.shape = mesh(MeshBuilder.CreatePlane(name, { size: 1 }, s), parts.mat);
    } else if (c === 'SelectionSphere') {
      parts.lineMat = this.material(name + ':line', false); parts.faceMat = this.material(name + ':face', false);
      parts.sphere = mesh(MeshBuilder.CreateSphere(name + ':s', { diameter: 2, segments: 24 }, s), parts.faceMat);
      parts.ring = mesh(MeshBuilder.CreateTorus(name + ':r', { diameter: 2, thickness: 0.04, tessellation: 48 }, s), parts.lineMat);
    } else {
      parts.mat = this.material(name, lit);
      if (c === 'BoxHandleAdornment') parts.shape = mesh(MeshBuilder.CreateBox(name, { size: 1 }, s), parts.mat);
      else if (c === 'SphereHandleAdornment') parts.shape = mesh(MeshBuilder.CreateSphere(name, { diameter: 2, segments: 20 }, s), parts.mat);
      else if (c === 'CylinderHandleAdornment') { const arc = Math.min(1, Math.max(0.001, (+ad.props.Angle || 360) / 360)); parts.shape = mesh(zAxis(MeshBuilder.CreateCylinder(name, { diameter: 2, height: 1, tessellation: 32, arc, enclose: arc < 1 }, s)), parts.mat); }
      else if (c === 'ConeHandleAdornment') { const m = MeshBuilder.CreateCylinder(name, { diameterTop: 0, diameterBottom: 2, height: 1, tessellation: 32, cap: ad.props.Hollow ? 0 : 3 }, s); m.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0).multiply(Matrix.RotationX(-Math.PI / 2))); parts.shape = mesh(m, parts.mat); }
      else if (c === 'PyramidHandleAdornment') { const n = Math.round(Math.min(32, Math.max(3, ad.props.Sides))); const m = MeshBuilder.CreateCylinder(name, { diameterTop: 0, diameterBottom: 1, height: 1, tessellation: n }, s); m.convertToFlatShadedMesh(); m.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0).multiply(Matrix.RotationX(-Math.PI / 2))); parts.shape = mesh(m, parts.mat); }
      else if (c === 'LineHandleAdornment') { const m = MeshBuilder.CreateCylinder(name, { diameter: 1, height: 1, tessellation: 8 }, s); m.bakeTransformIntoVertices(Matrix.Translation(0, 0.5, 0).multiply(Matrix.RotationX(-Math.PI / 2))); parts.shape = mesh(m, parts.mat); }
      else if (c === 'ImageHandleAdornment') {
        parts.shape = mesh(MeshBuilder.CreatePlane(name, { size: 1 }, s), parts.mat);
        parts.shape.billboardMode = TransformNode.BILLBOARDMODE_ALL;
        const url = String(ad.props.Image || '');
        if (url && !/^rbx/.test(url)) { const tex = new Texture(url, s); tex.hasAlpha = true; parts.mat.albedoTexture = tex; parts.mat.useAlphaFromAlbedoTexture = true; parts.tex = tex; } // (Roblox's ids aren't fetched: the asset gate)
      } else if (c === 'WireframeHandleAdornment') {
        // Each line a thin rod (a 1-unit cylinder turned onto it), in the colour it was added in; Thickness pixels wide
        // (place()). (WebGL lines are a pixel wide at most, and our pipeline doesn't draw them.)
        const W = ad.wire || { lines: [] }, mats = new Map();
        parts.segs = W.lines.map(([a, b, k], i) => {
          const key = k.join(), m = mats.get(key) || (() => { const q = this.material(name + ':' + key, false); q.albedoColor = new Color3(...k).toLinearSpace(); mats.set(key, q); return q; })();
          const A = new Vector3(...a), B = new Vector3(...b), d = B.subtract(A), len = d.length();
          const rod = mesh(MeshBuilder.CreateCylinder(name + ':w' + i, { diameter: 1, height: 1, tessellation: 6 }, s), m);
          rod.position = A.add(B).scale(0.5);
          if (len > 1e-6) rod.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), d.scale(1 / len), new Quaternion());
          return { rod, len, color: k };
        });
        parts.wireMats = [...mats.values()];
      }
    }
    return { root, parts, sig, fresh: true };
  }
  // Where it is now, and its size.
  place(ad, e, f) {
    if (isLine(ad)) return this.placeLine(ad, e, f);
    const P = ad.props, c = ad.ClassName, half = f.size.map(v => v / 2);
    if (c === 'SelectionBox' || c === 'SelectionSphere') {
      e.root.position.set(f.cf.x, f.cf.y, f.cf.z); e.root.rotationQuaternion = quat(f.cf); e.root.scaling.set(1, 1, 1);
      if (c === 'SelectionBox') {
        const t = Math.max(0, +P.LineThickness || 0), [hx, hy, hz] = half;
        let i = 0;
        for (const [ax, len] of [[0, f.size[0] + t], [1, f.size[1] + t], [2, f.size[2] + t]]) for (const sa of [-1, 1]) for (const sb of [-1, 1]) {
          const m = e.parts.edges[i++], p = [0, 0, 0], other = [0, 1, 2].filter(k => k !== ax);
          p[other[0]] = sa * half[other[0]]; p[other[1]] = sb * half[other[1]];
          m.position.set(...p); m.scaling.set(ax === 0 ? len : t, ax === 1 ? len : t, ax === 2 ? len : t); m.setEnabled(t > 0);
        }
        e.parts.faces.scaling.set(hx * 2 + 0.002, hy * 2 + 0.002, hz * 2 + 0.002);
      } else {
        const r = Math.hypot(...half);
        e.parts.sphere.scaling.set(r, r, r);
        // The ring faces the camera: its axis (the torus's Y) turned toward the camera, in the box's own frame.
        const cam = this.scene.activeCamera, ring = e.parts.ring;
        ring.scaling.set(r, r, r);
        if (cam) {
          const d = cam.globalPosition.subtract(e.root.position).normalize(), toLocal = Quaternion.Inverse(e.root.rotationQuaternion);
          const dl = d.rotateByQuaternionToRef(toLocal, new Vector3());
          ring.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), dl.normalize(), new Quaternion());
        }
      }
      return;
    }
    if (c === 'SurfaceSelection') {
      // The face's centre, a hair outside it, the plane (Babylon's faces -Z) turned to face out along the face's normal.
      const face = en(P.TargetSurface) || 'Right', F = SURFACE_FACES[face] || SURFACE_FACES.Right, [ax, sg] = F, n = [0, 0, 0]; n[ax] = sg;
      const at = f.cf.mul(new CF([n[0] * (half[0] + 0.01), n[1] * (half[1] + 0.01), n[2] * (half[2] + 0.01), 1, 0, 0, 0, 1, 0, 0, 0, 1]));
      e.root.position.set(at.x, at.y, at.z);
      e.root.rotationQuaternion = quat(f.cf).multiply(Quaternion.FromUnitVectorsToRef(new Vector3(0, 0, -1), new Vector3(...n), new Quaternion()));
      // The face's two sides, as the plane's X and Y after the turn: a side face is Z by Y, the top or bottom X by Z.
      const w = ax === 0 ? f.size[2] : f.size[0], h = ax === 1 ? f.size[2] : f.size[1];
      e.root.scaling.set(w, h, 1);
      return;
    }
    const off = P.SizeRelativeOffset, at = f.cf.mul(new CF([off.x * half[0], off.y * half[1], off.z * half[2], 1, 0, 0, 0, 1, 0, 0, 0, 1])).mul(P.CFrame || new CF());
    e.root.position.set(at.x, at.y, at.z); e.root.rotationQuaternion = quat(at);
    const sh = e.parts.shape;
    if (c === 'BoxHandleAdornment') e.root.scaling.set(P.Size.x, P.Size.y, P.Size.z);
    else if (c === 'SphereHandleAdornment') e.root.scaling.setAll(Math.max(0, P.Radius));
    else if (c === 'CylinderHandleAdornment') e.root.scaling.set(P.Radius, P.Radius, Math.max(0, P.Height));
    else if (c === 'ConeHandleAdornment') e.root.scaling.set(P.Radius, P.Radius, Math.max(0, P.Height));
    else if (c === 'PyramidHandleAdornment') e.root.scaling.set(P.Size, P.Size, Math.max(0, P.Height));
    else if (c === 'ImageHandleAdornment') e.root.scaling.set(P.Size.x, P.Size.y, 1);
    else if (c === 'WireframeHandleAdornment') {
      e.root.scaling.set(1, 1, 1);
      const w = Math.max(0.001, P.Thickness * this.pixel(e.root.position)), S = P.Scale;
      // Scale stretches the points; the rods stay Thickness pixels wide.
      for (const g of e.parts.segs || []) {
        const W = ad.wire, i = e.parts.segs.indexOf(g), [a, b] = W.lines[i], A = new Vector3(a[0] * S.x, a[1] * S.y, a[2] * S.z), B = new Vector3(b[0] * S.x, b[1] * S.y, b[2] * S.z), d = B.subtract(A), len = d.length();
        g.rod.position = A.add(B).scale(0.5); g.rod.scaling.set(w, len, w);
        if (len > 1e-6) g.rod.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), d.scale(1 / len), g.rod.rotationQuaternion || new Quaternion());
      }
    }
    else if (c === 'LineHandleAdornment') {
      const w = Math.max(0.001, P.Thickness * this.pixel(e.root.position));
      e.root.scaling.set(w, w, Math.max(0, P.Length));
    }
    if (sh) sh.setEnabled(true);
  }
  // A lasso's cord and loop, or a FloorWire's wire and beads, between its two ends.
  placeLine(ad, e, [a, b]) {
    const P = ad.props, X = e.parts, A = new Vector3(...a), B = new Vector3(...b), d = B.subtract(A), len = d.length(), u = len > 1e-6 ? d.scale(1 / len) : new Vector3(0, 1, 0);
    e.root.position.set(0, 0, 0); e.root.rotationQuaternion = null; e.root.scaling.set(1, 1, 1);
    const r = ad.ClassName === 'FloorWire' ? Math.max(0.005, +P.WireRadius || 0) : 0.06;
    X.cord.position = A.add(B).scale(0.5); X.cord.scaling.set(2 * r, len, 2 * r);
    X.cord.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), u, X.cord.rotationQuaternion || new Quaternion());
    if (X.loop) { X.loop.position = B; X.loop.scaling.setAll(1.2); X.loop.rotationQuaternion = Quaternion.FromUnitVectorsToRef(new Vector3(0, 1, 0), u, X.loop.rotationQuaternion || new Quaternion()); }
    if (X.beads) {
      const gap = Math.max(0.25, +P.StudsBetweenTextures || 4), t = this.dm.clock || 0, shift = (((+P.CycleOffset || 0) * gap + t * (+P.Velocity || 0)) % gap + gap) % gap;
      X.beads.forEach((m, i) => { const at = shift + i * gap, on = at <= len; m.setEnabled(on); if (on) { m.position = A.add(u.scale(at)); m.scaling.setAll(5 * r); } });
    }
  }
  // Studs a screen pixel covers at a point (Thickness in pixels: the width there that covers that many).
  pixel(at) {
    const cam = this.scene.activeCamera, eng = this.scene.getEngine();
    const d = cam ? Vector3.Distance(cam.globalPosition, at) : 10;
    const h = (eng.getRenderingCanvas() && eng.getRenderingCanvas().clientHeight) || eng.getRenderHeight(); // (CSS pixels)
    return cam && cam.fov ? 2 * viewHalfHeight(cam, d) / Math.max(1, h) : 0.01;
  }
  // Colours, transparency and the draw order.
  style(ad, e) {
    const P = ad.props, c = ad.ClassName, X = e.parts;
    if (c === 'SelectionBox' || c === 'SelectionSphere') {
      this.paint(X.lineMat, P.Color3, P.Transparency, false); this.paint(X.faceMat, P.SurfaceColor3, P.SurfaceTransparency, false);
      for (const m of [X.faces, X.sphere]) if (m) m.setEnabled(P.SurfaceTransparency < 1);
      return;
    }
    const shading = en(P.Shading), lit = shading === 'Shaded' || shading === 'XRayShaded';
    const onTop = shading === 'AlwaysOnTop' || shading === 'XRay' || shading === 'XRayShaded' || (P.AlwaysOnTop && P.ZIndex !== -1);
    if (X.mat) this.paint(X.mat, P.Color3, P.Transparency, lit);
    if (X.mat && X.mat.albedoTexture) X.mat.albedoColor = new Color3(1, 1, 1);
    for (const m of X.wireMats || []) m.alpha = 1 - Math.min(1, Math.max(0, P.Transparency));
    for (const m of e.root.getChildMeshes()) { m.renderingGroupId = onTop ? 1 : 0; m.alphaIndex = onTop ? 100 + (+P.ZIndex || 0) : Number.MAX_VALUE; }
  }
  drop(ad, e) {
    for (const m of e.root.getChildMeshes()) m.dispose(); // (their materials go just below, once)
    for (const k of ['lineMat', 'faceMat', 'mat']) if (e.parts[k]) e.parts[k].dispose();
    for (const m of e.parts.wireMats || []) m.dispose();
    if (e.parts.tex) e.parts.tex.dispose();
    e.root.dispose();
  }
}

const BEADS = 64; // (a FloorWire's beads at most)
function isLine(ad) { return ad.ClassName === 'FloorWire' || isA(ad.ClassName, 'SelectionLasso'); }
function inWorkspace(i, ws) { for (let a = i; a; a = a.parent) if (a === ws) return true; return false; }
