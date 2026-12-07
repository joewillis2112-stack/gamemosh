// The sky, following the time of day, and the environment light taken from it.
// Like Roblox's sky (one skybox mixed with scattered light by sun elevation:
// mashup-research/ROBLOX_LIGHTING_2026-10-09.md), one photo of a cloudy sky
// (its baked sun removed: tools/make-sky.py) is graded by where the sun is:
// full daylight, warm scattering around a low sun, twilight, night with stars;
// the sun and moon discs are drawn at their computed positions.
//
// One cube texture is both what you see and what lights the scene, built the
// way Babylon builds a loaded HDR (envCubeTexture): the photo's cube faces
// from Babylon's own panorama conversion, graded per texel on the CPU, then
// uploaded, GGX-prefiltered and given harmonics from the same data. So the
// sky and the light can't disagree, and with no grading it is exactly the
// static HDR environment (checked by tools/fidelity.mjs). The grading
// constants are ours.
import { GetCubeMapTextureData } from '@babylonjs/core/Misc/HighDynamicRange/hdr.js';
import { PanoramaToCubeMapTools } from '@babylonjs/core/Misc/HighDynamicRange/panoramaToCubemap.js';
import { RawCubeTexture } from '@babylonjs/core/Materials/Textures/rawCubeTexture.js';
import { HDRFiltering } from '@babylonjs/core/Materials/Textures/Filtering/hdrFiltering.js';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial.js';
import { Color3, Matrix, Vector3 } from '@babylonjs/core/Maths/math.js';
import { tier } from './quality.js';

