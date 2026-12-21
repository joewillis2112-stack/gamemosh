// Beams and Trails (web/datamodel.js; classes/Beam.yaml, Trail.yaml, the Beams and Trails guides read 2026-11-29):
// ribbons between two Attachments, one mesh each, rebuilt on the CPU every frame and drawn with the particles'
// material (runtime/particles.js effectMaterial: LightEmission from normal to additive blending, the scene's fog).
// Beam: a cubic Bézier, P0 Attachment0, P1 "CurveSize0 studs away from Attachment0, in the positive X direction of
// Attachment0", P2 "CurveSize1 studs away from Attachment1, in the negative X direction of Attachment1", P3
// Attachment1, in Segments straight pieces; the width runs from Width0 to Width1 (linearly); Color and Transparency
// along it, taken at the segments' ends ("each segment can only show a transition between two colors"); the texture
// repeats TextureLength times across it (Stretch) or every TextureLength studs (Wrap, Static), and cycles TextureSpeed
// times a second from Attachment0 toward Attachment1 (SetTextureOffset sets the cycle); ZOffset moves it toward the
// camera. FaceCamera turns the ribbon to the camera; otherwise its width runs along each attachment's Z axis, blended
// from one end to the other (UNSURE: neither the reference nor the guide says which axis).
// Trail: while Enabled it records its attachments' positions every frame; a point is laid once either has moved
// MinLength studs since the last (until then the newest end follows them); each point lives Lifetime seconds and
// takes Color, Transparency and WidthScale by its age ("over its Lifetime"), its width that share of the attachments'
// distance, centred between them; MaxLength trims the oldest beyond that length; Clear and a change of attachment
// empty it. Texture: Stretch TextureLength times across its length, Wrap every TextureLength studs from the
// attachments, Static every TextureLength studs where it was laid ("stamped"). Without FaceCamera the ribbon is the
// band the two attachments swept.
// Both: drawn while in the Workspace with two different attachments there; the Texture is a place's file or one of
// the built-in particle textures (Roblox's ids aren't fetched: a solid ribbon, as Roblox draws one whose texture hasn't
// loaded); Brightness and LightInfluence as particles (unlit by default); LocalTransparencyModifier fades it.
import { Mesh } from '@babylonjs/core/Meshes/mesh.js';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer.js';
import { Texture } from '@babylonjs/core/Materials/Textures/texture.js';
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';
import { BoundingInfo } from '@babylonjs/core/Culling/boundingInfo.js';
import { Vector3 } from '@babylonjs/core/Maths/math.js';
import { effectMaterial, effectFrame, bindEffect, seqAt, colorAt, isBuiltinTexture, builtinTexture } from './particles.js';
import { isA } from '../datamodel.js';

const en = v => (v && v.name) || v;
const lin = c => Math.pow(Math.max(0, c), 2.2);
const MAX_SEGMENTS = 1000; // OURS: a Beam's Segments is clamped here
const MAX_POINTS = 4096;   // OURS: a Trail keeps at most this many points
const kv = k => k.map(x => x[1]);

