// Smooth terrain in play, by script (Roblox's API on workspace.Terrain):
// a grass hill (FillBall), a rock block, a sand cylinder, a ground wedge and a
// water pool are drawn as chunk meshes; a loose ball dropped on the rock slab
// rests on it; the character stands on it; Air carves a hole the ball then
// falls through; the cell helpers and
// material colours answer as Roblox's do; each material is drawn with its own maps (runtime/terraintex.js: the
// 21 solid materials' layers at the tier's size, three materials blended across each triangle), its roughness from
// its map (the [Studio] session's check, merged: a glossy layer's highlight).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const E = (fn, arg) => t.eval(fn, arg);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p)).pop() || '';
  await t.sim(5);
  await E(() => window.studio.vm.run('terrain', `
    local T = workspace.Terrain
    T:FillBall(Vector3.new(0, -2, -40), 14, Enum.Material.Grass)          -- a hill: top at y 12
    T:FillBlock(CFrame.new(24, 2, -20), Vector3.new(16, 4, 16), Enum.Material.Rock) -- a slab on the floor: top at y 4
    T:FillCylinder(CFrame.new(-24, 4, -20), 8, 6, Enum.Material.Sand)
    T:FillWedge(CFrame.new(-24, 4, -44), Vector3.new(12, 8, 16), Enum.Material.Ground)
    T:FillBlock(CFrame.new(24, 1, -48), Vector3.new(20, 2, 20), Enum.Material.Water)
    local b = Instance.new("Part") b.Name = "Ball" b.Shape = Enum.PartType.Ball b.Size = Vector3.new(2, 2, 2)
    b.Position = Vector3.new(22, 20, -22) b.Parent = workspace
    print("cells", T:CountCells() > 100, T:WorldToCell(Vector3.new(5, -1, 9)), T:CellCenterToWorld(1, -1, 2), T:CellCornerToWorld(1, -1, 2))
    local c = T:GetMaterialColor(Enum.Material.Grass)
    print("grass", math.floor(c.R * 255 + 0.5), math.floor(c.G * 255 + 0.5), math.floor(c.B * 255 + 0.5))
    local ok, err = pcall(function() T:FillBall(Vector3.new(), 1, Enum.Material.Plastic) end)
    print("plastic", ok, err ~= nil)
  `));
  await t.sim(150);
  check(line('cells') === 'cells true 1, -1, 2 6, -2, 10 4, -4, 8', `CountCells, WorldToCell, CellCenterToWorld, CellCornerToWorld (${line('cells')})`);
  check(/^grass \d+ \d+ \d+$/.test(line('grass')), `GetMaterialColor gives Grass's colour (${line('grass')})`);
  check(line('plastic') === 'plastic false true', 'a non-terrain material is an error');
  const s = await E(() => window.studio.world.terrain.stats());
  check(s.solid > 500 && s.water > 20, `drawn: ${s.solid} ground triangles, ${s.water} water triangles in ${s.chunks} chunks`);
  const ballY = await E(() => [...window.studio.dm.workspace.children].find(c => c.props.Name === 'Ball').props.CFrame.y);
  check(Math.abs(ballY - 5) < 0.3, `a ball dropped on the rock slab rests on its top (centre y ${ballY.toFixed(2)}; the top is 4, the ball's radius 1)`);

  // The character, put on the slab, walks across it and stands on it.
  await E(() => { const s = window.studio, P = s.player; P.teleport(new P.holder.position.constructor(24, 4.5, -20)); });
  await t.sim(15, { move: [0, -1] }); // 4 studs: it stays on the 16-stud slab
  await t.sim(30);
  const foot = await E(() => window.studio.player.holder.position.y);
  check(Math.abs(foot - 4) < 0.3, `the character stands on the slab's top (feet y ${foot.toFixed(2)}; the top is 4)`);

  // Carve the slab under the ball: it falls through to the baseplate.
  await E(() => window.studio.vm.run('carve', 'workspace.Terrain:FillBlock(CFrame.new(20, 2, -24), Vector3.new(8, 8, 8), Enum.Material.Air)'));
  await t.sim(120);
  const after = await E(() => [...window.studio.dm.workspace.children].find(c => c.props.Name === 'Ball').props.CFrame.y);
  check(Math.abs(after - 1) < 0.3, `Air carves the slab; the ball drops through to the baseplate (y ${ballY.toFixed(1)} -> ${after.toFixed(1)})`);

  // Texture maps (runtime/terraintex.js): the materials' own maps, as layers, at the tier's size; every
  // ground triangle carries its corners' layers (Grass under the hill, Rock under the slab) and barycentrics.
  const tex = await E(async () => {
    const S = window.studio, tv = S.world.terrain; await tv.texReady; await S.scene.whenReadyAsync(); // (compiles the shaders, no frame drawn)
    const meshes = [...tv.chunks.values()].map(e => e.solid).filter(Boolean);
    for (const m of meshes) for (let k = 0; k < 300 && !m.isReady(true); k++) await new Promise(r => setTimeout(r, 20)); // (compiles its shader)
    const layers = new Set(), bad = [];
    for (const m of meshes) {
      const L = m.getVerticesData('terrainMats'), B = m.getVerticesData('terrainBary'), P = m.getVerticesData('position');
      if (!L || !B || L.length !== P.length) { bad.push(m.name + ' attributes'); continue; }
      for (let i = 0; i < L.length; i += 9) { for (let k = 0; k < 3; k++) layers.add(L[i + k]); if (B[i] + B[i + 4] + B[i + 8] !== 3) bad.push(m.name + ' bary'); }
      const d = m.subMeshes[0].materialDefines; if (!d || !d.STUDIO_TERRAIN) bad.push(m.name + ' define'); // (what its shader was compiled with)
    }
    const a = tv.texPlugin.tex && tv.texPlugin.tex.albedo;
    return { key: tv.texKey, size: a && a.getSize().width, depth: a && a.depth, normals: !!(tv.texPlugin.tex && tv.texPlugin.tex.normal), layers: [...layers].sort((x, y) => x - y), bad: bad.slice(0, 5), quality: S.R.quality };
  });
  const want = { low: [128, false], phone: [256, false], high: [512, true], ultra: [512, true] }[tex.quality];
  check(tex.size === want[0] && tex.normals === want[1] && tex.depth === 21, `terrain maps: 21 layers at ${want[0]} px${want[1] ? ' with normal maps' : ', albedo and AO'} on ${tex.quality} (${tex.size} px, ${tex.depth} layers, normals ${tex.normals})`);
  // Layers: TERRAIN_MATERIALS without Air and Water, so Grass is 0, Rock 6, Sand 4, Ground 12.
  check(!tex.bad.length && [0, 4, 6, 12].every(l => tex.layers.includes(l)), `every ground triangle carries its corners' layers and barycentrics, textured (layers ${tex.layers}; ${tex.bad.join(', ') || 'none bad'})`);

  await E(() => window.studio.vm.run('cam', 'local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.lookAt(Vector3.new(0, 30, 10), Vector3.new(0, 0, -36))'));
  const shaderErrors = t.logs.filter(l => /Error compiling effect|SHADER ERROR/.test(l)).length;
  check(shaderErrors === 0, `terrain's shader compiles (${shaderErrors} errors logged)`);
  await t.frames(2);
  await t.golden('terrain');
  // Roughness from the maps: a Glacier slab looking towards the sun shows a highlight at a glossy map's roughness that
  // it doesn't at the material's one roughness.
  await E(() => window.studio.vm.run('rough', `workspace.Terrain:FillBlock(CFrame.new(200, 2, -40), Vector3.new(60, 4, 60), Enum.Material.Glacier)
    local c = workspace.CurrentCamera local sun = game.Lighting:GetSunDirection() local d = Vector3.new(sun.X, 0, sun.Z).Unit
    c.CFrame = CFrame.lookAt(Vector3.new(200, 12, -40) - d * 30, Vector3.new(200, 4, -40) + d * 10)`));
  await t.sim(10);
  const peak = () => E(async () => { const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(2);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, W = c.width, H = c.height, px = new Uint8Array(W * H * 4);
    g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); let mx = 0;
    for (let y = 0; y < H * 0.45; y += 2) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; mx = Math.max(mx, 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]); }
    return Math.round(mx); }); // (the lower part of the screen: the slab)
  // (the ground's layers set to one neutral albedo, no AO and no metal, at roughness r/255: only the map's
  // roughness channel differs between the two measures)
  const rough = r => E(r => { const a = window.studio.world.terrain.texPlugin.tex.albedo, z = a.getSize(), d = new Uint8Array(z.width * z.height * a.depth * 4);
    for (let k = 0; k < d.length; k += 4) { d[k] = 186; d[k + 1] = 255; d[k + 2] = r; d[k + 3] = 0; } a.update(d); }, r);
  await rough(51); const glossy = await peak(); // (Glacier's map: about 0.2)
  await rough(235); const matte = await peak();
  check(glossy > matte + 25, `roughness from the maps: a glossy layer's highlight (peak ${glossy}) over the same slab at the material's one roughness (${matte})`);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