const FACES = ['right', 'left', 'up', 'down', 'front', 'back']; // Babylon's order (envCubeTexture._FacesMapping)
const FACE_CORNERS = [PanoramaToCubeMapTools.FACE_RIGHT, PanoramaToCubeMapTools.FACE_LEFT, PanoramaToCubeMapTools.FACE_UP, PanoramaToCubeMapTools.FACE_DOWN, PanoramaToCubeMapTools.FACE_FRONT, PanoramaToCubeMapTools.FACE_BACK];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// The day sky photo's horizon haze colour (the fog colour at noon); at night, a dark blue.
const DAY_HORIZON = new Color3(0.72, 0.77, 0.84), NIGHT_HORIZON = new Color3(0.035, 0.05, 0.09), SUNSET_HORIZON = new Color3(0.85, 0.6, 0.45);
// Where the removed sun sat in the photo, as atan2(z, x) in the cube's own space
// (tools/make-sky.py: u = 0.5952 -> (u - 0.5) * 2 pi): the photo is turned so the
// clouds' lit side faces the real sun.
const PHOTO_SUN_THETA = (0.5952 - 0.5) * 2 * Math.PI;
// The discs' radii at a Sky's default SunAngularSize 21 and MoonAngularSize 11 (classes/Sky.yaml: "perceived angular size",
// in degrees; the sun's held to [0, 60]). OURS: the radius is in proportion to it (Roblox's 21 counts the sun's glow,
// which bloom draws here), and the stars' density to StarCount (3000: one texel direction in 400).
const SUN_RADIUS = 1.1, MOON_RADIUS = 1.6, STAR_SHARE = 0.0025;
function celestialOf(c = {}) {
  const shown = c.shown !== false, deg = Math.PI / 180;
  const sun = Math.min(60, Math.max(0, c.sun ?? 21)) / 21 * SUN_RADIUS, moon = Math.min(60, Math.max(0, c.moon ?? 11)) / 11 * MOON_RADIUS;
  return { shown, sunCos: sun > 0 ? Math.cos(sun * deg) : 2, moonCos: moon > 0 ? Math.cos(moon * deg) : 2, stars: Math.min(0.05, STAR_SHARE * Math.max(0, c.stars ?? 3000) / 3000) };
}
// A world direction w, as this scene samples the cube: the shader turns it by the
// reflection matrix, then flips Z (REFLECTIONMAP_OPPOSITEZ: right-handed scene)
// to get the GPU cube direction g. Babylon's panorama conversion fills each face
// from its own directions p (FACE_UP has y = -1, FACE_RIGHT z = +1, FACE_FRONT
// x = +1), so g = (p.z, -p.y, p.x). Grading works in p, the space of this.dirs.
// Checked by test/scenarios/lighting.mjs, which looks for the sun disc where the sun is.
export function texFromWorld(w, R) {
  const v = Vector3.TransformNormal(new Vector3(w[0], w[1], w[2]), R); // g = (v.x, v.y, -v.z)
  return new Vector3(-v.z, -v.y, v.x).normalize();
}
// The turn about Y that brings the sun's azimuth in p to the photo's sun.
function photoTurn(sun) {
  const az = r => { const p = texFromWorld(sun, Matrix.RotationY(r)); return Math.atan2(p.z, p.x); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const a0 = az(0), s = Math.sign(wrap(az(Math.PI / 2) - a0)) || 1;
  return wrap(PHOTO_SUN_THETA - a0) * s;
}

// Texel directions for each face, exactly as Babylon's panorama conversion samples them.
function faceDirections(n) {
  return FACE_CORNERS.map(F => {
    const d = new Float32Array(n * n * 3);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = x / n, fy = y / n, i = (y * n + x) * 3;
      for (let k = 0; k < 3; k++) {
        const c = ['x', 'y', 'z'][k];
        const a = F[0][c] + (F[1][c] - F[0][c]) * fx, b = F[2][c] + (F[3][c] - F[2][c]) * fx;
        d[i + k] = a + (b - a) * fy;
      }
      const l = Math.hypot(d[i], d[i + 1], d[i + 2]); d[i] /= l; d[i + 1] /= l; d[i + 2] /= l;
    }
    return d;
  });
}
function hash3(x, y, z) { // a fixed pseudo-random value per star cell
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663) ^ Math.imul(z | 0, 83492791)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0; h = Math.imul(h ^ (h >>> 16), 0x45d9f3b) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// A place's own skybox (Sky.SkyboxRt, Lf, Up, Dn, Ft, Bk: classes/Sky.yaml, environment/skybox.md), sampled into the
// cube by direction. UNSURE (the docs name the faces, not how they sit): Ft looks along -Z (Roblox's forward), Bk +Z,
// Rt +X, Lf -X; the four side images upright as seen from inside; Up's bottom edge and Dn's top edge meet Ft. Colours
// sRGB, white 1 in linear light (OURS). The faces in Babylon's order: Rt, Lf, Up, Dn, Ft, Bk.
function skyboxSample(faces, w) {
  const [x, y, z] = w, ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  let f, u, v;
  if (ax >= ay && ax >= az) { f = x > 0 ? 0 : 1; u = ((x > 0 ? z : -z) / ax + 1) / 2; v = (1 - y / ax) / 2; }
  else if (ay >= az) { f = y > 0 ? 2 : 3; u = (x / ay + 1) / 2; v = y > 0 ? (1 - z / ay) / 2 : (1 + z / ay) / 2; }
  else { f = z < 0 ? 4 : 5; u = ((z < 0 ? x : -x) / az + 1) / 2; v = (1 - y / az) / 2; }
  const F = faces[f], px = Math.min(F.w - 1, Math.max(0, Math.floor(u * F.w))), py = Math.min(F.h - 1, Math.max(0, Math.floor(v * F.h))), i = (py * F.w + px) * 4;
  return [F.lin[F.data[i]], F.lin[F.data[i + 1]], F.lin[F.data[i + 2]]];
}
async function loadFace(url) {
  const img = await createImageBitmap(await (await fetch(url)).blob());
  const w = Math.min(img.width, 1024), h = Math.min(img.height, 1024), c = new OffscreenCanvas(w, h), g = c.getContext('2d');
  g.drawImage(img, 0, 0, w, h);
  const lin = new Float32Array(256); for (let k = 0; k < 256; k++) lin[k] = Math.pow(k / 255, 2.2);
  return { w, h, data: g.getImageData(0, 0, w, h).data, lin };
}
// SkyboxOrientation (degrees; "first around the Y axis", then X, then Z) as the cube's reflection matrix: the sky turned
// by it, so a world direction samples the cube at its turn back (see texFromWorld). UNSURE: which way a positive angle
// turns it (here, as CFrame.Angles turns a part). OURS: the sun and moon drawn into it don't turn (the docs: only the
// skybox's surfaces do), but a turn re-grades the whole sky, as the sun moving does.
export function skyboxMatrix(o) {
  const r = d => d * Math.PI / 180, [cx, sx, cy, sy, cz, sz] = [Math.cos(r(o[0])), Math.sin(r(o[0])), Math.cos(r(o[1])), Math.sin(r(o[1])), Math.cos(r(o[2])), Math.sin(r(o[2]))];
  const mul = (A, B) => A.map((row, i) => [0, 1, 2].map(j => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]], Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]];
  const T = mul(Rz, mul(Rx, Ry)); // (column vectors: Y first)
  return Matrix.FromValues(T[0][0], T[0][1], T[0][2], 0, T[1][0], T[1][1], T[1][2], 0, T[2][0], T[2][1], T[2][2], 0, 0, 0, 0, 1);
}

