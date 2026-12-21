// Draws the DataModel's parts with Babylon and gives them Havok bodies, and
// keeps both in sync as scripts change properties. Units are studs.
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';
import { Vector3, Color3, Quaternion, Matrix } from '@babylonjs/core/Maths/math.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture.js';
import { Constants } from '@babylonjs/core/Engines/constants.js';
import { tier } from './quality.js';
import { PhysicsAggregate } from '@babylonjs/core/Physics/v2/physicsAggregate.js';
import { PhysicsBody } from '@babylonjs/core/Physics/v2/physicsBody.js';
import { PhysicsShapeContainer, PhysicsShapeBox, PhysicsShapeSphere, PhysicsShapeConvexHull } from '@babylonjs/core/Physics/v2/physicsShape.js';
import { PhysicsShapeType, PhysicsMotionType } from '@babylonjs/core/Physics/v2/IPhysicsEnginePlugin.js';
import { partShape, capsuleHits } from './shapes.js';
import { PhysicsMaterialCombineMode } from '@babylonjs/core/Physics/v2/physicsMaterial.js';
import { isA, CF, V3, Instance, physicalOf, variantOf, meshOffset, boxCFrame, shapeName } from '../datamodel.js';
import { loadGltfContainer } from './gltf.js';
import { loadMesh, renderArrays, extent, smoothNormals } from '../modeling/editable.js';
import { TerrainView } from './terrain.js';
import { TEXTURED } from './materialtiles.js';
import { MaterialPluginBase } from '@babylonjs/core/Materials/materialPluginBase.js';
import { Constraints } from './constraints.js';
import { cubeProjectUVs } from './cubeuv.js';
import { operate, faceColors } from '../modeling/csg.js';
import * as geometry from '../modeling/geometry.js';
import { characterOf } from './charforces.js';
import { rayTriangles, rayPart } from '../raycast.js';
import { overlapAny, capsuleSolid } from '../overlap.js';
import { objectImage, objectImageUrl, imageCurrent, captureUrl } from './editableimages.js';

const STUD = 0.28; // metres (Roblox's conversion); glTF files are in metres
// A DataModelMesh's look (World.special): BlockMesh a Brick, CylinderMesh a cylinder along Y, else by MeshType.
const meshKind = m => m.ClassName === 'BlockMesh' ? 'Brick' : m.ClassName === 'CylinderMesh' ? 'CylY' : m.ClassName === 'FileMesh' ? 'File'
  : { Head: 'Head', Torso: 'Torso', Wedge: 'Wedge', Sphere: 'Sphere', Cylinder: 'CylX', FileMesh: 'File' }[(m.props.MeshType && m.props.MeshType.name) || m.props.MeshType] || 'Brick';
// Poly Haven's models come at several texture resolutions, each its own file (/gltf/1k/ID/ID_1k.gltf).
// A MeshPart naming one loads it at the fidelity tier's: 1k on low and phone, 2k on high, 4k on ultra.
const POLYHAVEN = /^(https:\/\/dl\.polyhaven\.org\/file\/ph-assets\/Models\/gltf\/)(\d+k)\/([^/]+)\/\3_\2\.gltf$/;
export const TEXTURE_RES = { low: '1k', phone: '1k', high: '2k', ultra: '4k' };
export function tierUrl(url, res) { const m = POLYHAVEN.exec(url || ''); return m ? `${m[1]}${res}/${m[3]}/${m[3]}_${res}.gltf` : url; }

const DEG = Math.PI / 180;

// Materials: how each Roblox-style Material name looks. Each entry is a
// recipe applied on top of the part's Color. Only materials that have passed
// the asset gate belong here.
const MATERIALS = {
  Plastic: { roughness: 0.75, metallic: 0 }, // matte, as Roblox's Plastic reads
  SmoothPlastic: { roughness: 0.38, metallic: 0 },
  Metal: { roughness: 0.32, metallic: 0.9 },
  Neon: { roughness: 0.5, metallic: 0, emissive: 1.6 },
  Glass: { roughness: 0.05, metallic: 0 }, // glossy, reflecting the sky; see-through Glass bends what's behind it on tiers that can afford it (World.glassLook)
};
// Textured materials and their tiles: runtime/materialtiles.js (shared with Terrain).
// Unlisted Roblox materials render as Plastic.
// Material ForceField (OURS, the look; not Roblox's hex scanlines): the part glows in its Color, see-through in the
// middle and brighter and more solid at its edges (a fresnel term), with soft bands drifting across it in game time.
// Transparency fades it as on any part. Added to a part's material only once it is ForceField.
class ForceFieldLook extends MaterialPluginBase {
  constructor(material, clock) { super(material, 'ForceFieldLook', 210, { FORCEFIELDLOOK: false }); this.on = false; this.clock = clock; this._enable(true); }
  set(on) { if (on !== this.on) { this.on = on; this.markAllDefinesAsDirty(); } }
  prepareDefines(defines) { defines.FORCEFIELDLOOK = this.on; }
  getClassName() { return 'ForceFieldLook'; }
  getUniforms() { return { ubo: [{ name: 'ffTime', size: 1, type: 'float' }], fragment: '#ifdef FORCEFIELDLOOK\nuniform float ffTime;\n#endif' }; }
  bindForSubMesh(ubo) { if (this.on) ubo.updateFloat('ffTime', this.clock()); }
  getCustomCode(type) {
    if (type !== 'fragment') return null;
    return { CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR: `#ifdef FORCEFIELDLOOK
{
  float ffF = pow(1.0 - clamp(abs(dot(normalW, viewDirectionW)), 0.0, 1.0), 2.0);
  float ffB = 0.5 + 0.5 * sin(dot(vPositionW, vec3(1.0, 0.7, 0.4)) * 3.0 - ffTime * 2.0);
  finalColor.rgb *= (0.5 + 1.5 * ffF) * (0.75 + 0.25 * ffB);
  finalColor.a *= clamp(0.12 + 0.88 * ffF, 0.0, 1.0) * (0.65 + 0.35 * ffB);
}
#endif` };
  }
}

// Decal faces: where each NormalId face sits on the unit box, and how to turn
// a plane (which faces -Z) to lie on it. [position, rotation (x, y, z)].
const FACES = {
  Top: [[0, 0.5, 0], [Math.PI / 2, 0, 0]], Bottom: [[0, -0.5, 0], [-Math.PI / 2, 0, 0]],
  Front: [[0, 0, -0.5], [0, 0, 0]], Back: [[0, 0, 0.5], [0, Math.PI, 0]],
  Right: [[0.5, 0, 0], [0, -Math.PI / 2, 0]], Left: [[-0.5, 0, 0], [0, Math.PI / 2, 0]],
};
// Face size in studs for tiling: [u axis, v axis] of the part's Size.
const FACE_UV = { Top: ['x', 'z'], Bottom: ['x', 'z'], Front: ['x', 'y'], Back: ['x', 'y'], Right: ['z', 'y'], Left: ['z', 'y'] };
const AXIS_FACES = [['Left', 'Right'], ['Bottom', 'Top'], ['Front', 'Back']]; // by axis: [the negative side, the positive side]
const isWedge = inst => inst.ClassName === 'WedgePart' || inst.props.Shape === 'Wedge';
// No damping: Havok's bodies start with an angular damping of 0.1 (a spin lost 9.5% a second in the air); Roblox's
// parts keep their motion in the air (no air resistance without FluidForces).
const undamped = b => { b.setAngularDamping(0); b.setLinearDamping(0); };
// An anchored MeshPart's or union's exact triangles, as its collider, sit back by SKIN studs (along each corner's normal, in
// the part's own space): a loose part fitting it exactly (a FragmentAsync or SubtractAsync piece in its hole, a block in a
// cut-out) starts touching, not inside. Havok holds a shape that starts exactly on a mesh's triangles as if squeezed:
// a piece thrown out of its hole stopped dead in it (test/scenarios/geometry.mjs). Closed meshes only (an open one has no
// inside); a thin part's skin is a tenth of its thinnest side. (OURS: Roblox's colliders are its own decomposition.)
const SKIN = 0.01;
function skinned(pos, idx, flip, S) {
  const n = pos.length / 3, sz = [S.x, S.y, S.z], eps = Math.min(SKIN, Math.min(...sz) / 10);
  const key = new Map(), weld = new Int32Array(n), P = new Float64Array(pos.length);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) P[i * 3 + k] = pos[i * 3 + k] * sz[k];
    const q = `${Math.round(P[i * 3] * 1e5)},${Math.round(P[i * 3 + 1] * 1e5)},${Math.round(P[i * 3 + 2] * 1e5)}`;
    if (!key.has(q)) key.set(q, key.size);
    weld[i] = key.get(q);
  }
  const N = new Float64Array(key.size * 3), sign = flip ? -1 : 1;
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const u = [P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], v = [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], fl = Math.hypot(...f); // (outward when unflipped)
    if (!(fl > 1e-12)) continue;
    // Each corner's normal: its faces' normals weighted by their angles there (not their areas: a hole's side, all corners
    // on its rim, would follow the big face around it and barely move).
    const T = [idx[t], idx[t + 1], idx[t + 2]];
    for (let j = 0; j < 3; j++) {
      const o = T[j] * 3, p1 = T[(j + 1) % 3] * 3, p2 = T[(j + 2) % 3] * 3;
      const e1 = [P[p1] - P[o], P[p1 + 1] - P[o + 1], P[p1 + 2] - P[o + 2]], e2 = [P[p2] - P[o], P[p2 + 1] - P[o + 1], P[p2 + 2] - P[o + 2]];
      const ang = Math.acos(Math.max(-1, Math.min(1, (e1[0] * e2[0] + e1[1] * e2[1] + e1[2] * e2[2]) / (Math.hypot(...e1) * Math.hypot(...e2) || 1))));
      for (let k = 0; k < 3; k++) N[weld[T[j]] * 3 + k] += sign * ang * f[k] / fl;
    }
  }
  const out = new Float32Array(pos.length);
  for (let i = 0; i < n; i++) {
    const w = weld[i] * 3, L = Math.hypot(N[w], N[w + 1], N[w + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i * 3 + k] = (P[i * 3 + k] - eps * N[w + k] / L) / sz[k];
  }
  return out;
}

/** The NormalId face triangle `t` of a part's unit mesh belongs to: its outward normal's largest axis
 *  in studs (Blender's Cube Projection, on the part's Size), and on a wedge the slope is its Front.
 *  `pos`/`idx`: the mesh's positions and indices (unit space). */
//  A solid-modelling result (not convex) is a mesh in studs (MeshSize, stretched to Size): its
//  outward side is the one its own vertex normals `nrm` point to.
export function triangleFace(inst, pos, idx, t, nrm = null) {
  const S = inst.props.Size, v = k => [pos[idx[t * 3 + k] * 3], pos[idx[t * 3 + k] * 3 + 1], pos[idx[t * 3 + k] * 3 + 2]];
  const a = v(0), b = v(1), c = v(2), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], g;
  if (nrm) g = [0, 1, 2].map(j => nrm[idx[t * 3] * 3 + j] + nrm[idx[t * 3 + 1] * 3 + j] + nrm[idx[t * 3 + 2] * 3 + j]);
  else { // the part's shapes are convex: outward points away from a point inside (the mean of the mesh's vertices; not the box's centre, which lies on a wedge's slope)
    const o = innerPoint(pos); g = [(a[0] + b[0] + c[0]) / 3 - o[0], (a[1] + b[1] + c[1]) / 3 - o[1], (a[2] + b[2] + c[2]) / 3 - o[2]];
  }
  if (n[0] * g[0] + n[1] * g[1] + n[2] * g[2] < 0) n = n.map(x => -x);
  // In studs: a part's mesh is the unit shape (stretched by Size); a mesh in studs is stretched by Size/MeshSize.
  const M = nrm && inst.props.MeshSize && inst.props.MeshSize.x > 0 ? inst.props.MeshSize : new V3(1, 1, 1);
  const s = [n[0] * M.x / S.x, n[1] * M.y / S.y, n[2] * M.z / S.z], m = s.map(Math.abs), k = m.indexOf(Math.max(...m));
  const face = AXIS_FACES[k][s[k] > 0 ? 1 : 0];
  return isWedge(inst) && face === 'Top' ? 'Front' : face;
}
const inner = new WeakMap();
function innerPoint(pos) {
  if (!inner.has(pos)) { const m = [0, 0, 0]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) m[k] += pos[i + k] * 3 / pos.length; inner.set(pos, m); }
  return inner.get(pos);
}
/** The face of the part mesh's triangle `faceId` (a pick's), as triangleFace. */
export function faceOfTriangle(inst, mesh, faceId) { return triangleFace(inst, mesh.getVerticesData('position'), mesh.getIndices(), faceId, isA(inst.ClassName, 'PartOperation') ? mesh.getVerticesData('normal') : null); }

// A Decal's UVScale, UVOffset and Rotation on its texture (classes/Decal.yaml: u' = u x scale + offset, turned clockwise
// by Rotation degrees). Roblox's v runs down the image and ours up it, so v's offset is taken from the other end; u needs
// nothing (the plane's u is already mirrored to run left to right). OURS: the turn is about the image's centre.
function uvTransform(t, D) {
  const S = D.UVScale || { x: 1, y: 1 }, O = D.UVOffset || { x: 0, y: 0 };
  t.uScale = S.x; t.vScale = S.y;
  t.uOffset = O.x; t.vOffset = 1 - S.y - O.y;
  t.wAng = -(+D.Rotation || 0) * Math.PI / 180;
}

