// ViewportFrames (web/datamodel.js ViewportFrame, WorldModel; classes/ViewportFrame.yaml), drawn:
// - Each shown frame's parts (loose, or in a WorldModel or Model inside it) are drawn in a scene of their own (World with
//   the frame as its root: the same parts and materials as the game's, no physics, no shadows: "no shadows or
//   post-processing effects are rendered").
// - Seen through the frame's CurrentCamera (its CFrame, FieldOfView, and the orthographic lens and ViewStretch; the
//   frame's own shape); without one, nothing.
// - Lit by Ambient from every side plus LightColor shining along LightDirection; no sky light ("as if
//   EnvironmentSpecularScale and EnvironmentDiffuseScale are both set to 0"). OURS: a face's colour is its albedo x
//   (Ambient + LightColor x N·L), in linear light.
// - One offscreen engine draws every frame in turn, in its canvas's bottom-left corner, and each picture is copied into
//   its frame's canvas (runtime/gui.js viewportImage), clear where nothing is drawn, so the frame's background shows.
// - A frame is drawn again when anything in it, it or its camera changes, and for a moment after (textures loading).
import { Engine } from '@babylonjs/core/Engines/engine.js';
import { Scene } from '@babylonjs/core/scene.js';
import { Vector3, Color3, Color4 } from '@babylonjs/core/Maths/math.js';
import { Viewport } from '@babylonjs/core/Maths/math.viewport.js';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { World } from './world.js';
import { applyLens } from './camera.js';
import { cameraLens, isA } from '../datamodel.js';

const SETTLE = 45; // frames drawn after a change, while textures arrive (and after that, until the scene is ready)
const lin = c => new Color3(c.r, c.g, c.b).toLinearSpace();

export class Viewports {
  constructor(dm, gui, { quality = 'low' } = {}) {
    Object.assign(this, { dm, gui, quality });
    this.frames = new Map(); // ViewportFrame -> { scene, world, cam, ambient, light, dirty, settle }
    this.engine = null;
    dm.watch((inst, key) => this.changed(inst, key));
  }
  // What a change touches: the frame, something inside it, its camera; a move anywhere might bring parts in or take them out.
  changed(inst, key) {
    if (!this.frames.size) return;
    if (key === 'Parent') { for (const f of this.frames.values()) f.dirty = true; return; }
    for (let p = inst; p; p = p.parent) { const f = this.frames.get(p); if (f) { f.dirty = true; return; } }
    if (isA(inst.ClassName, 'Camera')) for (const [vf, f] of this.frames) if (vf.props.CurrentCamera === inst) f.dirty = true;
  }
  ensureEngine() {
    if (this.engine) return this.engine;
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 64;
    this.engine = new Engine(this.canvas, true, { preserveDrawingBuffer: true, stencil: true, alpha: true, premultipliedAlpha: false });
    return this.engine;
  }
  frame(vf) {
    let f = this.frames.get(vf);
    if (f) return f;
    const scene = new Scene(this.ensureEngine());
    scene.useRightHandedSystem = true; // (as the game's: runtime/render.js)
    scene.clearColor = new Color4(0, 0, 0, 0);
    const cam = new ArcRotateCamera('viewport', 0, 1, 1, Vector3.Zero(), scene);
    cam.inputs.clear(); cam.minZ = 0.1; cam.maxZ = 5000;
    cam.lowerBetaLimit = cam.upperBetaLimit = cam.lowerRadiusLimit = cam.upperRadiusLimit = null;
    const ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
    ambient.specular = new Color3(0, 0, 0);
    const light = new DirectionalLight('light', new Vector3(-1, -1, -1), scene);
    const world = new World(scene, this.dm, null, { quality: this.quality, root: vf });
    f = { scene, world, cam, ambient, light, dirty: true, settle: 0 };
    this.frames.set(vf, f);
    return f;
  }
  drop(vf) { const f = this.frames.get(vf); if (!f) return; f.world.dispose(); f.scene.dispose(); this.frames.delete(vf); }
  // The frame's lights: Ambient from every side (a hemisphere light the same colour above and below), LightColor along
  // LightDirection.
  lights(f, vf) {
    const P = vf.props, a = lin(P.Ambient), d = P.LightDirection, n = Math.hypot(d.x, d.y, d.z);
    f.ambient.diffuse = a; f.ambient.groundColor = a.clone(); f.ambient.intensity = 1;
    f.light.diffuse = lin(P.LightColor); f.light.intensity = Math.PI; // (Babylon's PBR gives a punctual light 1/π of a hemisphere light's share: albedo x (Ambient + LightColor N·L))
    f.light.direction = n > 0 ? new Vector3(d.x / n, d.y / n, d.z / n) : new Vector3(0, -1, 0);
    f.light.setEnabled(n > 0);
  }
  // The camera: false without one.
  aim(f, vf, aspect) {
    const c = vf.props.CurrentCamera;
    if (!c || c.destroyed || !isA(c.ClassName, 'Camera')) return false;
    const m = (c.props.CFrame || { m: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1] }).m, cam = f.cam;
    const pos = new Vector3(m[0], m[1], m[2]), up = new Vector3(m[4], m[7], m[10]), back = new Vector3(m[5], m[8], m[11]);
    cam.upVector = up; // (an ArcRotateCamera 1 stud behind a target ahead, as the game's camera: runtime/camera.js apply)
    cam.setTarget(pos.subtract(back), false, true);
    cam.setPosition(pos);
    cam.fov = c.props.FieldOfView * Math.PI / 180;
    applyLens(cam, cameraLens(c, aspect));
    return true;
  }
  /** Each frame, after the GUI is laid out. */
  update() {
    const shown = this.gui.viewports;
    for (const vf of [...this.frames.keys()]) if (!shown.has(vf) || vf.destroyed) this.drop(vf);
    for (const [vf, e] of shown) {
      const cv = e.vp, A = vf.props.AbsoluteSize, dpr = Math.min(2, devicePixelRatio || 1);
      if (!cv || !A || vf.destroyed) continue;
      const w = Math.max(1, Math.round(A.x * dpr)), h = Math.max(1, Math.round(A.y * dpr));
      const f = this.frame(vf);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; f.dirty = true; }
      if (!f.dirty && f.settle <= 0) continue;
      f.settle = f.dirty ? SETTLE : f.settle - 1; f.dirty = false;
      const ctx = cv.getContext('2d');
      ctx.clearRect(0, 0, w, h);
      if (A.x < 1 || A.y < 1) continue;
      this.lights(f, vf);
      if (!this.aim(f, vf, w / h)) continue;
      // The engine's canvas grows to the largest frame; this one is drawn in its bottom-left corner.
      const E = this.engine, ec = this.canvas;
      if (ec.width < w || ec.height < h) E.setSize(Math.max(ec.width, w), Math.max(ec.height, h));
      f.cam.viewport = new Viewport(0, 0, w / ec.width, h / ec.height);
      f.scene.render();
      ctx.drawImage(ec, 0, ec.height - h, w, h, 0, 0, w, h);
      // Shaders compile and textures arrive in their own time, not in frames: draw again until they have (a slow phone,
      // or the test clock's frames all in one task, would use up SETTLE first and leave the frame empty).
      if (f.settle <= 1 && !f.scene.isReady(false)) f.settle = 2;
    }
  }
}
