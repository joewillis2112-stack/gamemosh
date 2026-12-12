// Draws the Lighting service: sun and moon from the time of day, ambient,
// environment light, exposure, fog/atmosphere, post effects, and the lighting
// style. Semantics from mashup-research/ROBLOX_LIGHTING_2026-10-09.md; where
// Roblox's mapping from a property to its shader is unknown, the constants here
// are ours, calibrated so a new Baseplate's values give the studio's judged look.
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';
import { Vector3, Color3 } from '@babylonjs/core/Maths/math.js';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration.js';
import { createSSAO } from './ssao.js';
import { tier } from './quality.js';
import { PostEffects } from './posteffects.js';
import { AtmosphereFog } from './atmosphere.js';
import { sunDirection, isA } from '../datamodel.js';

// Ours (calibrated to the look judged on 2026-10-08 at a Baseplate's Brightness 3):
const SUN_PER_BRIGHTNESS = 3.2 / 3;   // directional light intensity per unit of Brightness
const MOON_PER_BRIGHTNESS = 0.06;     // the moon, much dimmer, bluish
const SUN_COLOR = new Color3(1.0, 0.96, 0.9), LOW_SUN_COLOR = new Color3(1.0, 0.58, 0.32), MOON_COLOR = new Color3(0.62, 0.7, 0.9);
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const BASE_CONTRAST = 1.15;           // the studio's look before ColorCorrection
const SHADOW_SOFTNESS_UV = 0.3;       // contact-hardening light size at ShadowSoftness 1 (ours: 0.5 all but erased a wall's shadow)
const HORIZON = new Color3(0.72, 0.77, 0.84); // the sky's horizon colour (fog takes distant things to it)
// Bloom: Roblox's threshold is in its HDR range (0..4 in a gamma-2 buffer); these
// map a Baseplate's Bloom (Intensity 1, Size 24, Threshold 2) to the judged look.
const BLOOM_THRESHOLD = 0.45, BLOOM_WEIGHT = 0.25, BLOOM_KERNEL = 2;
// SSAO for LightingStyle Realistic: tuned against Blender Cycles (path-traced)
// fidelity goldens; radius given in metres there, so converted to studs here.
// Deterministic sweeps (2026-10-09), mean distance to Cycles, tuning scenes
// (FlightHelmet, AntiqueCamera, Lantern) / held-out (DamagedHelmet, ABeautifulGame):
// none 20.57 / 15.85; strength 2 radius 1 m 18.79 / 15.28; radius 0.5 m 19.58 / 15.27;
// 0.3 m 19.83 / 15.25. Radius 1 m left halos in a world scene (a smear beside the
// character, ghost outlines over blocks: places/lighting-lab.luau), so 0.5 m.
const SSAO = { totalStrength: 2, radiusMetres: 0.5, base: 0 };

const lin = c => new Color3(c.r, c.g, c.b).toLinearSpace(); // Roblox colours are sRGB-ish (gamma 2 in its shaders)