// root: what's drawn, the Workspace (the game's world: physics, Terrain, constraints and the engine hooks), or another
// instance whose parts are drawn alone, with no physics or shadows (a ViewportFrame: runtime/viewports.js).
const NO_SHADOWS = { addShadowCaster() {}, removeShadowCaster() {} };
const enumName = v => (v && v.name) || v;
// Whether a part is inside a character's model (the player's or an NPC's: model.isCharacter).
const inCharacter = p => { for (let m = p.parent; m; m = m.parent) if (m.isCharacter && m.ClassName === 'Model') return true; return false; };
export class World {
  constructor(scene, dm, shadows, { quality = 'high', root = null } = {}) {
    this.scene = scene;
    this.root = root || dm.workspace;
    this.main = !root;
    this.texRes = TEXTURE_RES[quality] || '1k';
    this.glassScale = this.main ? tier(quality).glassRefraction || 0 : 0;
    this.glassMats = new Set(); // materials refracting the glass target
    this.dm = dm;
    this.shadows = shadows || NO_SHADOWS;
    this.parts = new Map(); // Instance -> { mesh, mat, agg, shape, decals, meshPart, special }
    this.specialOf = new Map(); // DataModelMesh -> the part it draws (special)
    this.meshCache = new Map(); // URL -> Promise of { container, size, center } (metres)
    // Assemblies (web/assembly.js): an unanchored one of several parts is one Havok body (a compound
    // of its parts' shapes) on its root; the other parts follow the root. Parts of an anchored one
    // don't move (e.fixed).
    this.compounds = new Map(); // root part -> { node, body, shape, children }
    this.pendingCompounds = new Set(); // roots whose compound is to be (re)built before the next step
    this.syncing = false; // while physics writes placements (they move meshes only)
    if (this.main) {
      dm.hooks.loadMesh = url => this.meshAsset(tierUrl(url, this.texRes)).then(a => ({ size: a.size.map(v => v / STUD) }));
      dm.hooks.csg = (op, part, parts, opts) => operate(dm, op, part, parts, opts); // BasePart:UnionAsync and the rest (modeling/csg.js)
      dm.hooks.geometry = geometry; // GeometryService (modeling/geometry.js)
      // GetPartsInPart and GetTouchingParts against MeshParts and unions: the same triangles (web/overlap.js meshSolid).
      // A MeshPart's or union's mass and centre of mass (datamodel.js partMass, centerOfMass): its closed volume's.
      dm.hooks.meshMass = p => { const e = this.parts.get(p), mp = e && e.meshPart; return mp && mp.tris ? { volume: mp.volume, centroid: mp.centroid } : null; };
      dm.hooks.meshTris = p => { const e = this.parts.get(p), mp = e && e.meshPart; return mp && mp.tris ? { tris: mp.tris, closed: mp.closed } : null; };
      // WorldRoot:Raycast against MeshParts and unions: their collision triangles (colliderGeometry), once loaded.
      dm.hooks.meshRaycast = (c, origin, dir, len) => {
        const e = this.parts.get(c.inst), mp = e && e.meshPart;
        return mp && mp.tris ? rayTriangles(origin, dir, len, c.inst.props.CFrame, c.inst.props.Size, mp.tris, mp.closed) : rayPart(origin, dir, len, { ...c, shape: 'Block' });
      };
      dm.hooks.meshTriangles = url => this.meshTriangles(url); // AssetService:CreateEditableMeshAsync from a mesh file
      dm.hooks.imagePixels = url => this.imagePixels(url); // AssetService:CreateEditableImageAsync from an image
      // ContentProvider:PreloadAsync's fetches: a file the page can get (Roblox's own ids can't be fetched: the asset gate).
      dm.hooks.fetchAsset = url => /^rbx/i.test(url) ? Promise.resolve(false) : fetch(this.resolveUrl(url)).then(r => r.ok, () => false);
    }
    this.unwatch = dm.watch((inst, key) => {
      if (key === 'Pixels') { if (this.imageUsers.has(inst)) this.imagesDirty.add(inst); return; }
      if (key === 'MeshGeometry') { if (this.meshUsers.has(inst)) this.meshesDirty.add(inst); return; }
      this.changed(inst, key);
    });
    this.meshUsers = new Map(); this.meshesDirty = new Set(); // EditableMeshes shown by MeshParts: mesh -> Set of parts (refreshMeshes)
    this.imageUsers = new Map(); this.imagesDirty = new Set(); // EditableImages shown on parts: image -> Map(part -> 'decal' | 'mesh') (refreshImages)
    for (const d of this.root.children) this.added(d);
    if (!this.main) return;
    this.terrain = new TerrainView(scene, dm, shadows); // workspace.Terrain (runtime/terrain.js)
    dm.assemblies.onRebuild = () => this.reassemble();
    this.constraints = new Constraints(this, dm, scene); // stepped before each physics substep (play.js)
    this.reassemble();
  }
  /** A world drawn apart (not the main one): its meshes and materials go, and it stops following the DataModel. */
  dispose() { this.disposed = true; this.unwatch(); for (const inst of [...this.parts.keys()]) this.removed(inst); }

