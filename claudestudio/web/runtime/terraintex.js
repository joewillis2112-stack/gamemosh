// Terrain's texture maps (OURS: Roblox draws its terrain materials with its own textures; ours are the
// part materials' CC0 maps, assets/materials, the same set and scale parts use). The mesher's ground
// (terrain/mesher.js) carries one material per vertex; the drawn mesh is unshared per triangle, each of
// its three corners told all three corner materials and which corner it is (barycentric), so the
// fragment blends the three materials smoothly across the triangle. Each material is laid triplanar in
// world studs (no UVs to stretch on cliffs), tinted by the material colour the vertex colours carry, as
// Roblox tints its terrain (Terrain:SetMaterialColor) and we tint part materials (0.5 grey = the colour).
// Tiers (runtime/quality.js terrainTex): low and phone, albedo and AO at 128 / 256 px; high and ultra,
// albedo, AO and normals at 512 px. Every tier textures the terrain: a tier scales cost, not content.
// Roughness and metalness come from the maps too (the packed AO/roughness/metal map, as parts take theirs: a
// Glacier is glossy, Mud matte), on every tier: they ride in the albedo array's last two channels, so no more
// fetches. (The [Studio] session's idea, merged from main: Babylon's reflectivity block reads the material's
// (metallic, roughness) uniform, which a #define redirects to this pixel's values.)
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { RegisterClass } from '@babylonjs/core/Misc/typeStore.js';
import { TERRAIN_MATERIALS } from '../terrain/voxels.js';
import { TEXTURED } from './materialtiles.js';

/** The texture layers: every terrain material but Air and Water, in TERRAIN_MATERIALS order. */
export const TERRAIN_LAYERS = TERRAIN_MATERIALS.filter(m => m !== 'Air' && m !== 'Water');
export const layerOf = material => TERRAIN_LAYERS.indexOf(material);
/** Studs per repeat of a layer: the part material's own (materialtiles.js TEXTURED), so terrain and parts match. */
export const layerTile = material => (TEXTURED[material] && TEXTURED[material].tile) || 12;

const loadImage = url => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('no ' + url)); im.src = url; });

/** The arrays for a size: { albedo (R albedo, G AO, B roughness, A metalness), normal (or null) }, as RGBA8 RawTexture2DArrays. */
export async function loadTerrainTextures(scene, { size = 512, normals = true, base = '../assets/materials/' } = {}) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  const pixels = async f => { const im = await loadImage(base + f); g.clearRect(0, 0, size, size); g.drawImage(im, 0, 0, size, size); return g.getImageData(0, 0, size, size).data; };
  const n = TERRAIN_LAYERS.length, layer = size * size * 4;
  const A = new Uint8Array(layer * n), N = normals ? new Uint8Array(layer * n) : null;
  await Promise.all(TERRAIN_LAYERS.map(async (m, i) => {
    const [al, orm, nm] = await Promise.all([pixels(m + '/albedo.jpg'), pixels(m + '/orm.jpg'), normals ? pixels(m + '/normal.jpg') : null]);
    // (one canvas: each pixels() call draws and reads before the next await; jpg decoding is what's parallel)
    for (let p = 0, o = i * layer; p < layer; p += 4) { A[o + p] = al[p]; A[o + p + 1] = orm[p]; A[o + p + 2] = orm[p + 1]; A[o + p + 3] = orm[p + 2]; }
    if (N) N.set(nm, i * layer);
  }));
  const arr = data => { const t = new RawTexture2DArray(data, size, size, n, Constants.TEXTUREFORMAT_RGBA, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t; };
  return { albedo: arr(A), normal: N ? arr(N) : null };
}

