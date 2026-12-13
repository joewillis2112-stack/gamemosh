// GeometryService (web/modeling/geometry.js; classes/GeometryService.yaml; create.roblox.com/docs/parts/solid-modeling):
// results at the main part's CFrame with their geometry off centre, SplitApart, MeshParts taking part, FragmentAsync's
// Voronoi pieces, GenerateFragmentSites (the docs' Luau, ported), SweepPartAsync's hulls, CalculateConstraintsToPreserve.
// Volumes and extents are worked by hand. Run with vitest (the kernel is TypeScript): npx vitest run test/geometry.test.mjs
import { describe, it, expect } from 'vitest';
import { DataModel, V3, C3, methodOf, LuaTable, EnumItem, boxCFrame } from '../web/datamodel.js';
import { CF } from '../web/cframe.js';
import * as geometry from '../web/modeling/geometry.js';
import { partSolid } from '../web/modeling/csg.js';
import { loadMesh, extent } from '../web/modeling/editable.js';
import { savePlace, loadPlace } from '../web/placefile.js';

function volume(mesh) {
  let t = 0;
  for (const f of mesh.faces.values()) { const p = mesh.facePoints(f); for (let i = 1; i < p.length - 1; i++) { const [a, b, c] = [p[0], p[i], p[i + 1]]; t += a.x * (b.y * c.z - c.y * b.z) - a.y * (b.x * c.z - c.x * b.z) + a.z * (b.x * c.y - c.x * b.y); } }
  return t / 6;
}
const closed = mesh => [...mesh.edges.values()].every(e => e.loops.length === 2);
function part(dm, props) {
  const p = dm.create(props.cls || 'Part');
  for (const [k, v] of Object.entries(props)) if (k !== 'cls' && k !== 'at') p.props[k] = v;
  p.props.CFrame = props.at || new CF();
  dm.setParent(p, dm.workspace);
  return p;
}
const at = (x, y, z) => new CF([x, y, z, 1, 0, 0, 0, 1, 0, 0, 0, 1]);
const turned = (x, y, z) => new CF([x, y, z, 0, 0, 1, 0, 1, 0, -1, 0, 0]); // (a quarter turn about Y)
const RED = new C3(1, 0, 0), BLUE = new C3(0, 0, 1);
const solidOf = p => partSolid(p).mesh; // (in the part's own space, where it's drawn)
const pos = cf => [cf.x, cf.y, cf.z].map(v => +v.toFixed(6));
const range = (p, k) => { const e = extent(solidOf(p)); return [+(e.centre[k] - e.size[k] / 2).toFixed(6), +(e.centre[k] + e.size[k] / 2).toFixed(6)]; };