export class LightingController {
  constructor(R, scene, dm, camera, sky, quality = 'high') {
    Object.assign(this, { R, scene, dm, camera, sky, quality });
    this.L = dm.service('Lighting');
    this.ambient = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene);
    this.ambient.specular = Color3.Black();
    // The environment is the sky rendered into a cubemap (runtime/sky.js); its
    // own irradiance (spherical harmonics) is kept so the diffuse part can be
    // scaled apart from the specular part, and recaptured whenever the sky changes.
    this.env = sky ? sky.env : scene.environmentTexture;
    if (sky) { scene.environmentTexture = sky.env; sky.onEnvironment = () => { this.baseSH = null; this.dirty = true; this.update(); }; }
    this.fog = new AtmosphereFog(scene);
    this.post = camera ? new PostEffects(scene, camera, dm, { quality, sun: R.sun }) : null;
    this.pending = Promise.resolve();
    this.dirty = true;
    // A change to Lighting or a child of it; and any effect-like object changing parent
    // (an effect removed has no parent left to tell us it was Lighting's).
    const LOOKS = new Set(['Atmosphere', 'Sky', 'Clouds']);
    dm.watch((inst, key) => {
      if (!inst) return;
      if (inst === this.L || inst.parent === this.L) this.dirty = true;
      else if (key === 'Parent' && (isA(inst.ClassName, 'PostEffect') || LOOKS.has(inst.ClassName))) this.dirty = true;
    });
  }

  // Resolves once the sky for the current time is in the environment.
  settled() { return this.pending; }

  /** A new fidelity tier while running: ambient occlusion's resolution, the post passes (sun-ray
   *  taps) and the sky's size; the rest of the look is the place's and doesn't change. */
  setTier(name) {
    if (name === this.quality) return;
    this.quality = name;
    if (this.post) this.post.quality = name;
    if (this.sky && this.sky.resize && this.sky.n !== tier(name).skySize) {
      this.sky.resize(tier(name).skySize);
      this.env = this.sky.env; this.baseSH = null; this.skyKey = null; // the new cube lights the scene once it is drawn
    }
    this.dirty = true;
    this.update();
  }

  update() {
    if (!this.dirty) return;
    this.dirty = false;
    const P = this.L.props, { scene, R } = this;
    const kids = this.L.children, find = cls => kids.find(c => c.ClassName === cls && (c.props.Enabled !== false));

    // Sun by day, moon by night (the moon mirrors the sun in X and Y).
    const [sx, sy, sz] = sunDirection(P.ClockTime, P.GeographicLatitude);
    const day = sy > -0.05;
    const to = day ? [sx, sy, sz] : [-sx, -sy, sz];
    const fade = day ? Math.min(1, Math.max(0, (sy + 0.05) / 0.15)) : Math.min(1, Math.max(0, (-sy - 0.05) / 0.15));
    R.sun.direction.set(-to[0], -to[1], -to[2]);
    R.sun.position = R.sun.direction.scale(-200);
    R.sun.intensity = P.Brightness * (day ? SUN_PER_BRIGHTNESS : MOON_PER_BRIGHTNESS) * fade;
    // A low sun is reddened by the long path through the air (ours: a blend by elevation).
    R.sun.diffuse = day ? Color3.Lerp(LOW_SUN_COLOR, SUN_COLOR, smooth(0.0, 0.35, sy)) : MOON_COLOR;
    // ColorShift_Top and ColorShift_Bottom (classes/Lighting.yaml; Roblox's shader: Lamp0 on faces towards the sun or
    // moon, Lamp1 on faces turned away, both times Brightness: mashup-research/ROBLOX_LIGHTING_2026-10-09.md §3d).
    // UNSURE: Top added to the sun's own colour (black, the default, changes nothing). OURS: Bottom's light casts no
    // shadow (Roblox's is under its voxel sun shadow) and is only made while it isn't black.
    const top = lin(P.ColorShift_Top), bottom = lin(P.ColorShift_Bottom);
    R.sun.diffuse = R.sun.diffuse.add(top);
    if (bottom.r + bottom.g + bottom.b > 0) {
      if (!this.under) { this.under = new DirectionalLight('colorShiftBottom', new Vector3(0, 1, 0), scene); this.under.specular = new Color3(0, 0, 0); }
      this.under.direction.set(to[0], to[1], to[2]); this.under.diffuse = bottom; this.under.intensity = R.sun.intensity;
    } else if (this.under) { this.under.dispose(); this.under = null; }
    R.sun.shadowEnabled = P.GlobalShadows;
    // ShadowSoftness (Realistic only, as Roblox documents): 0 hard, 1 soft, as the
    // light size of contact-hardening shadows (the scale is ours). Soft keeps the
    // filtered shadows it always had.
    if (R.shadows) {
      const soft = P.LightingStyle === 'Realistic' ? Math.min(1, Math.max(0, P.ShadowSoftness)) : 0;
      R.shadows.useContactHardeningShadow = soft > 0;
      R.shadows.usePercentageCloserFiltering = soft === 0;
      if (soft > 0) R.shadows.contactHardeningLightSizeUVRatio = SHADOW_SOFTNESS_UV * soft;
    }
    // The sky follows the same sun and moon (re-rendered only when they move).
    // An Atmosphere's haze is graded into the same sky (runtime/sky.js), so it lights and fogs too.
    const atmo = kids.find(c => c.ClassName === 'Atmosphere');
    const A = atmo && atmo.props, toLin = c => [c.r, c.g, c.b].map(v => Math.pow(Math.max(0, v), 2.2));
    const atmosphere = A && A.Haze > 0 ? { haze: A.Haze, glare: A.Glare, color: toLin(A.Color), decay: toLin(A.Decay) } : null;
    // A Sky's own skybox (all six faces loadable: Roblox's built-in rbxasset:// ones leave our photo), turned by
    // SkyboxOrientation; the sky is asked for again once its images are in.
    const SP = (kids.find(c => c.ClassName === 'Sky') || {}).props;
    const faces = SP && ['SkyboxRt', 'SkyboxLf', 'SkyboxUp', 'SkyboxDn', 'SkyboxFt', 'SkyboxBk'].map(k => SP[k]);
    const urls = faces && faces.every(u => typeof u === 'string' && u && !/^rbx/i.test(u)) ? faces.map(u => /^(https?:|data:|blob:|\/)/.test(u) ? u : '../' + u) : null;
    if (this.sky && this.sky.skybox) {
      const uk = urls ? urls.join('|') : '';
      if (uk !== this.skyboxKey) { this.skyboxKey = uk; this.sky.skybox(urls).then(() => { if (this.skyboxKey === uk) { this.skyKey = null; this.dirty = true; this.update(); } }); }
    }
    const O = SP && SP.SkyboxOrientation, orientation = urls && O ? [O.x, O.y, O.z] : null;
    const celestial = SP ? { shown: SP.CelestialBodiesShown, sun: SP.SunAngularSize, moon: SP.MoonAngularSize, stars: SP.StarCount } : null;
    const key = [sx, sy, sz, JSON.stringify(atmosphere), orientation, JSON.stringify(celestial)].join(',');
    if (this.sky && key !== this.skyKey) { this.skyKey = key; this.pending = this.sky.set([sx, sy, sz], [-sx, -sy, sz], { atmosphere, orientation, celestial }); }

    // Ambient: outdoors gets OutdoorAmbient (never less than Ambient); with
    // GlobalShadows off there's no indoors/outdoors and Ambient applies (docs).
    // We have no sky-visibility term yet, so everything counts as outdoors.
    const a = P.Ambient, o = P.OutdoorAmbient;
    const amb = P.GlobalShadows ? { r: Math.max(a.r, o.r), g: Math.max(a.g, o.g), b: Math.max(a.b, o.b) } : a;
    this.ambient.diffuse = this.ambient.groundColor = lin(amb);
    this.ambient.intensity = 1;

    // Environment light: specular through environmentIntensity, diffuse through
    // the irradiance harmonics scaled by diffuse/specular.
    if (this.env) {
      const D = Math.max(0, P.EnvironmentDiffuseScale), S = Math.max(0, P.EnvironmentSpecularScale), Se = Math.max(S, 1e-4);
      scene.environmentIntensity = Se;
      // The visible sky doesn't dim with the specular scale (materials multiply theirs by the scene's).
      if (this.sky && this.sky.mesh && this.sky.mesh.material) this.sky.mesh.material.environmentIntensity = 1 / Se;
      const sp = this.env.sphericalPolynomial;
      if (sp && sp.x) {
        // Restore the file's own coefficients, scale, and drop the cached
        // pre-scaled harmonics the shader reads, so they're rebuilt.
        const keys = ['x', 'y', 'z', 'xx', 'yy', 'zz', 'xy', 'yz', 'zx'];
        if (!this.baseSH) this.baseSH = keys.map(k => sp[k].clone());
        keys.forEach((k, i) => sp[k].copyFrom(this.baseSH[i]));
        sp.scaleInPlace(D / Se);
        sp._harmonics = null;
      }
    }

    // Exposure (stops) before the tonemap.
    const pipe = R.pipeline;
    if (pipe) {
      pipe.imageProcessing.exposure = Math.pow(2, P.ExposureCompensation);
      const bloom = find('BloomEffect');
      pipe.bloomEnabled = !!bloom;
      if (bloom) { pipe.bloomThreshold = bloom.props.Threshold * BLOOM_THRESHOLD; pipe.bloomWeight = bloom.props.Intensity * BLOOM_WEIGHT; pipe.bloomKernel = Math.max(1, bloom.props.Size * BLOOM_KERNEL); }
      // ColorCorrection, Blur, SunRays and DepthOfField: runtime/posteffects.js, after the tonemap.
      // ColorGradingEffect: the most recently parented one under Lighting (children are in
      // parenting order), if it's enabled. Default is the post-2019 filmic curve (ACES here);
      // Retro, "less saturated, less contrast" (Roblox's docs), is Babylon's exponential
      // curve at contrast 1. The Retro curve is ours: Roblox doesn't publish its.
      const grade = kids.filter(c => c.ClassName === 'ColorGradingEffect').pop();
      const preset = grade && grade.props.Enabled !== false ? grade.props.TonemapperPreset : 'Default';
      const retro = (preset && preset.name || preset) === 'Retro';
      pipe.imageProcessing.toneMappingType = retro ? ImageProcessingConfiguration.TONEMAPPING_STANDARD : ImageProcessingConfiguration.TONEMAPPING_ACES;
      pipe.imageProcessing.contrast = retro ? 1 : BASE_CONTRAST;
      this.tonemapper = retro ? 'Retro' : 'Default';
    }

    // Fog: an Atmosphere replaces FogStart/FogEnd (Roblox hides them) with aerial perspective:
    // distant things fade into the sky behind them (runtime/atmosphere.js). The scene's fog colour
    // stays the horizon's: what the skybox fades to below it, and the particles' fog.
    const horizon = this.sky ? (this.sky.hazeHorizon || this.sky.horizon).clone() : HORIZON.clone();
    this.fog.set(atmo ? A : null, scene.environmentTexture, this.sky ? this.sky.fogCap : 0);
    if (atmo) {
      scene.fogMode = 0;
      scene.fogColor = horizon;
    } else if (P.FogEnd < 1e5) {
      scene.fogMode = 3;
      scene.fogStart = P.FogStart; scene.fogEnd = Math.max(P.FogEnd, P.FogStart + 0.01);
      scene.fogColor = new Color3(P.FogColor.r, P.FogColor.g, P.FogColor.b); // sRGB: Babylon's PBR makes it linear itself
    } else scene.fogMode = 0;

    // LightingStyle: Realistic adds ambient occlusion; Soft doesn't. Lighting.AmbientOcclusionIntensity scales it ("0 turns
    // ambient occlusion off on all devices and 1 applies it fully"; clamped to 0..1).
    const aoK = Math.min(1, Math.max(0, Number.isFinite(+P.AmbientOcclusionIntensity) ? +P.AmbientOcclusionIntensity : 1));
    const realistic = P.LightingStyle === 'Realistic' && aoK > 0;
    // (The tier sets its resolution; the lowest tier has none.)
    const ao = tier(this.quality).ssao;
    // Out when Soft, or when the tier changed its resolution (or has none); in when Realistic.
    if (this.ssao && (!realistic || this.ssaoRatio !== ao)) {
      scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('ssao', this.camera);
      this.ssao.dispose(); this.ssao = null;
    }
    if (realistic && ao && !this.ssao && this.camera) {
      this.ssao = createSSAO(scene, [this.camera], { totalStrength: SSAO.totalStrength * aoK, radius: SSAO.radiusMetres / 0.28, base: SSAO.base }, ao);
      this.ssaoRatio = ao;
    }
    if (this.ssao) this.ssao.totalStrength = SSAO.totalStrength * aoK;
    if (this.post) this.post.update();
  }
}
