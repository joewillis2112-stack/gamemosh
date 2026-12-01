// The two part materials drawn by shaders rather than maps (Roblox's Material names, our look):
//
// Glass refracts what's behind it. Roblox's Glass is see-through by the part's Transparency and, at its
// higher graphics levels, bends the scene behind it; ours: Babylon's PBR refraction reading a copy of the
// scene drawn without the glass (one render target, shared by every glass part, made only while a
// see-through glass part exists), tinted by the part's Color, the copy's size by tier (none on low,
// where glass stays alpha-blended as before). Transparency is how much of the scene behind shows
// (refractionIntensity) instead of how faint the part is drawn, so the gloss and reflections stay.
//
// ForceField (OURS, drawn not to read as Roblox's scrolling energy texture): a warm glow in the part's
// Color, brightest at the silhouette (a rim), with soft bands rising slowly through it, added onto
// the scene (it blooms), fainter with Transparency. Its time is the frame clock (1/60 s a frame in
// the test harness, so shots repeat).
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { RegisterClass } from '@babylonjs/core/Misc/typeStore.js';

/** The behind-the-glass copy's size, a share of the screen, per tier (0: no refraction). */
export const GLASS_RATIO = { low: 0, phone: 0.25, high: 0.5, ultra: 1 };
export const GLASS_IOR = 1.5; // (OURS: window glass)

export class Glass {
  constructor(scene, { quality = 'high' } = {}) {
    Object.assign(this, { scene, rt: null, ratio: GLASS_RATIO[quality] ?? 0.5 });
    this.parts = new Map(); // mesh -> { mat, transparency }
  }
  get on() { return this.ratio > 0; }
  setTier(name) {
    const r = GLASS_RATIO[name] ?? 0.5;
    if (r === this.ratio) return;
    this.ratio = r; this.dropTarget();
    for (const [mesh, g] of this.parts) this.wear(mesh, g.mat, g.transparency, g.thickness);
  }
  target() {
    if (this.rt || !this.on) return this.rt;
    // As Babylon's own glTF transmission helper sets its copy up: linear half floats, no image processing
    // (the glass's output gets it once, with the rest of the frame), mipmaps for rough glass.
    const rt = this.rt = new RenderTargetTexture('glass: the scene behind', { ratio: this.ratio }, this.scene, true, undefined, Constants.TEXTURETYPE_HALF_FLOAT);
    rt.renderListPredicate = m => !this.parts.has(m) && !!m.material; // everything but the see-through glass itself
    rt.gammaSpace = false; rt.disableImageProcessing = true; rt.lodGenerationScale = 1; rt.lodGenerationOffset = -4;
    rt.clearColor = this.scene.clearColor.toLinearSpace(); rt.clearColor.a = 0;
    this.scene.customRenderTargets.push(rt);
    return rt;
  }
  dropTarget() {
    if (!this.rt) return;
    const i = this.scene.customRenderTargets.indexOf(this.rt); if (i >= 0) this.scene.customRenderTargets.splice(i, 1);
    for (const g of this.parts.values()) { g.mat.subSurface.refractionTexture = null; g.mat.subSurface.isRefractionEnabled = false; }
    this.rt.dispose(); this.rt = null;
  }
  /** A Glass part's material and Transparency: refracting if see-through (and the tier refracts), else
   *  plain. Returns true when it refracts (the mesh is then drawn whole: the refraction shows through). */
  wear(mesh, mat, transparency, thickness = 1) {
    const see = transparency > 0 && transparency < 1 && this.on;
    const ss = mat.subSurface;
    if (!see) { this.release(mesh, mat); return false; }
    this.parts.set(mesh, { mat, transparency, thickness });
    ss.isRefractionEnabled = true; ss.refractionTexture = this.target();
    ss.indexOfRefraction = GLASS_IOR; ss.refractionIntensity = transparency;
    // The part's thinnest side as the glass's thickness (studs): a pane barely shifts what's behind it, a
    // ball bends it like a lens (Babylon's default, 1, made thin panes shift the scene).
    ss.minimumThickness = 0; ss.maximumThickness = thickness;
    // The part's Color tints what shows through, at half strength (OURS: the albedo as a full tint, Babylon's
    // own option, made pale glass at Transparency 0.9 show the scene at about half its brightness).
    const c = mat.albedoColor; ss.useAlbedoToTintRefraction = false;
    ss.tintColor.set(0.5 + 0.5 * c.r, 0.5 + 0.5 * c.g, 0.5 + 0.5 * c.b);
    mat.alpha = 1; mat.transparencyMode = PBRMaterial.MATERIAL_OPAQUE;
    return true;
  }
  release(mesh, mat) {
    if (!this.parts.has(mesh)) return;
    this.parts.delete(mesh);
    if (mat) { mat.subSurface.isRefractionEnabled = false; mat.subSurface.refractionTexture = null; }
    if (!this.parts.size) this.dropTarget();
  }
}

