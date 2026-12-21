// Constraints drawn when Visible (Roblox: Constraint.Visible "Toggles the constraint's visibility", Constraint.Color a
// BrickColor; RopeConstraint.Thickness and RodConstraint.Thickness "the visualized thickness"; SpringConstraint.Coils
// "the number of coils visualized" (0 to 8), Radius and Thickness its coils'):
// - a rope from attachment to attachment, straight when taut, hanging as a catenary of its Length when slack (OURS:
//   how Roblox draws the sag isn't documented; a rope of that length hangs so);
// - a rod straight; a spring a helix of Coils turns of Radius about the line between them.
// Each is a tube of Thickness (MeshBuilder.CreateTube, rebuilt in place every frame from the attachments' places).
// Other constraints aren't drawn (OURS: Roblox draws its own gizmos for them).
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';
import { Vector3, Color3 } from '@babylonjs/core/Maths/math.js';
import { isA } from '../datamodel.js';

const KINDS = new Set(['RopeConstraint', 'RodConstraint', 'SpringConstraint']);
const ROPE_POINTS = 25, COIL_POINTS = 24; // (points along a rope; per turn of a spring)

/** A rope of length L from a to b ([x, y, z]), hanging under gravity: points along it (n of them). Straight when it's
 *  taut; otherwise the catenary through both ends with that length, in the upright plane through them. */
export function ropePoints(a, b, L, n = ROPE_POINTS) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz), d = Math.hypot(h, dy);
  const lerp = t => [a[0] + dx * t, a[1] + dy * t, a[2] + dz * t];
  if (!(L > d + 1e-4)) return Array.from({ length: n }, (_, i) => lerp(i / (n - 1)));
  if (h < 1e-4) { // one end straight above the other: it hangs down from both and folds at its lowest point
    const low = Math.min(a[1], b[1]) - (L - Math.abs(dy)) / 2;
    return Array.from({ length: n }, (_, i) => { const s = (i / (n - 1)) * L, down = a[1] - low; return [a[0], s <= down ? a[1] - s : low + (s - down), a[2]]; });
  }
  // y = k cosh((x - x0) / k) + c through (0, 0) and (h, dy) with arc length L: 2k sinh(h / 2k) = sqrt(L^2 - dy^2).
  const want = Math.sqrt(L * L - dy * dy);
  let lo = 1e-6 * h, hi = 1e6 * h;
  for (let i = 0; i < 200; i++) { const k = Math.sqrt(lo * hi), got = 2 * k * Math.sinh(h / (2 * k)); if (!isFinite(got) || got > want) lo = k; else hi = k; }
  const k = Math.sqrt(lo * hi), x0 = h / 2 - k * Math.atanh(dy / L), c = -k * Math.cosh(-x0 / k), ux = dx / h, uz = dz / h;
  return Array.from({ length: n }, (_, i) => { const x = h * i / (n - 1); return [a[0] + ux * x, a[1] + k * Math.cosh((x - x0) / k) + c, a[2] + uz * x]; });
}

/** A spring's helix from a to b: `coils` turns of radius r about the line between them. */
export function coilPoints(a, b, coils, r) {
  const ax = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...ax) || 1, t = ax.map(v => v / len);
  const ref = Math.abs(t[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]], ul = Math.hypot(...u); for (let i = 0; i < 3; i++) u[i] /= ul;
  const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
  const n = Math.max(2, Math.ceil(coils * COIL_POINTS)) + 1;
  return Array.from({ length: n }, (_, i) => { const s = i / (n - 1), ang = 2 * Math.PI * coils * s, cs = Math.cos(ang) * r, sn = Math.sin(ang) * r; return [0, 1, 2].map(q => a[q] + ax[q] * s + u[q] * cs + w[q] * sn); });
}

export class ConstraintDrawing {
  constructor(scene, dm, world) { Object.assign(this, { scene, dm, world }); this.items = new Map(); }
  // The points a visible constraint is drawn through, or null (hidden, or an attachment missing).
  pathOf(c) {
    const P = c.props;
    if (!P.Visible || !KINDS.has(c.ClassName)) return null;
    const at = q => q && isA(q.ClassName, 'Attachment') && q.parent ? this.dm.attachmentWorld(q).WorldPosition : null;
    const p0 = at(P.Attachment0), p1 = at(P.Attachment1);
    if (!p0 || !p1) return null;
    const a = [p0.x, p0.y, p0.z], b = [p1.x, p1.y, p1.z];
    if (c.ClassName === 'RopeConstraint') return ropePoints(a, b, Math.max(0, P.Length));
    if (c.ClassName === 'SpringConstraint') { const coils = Math.max(0, Math.min(8, P.Coils)); return coils > 0.01 ? coilPoints(a, b, coils, Math.max(0, P.Radius)) : [a, b]; }
    return [a, b];
  }
  update() {
    const seen = new Set();
    for (const c of this.world.constraints.constraints()) {
      if (c.destroyed || !KINDS.has(c.ClassName)) continue;
      const pts = this.pathOf(c);
      let e = this.items.get(c);
      if (!pts) { if (e) e.mesh.setEnabled(false); continue; }
      seen.add(c);
      const path = pts.map(p => new Vector3(p[0], p[1], p[2])), radius = Math.max(0.005, c.props.Thickness / 2);
      if (e && (e.n !== path.length || e.radius !== radius)) { e.mesh.dispose(); e = null; } // (another shape: a new tube)
      if (!e) {
        const mesh = MeshBuilder.CreateTube(c.ClassName + '#' + c.handle, { path, radius, tessellation: 10, cap: 3, updatable: true }, this.scene);
        const mat = new PBRMaterial(mesh.name, this.scene); mat.roughness = 0.7; mat.metallic = 0;
        mesh.material = mat; mesh.isPickable = false;
        if (this.world.shadows) this.world.shadows.addShadowCaster(mesh);
        e = { mesh, mat, n: path.length, radius };
        this.items.set(c, e);
      } else MeshBuilder.CreateTube(e.mesh.name, { path, radius, instance: e.mesh });
      const col = c.props.Color && c.props.Color.color;
      if (col && e.col !== col) { e.col = col; e.mat.albedoColor = new Color3(col.r, col.g, col.b).toLinearSpace(); } // (sRGB, as parts' colours)
      e.mesh.setEnabled(true);
    }
    for (const [c, e] of this.items) if (!seen.has(c) && (c.destroyed || !c.parent || !KINDS.has(c.ClassName))) { e.mesh.dispose(); e.mat.dispose(); this.items.delete(c); }
  }
}
