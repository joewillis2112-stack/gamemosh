// workspace.Terrain drawn and solid: each 64-stud chunk of terrain/voxels.js
// meshed by terrain/mesher.js into ground (vertex colours from the material
// colours, textured with the material's own map: see TerrainMaps; a static Havok mesh collider) and water (see-through, WaterColor
// and WaterTransparency, no collider). Chunks a change touched are remeshed
// before the next physics step or frame, whichever comes first, so a script's
// fill is solid on the next step and a burst of fills remeshes once.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Color3 } from '@babylonjs/core/Maths/math.js';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import { PhysicsShapeType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { RawTexture2DArray } from '@babylonjs/core/Materials/Textures/rawTexture2DArray.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { meshChunk } from '../terrain/mesher.js';
import { TERRAIN_MATERIALS } from '../terrain/voxels.js';
import { TEXTURED } from './materialtiles.js';

// Terrain's textures (OURS: Roblox's terrain textures aren't open): each terrain material's greyscale albedo map from
// assets/materials (the parts' CC0 maps, runtime/materialtiles.js), one layer each of a texture array, laid on
// triplanar in world studs at the material's tile and multiplied into the vertex colour as parts do (0.5 in the map is
// the material's colour). A triangle takes one material, its mesher's (the dominant one at its last vertex); colours
// still blend across. Layers with no map stay neutral. The normal maps too (two channels at NMAP px, laid on the same way,
// UDN-blended into the surface normal at NORMAL_STRENGTH), and the roughness and metalness of the packed AO/roughness/metal
// map (at NMAP px; the map's values as they are, as parts take them: runtime/world.js), in place of the material's one
// roughness (ROUGH, which layers with no map keep). Not its AO: Babylon's PBR shader has no hook between where it
// computes AO and where it lights with it.
const MAP = 512, NEUTRAL = 186, NMAP = 256, NORMAL_STRENGTH = 0.8, ROUGH = 0.92; // 186: 0.5 linear in the maps' encoding (no change)
export const TERRAIN_TILES = TERRAIN_MATERIALS.map(m => (TEXTURED[m] ? TEXTURED[m].tile : 8));
const loadImage = url => new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
async function terrainLayers() {
  const L = TERRAIN_MATERIALS.length, data = new Uint8Array(MAP * MAP * L).fill(NEUTRAL), normals = new Uint8Array(NMAP * NMAP * L * 2).fill(128);
  const orm = new Uint8Array(NMAP * NMAP * L * 4); // RGBA: AO 1, roughness ROUGH, metal 0 where there's no map
  for (let k = 0; k < orm.length; k += 4) { orm[k] = 255; orm[k + 1] = Math.round(ROUGH * 255); orm[k + 2] = 0; orm[k + 3] = 255; }
  const [imgs, nimgs, oimgs] = await Promise.all(['albedo', 'normal', 'orm'].map(k => Promise.all(TERRAIN_MATERIALS.map(m => TEXTURED[m] ? loadImage(`../assets/materials/${m}/${k}.jpg`) : null))));
  const read = (im, n) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, n, n); return g.getImageData(0, 0, n, n).data; };
  imgs.forEach((im, i) => { if (!im) return; const px = read(im, MAP), o = i * MAP * MAP; for (let k = 0; k < MAP * MAP; k++) data[o + k] = px[k * 4]; });
  nimgs.forEach((im, i) => { if (!im) return; const px = read(im, NMAP), o = i * NMAP * NMAP * 2; for (let k = 0; k < NMAP * NMAP; k++) { normals[o + 2 * k] = px[k * 4]; normals[o + 2 * k + 1] = px[k * 4 + 1]; } });
  oimgs.forEach((im, i) => { if (!im) return; const px = read(im, NMAP), o = i * NMAP * NMAP * 4; for (let k = 0; k < NMAP * NMAP * 4; k++) orm[o + k] = px[k]; });
  return { data, normals, orm, loaded: imgs.filter(Boolean).length, normalsLoaded: nimgs.filter(Boolean).length, ormLoaded: oimgs.filter(Boolean).length };
}
class TerrainMaps extends MaterialPluginBase {
  constructor(material) { super(material, 'TerrainMaps', 200, { TERRAINMAPS: false }); this.tex = null; this.nrm = null; this.orm = null; this._enable(true); }
  setTextures(t, n, o) { this.tex = t; this.nrm = n; this.orm = o; this.markAllDefinesAsDirty(); }
  prepareDefines(defines) { defines.TERRAINMAPS = !!this.tex; }
  getClassName() { return 'TerrainMaps'; }
  getSamplers(samplers) { samplers.push('terrainMaps', 'terrainNormals', 'terrainOrm'); }
  getAttributes(attributes) { attributes.push('terrainMat'); }
  bindForSubMesh(ubo) { if (this.tex) { ubo.setTexture('terrainMaps', this.tex); ubo.setTexture('terrainNormals', this.nrm); ubo.setTexture('terrainOrm', this.orm); } }
  getCustomCode(type) {
    if (type === 'vertex') return {
      CUSTOM_VERTEX_DEFINITIONS: '#ifdef TERRAINMAPS\nattribute float terrainMat;\nflat varying float vTerrainMat;\n#endif',
      CUSTOM_VERTEX_MAIN_END: '#ifdef TERRAINMAPS\nvTerrainMat = terrainMat;\n#endif',
    };
    const n = TERRAIN_TILES.length;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef TERRAINMAPS\nuniform highp sampler2DArray terrainMaps;\nuniform highp sampler2DArray terrainNormals;\nuniform highp sampler2DArray terrainOrm;\nflat varying float vTerrainMat;\nconst float TERRAIN_TILES[${n}] = float[${n}](${TERRAIN_TILES.map(t => t.toFixed(1)).join(', ')});\n#endif`,
      CUSTOM_FRAGMENT_UPDATE_ALPHA: `#ifdef TERRAINMAPS
{
  vec3 tp = vPositionW / TERRAIN_TILES[int(vTerrainMat + 0.5)];
  vec3 tw = pow(abs(normalize(vNormalW)), vec3(4.0)); tw /= (tw.x + tw.y + tw.z);
  float tg = texture(terrainMaps, vec3(tp.zy, vTerrainMat)).r * tw.x + texture(terrainMaps, vec3(tp.xz, vTerrainMat)).r * tw.y + texture(terrainMaps, vec3(tp.xy, vTerrainMat)).r * tw.z;
  surfaceAlbedo *= pow(tg, 2.2) * 2.0;
  // Normals: each plane's tangent normal UDN-blended onto the surface's (whiteout-style, swizzled per plane).
  vec3 tN = normalW;
  vec2 nX = (texture(terrainNormals, vec3(tp.zy, vTerrainMat)).rg * 2.0 - 1.0) * ${NORMAL_STRENGTH.toFixed(2)};
  vec2 nY = (texture(terrainNormals, vec3(tp.xz, vTerrainMat)).rg * 2.0 - 1.0) * ${NORMAL_STRENGTH.toFixed(2)};
  vec2 nZ = (texture(terrainNormals, vec3(tp.xy, vTerrainMat)).rg * 2.0 - 1.0) * ${NORMAL_STRENGTH.toFixed(2)};
  vec3 bX = vec3(nX + tN.zy, tN.x), bY = vec3(nY + tN.xz, tN.y), bZ = vec3(nZ + tN.xy, tN.z);
  normalW = normalize(bX.zyx * tw.x + bY.xzy * tw.y + bZ.xyz * tw.z);
}
#endif`,
      // Roughness and metalness: the material's (metallic, roughness) uniform, which Babylon's reflectivity block reads
      // next, redirected to this pixel's from the map (a #define, as the uniform can't be written).
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: `#ifdef TERRAINMAPS
vec3 terrainTp = vPositionW / TERRAIN_TILES[int(vTerrainMat + 0.5)];
vec3 terrainTw = pow(abs(normalize(vNormalW)), vec3(4.0)); terrainTw /= (terrainTw.x + terrainTw.y + terrainTw.z);
vec3 terrainOrmV = texture(terrainOrm, vec3(terrainTp.zy, vTerrainMat)).rgb * terrainTw.x + texture(terrainOrm, vec3(terrainTp.xz, vTerrainMat)).rgb * terrainTw.y + texture(terrainOrm, vec3(terrainTp.xy, vTerrainMat)).rgb * terrainTw.z;
vec4 terrainRefl = vReflectivityColor; terrainRefl.rg = terrainOrmV.bg;
#define vReflectivityColor terrainRefl
#endif`,
    };
  }
}