// ---- ForceField: a plugin on the part's PBR material, its clock shared.
const ff = { t: 0 };
const FIXED = typeof location !== 'undefined' && new URLSearchParams(location.search).has('test');
let clockScene = null;
function runClock(scene) {
  if (clockScene) return;
  clockScene = scene;
  scene.onBeforeRenderObservable.add(() => { ff.t += FIXED ? 1 / 60 : Math.min(scene.getEngine().getDeltaTime() / 1000, 0.1); });
}
export class ForceFieldPlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'StudioForceField', 310, { STUDIO_FF: false }, false);
    this.on = false; this.strength = 1;
    this.registerForExtraEvents = true; // (for hardBindForSubMesh: set before the plugin joins the material)
    this._pluginManager._addPlugin(this);
    this._enable(true);
  }
  set(on, transparency = 0) { if (on !== this.on) { this.on = on; this.markAllDefinesAsDirty(); } this.strength = 1 - transparency; }
  getClassName() { return 'StudioForceFieldPlugin'; }
  prepareDefines(defines) { defines.STUDIO_FF = this.on; }
  getUniforms() { return { ubo: [{ name: 'ffParams', size: 4, type: 'vec4' }], fragment: '#ifdef STUDIO_FF\nuniform vec4 ffParams;\n#endif\n' }; }
  // (hardBind: called on every draw; the plain bind is skipped while the scene's cached material is this one)
  hardBindForSubMesh(ubo) { if (this.on) ubo.updateFloat4('ffParams', ff.t, this.strength, 0, 0); }
  bindForSubMesh(ubo) { this.hardBindForSubMesh(ubo); }
  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `
#ifdef STUDIO_FF
{
  float ft = ffParams.x;
  float rim = pow(1.0 - clamp(abs(dot(viewDirectionW, normalW)), 0.0, 1.0), 2.2);
  vec3 fp = vPositionW;
  // Soft bands rising through the part, bent by two slow waves so they never read as stripes.
  float w = (fp.y - ft * 1.2) * 1.1 + sin(fp.x * 0.7 + ft * 0.5) * 1.4 + sin(fp.z * 0.6 - ft * 0.4) * 1.4;
  float band = smoothstep(0.55, 1.0, 0.5 + 0.5 * sin(w));
  float glow = (rim * 0.85 + band * 0.35 + 0.04) * ffParams.y;
  finalColor = vec4(vAlbedoColor.rgb * glow * 2.2, clamp(glow, 0.0, 1.0));
}
#endif
`,
    };
  }
}
RegisterClass('BABYLON.StudioForceFieldPlugin', ForceFieldPlugin);

/** A ForceField part's material (on) or any other (off): additive, unlit glow, no depth writes. */
export function forceFieldLook(scene, mat, on, transparency) {
  runClock(scene);
  const p = mat.studioFF || (on ? (mat.studioFF = new ForceFieldPlugin(mat)) : null);
  if (!p) return;
  p.set(on, transparency);
  if (on) { mat.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND; mat.alphaMode = Constants.ALPHA_ADD; mat.alpha = 0.999; mat.disableDepthWrite = true; mat.backFaceCulling = true; }
  else { mat.alphaMode = Constants.ALPHA_COMBINE; mat.disableDepthWrite = false; }
}