export class Ribbons {
  constructor(scene, dm, { world = null, particles = null } = {}) {
    Object.assign(this, { scene, dm, world, particles });
    this.items = new Map(); // Beam | Trail -> state
    this.textures = new Map(); // id -> Texture (wrapping)
    this.white = null;
    this.dirty = true;
    this.clock = 0;
    dm.watch((inst, key) => {
      if (!inst || key === 'Parent' || inst.ClassName === 'Beam' || inst.ClassName === 'Trail') this.dirty = true;
      if (inst && inst.ClassName === 'Trail' && (key === 'Attachment0' || key === 'Attachment1')) { const s = this.items.get(inst); if (s) s.pts.length = 0; }
    });
    dm.onEvent((inst, ev, args) => {
      const s = this.items.get(inst); if (!s) return;
      if (ev === 'OnClearRequested') s.pts.length = 0;
      else if (ev === '__TextureOffset') s.offset = args[0];
    });
  }
  collect() {
    const out = [], walk = i => { for (const c of i.children) { if (c.ClassName === 'Beam' || c.ClassName === 'Trail') out.push(c); walk(c); } };
    walk(this.dm.workspace);
    return out;
  }
  sync() {
    this.dirty = false;
    const want = new Set(this.collect());
    for (const [inst, s] of this.items) if (!want.has(inst)) { s.mesh.dispose(); s.mat.dispose(); this.items.delete(inst); }
    for (const inst of want) if (!this.items.has(inst)) {
      const mesh = new Mesh(inst.ClassName.toLowerCase() + '.' + inst.Name, this.scene);
      mesh.isPickable = false; mesh.alwaysSelectAsActiveMesh = true; mesh.metadata = { ribbon: inst };
      const mat = effectMaterial(this.scene, false);
      mesh.material = mat;
      this.items.set(inst, { inst, mesh, mat, cap: 0, pts: [], offset: 0, rolled: 0, texFor: undefined, a0: null, a1: null });
    }
  }
  inWorkspace(i) { for (let p = i; p; p = p.parent) if (p === this.dm.workspace) return true; return false; }
  // Its two attachments' world frames, or null when it can't draw.
  ends(inst) {
    const P = inst.props, a = P.Attachment0, b = P.Attachment1;
    if (!a || !b || a === b || a.destroyed || b.destroyed || !isA(a.ClassName, 'Attachment') || !isA(b.ClassName, 'Attachment') || !this.inWorkspace(a) || !this.inWorkspace(b) || !a.parent || !b.parent) return null;
    const fa = this.dm.attachmentWorld(a).WorldCFrame, fb = this.dm.attachmentWorld(b).WorldCFrame;
    const fr = cf => ({ p: [cf.x, cf.y, cf.z], x: [cf.m[3], cf.m[6], cf.m[9]], z: [cf.m[5], cf.m[8], cf.m[11]] });
    return [fr(fa), fr(fb)];
  }
  texture(id) {
    if (!id || (/^rbx/i.test(id) && !isBuiltinTexture(id))) {
      if (!this.white) { this.white = RawTexture.CreateRGBATexture(new Uint8Array([255, 255, 255, 255]), 1, 1, this.scene); }
      return this.white;
    }
    if (!this.textures.has(id)) {
      const url = isBuiltinTexture(id) ? builtinTexture(id) : (this.world ? this.world.resolveUrl(id) : id);
      const t = new Texture(url, this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      t.wrapU = Texture.WRAP_ADDRESSMODE; t.wrapV = Texture.CLAMP_ADDRESSMODE;
      this.textures.set(id, t);
    }
    return this.textures.get(id);
  }
  grow(s, points) {
    const cap = Math.max(16, 1 << Math.ceil(Math.log2(points)));
    if (cap <= s.cap) return;
    s.cap = cap;
    s.pos = new Float32Array(cap * 6); s.uv = new Float32Array(cap * 4); s.col = new Float32Array(cap * 8); s.bl = new Float32Array(cap * 4);
    const idx = new Uint32Array((cap - 1) * 6);
    for (let q = 0; q < cap - 1; q++) { const b = q * 2; idx.set([b, b + 1, b + 3, b, b + 3, b + 2], q * 6); }
    const m = s.mesh;
    m.setVerticesData(VertexBuffer.PositionKind, s.pos, true);
    m.setVerticesData(VertexBuffer.UVKind, s.uv, true);
    m.setVerticesData(VertexBuffer.UV2Kind, s.uv, true);
    m.setVerticesData(VertexBuffer.ColorKind, s.col, true, 4);
    m.setVerticesData('blend', s.bl, true, 2);
    m.setIndices(idx);
  }

  update(dt) {
    this.clock += dt;
    if (this.dirty) this.sync();
    if (!this.items.size) return;
    const cam = this.scene.activeCamera;
    if (!cam) return;
    const ctx = effectFrame(this.scene, cam), base = this.particles ? this.particles.lightLevel() : [1, 1, 1];
    for (const s of this.items.values()) {
      const inst = s.inst, P = inst.props, E = this.ends(inst);
      if (inst.ClassName === 'Trail') this.record(s, E, dt);
      const n = !E || (inst.ClassName === 'Beam' && !P.Enabled) ? 0 : inst.ClassName === 'Beam' ? this.beam(s, E, ctx, dt) : this.trail(s, E, ctx);
      s.mesh.setEnabled(n > 1);
      if (n < 2) continue;
      // Shading: unlit Brightness, or the scene's light (and local lights) by LightInfluence.
      const li = Math.min(1, Math.max(0, P.LightInfluence)), br = Math.max(0, P.Brightness);
      const light = li > 0 && this.particles ? this.particles.localLevel(base, mid(E[0].p, E[1].p)) : base;
      const lit = [0, 1, 2].map(c => br * (1 - li) + light[c] * li);
      for (let v = 0; v < n * 2; v++) { s.col[v * 4] *= lit[0]; s.col[v * 4 + 1] *= lit[1]; s.col[v * 4 + 2] *= lit[2]; }
      this.upload(s, n);
      bindEffect(s.mat, ctx, P.LightEmission);
      if (s.texFor !== P.Texture) { s.texFor = P.Texture; s.mat.setTexture('tex', this.texture(P.Texture)); }
    }
  }
  upload(s, n) {
    const m = s.mesh, up = (kind, data, per) => { const vb = m.getVertexBuffer(kind); if (vb) vb.updateDirectly(data.subarray(0, n * 2 * per), 0); };
    up(VertexBuffer.PositionKind, s.pos, 3); up(VertexBuffer.UVKind, s.uv, 2); up(VertexBuffer.UV2Kind, s.uv, 2); up(VertexBuffer.ColorKind, s.col, 4); up('blend', s.bl, 2);
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < n * 2; i++) for (let k = 0; k < 3; k++) { const v = s.pos[i * 3 + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
    const sm = m.subMeshes[0], box = new BoundingInfo(Vector3.FromArray(min), Vector3.FromArray(max));
    sm.indexCount = (n - 1) * 6; sm.verticesCount = n * 2;
    m.setBoundingInfo(box); sm.setBoundingInfo(box);
  }
  // One cross-section: the two edges at centre c, half-width vector h (as world vectors), its colour, alpha and u.
  put(s, i, c, h, rgb, alpha, u) {
    const p = s.pos, o = i * 6;
    p[o] = c[0] - h[0]; p[o + 1] = c[1] - h[1]; p[o + 2] = c[2] - h[2];
    p[o + 3] = c[0] + h[0]; p[o + 4] = c[1] + h[1]; p[o + 5] = c[2] + h[2];
    s.uv[i * 4] = u; s.uv[i * 4 + 1] = 1; s.uv[i * 4 + 2] = u; s.uv[i * 4 + 3] = 0;
    for (let k = 0; k < 2; k++) { const q = (i * 2 + k) * 4; s.col[q] = rgb[0]; s.col[q + 1] = rgb[1]; s.col[q + 2] = rgb[2]; s.col[q + 3] = alpha; }
    s.bl[i * 4] = s.bl[i * 4 + 1] = s.bl[i * 4 + 2] = s.bl[i * 4 + 3] = 0;
  }
  // The half-width direction at c along tangent t: toward the camera's side (FaceCamera), else the given axis made
  // square to the tangent.
  across(c, t, axis, eye, face) {
    let d;
    if (face) { const v = [eye.x - c[0], eye.y - c[1], eye.z - c[2]]; d = cross(t, v); }
    else { const k = dot(axis, t); d = [axis[0] - t[0] * k, axis[1] - t[1] * k, axis[2] - t[2] * k]; }
    const l = Math.hypot(d[0], d[1], d[2]);
    if (l < 1e-6) { const a = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], e = cross(t, a), m = Math.hypot(...e) || 1; return e.map(x => x / m); }
    return d.map(x => x / l);
  }

  beam(s, [A, B], ctx, dt) {
    const P = s.inst.props, N = Math.max(1, Math.min(MAX_SEGMENTS, Math.floor(P.Segments) || 1)), eye = ctx.eye;
    this.grow(s, N + 1);
    const p0 = A.p, p3 = B.p, p1 = add(p0, A.x, P.CurveSize0), p2 = add(p3, B.x, -P.CurveSize1);
    const pts = [], tan = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      pts.push([0, 1, 2].map(k => u * u * u * p0[k] + 3 * u * u * t * p1[k] + 3 * u * t * t * p2[k] + t * t * t * p3[k]));
      let d = [0, 1, 2].map(k => 3 * u * u * (p1[k] - p0[k]) + 6 * u * t * (p2[k] - p1[k]) + 3 * t * t * (p3[k] - p2[k]));
      if (Math.hypot(...d) < 1e-9) d = sub(p3, p0);
      const l = Math.hypot(...d) || 1; tan.push(d.map(x => x / l));
    }
    let len = 0; const at = [0];
    for (let i = 1; i <= N; i++) { len += Math.hypot(...sub(pts[i], pts[i - 1])); at.push(len); }
    s.offset = (s.offset + P.TextureSpeed * dt) % 1e6;
    const mode = en(P.TextureMode), TL = P.TextureLength > 0 ? P.TextureLength : 1, fade = 1 - Math.min(1, Math.max(0, P.LocalTransparencyModifier));
    const tr = kv(P.Transparency.k), rgb = [0, 0, 0];
    for (let i = 0; i <= N; i++) {
      const t = i / N, w = Math.max(0, P.Width0 + (P.Width1 - P.Width0) * t) / 2;
      const axis = [0, 1, 2].map(k => A.z[k] * (1 - t) + B.z[k] * t);
      let c = pts[i];
      if (P.ZOffset) { const v = [eye.x - c[0], eye.y - c[1], eye.z - c[2]], d = Math.hypot(...v) || 1, z = Math.min(P.ZOffset, d - 0.05); c = c.map((x, k) => x + v[k] / d * z); }
      const h = this.across(c, tan[i], axis, eye, P.FaceCamera).map(x => x * w);
      colorAt(P.Color.k, t, rgb);
      const alpha = (1 - Math.min(1, Math.max(0, seqAt(P.Transparency.k, tr, t)))) * fade;
      const u = (mode === 'Stretch' ? t * TL : at[i] / TL) - s.offset; // the cycle moves the texture toward Attachment1
      this.put(s, i, c, h, [lin(rgb[0]), lin(rgb[1]), lin(rgb[2])], alpha, u);
    }
    return N + 1;
  }