export class Sky {
  constructor(scene, url, { quality = 'high', size } = {}) {
    this.scene = scene;
    this.n = size || tier(quality).skySize;
    this.filtering = new HDRFiltering(scene.getEngine());
    this.horizon = DAY_HORIZON.clone();
    this.version = 0;
    const n = this.n, zero = () => new Float32Array(n * n * 3);
    this.env = new RawCubeTexture(scene, [zero(), zero(), zero(), zero(), zero(), zero()], n, 4 /* RGB */, 1 /* FLOAT */, true, false, 3);
    this.env.gammaSpace = false;
    this.ready = (async () => {
      this.buf = await (await fetch(url)).arrayBuffer(); // kept: a new tier re-samples it at its size
      const cube = GetCubeMapTextureData(this.buf, n);
      this.base = FACES.map(f => cube[f]);
      this.dirs = faceDirections(n);
    })();
  }

  // A new size (the fidelity tier changed while playing): a new cube at that size, which the
  // visible sky and the skybox's below-horizon plugin follow; the caller points the scene's
  // lighting at it and asks for the sky again (set). The old cube goes once nothing shows it.
  resize(n) {
    if (n === this.n) return;
    const scene = this.scene, old = this.env;
    this.n = n;
    const zero = () => new Float32Array(n * n * 3);
    this.env = new RawCubeTexture(scene, [zero(), zero(), zero(), zero(), zero(), zero()], n, 4 /* RGB */, 1 /* FLOAT */, true, false, 3);
    this.env.gammaSpace = false;
    this.ready = this.ready.then(() => { const cube = GetCubeMapTextureData(this.buf, n); this.base = FACES.map(f => cube[f]); this.dirs = faceDirections(n); if (this.customFaces) this.customBase = this.facesFrom(this.customFaces); });
    this.version++; // a refresh still running for the old size stops
    if (this.mesh) {
      const view = this.view; this.view = null; this.attach(this.mesh); if (!this.view) this.view = view;
      const below = this.mesh.material && this.mesh.material.pluginManager && this.mesh.material.pluginManager.getPlugin('BelowHorizon');
      if (below) below.env = this.env;
    }
    if (scene.environmentTexture === old) scene.environmentTexture = this.env;
    old.dispose();
  }

