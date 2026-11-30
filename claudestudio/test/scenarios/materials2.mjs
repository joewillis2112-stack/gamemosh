// The materials added on 2026-11-30 (places/materials2-lab.luau): each of the 23 draws with its own albedo, normal and
// ORM maps (assets/materials/<Material>/), tinted by the part's Color and tiled in studs as world.js lists. Goldens:
// the lab from above, a close view of a row (Pavement, Foil, LeafyGrass) and of CrackedLava, for relief and tint.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  await t.sim(10);
  const r = await t.eval(() => {
    const s = window.studio, out = {};
    for (const [inst, e] of s.world.parts) {
      if (!/Slab$/.test(inst.Name)) continue;
      const m = e.mesh.material, uv = e.mesh.getVerticesData('uv');
      let lo = Infinity, hi = -Infinity;
      for (let i = 0; i < uv.length; i += 2) { lo = Math.min(lo, uv[i]); hi = Math.max(hi, uv[i]); }
      out[inst.Name.replace('Slab', '')] = { tex: !!(m.albedoTexture && m.bumpTexture && m.metallicTexture), url: m.albedoTexture && m.albedoTexture.url, uSpan: hi - lo };
    }
    return out;
  });
  const glass = r.Glass; delete r.Glass;
  const names = Object.keys(r), bad = names.filter(n => !(r[n].tex && r[n].url.includes(`/materials/${n}/albedo.jpg`)));
  check(names.length === 23 && !bad.length, `23 materials draw with their own albedo, normal and ORM maps (${names.length}; not: ${bad})`);
  check(glass && !glass.tex, `Glass: glossy, no texture maps (${JSON.stringify(glass)})`);
  check(Math.abs(r.Pavement.uSpan - 0.75) < 1e-3 && Math.abs(r.Foil.uSpan - 3) < 1e-3, `tiled in studs: a 12-stud slab of Pavement (16) is 0.75 repeats, of Foil (4) 3 (${r.Pavement.uSpan}, ${r.Foil.uSpan})`);
  const view = async (name, focus, yaw, pitch, zoom) => {
    await t.eval(([f, y, p, z]) => { const c = window.studio.camera; c.focus = f; c.yaw = y * Math.PI / 180; c.pitch = p * Math.PI / 180; c.zoom = c.z = c.dist = z; }, [focus, yaw, pitch, zoom]);
    await t.frames(3); await t.shot(name); await t.golden(name);
  };
  await view('materials2-lab', [0, 3, 50], 180, 45, 75);
  await view('materials2-close', [-21, 4, 40], 200, 20, 24);
  await view('materials2-lava', [35, 4, 20], 210, 25, 12);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