/** The plugin on the terrain's ground material. set(textures) turns it on (null: off, vertex colours only). */
export class TerrainTexPlugin extends MaterialPluginBase {
  constructor(material) {
    super(material, 'StudioTerrainTex', 200, { STUDIO_TERRAIN: false, STUDIO_TERRAIN_NORMALS: false });
    this.tex = null;
    this._enable(true);
  }
  set(tex) { this.tex = tex; this.markAllDefinesAsDirty(); }
  getClassName() { return 'StudioTerrainTexPlugin'; }
  isReadyForSubMesh() { return !this.tex || (this.tex.albedo.isReady() && (!this.tex.normal || this.tex.normal.isReady())); }
  prepareDefines(defines, scene, mesh) {
    const on = !!this.tex && !!mesh && mesh.isVerticesDataPresent && mesh.isVerticesDataPresent('terrainMats');
    defines.STUDIO_TERRAIN = on; defines.STUDIO_TERRAIN_NORMALS = on && !!this.tex.normal;
  }
  getAttributes(attributes, scene, mesh) { if (this.tex && mesh && mesh.isVerticesDataPresent && mesh.isVerticesDataPresent('terrainMats')) attributes.push('terrainMats', 'terrainBary', 'terrainTiles'); }
  getSamplers(samplers) { samplers.push('terrainAlbedoSampler', 'terrainNormalSampler'); }
  bindForSubMesh(ubo) {
    if (!this.tex) return;
    ubo.setTexture('terrainAlbedoSampler', this.tex.albedo);
    if (this.tex.normal) ubo.setTexture('terrainNormalSampler', this.tex.normal);
  }
  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: `
#ifdef STUDIO_TERRAIN
attribute vec3 terrainMats; attribute vec3 terrainBary; attribute vec3 terrainTiles;
varying vec3 vTMats; varying vec3 vTBary; varying vec3 vTTiles;
#endif
`,
      CUSTOM_VERTEX_MAIN_END: `
#ifdef STUDIO_TERRAIN
vTMats = terrainMats; vTBary = terrainBary; vTTiles = terrainTiles;
#endif
`,
    };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `
#ifdef STUDIO_TERRAIN
varying vec3 vTMats; varying vec3 vTBary; varying vec3 vTTiles;
uniform highp sampler2DArray terrainAlbedoSampler;
#ifdef STUDIO_TERRAIN_NORMALS
uniform highp sampler2DArray terrainNormalSampler;
#endif
#endif
`,
      // After the albedo (with the vertex colours) and the normal are known, before any light.
      CUSTOM_FRAGMENT_UPDATE_ALPHA: `
#ifdef STUDIO_TERRAIN
vec2 terrainRM = vec2(0.0, 1.0);
{
  vec3 tgn = normalize(vNormalW);
  vec3 tw = pow(abs(tgn), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
  vec3 tp = vPositionW;
  vec4 tal = vec4(0.0); // albedo, AO, roughness, metalness
#ifdef STUDIO_TERRAIN_NORMALS
  vec3 tnx = vec3(0.0), tny = vec3(0.0), tnz = vec3(0.0);
#endif
  for (int k = 0; k < 3; k++) {
    float b = k == 0 ? vTBary.x : k == 1 ? vTBary.y : vTBary.z;
    if (b < 0.002) continue;
    float layer = floor((k == 0 ? vTMats.x : k == 1 ? vTMats.y : vTMats.z) + 0.5);
    float s = k == 0 ? vTTiles.x : k == 1 ? vTTiles.y : vTTiles.z;
    vec3 ux = vec3(tp.zy * s, layer), uy = vec3(tp.xz * s, layer), uz = vec3(tp.xy * s, layer);
    tal += b * (tw.x * texture(terrainAlbedoSampler, ux) + tw.y * texture(terrainAlbedoSampler, uy) + tw.z * texture(terrainAlbedoSampler, uz));
#ifdef STUDIO_TERRAIN_NORMALS
    tnx += b * (texture(terrainNormalSampler, ux).rgb * 2.0 - 1.0);
    tny += b * (texture(terrainNormalSampler, uy).rgb * 2.0 - 1.0);
    tnz += b * (texture(terrainNormalSampler, uz).rgb * 2.0 - 1.0);
#endif
  }
  // The greyscale map stores the material colour at 0.5 (as on parts: decoded from sRGB, doubled).
  surfaceAlbedo *= pow(max(tal.x, 0.0), 2.2) * 2.0 * mix(1.0, tal.y, 0.8);
  terrainRM = tal.wz; // (metalness, roughness: the order Babylon's reflectivity block reads them)
#ifdef STUDIO_TERRAIN_NORMALS
  // Triplanar normals, whiteout blend: each plane's map normal onto the surface normal, in world space.
  vec3 wx = vec3(tnx.xy + tgn.zy, abs(tgn.x) * tnx.z), wy = vec3(tny.xy + tgn.xz, abs(tgn.y) * tny.z), wz = vec3(tnz.xy + tgn.xy, abs(tgn.z) * tnz.z);
  vec3 tn = normalize(wx.zyx * vec3(sign(tgn.x), 1.0, 1.0) * tw.x + wy.xzy * vec3(1.0, sign(tgn.y), 1.0) * tw.y + wz.xyz * vec3(1.0, 1.0, sign(tgn.z)) * tw.z);
  normalW = dot(tn, normalW) > 0.0 ? tn : normalW;
#endif
}
#endif
`,
      // The material's (metallic, roughness) uniform, which the reflectivity block reads next, redirected to this
      // pixel's (a #define: the uniform can't be written).
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `
#ifdef STUDIO_TERRAIN
vec4 terrainRefl = vReflectivityColor; terrainRefl.rg = terrainRM;
#define vReflectivityColor terrainRefl
#endif
`,
    };
  }
}
RegisterClass('BABYLON.StudioTerrainTexPlugin', TerrainTexPlugin);

/** A ground mesh's arrays, unshared per triangle, with the corner materials (as layers), barycentrics
 *  and tiles: what the drawn mesh needs (the mesher's shared mesh stays as it is for rays and tests). */
export function terrainAttributes(a, linColors) {
  const T = a.indices.length, P = new Float32Array(T * 3), Nn = new Float32Array(T * 3), C = new Float32Array(T * 4);
  const mats = new Float32Array(T * 3), bary = new Float32Array(T * 3), tiles = new Float32Array(T * 3), idx = new Uint32Array(T);
  const layer = m => Math.max(0, layerOf(TERRAIN_MATERIALS[m])), tile = m => 1 / layerTile(TERRAIN_MATERIALS[m]);
  for (let t = 0; t < T; t += 3) {
    const v = [a.indices[t], a.indices[t + 1], a.indices[t + 2]];
    for (let k = 0; k < 3; k++) {
      const o = t + k, s = v[k];
      P.set(a.positions.subarray(s * 3, s * 3 + 3), o * 3); Nn.set(a.normals.subarray(s * 3, s * 3 + 3), o * 3); C.set(linColors.subarray(s * 4, s * 4 + 4), o * 4);
      for (let q = 0; q < 3; q++) { mats[o * 3 + q] = layer(a.materials[v[q]]); tiles[o * 3 + q] = tile(a.materials[v[q]]); }
      bary[o * 3 + k] = 1; idx[o] = o;
    }
  }
  return { positions: P, normals: Nn, colors: C, indices: idx, mats, bary, tiles };
}