  // Each part owns its material, updated in place when Color or Material
  // changes (a colour-cycling part used to leak a material per colour).
  updateMaterial(inst, e) {
    if (inst.ClassName === 'MeshPart' && !(e.meshPart && e.meshPart.editable)) return this.meshLook(inst, e); // the file's own materials
    const target = e.meshPart && e.meshPart.editable ? e.meshPart.render[0] : e.mesh; // an editable mesh wears the part's look
    const P = inst.props, r = MATERIALS[P.Material] || MATERIALS.Plastic, T = TEXTURED[P.Material];
    const m = e.mat || (e.mat = new PBRMaterial(inst.Name + '#' + inst.handle, this.scene));
    // Part colours are sRGB, like Color3.fromRGB in Roblox.
    const color = new Color3(P.Color.r, P.Color.g, P.Color.b).toLinearSpace();
    // A MaterialVariant (web/datamodel.js variantOf) whose maps load draws instead of the base material's look.
    const V = target === e.mesh ? variantOf(this.dm, inst) : null, vt = V && this.variantTextures(V);
    e.variant = vt ? V : null;
    if (vt) {
      m.albedoTexture = vt.albedo; m.bumpTexture = vt.normal; m.metallicTexture = vt.rm;
      m.albedoColor = color; // the part's Color tints the ColorMap (OURS)
      m.useAmbientOcclusionFromMetallicTextureRed = false;
      m.useRoughnessFromMetallicTextureGreen = !!vt.rough; m.useMetallnessFromMetallicTextureBlue = !!vt.metal;
      m.roughness = vt.rough ? 1 : r.roughness; m.metallic = vt.metal ? 1 : r.metallic;
      m.emissiveColor = Color3.Black();
      this.studUVs(e.mesh, P.Size, Math.max(0.01, +V.props.StudsPerTile || 10));
    } else if (T && target === e.mesh) {
      const tx = this.materialTextures(P.Material);
      m.albedoTexture = tx.albedo; m.bumpTexture = tx.normal; m.metallicTexture = tx.orm;
      m.albedoColor = color.scale(2); // the albedo map stores the part's colour at 0.5
      m.useAmbientOcclusionFromMetallicTextureRed = m.useRoughnessFromMetallicTextureGreen = m.useMetallnessFromMetallicTextureBlue = true;
      m.metallic = m.roughness = 1; // the map's values as they are
      m.emissiveColor = Color3.Black();
      this.studUVs(e.mesh, P.Size, T.tile);
    } else if (P.Material === 'ForceField') {
      m.albedoTexture = m.bumpTexture = m.metallicTexture = null;
      m.albedoColor = color.scale(0.2); m.roughness = 0.4; m.metallic = 0; m.emissiveColor = color;
    } else {
      m.albedoTexture = m.bumpTexture = m.metallicTexture = null;
      m.albedoColor = color;
      m.roughness = r.roughness;
      m.metallic = r.metallic;
      m.emissiveColor = r.emissive ? color.scale(r.emissive) : Color3.Black();
    }
    const ff = P.Material === 'ForceField' && target === e.mesh;
    if (ff || m.ffLook) (m.ffLook || (m.ffLook = new ForceFieldLook(m, () => this.dm.clock || 0))).set(ff);
    // A union showing its parts' own colours: they're in the vertex colours, the material stays white. (A MeshPart from
    // GeometryService keeps its Color, which tints its face colours: solid-modeling's "Colors and UVs".)
    if (target !== e.mesh && e.meshPart.colored && !(inst.ClassName === 'MeshPart' && inst.props.PartColors)) { m.albedoColor = Color3.White(); if (r.emissive) m.emissiveColor = Color3.White().scale(r.emissive * 0.5); }
    // A negated part shows as Studio shows it: pink and see-through.
    if (inst.ClassName === 'NegateOperation') { m.albedoColor = new Color3(1, 0.4, 0.75).toLinearSpace(); m.alpha = 0.5; m.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND; }
    else if (ff) { m.alpha = 0.999; m.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND; } // blended: its alpha is the shader's
    else if (m.alpha !== 1) { m.alpha = 1; m.transparencyMode = null; }
    // An editable mesh can have bent (non-planar) faces whose triangles face either way: draw both sides, lit as such.
    if (target !== e.mesh) { m.backFaceCulling = false; m.twoSidedLighting = true; }
    else if (ff || m.ffLook) { m.backFaceCulling = !ff; m.twoSidedLighting = ff; } // a ForceField glows as a shell: its far side shows through
    // An editable mesh with a TextureID (painted in the editor) shows the image as it is.
    const tu = target !== e.mesh ? this.meshTextureUrl(inst) : '';
    if (tu) {
      const mp = e.meshPart;
      if (mp.textureFor !== tu) { if (mp.textures) mp.textures.forEach(t => t.dispose()); mp.textures = [new Texture(tu, this.scene, false, false)]; mp.textureFor = tu; }
      m.albedoTexture = mp.textures[0]; m.albedoColor = Color3.White(); m.emissiveColor = Color3.Black();
    }
    this.glassLook(inst, e, m);
    target.material = m;
  }
  // See-through Glass (0 < Transparency < 1) on a tier with glassRefraction: drawn opaque, showing the scene behind it
  // bent through its thickness (an image of the opaque scene, glassTarget), Transparency of it and the rest the part's
  // own surface; as in Roblox, other see-through things behind Glass don't show through it. Lower tiers, and MeshParts
  // and SpecialMeshes: blended by Transparency as any part. OURS: index of refraction 1.2, thickness the part's
  // thinnest side up to 1 stud; Color doesn't tint what's seen through (Roblox blends, so neither do we).
  refracting(inst, e) {
    const P = inst.props;
    return this.glassScale > 0 && P.Material === 'Glass' && P.Transparency > 0 && P.Transparency < 1 && !e.meshPart && !e.special && inst.ClassName !== 'NegateOperation';
  }
  glassLook(inst, e, m = e.mat) {
    if (!m) return;
    const on = this.refracting(inst, e), ss = m.subSurface;
    if (!on && !m.glass) return;
    const was = m.glass;
    m.glass = on;
    if (was !== on && !e.meshPart && !e.special) e.mesh.visibility = on ? 1 : 1 - inst.props.Transparency; // (a Material or tier change)
    ss.isRefractionEnabled = on;
    if (on) {
      const P = inst.props;
      ss.refractionTexture = this.glassTarget();
      ss.refractionIntensity = P.Transparency;
      ss.volumeIndexOfRefraction = 1.2;
      ss.useAlbedoToTintRefraction = false;
      ss.minimumThickness = 0; ss.maximumThickness = Math.min(1, P.Size.x, P.Size.y, P.Size.z); ss.useThicknessAsDepth = true;
      this.glassMats.add(m);
    } else { ss.refractionTexture = null; this.glassMats.delete(m); }
    this.glassActive();
  }
  // The opaque scene as the camera sees it, for Glass to refract: one shared image, glassScale of the screen, drawn
  // each frame only while some Glass refracts.
  glassTarget() {
    if (!this.glassRT) {
      const rt = this.glassRT = new RenderTargetTexture('glassScene', { ratio: this.glassScale }, this.scene, false, undefined, Constants.TEXTURETYPE_HALF_FLOAT);
      rt.ignoreCameraViewport = true;
      rt.gammaSpace = false;
      rt.disableImageProcessing = true;
      rt.renderParticles = rt.renderSprites = true;
      rt.renderListPredicate = mesh => mesh.isEnabled() && mesh.isVisible && mesh.visibility >= 1 && !(mesh.material && (mesh.material.glass || mesh.material.needAlphaBlendingForMesh?.(mesh)));
      rt.clearColor = this.scene.clearColor.clone();
      rt.onBeforeBindObservable.add(t => { this.scene.clearColor.toLinearSpaceToRef(t.clearColor); t.clearColor.a = 0; });
    }
    return this.glassRT;
  }
  glassActive() {
    const rt = this.glassRT, list = this.scene.customRenderTargets;
    if (!rt) return;
    const want = this.glassMats.size > 0, has = list.includes(rt);
    if (want && !has) list.push(rt);
    else if (!want && has) list.splice(list.indexOf(rt), 1);
  }
  // One set of textures per material, shared by every part that uses it.
  // A MaterialVariant's maps as textures: ColorMap, NormalMap, and RoughnessMap / MetalnessMap packed into one texture's
  // green and blue (as PBR reads them). null when none of its maps can be loaded here (then the part keeps its base
  // material's look; Roblox's own asset ids aren't fetchable). The packed map is made once both images load, then the
  // parts are drawn again.
  variantTextures(V) {
    const P = V.props, ok = u => typeof u === 'string' && u && !/^rbx/i.test(u) ? this.resolveUrl(u) : null;
    const color = ok(P.ColorMap), normal = ok(P.NormalMap), rough = ok(P.RoughnessMap), metal = ok(P.MetalnessMap);
    if (!color && !normal && !rough && !metal) return null;
    const cache = this.urlTex || (this.urlTex = new Map());
    const tex = u => { if (!u) return null; if (!cache.has(u)) { const t = new Texture(u, this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE); t.anisotropicFilteringLevel = 8; cache.set(u, t); } return cache.get(u); };
    return { albedo: tex(color), normal: tex(normal), rm: (rough || metal) ? this.packedRM(rough, metal) : null, rough: !!rough, metal: !!metal };
  }
  packedRM(rough, metal) {
    const key = 'rm|' + rough + '|' + metal, cache = this.urlTex;
    if (cache.has(key)) return cache.get(key);
    // One map alone is used as it is (its green and blue are its grey); two are packed on a canvas.
    if (!rough || !metal) { const t = new Texture(rough || metal, this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE); cache.set(key, t); return t; }
    cache.set(key, null);
    const load = u => new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = no; i.src = u; });
    Promise.all([load(rough), load(metal)]).then(([a, b]) => {
      const w = Math.max(a.width, b.width), h = Math.max(a.height, b.height), c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(a, 0, 0, w, h); const A = g.getImageData(0, 0, w, h); g.drawImage(b, 0, 0, w, h); const B = g.getImageData(0, 0, w, h);
      for (let i = 0; i < A.data.length; i += 4) { A.data[i] = 255; A.data[i + 2] = B.data[i]; } // R: no occlusion; G: roughness; B: metalness
      g.putImageData(A, 0, 0);
      cache.set(key, new Texture(c.toDataURL(), this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE));
      this.revariant();
    }).catch(() => {});
    return null;
  }
  /** MaterialService or a MaterialVariant changed: parts that draw (or drew) a variant are drawn again. */
  revariant() { for (const [inst, e] of this.parts) { if (e.variant || variantOf(this.dm, inst)) this.updateMaterial(inst, e); if (e.pbrDecals) this.decals(inst, e); } }
  materialTextures(name) {
    const cache = this.matTex || (this.matTex = {});
    if (!cache[name]) {
      const url = f => `../assets/materials/${name}/${f}.jpg`, tex = f => new Texture(url(f), this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      cache[name] = { albedo: tex('albedo'), normal: tex('normal'), orm: tex('orm') };
      cache[name].albedo.anisotropicFilteringLevel = 8;
    }
    return cache[name];
  }
  // Box-projected UVs in studs: each vertex takes the two local axes across its
  // normal, scaled by the part's size. The across-axis is flipped on the
  // negative faces so no face shows its texture mirrored.
  studUVs(mesh, size, tile) {
    const pos = mesh.getVerticesData('position'), nrm = mesh.getVerticesData('normal');
    if (!pos || !nrm) return;
    const uv = new Float32Array(pos.length / 3 * 2);
    for (let i = 0, j = 0; i < pos.length; i += 3, j += 2) {
      const x = pos[i] * size.x, y = pos[i + 1] * size.y, z = pos[i + 2] * size.z;
      const ax = Math.abs(nrm[i]), ay = Math.abs(nrm[i + 1]), az = Math.abs(nrm[i + 2]);
      let u, v;
      if (ax >= ay && ax >= az) { u = nrm[i] > 0 ? -z : z; v = y; }
      else if (ay >= az) { u = x; v = nrm[i + 1] > 0 ? z : -z; }
      else { u = nrm[i + 2] > 0 ? x : -x; v = y; }
      uv[j] = u / tile; uv[j + 1] = v / tile;
    }
    mesh.setVerticesData('uv', uv, true);
  }

  // Built-in images for Decal/Texture. "studio://grid": one tile of Claude Studio's own baseplate pattern (OURS, not
  // Roblox's square grid): a soft dark dot at each corner, so tiles at 4 studs read as a dot grid; "studio://white".
  // Drawn once.
  builtinUrl(id) {
    this._builtin = this._builtin || {};
    if (this._builtin[id]) return this._builtin[id];
    if (id === 'studio://white') { // plain white, for effects that colour it themselves
      const c = document.createElement('canvas'); c.width = c.height = 4;
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4);
      return (this._builtin[id] = c.toDataURL('image/png'));
    }
    if (id !== 'studio://grid') return null;
    const N = 256, c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(20,14,8,0.34)'; // blended in linear light
    const R = N * 0.045; // a quarter dot in each corner: whole dots where four tiles meet
    for (const [x, y] of [[0, 0], [N, 0], [0, N], [N, N]]) { g.beginPath(); g.arc(x, y, R, 0, Math.PI * 2); g.fill(); }
    return (this._builtin[id] = c.toDataURL('image/png'));
  }

  // Decals and Textures under a part: a plane on the face, parented to the
  // part's mesh (so it follows its size and pose), drawn over it with a depth
  // offset, tiled in studs for Texture.
  decals(inst, e) {
    for (const d of e.decals || []) { d.material && d.material.dispose(true, true); d.dispose(); }
    e.decals = []; e.pbrDecals = false;
    const opMesh = e.meshPart && e.meshPart.editable && isA(inst.ClassName, 'PartOperation'); // a union's faces: its triangles, projected
    if (e.meshPart && !opMesh) return; // faces of a box; a MeshPart's mesh has none (it is painted through its UVs)
    for (const c of inst.children) {
      if (c.ClassName !== 'Decal' && c.ClassName !== 'Texture') continue;
      // A built-in image, or an image by URL (a painted one is a PNG data URL); asset ids aren't loaded yet.
      const ed = objectImage(c, 'ColorMapContent') || objectImage(c, 'TextureContent'); // (an EditableImage: runtime/editableimages.js)
      if (ed) this.useImage(ed, inst, 'decal');
      const D = c.props, url = (ed && objectImageUrl(c, objectImage(c, 'ColorMapContent') ? 'ColorMapContent' : 'TextureContent')) || captureUrl(this.dm, D.Texture) || this.builtinUrl(D.Texture) || (/^(data:image\/|blob:|https?:)/.test(D.Texture) || (!/^rbx/i.test(D.Texture) && /\.(png|jpe?g|webp)$/i.test(D.Texture)) ? this.resolveUrl(D.Texture) : null); // Roblox's own asset URLs (rbxasset://, rbxassetid://) aren't fetchable here
      if (!url || D.Transparency >= 1) continue;
      const wedgeFront = D.Face === 'Front' && isWedge(inst);
      const [pos, rot] = wedgeFront ? [[0, 0, 0], [Math.PI / 4, 0, 0]] : FACES[D.Face] || FACES.Front;
      // A curved face (a Ball's, a Cylinder's) or a wedge's triangular side: the part's own triangles
      // on that face, with the flat plane's UVs projected onto them, so the image lies on the surface
      // and stops at its edges (Roblox projects decals onto the part too). Flat square faces: a plane.
      const shape = inst.props.Shape, curved = opMesh || (inst.ClassName === 'Part' && (shape === 'Ball' || shape === 'Cylinder')) || (isWedge(inst) && (D.Face === 'Left' || D.Face === 'Right'));
      const plane = curved ? this.projectedFace(inst, e, D.Face, pos, rot) : MeshBuilder.CreatePlane(inst.Name + '.' + c.Name, { size: 1 }, this.scene);
      if (!plane) continue; // no triangles face that way
      plane.parent = e.mesh;
      if (!curved) {
        plane.position.set(...pos), plane.rotation.set(...rot);
        // The image the right way round seen from outside: CreatePlane's u runs along its local +x, which, seen
        // from in front of the face in our right-handed view, runs right to left (images drew mirrored).
        const uv = plane.getVerticesData('uv'); for (let i = 0; i < uv.length; i += 2) uv[i] = 1 - uv[i];
        plane.setVerticesData('uv', uv);
      }
      // A wedge's front face is its slope: in the unit box it runs corner to corner, sqrt(2) long.
      if (wedgeFront) plane.scaling.y = Math.SQRT2;
      plane.isPickable = false;
      plane.metadata = { decal: c, projected: curved }; // which Decal this plane draws (the Paint tool paints into it)
      plane.receiveShadows = true;
      const m = new PBRMaterial(plane.name, this.scene);
      const pixelated = (D.ResampleMode && (D.ResampleMode.name || D.ResampleMode)) === 'Pixelated';
      const t = new Texture(url, this.scene, false, true, pixelated ? Texture.NEAREST_SAMPLINGMODE : Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
      t.anisotropicFilteringLevel = 8;
      t.hasAlpha = true;
      if (c.ClassName === 'Texture') {
        const [u, v] = FACE_UV[D.Face] || FACE_UV.Front;
        const vLen = wedgeFront ? Math.hypot(inst.props.Size.y, inst.props.Size.z) : inst.props.Size[v];
        t.uScale = inst.props.Size[u] / D.StudsPerTileU; t.vScale = vLen / D.StudsPerTileV;
        t.uOffset = D.OffsetStudsU / D.StudsPerTileU; t.vOffset = D.OffsetStudsV / D.StudsPerTileV;
      } else uvTransform(t, D);
      m.albedoTexture = t;
      m.useAlphaFromAlbedoTexture = true;
      m.albedoColor = new Color3(D.Color3.r, D.Color3.g, D.Color3.b).toLinearSpace();
      m.alpha = 1 - D.Transparency;
      m.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND;
      m.roughness = 0.9; m.metallic = 0;
      this.decalMaps(m, t, D, e);
      m.zOffset = -2; // drawn over the face it lies on
      plane.alphaIndex = +D.ZIndex || 0; // (ZIndex: higher drawn later, over lower, on the same face)
      plane.material = m;
      e.decals.push(plane);
    }
  }

  // A PBR decal's maps (web/datamodel.js Decal): NormalMap, RoughnessMap and MetalnessMap (packed as a
  // MaterialVariant's), EmissiveMaskContent's mask glowing EmissiveTint x EmissiveStrength; each laid out as its colour
  // map `t` is (tiling, offset, rotation). OURS: the glow isn't multiplied by the colour map, as Roblox's is ("the sum
  // is multiplied by the albedo"), only by the decal's Color3.
  decalMaps(m, t, D, e) {
    const ok = u => typeof u === 'string' && u && !/^rbx/i.test(u) ? this.resolveUrl(u) : null;
    const em = D.EmissiveMaskContent && D.EmissiveMaskContent.kind === 'Uri' ? ok(D.EmissiveMaskContent.uri) : null;
    const normal = ok(D.NormalMap), rough = ok(D.RoughnessMap), metal = ok(D.MetalnessMap);
    if (!normal && !rough && !metal && !em) return;
    e.pbrDecals = true;
    const like = u => { const x = new Texture(u, this.scene, false, true, t.samplingMode); for (const k of ['uScale', 'vScale', 'uOffset', 'vOffset', 'wAng', 'wrapU', 'wrapV']) x[k] = t[k]; x.anisotropicFilteringLevel = 8; return x; };
    if (normal) m.bumpTexture = like(normal);
    if (rough || metal) {
      if (!this.urlTex) this.urlTex = new Map(); // (packedRM's cache: made by variantTextures when a MaterialVariant came first)
      const rm = this.packedRM(rough, metal); // (null while two maps are being packed: drawn again once they are, revariant)
      if (rm) { m.metallicTexture = like(rm.url); m.useAmbientOcclusionFromMetallicTextureRed = false; m.useRoughnessFromMetallicTextureGreen = !!rough; m.useMetallnessFromMetallicTextureBlue = !!metal; if (rough) m.roughness = 1; if (metal) m.metallic = 1; }
    }
    const k = Math.max(0, +D.EmissiveStrength || 0), tint = D.EmissiveTint;
    if (em && k > 0) { m.emissiveTexture = like(em); m.emissiveColor = new Color3(tint.r * D.Color3.r, tint.g * D.Color3.g, tint.b * D.Color3.b).toLinearSpace().scale(k); }
  }

  // The part mesh's triangles on `face` (triangleFace), as a mesh in the part's unit space, UV'd as
  // the face's plane (at `pos`, turned by `rot`; its UV = 0.5 - local x, local y + 0.5) would be.
  projectedFace(inst, e, face, pos, rot) {
    // A solid-modelling result: its drawn mesh, in studs about its centre, brought into the part's unit space.
    const op = e.meshPart && e.meshPart.editable, src = op ? e.meshPart.render[0] : e.mesh, P = src.getVerticesData('position'), N = src.getVerticesData('normal'), idx = src.getIndices();
    const fit = op ? [e.meshPart.centre, [0, 1, 2].map(k => 1 / [inst.props.MeshSize.x, inst.props.MeshSize.y, inst.props.MeshSize.z][k])] : null;
    const unit = (i, k) => fit ? (P[i * 3 + k] - fit[0][k]) * fit[1][k] : P[i * 3 + k];
    const inv = Matrix.Compose(Vector3.One(), Quaternion.RotationYawPitchRoll(rot[1], rot[0], rot[2]), new Vector3(...pos)).invert();
    const vd = new VertexData(), p = [], n = [], uv = [], q = new Vector3();
    for (let t = 0; t < idx.length / 3; t++) {
      if (triangleFace(inst, P, idx, t, op ? N : null) !== face) continue;
      for (let k = 0; k < 3; k++) {
        const i = idx[t * 3 + k], x = unit(i, 0), y = unit(i, 1), z = unit(i, 2);
        p.push(x, y, z); n.push(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]);
        Vector3.TransformCoordinatesFromFloatsToRef(x, y, z, inv, q);
        uv.push(0.5 - q.x, q.y + 0.5); // (u mirrored, as the flat plane's)
      }
    }
    if (!p.length) return null;
    Object.assign(vd, { positions: p, normals: n, uvs: uv, indices: p.map((_, i) => i).slice(0, p.length / 3) });
    const m = new Mesh(inst.Name + '.' + face, this.scene);
    vd.applyToMesh(m);
    return m;
  }

  added(inst) {
    if (isA(inst.ClassName, 'BasePart') && !inst.isCharacter && inst.ClassName !== 'Terrain') this.build(inst); // the controller moves character parts; Terrain is runtime/terrain.js's
    for (const c of inst.children) this.added(c);
  }
  removed(inst) {
    const p = this.parts.get(inst);
    if (p && p.meshPart) {
      const mp = p.meshPart; mp.token = null;
      // A glTF MeshPart's own copies of the file's materials (and their textures: cloned with them)
      // go with it; the instantiated entries' dispose leaves them. An editable mesh wears p.mat.
      const own = mp.editable ? [] : [...new Set(mp.render.map(m => m.material).filter(Boolean))];
      for (const m of own) for (const sm of m.subMaterials || [m]) if (sm && 'origAlbedo' in sm) sm.albedoTexture = sm.origAlbedo;
      mp.inst && mp.inst.dispose(); mp.fit && mp.fit.dispose(); (mp.textures || []).forEach(t => t.dispose());
      for (const m of own) m.dispose(false, true, true);
    }
    if (p) { this.dropSpecial(p); p.agg && p.agg.dispose(); (p.decals || []).forEach(d => { d.material && d.material.dispose(true, true); d.dispose(); }); p.mat && p.mat.dispose(); p.mesh.dispose(); this.parts.delete(inst); }
    if (this.compounds.has(inst)) this.compound(inst); // a loose assembly's root left: its body goes
    for (const c of inst.children) this.removed(c);
  }
  // In what this world draws: under its root, and not inside a ViewportFrame below it (which draws its own).
  inWorkspace(inst) { for (let p = inst; p; p = p.parent) { if (p === this.root) return true; if (p.ClassName === 'ViewportFrame') return false; } return false; }

  build(inst) {
    if (isA(inst.ClassName, 'TriangleMeshPart')) return this.buildMeshPart(inst); // MeshParts and solid-modelling results
    this.removed(inst);
    const P = inst.props;
    const shape = shapeName(inst);
    let mesh;
    if (inst.ClassName === 'TrussPart') mesh = this.trussMesh(inst);
    else if (shape === 'Wedge' || shape === 'CornerWedge') mesh = this.wedgeMesh(inst.Name, shape === 'CornerWedge');
    else if (shape === 'Ball') mesh = MeshBuilder.CreateSphere(inst.Name, { diameter: 1, segments: 24 }, this.scene);
    else if (shape === 'Cylinder') { mesh = MeshBuilder.CreateCylinder(inst.Name, { diameter: 1, height: 1, tessellation: 32 }, this.scene); mesh.rotation.z = Math.PI / 2; mesh.bakeCurrentTransformIntoVertices(); }
    else mesh = MeshBuilder.CreateBox(inst.Name, { size: 1 }, this.scene);
    mesh.metadata = { instance: inst };
    mesh.receiveShadows = true;
    if (P.CastShadow !== false) this.shadows.addShadowCaster(mesh);
    const entry = { mesh, mat: null, agg: null, shape: {} };
    this.parts.set(inst, entry);
    this.apply(inst, entry);
  }

  // ---- Meshes under a part (DataModelMesh: classes/DataModelMesh.yaml, SpecialMesh, BlockMesh, CylinderMesh, FileMesh).
  // The first one under a Part changes how it looks, never its collider: the part's own mesh hides (still the collider's
  // source) and the look hangs under it in its unit space, at Offset (in the part's own axes: OURS, the docs say only
  // "studs above"), sized by DataModelMesh.Scale's rules:
  // - Brick (and BlockMesh), Wedge, Sphere: the part's Size times Scale ("uniformly relative to the BasePart.Size");
  // - Cylinder: along the part's X, as a Cylinder Part; CylinderMesh: along its Y; round across the smaller of the
  //   other two sizes ("maintaining a 1:1 ratio ... using the lowest value"), then times Scale;
  // - FileMesh: the file's own size times Scale ("relative to the original dimensions"), a place's glTF file (Roblox's
  //   ids aren't fetched: nothing drawn); coloured by TextureId through its UVs, else the part's Color, times
  //   VertexColor (OURS without a texture);
  // - Head (OURS: a cylinder with rounded rims, round across the smaller of X and Z, Y tall) and Torso (OURS: a box
  //   narrowing to 80% at the bottom, the part's Size), whose Roblox scaling the docs call "non standard";
  // - Prism, Pyramid, ParallelRamp, RightAngleRamp, CornerWedge: undocumented, drawn as Brick (UNSURE).
  // Primitives wear the part's material (UNSURE: the docs say only that a FileMesh doesn't). Meshes under a MeshPart
  // do nothing.
  special(inst, e) {
    const m = e.meshPart ? null : inst.children.find(c => isA(c.ClassName, 'DataModelMesh'));
    const kind = m && meshKind(m), id = kind === 'File' ? m.props.MeshId : '';
    let sp = e.special;
    if (sp && (sp.of !== m || sp.kind !== kind || sp.id !== id)) { this.dropSpecial(e); sp = null; }
    if (!m) return;
    if (!sp) {
      sp = e.special = { of: m, kind, id, node: new TransformNode(inst.Name + '/look', this.scene), render: [], mat: null, native: null, dims: '' };
      sp.node.parent = e.mesh;
      this.specialOf.set(m, inst);
      if (kind === 'File') {
        sp.mat = new PBRMaterial(inst.Name + '/look', this.scene); sp.mat.metallic = 0; sp.mat.roughness = 0.7;
        const url = id && !/^rbx/i.test(id) ? tierUrl(id, this.texRes) : null;
        if (url) this.meshAsset(url).then(a => { if (e.special === sp) this.attachFileMesh(inst, e, a); })
          .catch(err => console.warn(`${m.ClassName} in ${inst.Name}: can't load ${url}: ${err && err.message || err}`));
      } else { const r = this.lookMesh(kind, inst.Name + '/look'); r.parent = sp.node; this.addLook(inst, sp, r); }
    }
    this.placeSpecial(inst, e);
    this.specialLook(inst, e);
  }
  addLook(inst, sp, r) {
    r.metadata = { instance: inst }; r.receiveShadows = true; if (inst.props.CastShadow !== false) this.shadows.addShadowCaster(r);
    sp.render.push(r);
  }
  attachFileMesh(inst, e, a) {
    const sp = e.special, s = a.size, c = a.center;
    sp.native = s.map(v => v / STUD);
    sp.inst = a.container.instantiateModelsToScene(n => inst.Name + '/look/' + n, false);
    sp.inst.animationGroups.forEach(g => g.stop());
    const fit = new TransformNode(inst.Name + '/look/fit', this.scene);
    fit.parent = sp.node; fit.scaling.set(1 / s[0], 1 / s[1], 1 / s[2]); fit.position.set(-c[0] / s[0], -c[1] / s[1], -c[2] / s[2]);
    for (const r of sp.inst.rootNodes) r.parent = fit;
    for (const r of sp.inst.rootNodes) for (const m of [r, ...r.getChildMeshes(false)]) if (m.getTotalVertices && m.getTotalVertices() > 0) { m.material = sp.mat; this.addLook(inst, sp, m); }
    sp.dims = '';
    this.placeSpecial(inst, e);
    this.visibility(inst, e);
  }
  dropSpecial(e) {
    const sp = e.special; if (!sp) return;
    e.special = null;
    if (this.specialOf.get(sp.of) && this.parts.get(this.specialOf.get(sp.of)) === e) this.specialOf.delete(sp.of);
    if (sp.inst) sp.inst.dispose();
    sp.node.dispose();
    if (sp.mat) { if (sp.mat.albedoTexture) sp.mat.albedoTexture.dispose(); sp.mat.dispose(); }
  }
  // A look's unit mesh (its box -0.5..0.5, sized by its node).
  lookMesh(kind, name) {
    if (kind === 'Wedge') return this.wedgeMesh(name);
    if (kind === 'Sphere') return MeshBuilder.CreateSphere(name, { diameter: 1, segments: 24 }, this.scene);
    if (kind === 'CylX' || kind === 'CylY') { const m = MeshBuilder.CreateCylinder(name, { diameter: 1, height: 1, tessellation: 32 }, this.scene); if (kind === 'CylX') { m.rotation.z = Math.PI / 2; m.bakeCurrentTransformIntoVertices(); } return m; }
    if (kind === 'Head') {
      // A round head: a cylinder whose rims round off with a radius of 0.2 (of its unit height).
      const R = 0.2, pts = [new Vector3(0, -0.5, 0)];
      for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + i / 6 * Math.PI / 2; pts.push(new Vector3(0.5 - R + R * Math.cos(a), -0.5 + R + R * Math.sin(a), 0)); }
      for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI / 2; pts.push(new Vector3(0.5 - R + R * Math.cos(a), 0.5 - R + R * Math.sin(a), 0)); }
      pts.push(new Vector3(0, 0.5, 0));
      return MeshBuilder.CreateLathe(name, { shape: pts, tessellation: 32, sideOrientation: Mesh.DOUBLESIDE }, this.scene);
    }
    const box = MeshBuilder.CreateBox(name, { size: 1, updatable: kind === 'Torso' }, this.scene);
    if (kind === 'Torso') { // narrower at the bottom
      const pos = box.getVerticesData('position'), idx = box.getIndices(), nrm = [];
      for (let i = 0; i < pos.length; i += 3) if (pos[i + 1] < 0) pos[i] *= 0.8;
      VertexData.ComputeNormals(pos, idx, nrm);
      box.updateVerticesData('position', pos); box.updateVerticesData('normal', nrm);
    }
    return box;
  }
  // Where the look sits and its size, from the part's Size and the mesh's Offset and Scale.
  placeSpecial(inst, e) {
    const sp = e.special, M = sp.of.props, S = inst.props.Size, k = M.Scale, o = M.Offset;
    let d;
    if (sp.kind === 'CylX') { const r = Math.min(S.y, S.z); d = [S.x, r, r]; }
    else if (sp.kind === 'CylY' || sp.kind === 'Head') { const r = Math.min(S.x, S.z); d = [r, S.y, r]; }
    else if (sp.kind === 'File') d = sp.native ? sp.native.slice() : [1, 1, 1];
    else d = [S.x, S.y, S.z];
    d = [d[0] * k.x, d[1] * k.y, d[2] * k.z];
    sp.node.scaling.set(d[0] / S.x, d[1] / S.y, d[2] / S.z);
    sp.node.position.set(o.x / S.x, o.y / S.y, o.z / S.z);
    const key = d.join(',');
    if (key !== sp.dims) { sp.dims = key; sp.d = d; this.lookUVs(inst, e); }
  }
  // The look's material: the part's own (primitives), or the FileMesh's texture / the part's colour times VertexColor.
  specialLook(inst, e) {
    const sp = e.special, P = inst.props, M = sp.of.props;
    if (sp.kind !== 'File') { for (const r of sp.render) r.material = e.mat; this.lookUVs(inst, e); return; }
    const tex = M.TextureId, vc = M.VertexColor;
    if (tex !== sp.texFor) {
      sp.texFor = tex;
      if (sp.mat.albedoTexture) sp.mat.albedoTexture.dispose();
      sp.mat.albedoTexture = tex && !/^rbx/i.test(tex) ? new Texture(this.resolveUrl(tex), this.scene, false, false) : null; // Roblox's ids aren't fetched
    }
    const base = sp.mat.albedoTexture ? new Color3(1, 1, 1) : new Color3(P.Color.r, P.Color.g, P.Color.b).toLinearSpace();
    sp.mat.albedoColor = new Color3(base.r * vc.x, base.g * vc.y, base.b * vc.z);
  }
  // A textured material's UVs on a primitive look, in studs of its size (as on a part).
  lookUVs(inst, e) {
    const sp = e.special, T = TEXTURED[inst.props.Material];
    if (sp.kind === 'File' || !T || !sp.d) return;
    for (const r of sp.render) this.studUVs(r, { x: sp.d[0], y: sp.d[1], z: sp.d[2] }, T.tile);
  }

  // ---- MeshParts (glTF files). The part's mesh is an invisible holder that
  // carries the collider geometry in unit space (so Size scales it, exactly as
  // for a Part); the file's meshes hang under it from a node that fits them
  // into the unit box. Until the file arrives the collider is a unit box.
  resolveUrl(id) { return /^(https?:|data:|blob:|\/)/.test(id) ? id : '../' + id; } // the page is web/play.html
  // A mesh file's triangles in studs about its centre (positions, indices, UVs with v up, as EditableMesh keeps them).
  async meshTriangles(url) {
    const a = await this.meshAsset(tierUrl(url, this.texRes)), probe = a.container.instantiateModelsToScene(n => n, false), c = a.center;
    const positions = [], indices = [], uvs = [];
    try {
      for (const m of probe.rootNodes.flatMap(r => [r, ...r.getChildMeshes(false)])) {
        const pos = m.getVerticesData && m.getVerticesData('position'); if (!pos) continue;
        m.computeWorldMatrix(true);
        const W = m.getWorldMatrix(), uv = m.getVerticesData('uv'), base = positions.length / 3;
        for (let i = 0, j = 0; i < pos.length; i += 3, j++) {
          const v = Vector3.TransformCoordinates(new Vector3(pos[i], pos[i + 1], pos[i + 2]), W);
          positions.push((v.x - c[0]) / STUD, (v.y - c[1]) / STUD, (v.z - c[2]) / STUD);
          uvs.push(uv ? uv[j * 2] : 0, uv ? 1 - uv[j * 2 + 1] : 0);
        }
        // (a mirroring transform turns the triangles over: put them back counter-clockwise seen from the front)
        const ind = m.getIndices() || Array.from({ length: pos.length / 3 }, (_, k) => k), flip = W.determinant() < 0;
        for (let k = 0; k + 2 < ind.length; k += 3) indices.push(base + ind[k], base + ind[k + (flip ? 2 : 1)], base + ind[k + (flip ? 1 : 2)]);
      }
    } finally { probe.dispose(); }
    return { positions, indices, uvs };
  }
  // An image's pixels (RGBA), at most 1024 on a side (a bigger one scaled down to fit: OURS).
  imagePixels(url) {
    if (/^rbx/i.test(url)) return Promise.reject(new Error("Roblox's own asset ids can't be loaded here"));
    return new Promise((res, rej) => {
      const im = new Image(); im.crossOrigin = 'anonymous';
      im.onload = () => {
        const k = Math.min(1, 1024 / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k));
        const g = cv.getContext('2d'); g.drawImage(im, 0, 0, cv.width, cv.height);
        res({ w: cv.width, h: cv.height, data: g.getImageData(0, 0, cv.width, cv.height).data });
      };
      im.onerror = () => rej(new Error(`can't load ${url}`));
      im.src = this.resolveUrl(url);
    });
  }
  meshAsset(url) {
    if (/^rbx/i.test(url)) return Promise.reject(new Error("Roblox's own asset ids (rbxassetid://) can't be loaded here")); // not fetched: it would only 404
    if (!this.meshCache.has(url)) this.meshCache.set(url, (async () => {
      const container = await loadGltfContainer(this.scene, this.resolveUrl(url));
      // Measure once, from a throwaway instance (the container itself isn't in the scene).
      const probe = container.instantiateModelsToScene(n => n, false);
      let min = new Vector3(Infinity, Infinity, Infinity), max = min.scale(-1);
      for (const r of probe.rootNodes) { const b = r.getHierarchyBoundingVectors(true); min = Vector3.Minimize(min, b.min); max = Vector3.Maximize(max, b.max); }
      probe.dispose();
      const size = [max.x - min.x, max.y - min.y, max.z - min.z].map(v => Math.max(v, 1e-4));
      return { container, size, center: [(max.x + min.x) / 2, (max.y + min.y) / 2, (max.z + min.z) / 2] };
    })());
    return this.meshCache.get(url);
  }
  /** A new fidelity tier: MeshParts of a multi-resolution model reload at its texture resolution
   *  (and the other resolutions' files are let go). */
  setTier(name) {
    const g = tier(name).glassRefraction || 0;
    if (g !== this.glassScale) {
      this.glassScale = g;
      if (this.glassRT) { const list = this.scene.customRenderTargets; if (list.includes(this.glassRT)) list.splice(list.indexOf(this.glassRT), 1); this.glassRT.dispose(); this.glassRT = null; }
      for (const [inst, e] of this.parts) if (e.mat && (e.mat.glass || inst.props.Material === 'Glass')) { this.glassLook(inst, e); this.visibility(inst, e); }
    }
    const res = TEXTURE_RES[name] || '1k';
    if (res === this.texRes) return;
    this.texRes = res;
    for (const inst of [...this.parts.keys()]) if (POLYHAVEN.test(inst.props.MeshId || '') && !inst.props.MeshData) this.build(inst);
    for (const [url, p] of this.meshCache) {
      const m = POLYHAVEN.exec(url);
      if (m && m[2] !== res) { this.meshCache.delete(url); p.then(a => a.container.dispose(), () => {}); }
    }
  }
  buildMeshPart(inst) {
    this.removed(inst);
    const holder = new Mesh(inst.Name, this.scene);
    VertexData.CreateBox({ size: 1 }).applyToMesh(holder);
    holder.isVisible = false;
    holder.metadata = { instance: inst };
    const e = { mesh: holder, mat: null, agg: null, shape: {}, meshPart: { token: {}, render: [], volume: 1 } };
    this.parts.set(inst, e);
    this.apply(inst, e);
    if (inst.props.MeshData) return this.attachEditable(inst, e);
    const em = inst.contentObj && inst.contentObj.MeshContent;
    if (em && em.ClassName === 'EditableMesh' && em.editMesh) return this.attachEditMesh(inst, e, em);
    const url = tierUrl(inst.props.MeshId, this.texRes), token = e.meshPart.token;
    if (!url) return;
    this.meshAsset(url).then(a => { if (this.parts.get(inst) === e && e.meshPart.token === token) this.attachMesh(inst, e, a); })
      .catch(err => console.warn(`MeshPart ${inst.Name}: can't load ${url}: ${err && err.message || err}`));
  }
  // An editable mesh (MeshData, the modeling kernel's): drawn from its own
  // triangles with the part's Color and Material, like a Part. MeshSize is its
  // extent; Size is the part's (saved), so a resized mesh stays resized.
  attachEditable(inst, e) {
    let mesh;
    try { mesh = loadMesh(inst.props.MeshData); } catch (err) { console.warn(`MeshPart ${inst.Name}: bad MeshData: ${err.message}`); return; }
    const a = renderArrays(mesh), ex = extent(mesh), s = ex.size, c = ex.centre;
    const r = new Mesh(inst.Name + '/mesh', this.scene), vd = new VertexData();
    vd.positions = a.positions; vd.normals = a.normals; vd.indices = a.indices;
    vd.uvs = a.uvs.some(v => v !== 0) ? a.uvs : cubeProjectUVs(a.positions, a.normals); // no UVs: Cube Projection, so it can be painted
    // A union's parts' own colours, per triangle (unless UsePartColor), as vertex colours (linear).
    const fc = faceColors(inst, mesh, Array.from(a.faceIds));
    // SmoothingAngle: normals smoothed across edges gentler than it, not between the union's colours.
    if (isA(inst.ClassName, 'PartOperation') && inst.props.SmoothingAngle > 0) vd.normals = smoothNormals(a.positions, a.normals, inst.props.SmoothingAngle, fc ? fc.map(c => c.r + ',' + c.g + ',' + c.b) : null);
    if (fc) { const col = new Float32Array(a.positions.length / 3 * 4); fc.forEach((c3, t) => { const l = new Color3(c3.r, c3.g, c3.b).toLinearSpace(); for (let k = 0; k < 3; k++) col.set([l.r, l.g, l.b, 1], (t * 3 + k) * 4); }); vd.colors = col; }
    vd.applyToMesh(r);
    const mp = e.meshPart;
    mp.editable = true; mp.faceIds = a.faceIds; mp.centre = c; mp.colored = !!fc;
    if (isA(inst.ClassName, 'PartOperation')) inst.props.TriangleCount = a.positions.length / 9;
    mp.fit = new TransformNode(inst.Name + '/fit', this.scene);
    mp.fit.parent = e.mesh;
    mp.fit.scaling.set(1 / s[0], 1 / s[1], 1 / s[2]);
    const o = inst.props.MeshOffset || { x: 0, y: 0, z: 0 }; // (GeometryService's results: the mesh off the part's centre)
    mp.fit.position.set((o.x - c[0]) / s[0], (o.y - c[1]) / s[1], (o.z - c[2]) / s[2]);
    r.parent = mp.fit;
    mp.inst = { dispose: () => r.dispose() };
    mp.render = [r];
    r.receiveShadows = true; if (inst.props.CastShadow !== false) this.shadows.addShadowCaster(r); r.metadata = { instance: inst };
    this.colliderGeometry(e);
    inst.props.MeshSize = new V3(s[0], s[1], s[2]);
    this.updateMaterial(inst, e);
    this.visibility(inst, e);
    this.body(inst, e);
    if (isA(inst.ClassName, 'PartOperation')) this.decals(inst, e); // a union takes Decals (projected onto its triangles), as in Roblox
  }
  // An EditableMesh (web/editable/mesh.js) in the part's MeshContent: its triangles, in the mesh's own space scaled by
  // Size / MeshSize about the part's centre (as Roblox places a mesh); vertex colours where any isn't white. Drawn again
  // when the mesh changes (refreshMeshes); its collision geometry is the one it had when the part took it (OURS, as
  // Roblox updates collision only through CreateMeshPartAsync or ApplyMesh).
  editMeshData(em) {
    const a = em.editMesh.renderArrays(), vd = new VertexData(), n = a.positions.length / 3;
    vd.positions = a.positions; vd.normals = a.normals; vd.uvs = a.uvs; vd.indices = Array.from({ length: n }, (_, i) => i);
    let tinted = false, alpha = false;
    for (let i = 0; i < a.colors.length; i += 4) { if (a.colors[i] < 1 || a.colors[i + 1] < 1 || a.colors[i + 2] < 1) tinted = true; if (a.colors[i + 3] < 1) alpha = true; }
    if (tinted || alpha) { const lin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); vd.colors = a.colors.map((c, i) => i % 4 === 3 ? c : lin(c)); }
    return { vd, alpha };
  }
  attachEditMesh(inst, e, em) {
    let users = this.meshUsers.get(em); if (!users) this.meshUsers.set(em, users = new Set()); users.add(inst);
    const { vd, alpha } = this.editMeshData(em), r = new Mesh(inst.Name + '/editablemesh', this.scene);
    vd.applyToMesh(r, true); r.hasVertexAlpha = alpha;
    const mp = e.meshPart, ms = inst.props.MeshSize || new V3(1, 1, 1);
    mp.editable = true; mp.faceIds = null; mp.centre = [0, 0, 0]; mp.colored = !!vd.colors; mp.editMesh = em;
    mp.fit = new TransformNode(inst.Name + '/fit', this.scene);
    mp.fit.parent = e.mesh;
    mp.fit.scaling.set(1 / Math.max(1e-3, ms.x), 1 / Math.max(1e-3, ms.y), 1 / Math.max(1e-3, ms.z));
    r.parent = mp.fit;
    mp.inst = { dispose: () => r.dispose() };
    mp.render = [r];
    r.receiveShadows = true; if (inst.props.CastShadow !== false) this.shadows.addShadowCaster(r); r.metadata = { instance: inst };
    if (vd.positions.length) this.colliderGeometry(e);
    this.updateMaterial(inst, e);
    this.visibility(inst, e);
    this.body(inst, e);
  }
  // EditableMeshes changed since last frame: the parts showing them draw the new triangles.
  refreshMeshes() {
    for (const em of this.meshesDirty) {
      for (const part of [...(this.meshUsers.get(em) || [])]) {
        const e = this.parts.get(part), mp = e && e.meshPart;
        if (!mp || part.destroyed || mp.editMesh !== em || !em.editMesh) { this.meshUsers.get(em).delete(part); continue; }
        const { vd, alpha } = this.editMeshData(em), r = mp.render[0];
        if (!vd.colors && r.isVerticesDataPresent('color')) r.removeVerticesData('color'); // (all white again)
        vd.applyToMesh(r, true); r.hasVertexAlpha = alpha;
        if (!!vd.colors !== mp.colored) { mp.colored = !!vd.colors; this.updateMaterial(part, e); }
      }
    }
    this.meshesDirty.clear();
  }
  attachMesh(inst, e, a) {
    const mp = e.meshPart, s = a.size, c = a.center;
    // Materials are cloned per part (DoubleSided and TextureID are per part); textures stay shared.
    mp.inst = a.container.instantiateModelsToScene(n => inst.Name + '/' + n, true);
    mp.inst.animationGroups.forEach(g => g.stop());
    mp.fit = new TransformNode(inst.Name + '/fit', this.scene);
    mp.fit.parent = e.mesh;
    mp.fit.scaling.set(1 / s[0], 1 / s[1], 1 / s[2]);
    mp.fit.position.set(-c[0] / s[0], -c[1] / s[1], -c[2] / s[2]);
    for (const r of mp.inst.rootNodes) r.parent = mp.fit;
    mp.render = [];
    for (const r of mp.inst.rootNodes) for (const m of [r, ...r.getChildMeshes(false)]) if (m.getTotalVertices && m.getTotalVertices() > 0) mp.render.push(m);
    for (const m of mp.render) { m.receiveShadows = true; if (inst.props.CastShadow !== false) this.shadows.addShadowCaster(m); m.metadata = { instance: inst }; }
    this.colliderGeometry(e);
    const size = new V3(s[0] / STUD, s[1] / STUD, s[2] / STUD), prev = inst.props.MeshSize;
    // A MeshPart takes its mesh's size the first time it gets one (MeshSize still
    // zero), unless a script sized it. CreateMeshPartAsync's parts and clones
    // already carry a MeshSize, so they keep their Size.
    const first = !prev || (prev.x === 0 && prev.y === 0 && prev.z === 0);
    inst.props.MeshSize = size; this.dm.fire(inst, 'Changed', ['MeshSize']);
    this.meshLook(inst, e);
    this.visibility(inst, e);
    if (first && !inst.userSized) this.dm.set(inst, 'Size', size);
    else this.body(inst, e);
    this.skinBones(inst, e); // (at the part's Size: the Bones are placed in studs)
  }
  // A skinned mesh (a glTF skin): a Bone for each joint (classes/Bone.yaml: "Bones are part of a Model or MeshPart
  // object's skeletal rig"), made as the import would (under the MeshPart, each under its parent joint's Bone, CFrame its
  // rest frame relative to its parent's) unless the part already holds one of that name; updateSkins draws the joints
  // where the Bones' Transforms put them. (OURS: made when the mesh loads; a Bone whose CFrame a script changes doesn't
  // move the mesh, only its Transform does.)
  skinBones(inst, e) {
    const mp = e.meshPart, sk = mp.inst && (mp.inst.skeletons || [])[0];
    mp.joints = null;
    if (!sk || !sk.bones.length) return;
    const holderInv = e.mesh.computeWorldMatrix(true).clone().invert(), pre = inst.Name + '/';
    const depth = b => { let d = 0; for (let p = b.getParent(); p; p = p.getParent()) d++; return d; };
    const had = new Map(), walk = i => i.children.forEach(c => { if (c.ClassName === 'Bone' && !had.has(c.props.Name)) had.set(c.props.Name, c); walk(c); });
    walk(inst);
    const joints = [], byBone = new Map();
    for (const b of sk.bones.slice().sort((x, y) => depth(x) - depth(y))) {
      const node = b.getTransformNode(); if (!node) continue;
      const W = node.computeWorldMatrix(true), sc = new Vector3(), q = new Quaternion(), t = new Vector3();
      W.decompose(sc, q, t);
      const worldCF = CF.fromQuat(t.x, t.y, t.z, q.x, q.y, q.z, q.w), name = String(node.name || b.name).startsWith(pre) ? String(node.name || b.name).slice(pre.length) : String(node.name || b.name);
      const up = b.getParent() && byBone.get(b.getParent());
      let bone = had.get(name);
      if (!bone) {
        bone = new Instance(this.dm, 'Bone'); bone.props.Name = name;
        bone.props.CFrame = (up ? up.worldCF : inst.props.CFrame).inverse().mul(worldCF);
        this.dm.setParent(bone, up ? up.bone : inst);
      }
      const j = { node, bone, worldCF, restRel: W.multiply(holderInv), rest: [node.position.clone(), (node.rotationQuaternion || Quaternion.FromEulerVector(node.rotation)).clone(), node.scaling.clone()], posed: false };
      joints.push(j); byBone.set(b, j);
    }
    mp.joints = joints;
  }
  // Each frame: every joint whose Bone is moved by its Transform (TransformedWorldCFrame away from WorldCFrame, its parent
  // bones' Transforms included) is drawn moved by that much in the world, from where it rests on the part now.
  updateSkins() {
    for (const [inst, e] of this.parts) {
      const J = e.meshPart && e.meshPart.joints;
      if (!J) continue;
      const holderW = e.mesh.computeWorldMatrix(true);
      for (const j of J) {
        const B = j.bone, live = B && !B.destroyed && this.dm.inGame(B);
        const D = live ? this.dm.boneWorld(B).mul(this.dm.attachmentWorld(B).WorldCFrame.inverse()) : null;
        const moved = D && (Math.abs(D.x) + Math.abs(D.y) + Math.abs(D.z) > 1e-6 || [3, 7, 11].some(k => Math.abs(D.m[k] - 1) > 1e-6));
        const n = j.node;
        if (!moved) {
          if (j.posed) { n.position.copyFrom(j.rest[0]); n.rotationQuaternion = j.rest[1].clone(); n.scaling.copyFrom(j.rest[2]); n.computeWorldMatrix(true); j.posed = false; }
          continue;
        }
        const desired = j.restRel.multiply(holderW).multiply(Matrix.Compose(Vector3.One(), new Quaternion(...D.toQuat()), new Vector3(D.x, D.y, D.z)));
        const pw = n.parent ? n.parent.computeWorldMatrix(true) : Matrix.Identity();
        desired.multiply(pw.clone().invert()).decompose(n.scaling, n.rotationQuaternion || (n.rotationQuaternion = new Quaternion()), n.position);
        n.computeWorldMatrix(true); j.posed = true;
      }
    }
  }
  // The file's triangles in the holder's unit space become the collider's
  // geometry; their enclosed volume (divergence theorem) gives the mass.
  colliderGeometry(e) {
    const holderInv = e.mesh.computeWorldMatrix(true).clone().invert();
    const pos = [], idx = [], v = Vector3.Zero();
    let vol = 0; const cen = [0, 0, 0]; // (the centroid: each tetrahedron's to the origin, by its signed volume)
    for (const m of e.meshPart.render) {
      const rel = m.computeWorldMatrix(true).multiply(holderInv), P = m.getVerticesData('position'), I = m.getIndices(), base = pos.length / 3;
      if (!P) continue;
      for (let i = 0; i < P.length; i += 3) { Vector3.TransformCoordinatesFromFloatsToRef(P[i], P[i + 1], P[i + 2], rel, v); pos.push(v.x, v.y, v.z); }
      const tri = I || [...Array(P.length / 3).keys()];
      for (let i = 0; i < tri.length; i += 3) {
        const [a, b, c] = [tri[i], tri[i + 1], tri[i + 2]].map(k => (base + k) * 3);
        idx.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
        const tv = (pos[a] * (pos[b + 1] * pos[c + 2] - pos[b + 2] * pos[c + 1]) - pos[a + 1] * (pos[b] * pos[c + 2] - pos[b + 2] * pos[c]) + pos[a + 2] * (pos[b] * pos[c + 1] - pos[b + 1] * pos[c])) / 6;
        vol += tv; for (let k = 0; k < 3; k++) cen[k] += tv * (pos[a + k] + pos[b + k] + pos[c + k]) / 4;
      }
    }
    if (!idx.length) return;
    const vd = new VertexData(); vd.positions = pos; vd.indices = idx; vd.applyToMesh(e.mesh, true);
    // An open mesh (no inside) has no meaningful volume: weigh it as its box.
    e.meshPart.volume = Math.abs(vol) > 0.02 ? Math.min(Math.abs(vol), 1) : 1;
    // Raycasts' triangles (the hook in the constructor): each wound to face out (the signed volume says which way the
    // file's winding runs), in the holder's space (the part's divided by its Size).
    const tris = new Float32Array(idx.length * 3), flip = vol < 0;
    for (let i = 0; i < idx.length; i += 3) for (let k = 0; k < 3; k++) { const j = idx[i + (flip && k ? 3 - k : k)] * 3; tris.set([pos[j], pos[j + 1], pos[j + 2]], (i + k) * 3); }
    e.meshPart.tris = tris; e.meshPart.closed = Math.abs(vol) > 0.02;
    e.meshPart.col = { pos: new Float32Array(pos), idx, flip }; // (the collider's own triangles: body() skins them when anchored)
    e.meshPart.centroid = e.meshPart.closed ? cen.map(x => x / vol) : null; // (BasePart.CenterOfMass: dm.hooks.meshMass)
  }
  // DoubleSided and TextureID, on this part's own copies of the file's materials.
  meshLook(inst, e) {
    const mp = e.meshPart, P = inst.props;
    if (!mp || !mp.render.length) return;
    const mats = new Set(mp.render.map(m => m.material).filter(Boolean).flatMap(m => m.subMaterials || [m]));
    const tu = this.meshTextureUrl(inst);
    if (tu && mp.textureFor !== tu) { if (mp.textures) mp.textures.forEach(t => t.dispose()); mp.textures = [new Texture(tu, this.scene, false, false)]; mp.textureFor = tu; }
    const sa = inst.children.find(c => c.ClassName === 'SurfaceAppearance'), st = sa ? this.surfaceTextures(sa) : null;
    for (const m of mats) {
      m.backFaceCulling = !P.DoubleSided;
      if (m.albedoTexture !== undefined) {
        if (!('origAlbedo' in m)) m.origAlbedo = m.albedoTexture;
        m.albedoTexture = tu ? mp.textures[0] : m.origAlbedo;
      }
      this.surfaceLook(m, sa, st);
    }
  }
  // A MeshPart's texture: an EditableImage in TextureContent (its pixels' URL), else TextureID's URL, else none.
  meshTextureUrl(inst) {
    const ed = objectImage(inst, 'TextureContent');
    if (ed) { this.useImage(ed, inst, 'mesh'); return objectImageUrl(inst, 'TextureContent'); }
    return inst.props.TextureID ? this.resolveUrl(inst.props.TextureID) : '';
  }
  useImage(img, part, kind) { let m = this.imageUsers.get(img); if (!m) this.imageUsers.set(img, m = new Map()); m.set(part, kind); }
  // EditableImages drawn on since last frame: the parts showing them take their new pictures (one image is made again a
  // frame, runtime/editableimages.js: the rest wait their turn).
  refreshImages() {
    for (const img of [...this.imagesDirty]) {
      if (img.destroyed) { this.imagesDirty.delete(img); this.imageUsers.delete(img); continue; }
      for (const [part, kind] of this.imageUsers.get(img) || []) {
        const e = this.parts.get(part);
        if (!e || part.destroyed) { this.imageUsers.get(img).delete(part); continue; }
        if (kind === 'decal') this.decals(part, e); else if (e.meshPart && e.meshPart.editable) this.updateMaterial(part, e); else this.meshLook(part, e);
      }
      if (imageCurrent(img)) this.imagesDirty.delete(img);
    }
  }
  // A SurfaceAppearance's maps (web/datamodel.js SurfaceAppearance), loaded once per URL (as a MaterialVariant's).
  surfaceTextures(sa) {
    const t = this.variantTextures(sa);
    if (t && t.albedo) t.albedo.updateSamplingMode(enumName(sa.props.ResampleMode) === 'Pixelated' ? Texture.NEAREST_SAMPLINGMODE : Texture.TRILINEAR_SAMPLINGMODE);
    return t;
  }
  // A mesh material with a SurfaceAppearance's look, or (sa null) back to the file's own.
  surfaceLook(m, sa, st) {
    const keep = ['albedoTexture', 'bumpTexture', 'metallicTexture', 'albedoColor', 'emissiveColor', 'roughness', 'metallic', 'useRoughnessFromMetallicTextureGreen', 'useMetallnessFromMetallicTextureBlue', 'useAmbientOcclusionFromMetallicTextureRed', 'useAlphaFromAlbedoTexture', 'transparencyMode'];
    if (!sa) { if (m.saOrig) { for (const k of keep) m[k] = m.saOrig[k]; m.saOrig = null; } return; }
    if (!m.saOrig) { m.saOrig = {}; for (const k of keep) m.saOrig[k] = m[k] && m[k].clone && !(m[k] instanceof Texture) ? m[k].clone() : m[k]; }
    const P = sa.props, c = P.Color, et = P.EmissiveTint, k = Math.max(0, +P.EmissiveStrength || 0);
    if (st && st.albedo) m.albedoTexture = st.albedo;
    if (st && st.normal) m.bumpTexture = st.normal;
    if (st && st.rm) { m.metallicTexture = st.rm; m.useAmbientOcclusionFromMetallicTextureRed = false; m.useRoughnessFromMetallicTextureGreen = st.rough; m.useMetallnessFromMetallicTextureBlue = st.metal; m.roughness = st.rough ? 1 : m.saOrig.roughness; m.metallic = st.metal ? 1 : m.saOrig.metallic; }
    if (m.albedoColor !== undefined) m.albedoColor = new Color3(c.r, c.g, c.b).toLinearSpace();
    if (m.emissiveColor !== undefined) m.emissiveColor = P.EmissiveMaskContent && P.EmissiveMaskContent.kind !== 'None' ? new Color3(et.r, et.g, et.b).toLinearSpace().scale(k * 0.25) : m.saOrig.emissiveColor;
    const transparent = enumName(P.AlphaMode) === 'Transparency';
    m.useAlphaFromAlbedoTexture = transparent;
    m.transparencyMode = transparent ? PBRMaterial.MATERIAL_ALPHATESTANDBLEND : m.saOrig.transparencyMode;
  }

  // A unit wedge (Roblox's): bottom, back (+Z) and the two side triangles are
  // flat; the slope runs from the bottom-front edge up to the top-back edge,
  // facing front (-Z) and up. Flat-shaded: each face has its own vertices.
  // A TrussPart's lattice (OURS: drawn to read as Roblox's, not copied from it): four corner posts along its long
  // axis, a square ring of bars every 2 studs, and per Style diagonal supports in each 2-stud bay: alternating
  // directions face to face and bay to bay (AlternatingSupports), crossed on two opposite faces (BridgeStyleSupports),
  // or none. In the unit box (Size scales it, as every part's mesh), its normals divided by Size so the shader's
  // scaling turns them back (the bars run diagonally: a scaled normal would lean).
  trussMesh(inst) {
    const S = inst.props.Size, s = [S.x, S.y, S.z], L = s.indexOf(Math.max(...s)), n = s[L], [a, b] = [0, 1, 2].filter(i => i !== L);
    const P = (u, v, w) => { const p = [0, 0, 0]; p[a] = u; p[L] = v; p[b] = w; return p; };
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, cross = (x, y) => [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    const pos = [], nrm = [], idx = [];
    // A box: centre, three unit axes, half extents (studs).
    const box = (c, U, V, W, h) => {
      for (const [ax, k] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) {
        const A = [U, V, W], N = A[ax].map(x => x * k), o = [0, 1, 2].filter(i => i !== ax), e1 = A[o[0]], e2 = A[o[1]], h1 = h[o[0]], h2 = h[o[1]];
        const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [0, 1, 2].map(d => c[d] + N[d] * h[ax] + e1[d] * h1 * i + e2[d] * h2 * j));
        const base = pos.length / 3, nu = norm([N[0] / s[0], N[1] / s[1], N[2] / s[2]]);
        for (const p of pts) { pos.push(p[0] / s[0], p[1] / s[1], p[2] / s[2]); nrm.push(...nu); }
        // Wound as the other parts' meshes are: (b-a)x(c-a) into the solid.
        const t = cross([0, 1, 2].map(d => pts[1][d] - pts[0][d]), [0, 1, 2].map(d => pts[2][d] - pts[0][d]));
        if (t[0] * N[0] + t[1] * N[1] + t[2] * N[2] > 0) idx.push(base, base + 2, base + 1, base, base + 3, base + 2);
        else idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    const post = 0.14, bar = 0.08, brace = 0.07, c = 1 - post, corners = [[-c, -c], [c, -c], [c, c], [-c, c]];
    const along = P(0, 1, 0), across = [P(1, 0, 0), P(0, 0, 1)];
    for (const [u, w] of corners) box(P(u, 0, w), across[0], along, across[1], [post, n / 2, post]);
    for (let k = 0; k <= n / 2; k++) {
      const y = Math.min(n / 2 - bar, Math.max(-n / 2 + bar, -n / 2 + 2 * k));
      for (let f = 0; f < 4; f++) {
        const [u0, w0] = corners[f], [u1, w1] = corners[(f + 1) % 4], d = norm(P(u1 - u0, 0, w1 - w0)), out = norm(P((u0 + u1) / 2, 0, (w0 + w1) / 2));
        box(P((u0 + u1) / 2, y, (w0 + w1) / 2), d, out, cross(d, out), [c, bar, bar]);
      }
    }
    const style = inst.props.Style && inst.props.Style.name || inst.props.Style;
    if (style !== 'NoSupports') for (let k = 0; k < n / 2; k++) {
      const y0 = -n / 2 + 2 * k, y1 = y0 + 2;
      for (let f = 0; f < 4; f++) {
        const [u0, w0] = corners[f], [u1, w1] = corners[(f + 1) % 4], out = norm(P((u0 + u1) / 2, 0, (w0 + w1) / 2));
        const brace2 = (p, q) => { const d = [0, 1, 2].map(i => q[i] - p[i]), l = Math.hypot(...d), u = d.map(x => x / l); box([0, 1, 2].map(i => (p[i] + q[i]) / 2), u, out, cross(u, out), [l / 2 - post, brace, brace]); };
        if (style === 'BridgeStyleSupports') { if (f % 2 === 0) { brace2(P(u0, y0, w0), P(u1, y1, w1)); brace2(P(u1, y0, w1), P(u0, y1, w0)); } }
        else if ((k + f) % 2 === 0) brace2(P(u0, y0, w0), P(u1, y1, w1)); else brace2(P(u1, y0, w1), P(u0, y1, w0));
      }
    }
    const mesh = new Mesh(inst.Name, this.scene), vd = new VertexData();
    vd.positions = pos; vd.normals = nrm; vd.indices = idx;
    vd.applyToMesh(mesh);
    return mesh;
  }

  wedgeMesh(name, corner = false) {
    const h = 0.5;
    const A = [-h, -h, -h], B = [h, -h, -h], C = [h, -h, h], D = [-h, -h, h]; // bottom: front-left, front-right, back-right, back-left
    const E = [h, h, h], F = [-h, h, h];                                          // top back edge: right, left
    // A corner wedge (CornerWedgePart, Shape CornerWedge): a pyramid on the bottom, its apex G over the front-right
    // corner (devforum's corner markers, github.com/FrostDracony/Roblox Tutorials/GetCornersOfAllBaseParts: the apex at
    // CFrame * (X/2, Y/2, -Z/2)); upright right and front faces, two slopes.
    const G = [h, h, -h];
    const quads = corner ? [[D, C, B, A]] : [[D, C, B, A], [D, F, E, C], [A, B, E, F]]; // bottom; a wedge's back and slope
    const tris = corner ? [[B, C, G], [A, B, G], [G, A, D], [G, D, C]] : [[B, C, E], [A, F, D]]; // right, front, slopes; a wedge's sides
    const centroid = corner ? [1 / 8, -1 / 4, -1 / 8] : [0, -1 / 6, 1 / 6];
    const pos = [], idx = [], uv = [];
    const add = (pts, uvs) => { const b = pos.length / 3; pts.forEach(p => pos.push(...p)); uv.push(...uvs.flat()); return b; };
    for (const q of quads) { const b = add(q, [[0, 0], [1, 0], [1, 1], [0, 1]]); idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
    for (const t of tris) { const b = add(t, [[0, 0], [1, 0], [1, 1]]); idx.push(b, b + 1, b + 2); }
    const nrm = [];
    VertexData.ComputeNormals(pos, idx, nrm);
    // Wind every face like Babylon's own CreateBox: (b-a)x(c-a) points INTO
    // the solid (Babylon's front faces, and ComputeNormals' outward normals,
    // follow that convention). Wound the other way, the wedge rendered
    // inside-out and passed my eye in small shots (RESEARCH.md §4e).
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map(k => pos.slice(k * 3, k * 3 + 3));
      const n = [(b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])];
      const m = [0, 1, 2].map(k => (a[k] + b[k] + c[k]) / 3 - centroid[k]); // from the solid's centroid
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    }
    nrm.length = 0;
    VertexData.ComputeNormals(pos, idx, nrm);
    const mesh = new Mesh(name, this.scene);
    const vd = new VertexData();
    vd.positions = pos; vd.indices = idx; vd.normals = nrm; vd.uvs = uv;
    vd.applyToMesh(mesh);
    return mesh;
  }

  // Everything, for a new part. Later changes do only what they need (changed()).
  apply(inst, e) {
    this.transform(inst, e);
    this.updateMaterial(inst, e);
    this.special(inst, e);
    this.decals(inst, e);
    this.visibility(inst, e);
    this.body(inst, e);
  }
  transform(inst, e) {
    const P = inst.props, s = P.Size, cf = P.CFrame;
    e.mesh.scaling.set(s.x, s.y, s.z);
    e.mesh.position.set(cf.x, cf.y, cf.z);
    e.mesh.rotationQuaternion = new Quaternion(...cf.toQuat());
    partShape(inst, e.mesh.rotationQuaternion, e.shape);
  }
  visibility(inst, e) {
    const P = inst.props;
    if (e.meshPart) {
      e.mesh.isVisible = false;
      for (const m of e.meshPart.render) { m.visibility = 1 - P.Transparency; m.isVisible = P.Transparency < 1 && this.inWorkspace(inst); }
      return;
    }
    if (e.special) {
      e.mesh.isVisible = false; // the collider's source only; the look is drawn
      const on = P.Transparency < 1 && this.inWorkspace(inst);
      for (const m of e.special.render) { m.visibility = 1 - P.Transparency; m.isVisible = on; }
      return;
    }
    this.glassLook(inst, e);
    e.mesh.visibility = e.mat && e.mat.glass ? 1 : 1 - P.Transparency; // (refracting Glass shows through by its refraction)
    e.mesh.isVisible = P.Transparency < 1 && this.inWorkspace(inst);
  }

  // CastShadow (BasePart): false takes the part's meshes (its own, a MeshPart's, a SpecialMesh's look) out of the sun's
  // shadow casters; they still receive shadows.
  castShadow(inst, e) {
    const sg = this.shadows;
    if (!sg || !sg.removeShadowCaster) return;
    const on = inst.props.CastShadow !== false, ms = new Set([e.mesh, ...e.mesh.getChildMeshes(false)]);
    if (e.meshPart && e.meshPart.render) for (const m of e.meshPart.render) ms.add(m);
    const sp = e.special; if (sp && sp.render) for (const m of sp.render) ms.add(m);
    for (const m of ms) if (m && !m.isDisposed()) { if (on) sg.addShadowCaster(m); else sg.removeShadowCaster(m); }
  }
  body(inst, e) {
    if (e.agg) { e.agg.dispose(); e.agg = null; }
    const P = inst.props;
    if (!this.inWorkspace(inst) || !this.scene.getPhysicsEngine()) return;
    if (inst.held) return; // a held tool's part (runtime/tools.js): drawn, placed from the hand, no body
    // Joined to other parts: an assembly with an anchored part doesn't move (all its parts are fixed);
    // an unanchored one is one body, built on its root (compound()).
    // (Read without flushing: a flush rebuilds bodies, this one included. A stale graph is put right
    // by the next flush, which rebuilds the parts whose assembly changed.)
    const A = this.dm.assemblies, a = A.stale ? null : A.of.get(inst), joined = !!a && a.parts.length > 1;
    e.asmSig = this.asmSig(a); e.asmRoot = joined ? a.root : null; e.asm = joined ? a : null;
    e.fixed = !!P.Anchored || (joined && a.anchored);
    if (joined && !a.anchored) { this.pendingCompounds.add(a.root); return; }
    // An anchored part that doesn't collide has nothing to simulate. An
    // unanchored one still falls (Roblox), it just collides with nothing:
    // a body with empty collision masks, which rays skip too.
    if (!P.CanCollide && e.fixed) return;
    const sh = shapeName(inst), wedge = sh === 'Wedge' || sh === 'CornerWedge';
    // Wedges, corner wedges and cylinders collide as their own convex hulls (a cylinder as a box let players stand on its corners).
    let type = P.Shape === 'Ball' ? PhysicsShapeType.SPHERE : wedge || P.Shape === 'Cylinder' ? PhysicsShapeType.CONVEX_HULL : PhysicsShapeType.BOX;
    // MeshParts (CollisionFidelity): Box, Hull, or for Default and
    // PreciseConvexDecomposition the exact triangles when anchored (better than
    // Roblox's decomposition) and the hull when loose (Havok can't move a mesh shape).
    if (e.meshPart) type = !e.meshPart.render.length || P.CollisionFidelity === 'Box' ? PhysicsShapeType.BOX : P.CollisionFidelity === 'Hull' || (P.CollisionFidelity === 'Tunable' && P.CollisionPrecision < 0.5) || !P.Anchored ? PhysicsShapeType.CONVEX_HULL : PhysicsShapeType.MESH; // (Tunable: TriangleMeshPart.CollisionPrecision, datamodel.js)
    // Roblox's material physics: mass = density x the shape's own volume;
    // friction and elasticity per material. Roblox combines two parts' values
    // by their weights; Havok can't weight, so this uses the plain mean, which
    // is exact when both weights are 1 (most materials) and not for Ice, Sand,
    // Rubber and a few others. CustomPhysicalProperties replace the material's.
    const [density, elasticity, , friction] = physicalOf(inst), S = P.Size;
    const volume = e.meshPart ? (P.CollisionFidelity === 'Box' ? 1 : e.meshPart.volume) * S.x * S.y * S.z : P.Shape === 'Ball' ? Math.PI / 6 * Math.min(S.x, S.y, S.z) ** 3 : P.Shape === 'Cylinder' ? Math.PI / 4 * Math.min(S.y, S.z) ** 2 * S.x : wedge ? S.x * S.y * S.z / (sh === 'CornerWedge' ? 3 : 2) : S.x * S.y * S.z;
    const mass = e.fixed ? 0 : density * volume;
    const col = e.meshPart && e.meshPart.col;
    if (col) e.mesh.updateVerticesData('position', type === PhysicsShapeType.MESH && e.meshPart.closed ? skinned(col.pos, col.idx, col.flip, S) : col.pos);
    e.agg = new PhysicsAggregate(e.mesh, type, { mass, friction, restitution: elasticity }, this.scene);
    e.agg.shape.material = { friction, restitution: elasticity, frictionCombine: PhysicsMaterialCombineMode.ARITHMETIC_MEAN, restitutionCombine: PhysicsMaterialCombineMode.ARITHMETIC_MEAN };
    undamped(e.agg.body);
    this.groupMasks(inst, e.agg.shape);
  }

  /** Does the capsule from a to b, radius r, meet a part? Its shape (runtime/shapes.js); a MeshPart or union by its
   *  collision triangles (DataModel.exactSolid), after a sphere about its box. (Characters' touches, spawn room.) */
  capsuleMeets(inst, e, a, b, r) {
    if (!isA(inst.ClassName, 'TriangleMeshPart')) return capsuleHits(a[0], a[1], a[2], b[0], b[1], b[2], r, e.shape);
    const cf = boxCFrame(inst), S = inst.props.Size, R = Math.hypot(S.x, S.y, S.z) / 2 + r, c = [cf.x, cf.y, cf.z];
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2];
    const t = L > 0 ? Math.max(0, Math.min(1, ((c[0] - a[0]) * ab[0] + (c[1] - a[1]) * ab[1] + (c[2] - a[2]) * ab[2]) / L)) : 0;
    if (Math.hypot(a[0] + ab[0] * t - c[0], a[1] + ab[1] * t - c[1], a[2] + ab[2] * t - c[2]) > R) return false;
    return overlapAny(capsuleSolid(a, b, r), this.dm.exactSolid(inst), 0);
  }

  changed(inst, key) {
    if (this.disposed) return;
    if (inst.ClassName === 'Terrain') return; // runtime/terrain.js draws it
    if (inst.ClassName === 'PhysicsService' && key === 'CollisionGroups') return this.regroup(); // (the groups changed)
    if (inst.ClassName === 'MaterialVariant' || inst.ClassName === 'MaterialService') return this.revariant(); // (which parts draw a variant, or how)
    // A decal's UV transform changed: its texture follows at once (a spritesheet animates without rebuilding). Anything
    // else about a decal (or its move): redo its part's decals.
    if (inst.ClassName === 'Decal' && (key === 'UVOffset' || key === 'UVScale' || key === 'Rotation')) {
      const e = inst.parent && this.parts.get(inst.parent), plane = e && (e.decals || []).find(d => d.metadata && d.metadata.decal === inst);
      if (plane && plane.material && plane.material.albedoTexture) return uvTransform(plane.material.albedoTexture, inst.props);
    }
    if (inst.ClassName === 'SurfaceAppearance') { // the look of the MeshPart it was (or now is) under
      for (const p of new Set([inst.parent, inst.lastParent])) { const e = p && this.parts.get(p); if (e && e.meshPart) this.meshLook(p, e); }
      inst.lastParent = inst.parent;
      return;
    }
    if (inst.ClassName === 'Decal' || inst.ClassName === 'Texture') {
      for (const p of [inst.parent, inst.lastParent]) { const e = p && this.parts.get(p); if (e) this.decals(p, e); }
      inst.lastParent = inst.parent;
      return;
    }
    if (isA(inst.ClassName, 'DataModelMesh')) { // the look of the part it was (or now is) under
      for (const part of new Set([this.specialOf.get(inst), inst.parent])) { const e = part && this.parts.get(part); if (e) { this.special(part, e); this.visibility(part, e); } }
      return;
    }
    if (key === 'Parent') {
      if (this.inWorkspace(inst)) this.added(inst); else this.removed(inst);
      return;
    }
    const e = this.parts.get(inst);
    if (!e) return;
    // Only what the property affects: a colour change must not rebuild the
    // physics body (or stop an unanchored part dead), nor reload decals.
    switch (key) {
      case 'CastShadow': return this.castShadow(inst, e);
      case 'CollisionGroup': return this.regroup(inst);
      case 'Color': this.updateMaterial(inst, e); return e.special && this.specialLook(inst, e);
      case 'Material': this.updateMaterial(inst, e); if (e.special) this.specialLook(inst, e); return this.body(inst, e); // looks and physics both change
      case 'MaterialVariant': return this.updateMaterial(inst, e);
      case 'CustomPhysicalProperties': return this.body(inst, e);
      case 'Transparency': return this.visibility(inst, e);
      case 'CFrame':
        this.transform(inst, e);
        if (this.syncing || inst.held) return; // physics (or an assembly following it), or the hand holding it, moved it: the mesh only
        if (e.asm && !e.fixed) { this.pendingCompounds.add(e.asm.root); return; } // a script moved a loose assembly: rebuilt where it is now (keeping its velocity)
        if (e.agg && e.fixed) {
          // A script moving an anchored part: its body follows the mesh (kinematic), no rebuild.
          if (!e.moving) { e.agg.body.setMotionType(PhysicsMotionType.ANIMATED); e.agg.body.disablePreStep = false; e.moving = true; }
          return;
        }
        return this.body(inst, e); // teleporting an unanchored part
      case 'MeshId': case 'MeshData': case 'UsePartColor': case 'PartColors': case 'SmoothingAngle': case 'MeshOffset': return this.build(inst);
      case 'DoubleSided': case 'TextureID': return e.meshPart && e.meshPart.editable ? this.updateMaterial(inst, e) : this.meshLook(inst, e);
      case 'CollisionFidelity': case 'CollisionPrecision': return this.body(inst, e);
      case 'Size':
        if (e.meshPart) { this.transform(inst, e); return this.body(inst, e); }
        if (['Wedge', 'CornerWedge', 'Cylinder'].includes(shapeName(inst)) || inst.ClassName === 'TrussPart') return this.build(inst); // hull from the mesh (a truss: its bars, per 2 studs)
        this.transform(inst, e); this.decals(inst, e); if (e.variant) this.studUVs(e.mesh, inst.props.Size, Math.max(0.01, +e.variant.props.StudsPerTile || 10)); else if (TEXTURED[inst.props.Material]) this.studUVs(e.mesh, inst.props.Size, TEXTURED[inst.props.Material].tile); if (e.special) this.placeSpecial(inst, e); return this.body(inst, e);
      case 'Shape': case 'Style': return this.build(inst);
      case 'CanCollide': case 'Anchored': e.moving = false; return this.body(inst, e);
      // On an unanchored part, setting a velocity sets it for this frame and physics takes over (Roblox).
      // On an anchored part it's only read: by whatever stands on it.
      case 'AssemblyLinearVelocity': case 'AssemblyAngularVelocity': {
        if (inst.props.Anchored || !e.agg) return;
        const v = inst.props[key], b = e.agg.body;
        if (key === 'AssemblyLinearVelocity') b.setLinearVelocity(new Vector3(v.x, v.y, v.z)); else b.setAngularVelocity(new Vector3(v.x, v.y, v.z));
        return;
      }
      default: return; // Name, CanTouch, Reflectance...: nothing to redraw
    }
  }

  // Unanchored parts are moved by physics: copy their pose back into the DataModel.
  // How each anchored part moved since last frame (a tween, a script setting
  // its CFrame, a spinner), as velocities: inst.kin = { v, w } (studs/s,
  // rad/s), or null if it didn't move or jumped (a teleport). Roblox gives such
  // parts no velocity, so they don't carry what stands on them; here they do.
  trackMotion(dt) {
    for (const [inst, e] of this.parts) {
      if (!e.fixed) { inst.kin = null; e.prevCF = null; continue; }
      const cf = inst.props.CFrame, prev = e.prevCF;
      e.prevCF = cf;
      if (!prev || prev === cf || dt <= 0) { inst.kin = null; continue; }
      const v = [(cf.x - prev.x) / dt, (cf.y - prev.y) / dt, (cf.z - prev.z) / dt];
      // Rotation since last frame: q = now * conj(before), as an axis-angle rate.
      const [ax, ay, az, aw] = cf.toQuat(), [bx, by, bz, bw] = prev.toQuat();
      let qx = aw * -bx + ax * bw + ay * -bz - az * -by, qy = aw * -by - ax * -bz + ay * bw + az * -bx,
          qz = aw * -bz + ax * -by - ay * -bx + az * bw, qw = aw * bw - ax * -bx - ay * -by - az * -bz;
      if (qw < 0) { qx = -qx; qy = -qy; qz = -qz; qw = -qw; }
      const s = Math.hypot(qx, qy, qz), angle = 2 * Math.atan2(s, qw);
      const w = s > 1e-9 ? [qx / s * angle / dt, qy / s * angle / dt, qz / s * angle / dt] : [0, 0, 0];
      inst.kin = Math.hypot(...v) > 300 || angle > 1 ? null : { v, w };
    }
  }

  // The assembly graph changed: parts whose assembly changed get their bodies again; loose
  // assemblies whose root or parts changed get their compound again.
  reassemble() {
    for (const [inst, e] of this.parts) {
      const a = this.dm.assemblies.of.get(inst), joined = !!a && a.parts.length > 1;
      if (e.asmSig === this.asmSig(a) && e.asmRoot === (joined ? a.root : null)) { e.asm = joined ? a : null; continue; }
      this.body(inst, e); // records the assembly it was built for
    }
    for (const root of [...this.compounds.keys()]) { const a = this.dm.assemblies.of.get(root); if (!a || a.root !== root || a.parts.length < 2 || a.anchored) this.pendingCompounds.add(root); }
  }
  asmSig(a) { return a && a.parts.length > 1 ? `${a.anchored ? 'A' : 'D'}${a.parts.length}` : ''; }
  /** Before each physics step: the joint graph current, every pending compound built. */
  prePhysics() {
    if (this.imagesDirty.size) this.refreshImages();
    if (this.meshesDirty.size) this.refreshMeshes();
    this.dm.assemblies.flush();
    for (const root of this.pendingCompounds) this.compound(root);
    this.pendingCompounds.clear();
    // Impulses scripts gave (BasePart:ApplyImpulse and the rest): on the assembly's body, once.
    const imp = this.dm.pendingImpulses;
    if (imp.length) { for (const [part, j, at, angular] of imp.splice(0)) this.impulse(part, j, at, angular); }
  }
  // The body that moves a part (its assembly's compound, or its own), or null (anchored, held, not simulated).
  bodyOfPart(inst) {
    if (inst.destroyed) return null;
    const a = this.dm.assemblies.assemblyOf(inst);
    if (!a || a.anchored) return null;
    const c = this.compounds.get(a.root); if (c) return c.body;
    const e = this.parts.get(inst); return e && e.agg ? e.agg.body : null;
  }
  impulse(inst, j, at, angular) {
    const ch = characterOf(inst); // (a character's part, a held tool's, a worn accessory's: runtime/charforces.js)
    if (ch) { if (angular) ch.angularImpulse(j); else ch.impulse(j, at); return; }
    const b = this.bodyOfPart(inst);
    if (!b) return;
    const J = new Vector3(j.x, j.y, j.z);
    if (angular) b.applyAngularImpulse(J);
    else b.applyImpulse(J, at ? new Vector3(at.x, at.y, at.z) : b.getObjectCenterWorld());
  }
  // One part's collision shape for a compound, in its own frame, at its size: a box, a ball, or the
  // hull of its mesh (a wedge, a cylinder, a MeshPart; Havok bakes the mesh's scale in), with its
  // material's density (Havok sums them: mass = density x volume, as for a lone part), friction and
  // elasticity. A Massless part adds (almost) nothing.
  shapeOf(inst, e) {
    const P = inst.props, S = P.Size, wedge = shapeName(inst) === 'Wedge' || shapeName(inst) === 'CornerWedge';
    const [density, elasticity, , friction] = physicalOf(inst);
    let s;
    if (P.Shape === 'Ball') s = new PhysicsShapeSphere(Vector3.Zero(), Math.min(S.x, S.y, S.z) / 2, this.scene);
    else if (wedge || P.Shape === 'Cylinder' || (e.meshPart && e.meshPart.render.length && P.CollisionFidelity !== 'Box')) { e.mesh.computeWorldMatrix(true); s = new PhysicsShapeConvexHull(e.mesh, this.scene); }
    else s = new PhysicsShapeBox(Vector3.FromArray(meshOffset(inst)), Quaternion.Identity(), new Vector3(S.x, S.y, S.z), this.scene);
    s.density = P.Massless ? 1e-6 : density;
    s.material = { friction, restitution: elasticity, frictionCombine: PhysicsMaterialCombineMode.ARITHMETIC_MEAN, restitutionCombine: PhysicsMaterialCombineMode.ARITHMETIC_MEAN };
    this.groupMasks(inst, s);
    return s;
  }
  // A shape's collision masks: none when CanCollide is false (rays skip it too); else its CollisionGroup's bit, and the
  // bits of the groups that collide with it (web/datamodel.js CollisionGroups).
  groupMasks(inst, s) {
    if (!inst.props.CanCollide) { s.filterMembershipMask = 0; s.filterCollideMask = 0; return; }
    const [m, c] = this.dm.groups ? this.dm.groups.masks(inst.props.CollisionGroup) : [1, ~0];
    s.filterMembershipMask = m; s.filterCollideMask = c;
  }
  // The groups changed (PhysicsService), or a part's CollisionGroup: the masks again, on its own shape or its
  // assembly's compound child.
  regroup(only = null) {
    for (const [inst, e] of only ? [[only, this.parts.get(only)]] : this.parts) {
      if (!e) continue;
      if (e.agg) this.groupMasks(inst, e.agg.shape);
      else if (e.asm && this.compounds.has(e.asm.root)) this.pendingCompounds.add(e.asm.root);
    }
  }
  // A loose assembly's body: an unscaled node at the root's CFrame, a container of every part's shape
  // at its offset from the root. A rebuilt one keeps the old one's velocity.
  compound(root) {
    const old = this.compounds.get(root);
    let lv = null, av = null;
    if (old) { lv = old.body.getLinearVelocity(); av = old.body.getAngularVelocity(); old.body.dispose(); for (const c of old.children) c.dispose(); old.shape.dispose(); old.node.dispose(); this.compounds.delete(root); }
    const a = this.dm.assemblies.assemblyOf(root);
    if (!a || a.root !== root || a.parts.length < 2 || a.anchored || root.destroyed || !this.inWorkspace(root) || !this.scene.getPhysicsEngine()) return;
    if (root.isCharacter || inCharacter(root)) return; // a character's assembly (its root part a character's, or one of a character model's own parts: a rig of its own parts, its biggest part the root): its controller moves it; parts joined to it are placed (runtime/accessories.js). (A car a character sits in isn't one.)
    const rc = root.props.CFrame, [rx, ry, rz, rw] = rc.toQuat(), inv = rc.inverse();
    const node = new TransformNode(root.Name + '/assembly', this.scene);
    node.position.set(rc.x, rc.y, rc.z); node.rotationQuaternion = new Quaternion(rx, ry, rz, rw);
    const shape = new PhysicsShapeContainer(this.scene), children = [];
    for (const p of a.parts) {
      const pe = this.parts.get(p);
      if (!pe || p.held) continue; // (a character's parts, and a tool in its hand: not simulated)
      if (pe.agg) { pe.agg.dispose(); pe.agg = null; }
      const s = this.shapeOf(p, pe), r = inv.mul(p.props.CFrame), [x, y, z, w] = r.toQuat();
      shape.addChild(s, new Vector3(r.x, r.y, r.z), new Quaternion(x, y, z, w));
      children.push(s);
    }
    if (!children.length) { shape.dispose(); node.dispose(); return; } // (nothing of it simulated)
    const body = new PhysicsBody(node, PhysicsMotionType.DYNAMIC, false, this.scene);
    body.shape = shape;
    undamped(body);
    if (lv) { body.setLinearVelocity(lv); body.setAngularVelocity(av); }
    this.compounds.set(root, { node, body, shape, children });
  }

  syncFromPhysics() {
    const floor = this.dm.workspace.props.FallHeightEnabled === false ? -Infinity : this.dm.workspace.props.FallenPartsDestroyHeight; // (FallHeightEnabled false: no kill plane)
    const fallen = [];
    // Loose assemblies: the root from its body, the rest placed from it through their joints.
    this.syncing = true;
    try {
      for (const [root, c] of this.compounds) {
        const a = this.dm.assemblies.of.get(root);
        if (!a || a.root !== root) continue;
        const n = c.node, p = n.position, q = n.rotationQuaternion;
        if (p.y < floor) { fallen.push(...a.parts); continue; }
        const cf = CF.fromQuat(p.x, p.y, p.z, q.x, q.y, q.z, q.w), [ox, oy, oz] = cf.toOrientation();
        Object.assign(root.props, { CFrame: cf, Position: new V3(cf.x, cf.y, cf.z), Orientation: new V3(ox, oy, oz) });
        this.dm.notify(root, 'CFrame');
        this.dm.assemblies.place(a);
        const lv = c.body.getLinearVelocity(), av = c.body.getAngularVelocity(), LV = new V3(lv.x, lv.y, lv.z), AV = new V3(av.x, av.y, av.z);
        for (const m of a.parts) { m.props.AssemblyLinearVelocity = LV; m.props.AssemblyAngularVelocity = AV; const me = this.parts.get(m); if (me) partShape(m, me.mesh.rotationQuaternion, me.shape); }
      }
    } finally { this.syncing = false; }
    for (const [inst, e] of this.parts) {
      if (e.fixed || !e.agg) continue;
      const m = e.mesh;
      if (m.position.y < floor) { fallen.push(inst); continue; } // Roblox destroys parts that fall this far
      // Physics-driven: written straight to the props (no Changed per frame, as in Roblox).
      const p = m.position, q = m.rotationQuaternion || Quaternion.Identity();
      const cf = CF.fromQuat(p.x, p.y, p.z, q.x, q.y, q.z, q.w), [ox, oy, oz] = cf.toOrientation();
      inst.props.CFrame = cf; inst.props.Position = new V3(cf.x, cf.y, cf.z); inst.props.Orientation = new V3(ox, oy, oz);
      const b = e.agg.body, lv = b.getLinearVelocity(), av = b.getAngularVelocity();
      inst.props.AssemblyLinearVelocity = new V3(lv.x, lv.y, lv.z); inst.props.AssemblyAngularVelocity = new V3(av.x, av.y, av.z);
      partShape(inst, m.rotationQuaternion, e.shape);
    }
    for (const inst of fallen) this.dm.destroy(inst);
  }
}

export { Vector3 };