const FRICTION = 0.4; // UNSURE: one value for all terrain materials (Roblox's differ per material)

export class TerrainView {
  constructor(scene, dm, shadows) {
    Object.assign(this, { scene, dm, shadows });
    this.chunks = new Map(); // "cx,cy,cz" -> { solid, water, agg }
    this.solidMat = new PBRMaterial('terrain', scene);
    this.solidMat.albedoColor = Color3.White(); this.solidMat.roughness = ROUGH; this.solidMat.metallic = 0;
    this.maps = new TerrainMaps(this.solidMat); this.mapsLoaded = 0; // (tests: how many layers have a map)
    this.ready = terrainLayers().then(({ data, normals, orm, loaded, normalsLoaded, ormLoaded }) => { // (tools/play.mjs waits on it before a golden)
      const arr = (d, n, fmt) => { const t = new RawTexture2DArray(d, n, n, TERRAIN_MATERIALS.length, fmt, scene, true, false, Texture.TRILINEAR_SAMPLINGMODE); t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE; t.anisotropicFilteringLevel = 8; return t; };
      this.maps.setTextures(arr(data, MAP, 6 /* TEXTUREFORMAT_R */), arr(normals, NMAP, 7 /* TEXTUREFORMAT_RG */), arr(orm, NMAP, 5 /* TEXTUREFORMAT_RGBA */));
      this.mapsLoaded = loaded; this.normalsLoaded = normalsLoaded; this.ormLoaded = ormLoaded;
    });
    this.waterMat = new PBRMaterial('terrainWater', scene);
    this.waterMat.metallic = 0; this.waterMat.roughness = 0.08; this.waterMat.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND; this.waterMat.backFaceCulling = false;
    dm.watch((inst, key) => { if (inst === this.terrain() && /^Water/.test(key)) this.waterLook(); });
    const step = () => this.update();
    scene.onBeforePhysicsObservable.add(step);
    scene.onBeforeRenderObservable.add(step);
    this.waterLook();
    this.update();
  }
  terrain() { return this.dm.workspace.children.find(c => c.ClassName === 'Terrain') || null; }
  waterLook() {
    const t = this.terrain(); if (!t) return;
    const P = t.props, c = P.WaterColor;
    this.waterMat.albedoColor = new Color3(c.r, c.g, c.b).toLinearSpace();
    this.waterMat.alpha = 1 - P.WaterTransparency;
  }
  /** Remesh the chunks changed since last time. */
  update() {
    const t = this.terrain(); if (!t) return;
    for (const [cx, cy, cz] of t.voxels.take()) this.rebuild(t, cx, cy, cz);
  }
  rebuild(t, cx, cy, cz) {
    const k = cx + ',' + cy + ',' + cz, old = this.chunks.get(k);
    if (old) { old.agg && old.agg.dispose(); old.solid && old.solid.dispose(); old.water && old.water.dispose(); this.chunks.delete(k); }
    const m = meshChunk(t.voxels, cx, cy, cz), e = {};
    if (m.solid) {
      e.solid = this.mesh('terrain ' + k, m.solid, this.solidMat, t);
      e.solid.receiveShadows = true; this.shadows && this.shadows.addShadowCaster(e.solid);
      e.agg = new PhysicsAggregate(e.solid, PhysicsShapeType.MESH, { mass: 0, friction: FRICTION, restitution: 0 }, this.scene);
    }
    if (m.water) { e.water = this.mesh('water ' + k, m.water, this.waterMat, t); e.water.receiveShadows = true; }
    if (e.solid || e.water) this.chunks.set(k, e);
  }
  mesh(name, a, mat, t) {
    const mesh = new Mesh(name, this.scene), vd = new VertexData();
    // The material colours are sRGB; the PBR shader multiplies vertex colours in linear space.
    const lin = new Float32Array(a.colors.length);
    for (let i = 0; i < lin.length; i++) lin[i] = i % 4 === 3 ? a.colors[i] : Math.pow(a.colors[i], 2.2);
    vd.positions = a.positions; vd.normals = a.normals; vd.colors = lin; vd.indices = a.indices;
    vd.applyToMesh(mesh);
    if (a.materials) mesh.setVerticesData('terrainMat', Float32Array.from(a.materials), false, 1); // each vertex's material (TerrainMaps)
    mesh.material = mat; mesh.useVertexColors = true; mesh.hasVertexAlpha = false;
    mesh.metadata = { instance: t };
    return mesh;
  }
  /** Triangles drawn, for tests: { solid, water }. */
  stats() { let solid = 0, water = 0; for (const e of this.chunks.values()) { if (e.solid) solid += e.solid.getTotalIndices() / 3; if (e.water) water += e.water.getTotalIndices() / 3; } return { solid, water, chunks: this.chunks.size }; }
}
