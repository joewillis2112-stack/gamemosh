// Glass and ForceField (runtime/world.js glassLook, ForceFieldLook), on places/glass-lab.luau: four Glass panes
// (Transparency 0, 0.3, 0.6, 0.9) in front of coral and teal stripes, a tinted glass ball, two ForceField parts.
// ([Copy]'s test of its own Glass and ForceField; [Copy2] kept main's two after the merge and pointed this at them.)
//   Glass: the scene image exists only while see-through glass does, at the tier's size (none on low and phone,
//   where glass is alpha-blended); see-through panes refract (drawn whole, refractionIntensity = Transparency);
//   the stripes show through see-through panes and not through solid glass (their contrast across each pane).
//   ForceField: our glow, brighter than the floor behind it at its rim, moving with time; Transparency fades it;
//   another material turns it off.
// Goldens: the panes, the ForceField parts.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  await t.waitLog('glass lab loaded');
  await t.sim(10);
  const tier = await t.eval(() => window.studio.R.quality);
  const state = () => t.eval(() => {
    const s = window.studio, W = s.world, rt = W.glassRT, out = { rt: !!rt && s.scene.customRenderTargets.includes(rt), ratio: W.glassScale, parts: {} };
    for (const [inst, e] of s.world.parts) {
      if (!/Glass|Field/.test(inst.Name)) continue;
      const m = e.mesh.material;
      out.parts[inst.Name] = { refract: m.subSurface.isRefractionEnabled, intensity: m.subSurface.refractionIntensity, vis: e.mesh.visibility, ff: !!(m.ffLook && m.ffLook.on), blend: m.transparencyMode === 2 };
    }
    return out;
  });
  let st = await state();
  const refracts = tier === 'high' || tier === 'ultra';
  check(st.rt === refracts && st.ratio === { low: 0, phone: 0, high: 0.5, ultra: 1 }[tier], `the scene image: ${refracts ? 'drawn, at ' + st.ratio + ' of the screen' : 'none on ' + tier} (${JSON.stringify([st.rt, st.ratio])})`);
  const P = st.parts;
  if (refracts) {
    check(!P['Glass0'].refract && P['Glass0'].vis === 1, 'Glass at Transparency 0: solid gloss, no refraction');
    check(['Glass0.3', 'Glass0.6', 'Glass0.9'].every(n => P[n].refract && P[n].vis === 1 && Math.abs(P[n].intensity - Number(n.slice(5))) < 1e-6), 'see-through Glass refracts, drawn whole, refractionIntensity = Transparency');
  } else check(['Glass0.3', 'Glass0.6', 'Glass0.9'].every(n => !P[n].refract && Math.abs(P[n].vis - (1 - Number(n.slice(5)))) < 1e-6), `${tier}: see-through Glass is alpha-blended (visibility 1 - Transparency)`);
  check(P.FieldBall.ff && P.FieldBall.blend && P.FieldBox.ff, 'ForceField parts: our glow, blended');
  check(!P.Glass0.ff && !P.TintedGlass.ff, 'other materials: no glow');

  // Look: the stripes' contrast across each pane (luminance spread along a line through its lower half).
  const view = (y, p, z, f) => t.eval(([y, p, z, f]) => { const c = window.studio.camera; if (f) c.focus = f; c.yaw = y * Math.PI / 180; c.pitch = p * Math.PI / 180; c.zoom = c.dist = z; }, [y, p, z, f]);
  await view(180, 8, 26); await t.sim(1); await t.frames(3);
  const spread = await t.eval(async () => {
    const S = window.studio; await S.scene.whenReadyAsync(); S.frames(1);
    const g = S.scene.getEngine()._gl, eng = S.scene.getEngine();
    const cam = S.cam, vp = cam.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight()), tm = S.scene.getTransformMatrix();
    const out = {};
    for (const [inst, e] of S.world.parts) {
      if (!/^Glass/.test(inst.Name)) continue;
      const p = inst.props.Position, W = inst.props.Size.x;
      const V = e.mesh.position.constructor, I = e.mesh.getWorldMatrix().constructor.Identity();
      const line = (y, z) => { const rg = []; for (let k = -0.4; k <= 0.4001; k += 0.02) {
        const v = V.Project(new V(p.x + k * W, y, z), I, tm, vp);
        const px = new Uint8Array(4); g.readPixels(Math.round(v.x), Math.round(eng.getRenderHeight() - 1 - v.y), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
        rg.push(px[0] - px[1]); // red minus green: coral against teal
      } return Math.max(...rg) - Math.min(...rg); };
      out[inst.Name] = line(2.5, p.z - 0.31) / Math.max(1, line(9, 28)); // through the pane, against the same stripes seen directly over it
    }
    return out;
  });
  const s = n => spread['Glass' + n];
  // (The spread ignores the milky gloss that fades as Transparency rises, so 0.6 and 0.9 measure alike: it
  // catches solid glass showing nothing and see-through glass showing nothing, not the exact amount.)
  check(s(0) < 0.1 && [0.3, 0.6, 0.9].every(n => s(n) > 0.25) && s(0.9) >= s(0.3), `the stripes show through see-through glass, not through solid (their coral-teal spread through each pane, as a share of the same seen directly: ${[0, 0.3, 0.6, 0.9].map(n => n + ' ' + s(n).toFixed(2)).join(', ')})`);
  await t.golden('glass-panes');

  // ForceField: brighter than what's behind it, and moving.
  await view(90, 10, 16, [-20, 3.5, 4]); await t.sim(1); await t.frames(3); // (from the side, the character out of the way)
  const ffPix = () => t.eval(async () => {
    const S = window.studio; await S.scene.whenReadyAsync(); S.frames(1);
    const g = S.scene.getEngine()._gl, eng = S.scene.getEngine(), tm = S.scene.getTransformMatrix(), vp = S.cam.viewport.toGlobal(eng.getRenderWidth(), eng.getRenderHeight());
    const inst = [...S.world.parts.keys()].find(i => i.Name === 'FieldBall'), e = S.world.parts.get(inst), V = e.mesh.position.constructor;
    const read = q => { const v = V.Project(q, e.mesh.getWorldMatrix().constructor.Identity(), tm, vp), px = new Uint8Array(4); g.readPixels(Math.round(v.x), Math.round(eng.getRenderHeight() - 1 - v.y), 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); return [...px.slice(0, 3)]; };
    const c = inst.props.Position, r = inst.props.Size.x / 2;
    const camPos = S.cam.position, right = V.Cross(camPos.subtract(new V(c.x, c.y, c.z)).normalize(), new V(0, 1, 0)).normalize();
    const edge = new V(c.x, c.y, c.z).add(right.scale(r * 0.93)), past = new V(c.x, c.y, c.z).add(right.scale(r * 1.4));
    const column = []; for (let k = -0.8; k <= 0.801; k += 0.1) column.push(read(new V(c.x, c.y + k * r, c.z)));
    return { edge: read(edge), past: read(past), centre: read(new V(c.x, c.y, c.z)), column };
  });
  const a = await ffPix(); await t.eval(() => { window.studio.sim(40); window.studio.frames(1); }); const b = await ffPix(); // (its clock is game time: 40 steps, then a frame drawn; t.frames is off under --noshots)
  const L = p => p[0] + p[1] + p[2];
  check(L(a.edge) > L(a.past) + 60, `ForceField: its rim glows over what's behind it (${a.edge} vs ${a.past})`);
  check(L(a.edge) > L(a.centre), `ForceField: brightest at the silhouette (${a.edge} at the rim, ${a.centre} at the centre)`);
  const moved = Math.max(...a.column.map((p, k) => p.reduce((m, v, i) => Math.max(m, Math.abs(v - b.column[k][i])), 0)));
  check(moved > 6, `ForceField: its bands move with time (largest change down a column through it, 40 steps (2/3 s) on: ${moved}/255)`);
  await t.golden('glass-field');
  // Transparency fades it; another material turns it off; the copy goes with the last see-through glass.
  await t.eval(() => window.studio.vm.run('ff', 'workspace.FieldBall.Transparency = 0.8 workspace.FieldBox.Material = Enum.Material.Plastic for _, n in ipairs({"Glass0.3", "Glass0.6", "Glass0.9", "TintedGlass"}) do workspace[n]:Destroy() end'));
  await t.sim(2); await t.frames(1);
  const c2 = await ffPix(); st = await state();
  check(L(c2.edge) < L(a.edge) - 30, `ForceField Transparency 0.8: fainter (${c2.edge} vs ${a.edge})`);
  check(!st.parts.FieldBox.ff && !st.parts.FieldBox.blend, 'ForceField to Plastic: the glow is off, opaque again');
  check(!st.rt, `no see-through glass left: the scene image isn't drawn (${st.rt})`);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