describe('UnionAsync, SubtractAsync, IntersectAsync', () => {
  it('a bar cut through the middle: two bodies, each at the main part\'s CFrame, its mesh where it was', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(6, 2, 2), Color: RED, at: turned(10, 5, 0), Material: 'Wood', Anchored: true }), cut = part(dm, { Size: new V3(2, 4, 4), at: turned(10, 5, 0) });
    const out = geometry.operateAll(dm, 'subtract', a, [cut]);
    expect(out.length).toBe(2);
    for (const r of out) {
      expect(r.ClassName).toBe('UnionOperation'); expect(r.parent).toBe(null);
      expect(pos(r.props.CFrame)).toEqual([10, 5, 0]); expect([...r.props.CFrame.m].map(v => +v.toFixed(6))).toEqual([...a.props.CFrame.m]);
      expect(closed(solidOf(r))).toBe(true); expect(volume(solidOf(r))).toBeCloseTo(8, 6);
      expect([r.props.Size.x, r.props.Size.y, r.props.Size.z].map(v => +v.toFixed(6))).toEqual([2, 2, 2]);
      expect([r.props.Color, r.props.Material, r.props.Anchored]).toEqual([RED, 'Wood', true]);
    }
    expect(out.map(r => range(r, 0)).sort((p, q) => p[0] - q[0])).toEqual([[-3, -1], [1, 3]]); // (in the main part's own space)
    // Its box's centre: the body's, in the world (the quarter turn takes the part's +X to the world's -Z).
    expect(out.map(r => pos(boxCFrame(r))).sort((p, q) => p[2] - q[2])).toEqual([[10, 5, -2], [10, 5, 2]]);
    const one = geometry.operateAll(dm, 'subtract', a, [cut], { SplitApart: false });
    expect(one.length).toBe(1); expect(volume(solidOf(one[0]))).toBeCloseTo(16, 6); expect(pos(one[0].props.CFrame)).toEqual([10, 5, 0]);
  });
  it('a block hollowed inside: one body (its inner shell kept with it), not two', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 4, 4) }), hole = part(dm, { Size: new V3(2, 2, 2) });
    const out = geometry.operateAll(dm, 'subtract', a, [hole]);
    expect(out.length).toBe(1); expect(volume(solidOf(out[0]))).toBeCloseTo(64 - 8, 6);
  });
  it('union and intersect; a NegateOperation in a union cuts; an empty result is an error', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 4, 4), Color: RED }), b = part(dm, { Size: new V3(4, 4, 4), Color: BLUE, at: at(2, 0, 0) });
    const u = geometry.operateAll(dm, 'union', a, [b]);
    expect(u.length).toBe(1); expect(u[0].ClassName).toBe('UnionOperation'); expect(volume(solidOf(u[0]))).toBeCloseTo(96, 6);
    expect(pos(u[0].props.CFrame)).toEqual([0, 0, 0]); expect(pos(boxCFrame(u[0]))).toEqual([1, 0, 0]);
    expect(JSON.parse(u[0].props.PartColors)).toEqual([[1, 0, 0], [0, 0, 1]]);
    const i = geometry.operateAll(dm, 'intersect', a, [b]);
    expect(i[0].ClassName).toBe('IntersectOperation'); expect(volume(solidOf(i[0]))).toBeCloseTo(32, 6);
    const far = part(dm, { Size: new V3(1, 1, 1), at: at(20, 0, 0) });
    expect(() => geometry.operateAll(dm, 'intersect', a, [far])).toThrow(/empty/);
  });
  it('a MeshPart among the inputs: MeshPart results, white, their face colours its parts\' colours', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 4, 4), Color: RED }), b = part(dm, { Size: new V3(2, 2, 2), Color: BLUE, at: at(2, 0, 0) });
    const [m] = geometry.operateAll(dm, 'union', a, [b], { SplitApart: false });
    const [frag] = geometry.fragment(dm, m, [new V3(0, 0, 0)]); // (a MeshPart from GeometryService: it has geometry)
    expect(frag.Instance.ClassName).toBe('MeshPart');
    const [r] = geometry.operateAll(dm, 'subtract', frag.Instance, [part(dm, { Size: new V3(1, 1, 1), at: at(-2, 2, 2) })]);
    expect(r.ClassName).toBe('MeshPart'); expect(r.props.Color).toEqual(new C3(1, 1, 1));
    expect(JSON.parse(r.props.PartColors).map(c => c.join())).toEqual(expect.arrayContaining(['1,0,0', '0,0,1']));
    expect(volume(solidOf(r))).toBeCloseTo(64 + 4 - 1 / 8 * 1, 6); // (the corner block 1 stud each way, an eighth inside)
    expect(() => geometry.operateAll(dm, 'union', a, [part(dm, { cls: 'MeshPart', Size: new V3(1, 1, 1) })])).toThrow(/no geometry here/);
  });
});

describe('SplitApartAsync', () => {
  it('a union of two apart blocks splits into two; one of one body gives nothing', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(2, 2, 2), Color: RED }), b = part(dm, { Size: new V3(2, 2, 2), Color: BLUE, at: at(5, 0, 0) });
    const [u] = geometry.operateAll(dm, 'union', a, [b], { SplitApart: false });
    const parts = geometry.splitApart(dm, [a, u].slice(1));
    expect(parts.length).toBe(2); expect(parts.map(p => p.Index)).toEqual([1, 1]);
    expect(parts.map(p => volume(solidOf(p.Instance)))).toEqual([expect.closeTo(8, 6), expect.closeTo(8, 6)]);
    expect(geometry.splitApart(dm, [parts[0].Instance])).toEqual([]);
  });
});