  // A Trail's points: { c0, c1 (the attachments' places), born, rolled (studs laid before it: Static) }.
  record(s, E, dt) {
    const P = s.inst.props, life = Math.min(20, Math.max(0.01, P.Lifetime)), now = this.clock, pts = s.pts;
    while (pts.length && now - pts[0].born > life) pts.shift();
    if (!E) { if (pts.length) pts.length = 0; s.a0 = s.a1 = null; return; }
    const [A, B] = E;
    if (s.a0 !== P.Attachment0 || s.a1 !== P.Attachment1) { pts.length = 0; s.a0 = P.Attachment0; s.a1 = P.Attachment1; }
    if (!P.Enabled) { s.head = false; return; }
    const head = pts.length && s.head ? pts[pts.length - 1] : null, last = s.head ? pts[pts.length - 2] : pts[pts.length - 1];
    const here = { c0: A.p.slice(), c1: B.p.slice(), born: now, rolled: s.rolled };
    if (!last) { pts.push(here); s.head = false; return; }
    const moved = Math.max(Math.hypot(...sub(A.p, last.c0)), Math.hypot(...sub(B.p, last.c1)));
    const step = Math.hypot(...sub(mid(A.p, B.p), mid(last.c0, last.c1)));
    if (head) { head.c0 = here.c0; head.c1 = here.c1; head.born = now; head.rolled = last.rolled + step; }
    else { here.rolled = last.rolled + step; pts.push(here); s.head = true; }
    if (moved >= Math.max(0, P.MinLength)) { s.head = false; s.rolled = pts[pts.length - 1].rolled; } // laid: the next frame starts a new head
    if (pts.length > MAX_POINTS) pts.splice(0, pts.length - MAX_POINTS);
    // MaxLength: the oldest beyond it go.
    if (P.MaxLength > 0) {
      let len = 0;
      for (let i = pts.length - 1; i > 0; i--) { len += Math.hypot(...sub(mid(pts[i].c0, pts[i].c1), mid(pts[i - 1].c0, pts[i - 1].c1))); if (len > P.MaxLength) { pts.splice(0, i); break; } }
    }
  }
  trail(s, E, ctx) {
    const P = s.inst.props, pts = s.pts, n = pts.length;
    if (n < 2) return 0;
    this.grow(s, n);
    const life = Math.min(20, Math.max(0.01, P.Lifetime)), now = this.clock, eye = ctx.eye;
    const mode = en(P.TextureMode), TL = P.TextureLength > 0 ? P.TextureLength : 1, fade = 1 - Math.min(1, Math.max(0, P.LocalTransparencyModifier));
    const tr = kv(P.Transparency.k), ws = kv(P.WidthScale.k), rgb = [0, 0, 0];
    // Distance of each point from the newest (the attachments), along the trail.
    const from = new Array(n).fill(0);
    for (let i = n - 2; i >= 0; i--) from[i] = from[i + 1] + Math.hypot(...sub(mid(pts[i + 1].c0, pts[i + 1].c1), mid(pts[i].c0, pts[i].c1)));
    const total = from[0] || 1;
    for (let i = 0; i < n; i++) {
      const p = pts[i], age = Math.min(1, Math.max(0, (now - p.born) / life)), c = mid(p.c0, p.c1);
      const span = sub(p.c1, p.c0), wsc = Math.max(0, seqAt(P.WidthScale.k, ws, age));
      let h;
      if (P.FaceCamera) {
        const t = sub(mid(pts[Math.min(n - 1, i + 1)].c0, pts[Math.min(n - 1, i + 1)].c1), mid(pts[Math.max(0, i - 1)].c0, pts[Math.max(0, i - 1)].c1)), tl = Math.hypot(...t) || 1;
        h = this.across(c, t.map(x => x / tl), null, eye, true).map(x => x * Math.hypot(...span) / 2 * wsc);
      } else h = span.map(x => x / 2 * wsc);
      colorAt(P.Color.k, age, rgb);
      const alpha = (1 - Math.min(1, Math.max(0, seqAt(P.Transparency.k, tr, age)))) * fade;
      const u = mode === 'Stretch' ? from[i] / total * TL : mode === 'Static' ? p.rolled / TL : from[i] / TL;
      this.put(s, i, c, h, [lin(rgb[0]), lin(rgb[1]), lin(rgb[2])], alpha, u);
    }
    return n;
  }
  dispose() {
    for (const s of this.items.values()) { s.mesh.dispose(); s.mat.dispose(); }
    this.items.clear();
    for (const t of this.textures.values()) t.dispose();
    this.textures.clear();
    if (this.white) this.white.dispose();
  }
}
const add = (p, d, k) => [p[0] + d[0] * k, p[1] + d[1] * k, p[2] + d[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