  // The visible sky: Babylon's default skybox shows a clone of its texture, and a
  // RawCubeTexture's clone copies the data at clone time (here: empty), so the
  // skybox would stay black. Point the clone at our texture's GPU texture instead
  // (prefiltering swaps new contents into that same object, so it stays current).
  attach(mesh) {
    this.mesh = mesh;
    const t = mesh && mesh.material && mesh.material.reflectionTexture;
    if (!t || t === this.env) return;
    if (t._texture) t._texture.dispose();
    t._texture = this.env._texture; this.env._texture.incrementReferences();
    this.view = t;
  }

  // A place's skybox: six image URLs (Rt, Lf, Up, Dn, Ft, Bk), or null for the photo. Resolves once its faces are
  // sampled (a face that doesn't load leaves the photo). The caller asks for the sky again (set).
  skybox(urls) {
    const key = urls ? urls.join('|') : '';
    if (key === this.skyboxKey) return this.skyboxReady || Promise.resolve();
    this.skyboxKey = key;
    if (!urls) { this.customBase = this.customFaces = null; return (this.skyboxReady = Promise.resolve()); }
    const want = key;
    return (this.skyboxReady = (async () => {
      let faces;
      try { faces = await Promise.all(urls.map(loadFace)); } catch (e) { console.warn('skybox:', e.message); if (this.skyboxKey === want) this.customBase = this.customFaces = null; return; }
      await this.ready;
      if (this.skyboxKey !== want) return;
      this.customBase = this.facesFrom(faces);
      this.customFaces = faces;
    })());
  }
  // The cube's faces (this.base's layout) from a skybox's images: each texel's world direction (texFromWorld's
  // inverse, unturned: w = (p.z, -p.y, -p.x)) looked up on the images.
  facesFrom(faces) {
    const n = this.n;
    return this.dirs.map(dir => {
      const out = new Float32Array(n * n * 3);
      for (let i = 0; i < n * n; i++) { const j = i * 3, c = skyboxSample(faces, [dir[j + 2], -dir[j + 1], -dir[j]]); out[j] = c[0]; out[j + 1] = c[1]; out[j + 2] = c[2]; }
      return out;
    });
  }
  // sun / moon: unit directions towards them (world). opts.plain: the photo as it
  // is (no grading, no discs), turned by opts.rot (radians), for checking against
  // the static path. Returns a promise that settles when the environment is updated.
  set(sun, moon, opts = {}) {
    this.request = { sun, moon, opts };
    const sy = sun[1];
    const dayK = smooth(-0.12, 0.1, sy), sunsetK = smooth(-0.16, 0.0, sy) * (1 - smooth(0.04, 0.4, sy));
    this.horizon = opts.plain ? DAY_HORIZON.clone() : Color3.Lerp(Color3.Lerp(NIGHT_HORIZON, DAY_HORIZON, dayK), SUNSET_HORIZON, sunsetK * 0.6);
    this.factors = { dayK, sunsetK };
    return this.refresh();
  }