describe('FragmentAsync', () => {
  it('a block and two sites: two pieces meeting halfway, each closed, Index each site\'s', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 2, 2), Color: RED, at: at(0, 10, 0) });
    const out = geometry.fragment(dm, a, [new V3(-1, 10, 0), new V3(1, 10, 0)]);
    expect(out.map(o => o.Index)).toEqual([1, 2]);
    for (const o of out) { expect(o.Instance.ClassName).toBe('MeshPart'); expect(closed(solidOf(o.Instance))).toBe(true); expect(volume(solidOf(o.Instance))).toBeCloseTo(8, 6); }
    expect(out.map(o => range(o.Instance, 0))).toEqual([[-2, 0], [0, 2]]);
    expect(out[0].Instance.props.Color).toEqual(new C3(1, 1, 1)); expect(JSON.parse(out[0].Instance.props.PartColors)).toEqual([[1, 0, 0]]);
  });
  it('random sites: the pieces fill the block exactly, every one closed', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(5, 3, 4), at: turned(1, 2, 3) });
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sites = geometry.fragmentSites(a, { SiteSpacing: 1.3 }, rnd);
    const out = geometry.fragment(dm, a, sites);
    expect(out.length).toBeGreaterThan(20);
    expect(out.every(o => closed(solidOf(o.Instance)))).toBe(true);
    expect(out.reduce((s, o) => s + volume(solidOf(o.Instance)), 0)).toBeCloseTo(60, 5);
  });
  it('a localized fragment: the first site list is one piece (the rest of the part), the others pieces of their own', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(8, 8, 1) });
    let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const sites = geometry.fragmentSites(a, { Origin: new V3(0, 0, 0), Radius: 2 }, rnd);
    expect(Array.isArray(sites[0])).toBe(true); expect(sites.slice(1).every(s => s instanceof V3 && Math.hypot(s.x, s.y, s.z) < 2)).toBe(true);
    const out = geometry.fragment(dm, a, sites);
    const rest = out.filter(o => o.Index === 1);
    expect(rest.length).toBe(1); expect(closed(solidOf(rest[0].Instance))).toBe(true);
    expect(out.reduce((s, o) => s + volume(solidOf(o.Instance)), 0)).toBeCloseTo(64, 5);
    expect(rest[0].Instance.props.CollisionFidelity).toBe('Default'); expect(out.find(o => o.Index > 1).Instance.props.CollisionFidelity).toBe('Hull'); // (one site: a hull)
  });
  it('a ball: its pieces are cut from its sphere (together, the sphere\'s volume)', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 4, 4), Shape: 'Ball' });
    const out = geometry.fragment(dm, a, [new V3(-1, 0, 0), new V3(1, 0, 0), new V3(0, 1, 0)]);
    expect(out.length).toBe(3);
    expect(out.reduce((s, o) => s + volume(solidOf(o.Instance)), 0)).toBeCloseTo(volume(solidOf(a)), 4);
    expect(out.every(o => closed(solidOf(o.Instance)))).toBe(true);
  });
});

describe('GenerateFragmentSites', () => {
  it('the docs\' grid: ceil(size / spacing) cells each way, jittered within half a spacing; (volume / 5)^(1/3) by default', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(4, 2, 2), at: at(5, 0, 0) });
    const still = geometry.fragmentSites(a, {}, () => 0.5), sp = Math.cbrt(16 / 5);
    expect(still.length).toBe(Math.ceil(4 / sp) * Math.ceil(2 / sp) * Math.ceil(2 / sp)); // 3 x 2 x 2
    expect(still[0].x).toBeCloseTo(5 - 3 * sp / 2 + sp / 2, 9); expect(still[0].y).toBeCloseTo(-sp / 2, 9);
    const warned = [];
    expect(geometry.fragmentSites(a, { Radius: 1 }, Math.random, w => warned.push(w))).toEqual([]);
    expect(warned.length).toBe(1);
  });
});

describe('SweepPartAsync', () => {
  it('a block swept along X: the hull of each step; one CFrame: the block\'s own hull', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(1, 1, 1) });
    const s = geometry.sweep(dm, a, [at(0, 0, 0), at(2, 0, 0), at(4, 0, 0)]);
    expect(s.ClassName).toBe('MeshPart'); expect(volume(solidOf(s))).toBeCloseTo(5, 6); expect(range(s, 0)).toEqual([-0.5, 4.5]);
    expect(volume(solidOf(geometry.sweep(dm, a, [at(0, 3, 0)])))).toBeCloseTo(1, 6);
    expect(range(geometry.sweep(dm, a, [at(0, 3, 0)]), 1)).toEqual([2.5, 3.5]);
  });
});

describe('CalculateConstraintsToPreserve', () => {
  it('an attachment goes to the nearest result; one left far from any surface is dropped; welds go to every result', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(6, 2, 2) }), cut = part(dm, { Size: new V3(2, 4, 4) }), wall = part(dm, { Size: new V3(1, 4, 4), at: at(3.5, 0, 0) });
    const att = dm.create('Attachment'); att.props.CFrame = at(2.9, 0, 0); dm.setParent(att, a);
    const lost = dm.create('Attachment'); lost.props.CFrame = at(0, 0.9, 0); dm.setParent(lost, a);
    const bare = dm.create('Attachment'); bare.props.CFrame = at(-2.9, 0, 0); dm.setParent(bare, a);
    const hinge = dm.create('HingeConstraint'); hinge.props.Attachment0 = att; dm.setParent(hinge, a);
    const rope = dm.create('RopeConstraint'); rope.props.Attachment0 = lost; dm.setParent(rope, dm.workspace);
    const weld = dm.create('WeldConstraint'); weld.props.Part0 = a; weld.props.Part1 = wall; dm.setParent(weld, a);
    const out = geometry.operateAll(dm, 'subtract', a, [cut]), right = out.find(r => range(r, 0)[0] === 1), left = out.find(r => r !== right);
    const recs = geometry.constraintsToPreserve(dm, a, out);
    const h = recs.find(r => r.Constraint === hinge), l = recs.find(r => r.Constraint === rope), b = recs.find(r => r.Attachment === bare);
    expect([h.AttachmentParent, h.ConstraintParent]).toEqual([right, right]);
    expect([l.AttachmentParent, l.ConstraintParent]).toEqual([null, null]);
    expect(b.AttachmentParent).toBe(null); // (no constraints: dropped, by default)
    expect(geometry.constraintsToPreserve(dm, a, out, { dropAttachmentsWithoutConstraints: false }).find(r => r.Attachment === bare).AttachmentParent).toBe(left);
    const welds = recs.filter(r => r.WeldConstraint === weld);
    expect(welds.map(w => [w.WeldConstraintParent, w.WeldConstraintPart0, w.WeldConstraintPart1])).toEqual(out.map(r => [r, r, wall]));
    const touching = geometry.constraintsToPreserve(dm, a, out, { weldConstraintPreserve: 'Touching' }).filter(r => r.WeldConstraint === weld);
    expect(touching.map(w => w.WeldConstraintParent)).toEqual(out.map(r => r === right ? right : null));
  });
});

describe('the script API and place files', () => {
  it('GeometryService:SubtractAsync yields a list; options take enum items; results save and load with their offsets', async () => {
    const dm = new DataModel(); dm.hooks.geometry = geometry;
    let got = null; dm.async = (inst, promise) => promise.then(r => { got = r; return r; });
    const a = part(dm, { Size: new V3(6, 2, 2) }), cut = part(dm, { Size: new V3(2, 4, 4) });
    const gs = dm.service('GeometryService');
    await methodOf('GeometryService', 'SubtractAsync')(gs, a, new LuaTable([[1, cut]]), new LuaTable([['CollisionFidelity', new EnumItem('CollisionFidelity', 'Box', 1)], ['SplitApart', true]]));
    const list = got[0].list();
    expect(list.length).toBe(2); expect(list.every(r => r.props.CollisionFidelity === 'Box')).toBe(true);
    for (const r of list) dm.setParent(r, dm.workspace);
    const dm2 = new DataModel(); loadPlace(dm2, savePlace(dm));
    const back = dm2.workspace.children.filter(c => c.ClassName === 'UnionOperation');
    expect(back.map(r => pos(boxCFrame(r))).sort((p, q) => p[0] - q[0])).toEqual([[-2, 0, 0], [2, 0, 0]]);
    await methodOf('GeometryService', 'FragmentAsync')(gs, a, new LuaTable([[1, new LuaTable([[1, new V3(-2, 0, 0)], [2, new V3(-1, 0, 0)]])], [2, new V3(2, 0, 0)]]));
    const frags = got[0].list().map(t => new Map(t.entries));
    expect(frags.map(f => f.get('Index'))).toEqual([1, 2]); expect(frags.every(f => f.get('Instance').ClassName === 'MeshPart')).toBe(true);
    const sites = methodOf('GeometryService', 'GenerateFragmentSites')(gs, a, new LuaTable([['Origin', new V3(0, 0, 0)], ['Radius', 1]]))[0];
    expect(sites.entries[0][1]).toBeInstanceOf(LuaTable);
  });
});

describe('PartOperation:SubstituteGeometry', () => {
  it('a union takes a result\'s geometry, keeping its own name, children and place', () => {
    const dm = new DataModel(), a = part(dm, { Size: new V3(6, 2, 2) }), cut = part(dm, { Size: new V3(2, 4, 4) });
    const [whole] = geometry.operateAll(dm, 'union', a, [part(dm, { Size: new V3(1, 1, 1), at: at(0, 1, 0) })]);
    whole.props.Name = 'Mine'; dm.setParent(whole, dm.workspace); const kid = dm.create('Attachment'); dm.setParent(kid, whole);
    const [left] = geometry.operateAll(dm, 'subtract', a, [cut]).filter(r => range(r, 0)[0] === -3);
    methodOf('UnionOperation', 'SubstituteGeometry')(whole, left);
    expect([whole.props.Name, whole.children[0], whole.parent]).toEqual(['Mine', kid, dm.workspace]);
    expect(range(whole, 0)).toEqual([-3, -1]); expect(volume(solidOf(whole))).toBeCloseTo(8, 6);
    expect(() => methodOf('UnionOperation', 'SubstituteGeometry')(whole, a)).toThrow(/PartOperation/);
  });
});