  async refresh() {
    const v = ++this.version;
    await this.ready;
    if (v !== this.version) return;
    const { sun, moon, opts } = this.request, n = this.n;
    // The photo turns about Y so its (removed) sun's side faces the sun: a reflection
    // matrix, so the visible sky and the lighting turn together.
    // A place's skybox isn't turned to the sun: SkyboxOrientation turns it.
    const custom = !opts.plain && this.customBase, rot = opts.plain ? (opts.rot || 0) : photoTurn(sun);
    const R = custom ? skyboxMatrix(opts.orientation || [0, 0, 0]) : Matrix.RotationY(rot);
    this.env.setReflectionTextureMatrix(R);
    if (this.view) this.view.setReflectionTextureMatrix(R);
    // Grading works in the faces' own space: bring the sun, moon and up there.
    const toTex = d => texFromWorld(d, R);
    const S = toTex(sun), M = toTex(moon), up = toTex([0, 1, 0]);
    const sy = sun[1];
    const dayK = smooth(-0.12, 0.1, sy), sunsetK = smooth(-0.16, 0.0, sy) * (1 - smooth(0.04, 0.4, sy));
    // A Sky's CelestialBodiesShown, SunAngularSize, MoonAngularSize and StarCount.
    const C = celestialOf(opts.celestial), SUN_COS = C.sunCos, MOON_COS = C.moonCos, starCut = 1 - C.stars;
    const sunK = C.shown ? smooth(-0.03, 0.02, sy) : 0, moonK = C.shown ? smooth(-0.02, 0.03, moon[1]) * (1 - dayK) : 0, starsK = C.shown && C.stars > 0 ? 1 - smooth(-0.2, -0.05, sy) : 0;
    let cap = 0;
    const hz = [0, 0, 0, 0]; // the horizon's mean colour, before haze
    const faces = (custom || this.base).map((src, f) => {
      if (opts.plain) return Float32Array.from(src);
      const dst = new Float32Array(src.length), dir = this.dirs[f];
      for (let i = 0; i < n * n; i++) {
        const j = i * 3, dx = dir[j], dy = dir[j + 1], dz = dir[j + 2];
        const height = dx * up.x + dy * up.y + dz * up.z; // the direction's elevation (sine), in the world
        let r = src[j], g = src[j + 1], b = src[j + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        // Night: the clouds' shapes, much darker and bluer.
        const nk = 0.35 + 0.65 * lum / (lum + 1);
        r = 0.10 * nk + (r - 0.10 * nk) * dayK; g = 0.14 * nk + (g - 0.14 * nk) * dayK; b = 0.26 * nk + (b - 0.26 * nk) * dayK;
        // A low sun: the sky near the horizon tinted warm, and light scattered around the sun.
        const toward = Math.max(dx * S.x + dy * S.y + dz * S.z, 0), band = Math.exp(-Math.max(height, 0) * 5);
        const w = sunsetK * band;
        r *= 1 + 0.2 * w; g *= 1 - 0.18 * w; b *= 1 - 0.38 * w;
        const glow = sunsetK * (0.9 * Math.pow(toward, 8) + 0.35 * band * (0.4 + 0.6 * toward));
        r += glow; g += 0.42 * glow; b += 0.13 * glow;
        // The brightest of the sky itself (not the discs): the most the fog may take (runtime/atmosphere.js).
        if (r > cap) cap = r; if (g > cap) cap = g; if (b > cap) cap = b;
        if (height > -0.03 && height < 0.03) { hz[0] += r; hz[1] += g; hz[2] += b; hz[3]++; }
        // Discs (bright enough for bloom to make the glow).
        if (sunK > 0 && toward > SUN_COS) { r += 60 * sunK; g += 56 * sunK; b += 49 * sunK; }
        if (moonK > 0 && dx * M.x + dy * M.y + dz * M.z > MOON_COS) { r += 2 * moonK; g += 2.2 * moonK; b += 2.4 * moonK; }
        // Stars above the horizon.
        if (starsK > 0 && height > 0) {
          const h = hash3(Math.floor(dx * 300), Math.floor(dy * 300), Math.floor(dz * 300));
          if (h > starCut) { const s = starsK * (h - starCut) / C.stars * 0.9 * smooth(0, 0.25, height); r += s; g += s; b += s; } // up to 0.9: under bloom's threshold
        }
        dst[j] = r; dst[j + 1] = g; dst[j + 2] = b;
      }
      return dst;
    });
    // An Atmosphere's haze over the graded sky.
    const A = opts.atmosphere;
    this.fogCap = opts.plain ? 1e9 : Math.max(cap, 1e-3);
    this.hazeHorizon = null;
    if (A && !opts.plain && hz[3] && A.haze > 0) this.haze(faces, A, S, up, hz, { dayK, sunsetK, sunK: smooth(-0.03, 0.02, sy) }); // (an Atmosphere's glare stays with the sun hidden: OURS)
    if (v !== this.version) return;
    const sp = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({ size: n, right: faces[0], left: faces[1], up: faces[2], down: faces[3], front: faces[4], back: faces[5], format: 4, type: 1, gammaSpace: false });
    // A place's skybox shows its Dn face below the horizon (our photo's lower half is hidden: render.js BelowHorizon).
    const below = this.mesh && this.mesh.material && this.mesh.material.pluginManager && this.mesh.material.pluginManager.getPlugin('BelowHorizon');
    if (below) below.skybox = !!custom;
    this.env.update(faces, 4, 1, false);
    this.env.gammaSpace = false;
    try { await this.filtering.prefilter(this.env); } catch (e) { console.warn('sky prefilter:', e.message); }
    if (v !== this.version) return;
    this.env.lodGenerationScale = 0.8; this.env.lodGenerationOffset = 0; // as for a loaded HDR
    this.env.sphericalPolynomial = sp;
    this.onEnvironment && this.onEnvironment();
  }

  // Atmosphere.Haze, Glare, Color and Decay, as Roblox's sky shader composes them (mashup-research/
  // ROBLOX_LIGHTING_2026-10-09.md §4c: sky = mix(in-scattered light + sun glare, skybox, T), T the
  // transmittance by elevation). The amounts are OURS, shaped by the community's Studio notes (§4d):
  // below the horizon the sky is the haze colour once Haze reaches 1, above it a band about
  // 1.5 x Haze degrees high blends in, and from Haze 5 the whole sky is haze. The haze is Color
  // (a mid grey, 199, keeps the sky's own horizon brightness); with Glare it falls off from Color
  // near the sun to Decay away from it, and the sun's glow (Glare) brightens it around the sun.
  haze(faces, A, S, up, hz, { dayK, sunsetK, sunK }) {
    const n = this.n, H = Math.min(10, Math.max(0, A.haze)), G = Math.min(10, Math.max(0, A.glare));
    const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    const horizon = [hz[0] / hz[3], hz[1] / hz[3], hz[2] / hz[3]];
    const k = lum(horizon) / 0.571; // linear 199 grey
    const col = A.color.map(c => c * k), dec = A.decay.map(c => c * k);
    const sunCol = [1, 0.92 - 0.3 * sunsetK, 0.8 - 0.45 * sunsetK].map(c => c * sunK * 1.5);
    const band = Math.max(1e-3, 1.5 * H * Math.PI / 180), whole = smooth(3, 5, H), veilK = Math.min(1, H);
    const out = [0, 0, 0, 0];
    faces.forEach((dst, f) => {
      const dir = this.dirs[f];
      for (let i = 0; i < n * n; i++) {
        const j = i * 3, dx = dir[j], dy = dir[j + 1], dz = dir[j + 2];
        const height = dx * up.x + dy * up.y + dz * up.z, ang = Math.asin(Math.max(-1, Math.min(1, height)));
        const T = (1 - veilK * (1 - smooth(0, band, ang))) * (1 - whole);
        const hl = 0.5 + 0.5 * (dx * S.x + dy * S.y + dz * S.z);
        const near = G > 0 ? Math.pow(hl, 4) : 1, glow = G * Math.pow(hl, 12) * 0.5;
        for (let c = 0; c < 3; c++) {
          const inscatter = dec[c] + (col[c] - dec[c]) * near + glow * sunCol[c];
          dst[j + c] = inscatter + (dst[j + c] - inscatter) * T;
        }
        if (height > -0.03 && height < 0.03) { out[0] += dst[j]; out[1] += dst[j + 1]; out[2] += dst[j + 2]; out[3]++; }
      }
    });
    // The new horizon (sRGB, as the scene's fog colour is given): what the skybox fades to below it.
    if (out[3]) this.hazeHorizon = new Color3(out[0] / out[3], out[1] / out[3], out[2] / out[3]).toGammaSpace();
    this.fogCap = Math.max(this.fogCap, (Math.max(...col) + G * 0.5 * 1.5) * 1.05);
  }
}
