// Smooth terrain in play, by script (Roblox's API on workspace.Terrain):
// a grass hill (FillBall), a rock block, a sand cylinder, a ground wedge and a
// water pool are drawn as chunk meshes; a loose ball dropped on the rock slab
// rests on it; the character stands on it; Air carves a hole the ball then
// falls through; the cell helpers and
// material colours answer as Roblox's do; each material is drawn with its own map (runtime/terrain.js TerrainMaps:
// the 21 solid materials' layers loaded, every ground vertex tagged with its material); its roughness from its map (a
// glossy Glacier).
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

  await E(() => window.studio.vm.run('cam', 'local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.lookAt(Vector3.new(0, 30, 10), Vector3.new(0, 0, -36))'));
  // Textured: the maps load (asynchronously) before the shot.
  for (let i = 0; i < 100 && !(await E(() => window.studio.world.terrain.mapsLoaded)); i++) await t.page.waitForTimeout(100);
  const tex = await E(() => {
    const v = window.studio.world.terrain, mats = new Set();
    for (const e of v.chunks.values()) if (e.solid) for (const m of e.solid.getVerticesData('terrainMat') || []) mats.add(m);
    return { loaded: v.mapsLoaded, normals: v.normalsLoaded, orm: v.ormLoaded, on: !!(v.maps.tex && v.maps.nrm && v.maps.orm), ready: [...v.chunks.values()].every(e => !e.solid || e.solid.isReady(true)), mats: [...mats].sort((a, b) => a - b) };
  });
  const want = ['Grass', 'Sand', 'Rock', 'Ground'].map(n => ['Air', 'Water', 'Grass', 'Slate', 'Concrete', 'Brick', 'Sand', 'WoodPlanks', 'Rock', 'Glacier', 'Snow', 'Sandstone', 'Mud', 'Basalt', 'Ground'].indexOf(n));
  const shaderErrors = t.logs.filter(l => /Error compiling effect|SHADER ERROR/.test(l)).length;
  check(shaderErrors === 0, `terrain's shader compiles (${shaderErrors} errors logged)`);
  check(tex.loaded === 21 && tex.normals === 21 && tex.orm === 21 && tex.on && want.every(m => tex.mats.includes(m)), `textured: 21 material maps, 21 normal maps and 21 roughness/metal maps loaded, the ground's vertices tagged Grass, Sand, Rock and Ground (${JSON.stringify(tex)})`);
  await t.frames(2);
  await t.golden('terrain');
  // Roughness from the maps: a Glacier slab (its map ~0.2) looking towards the sun shows a highlight that the same slab
  // with every layer at the material's one roughness (the map swapped for a neutral one) doesn't.
  await E(() => window.studio.vm.run('rough', `workspace.Terrain:FillBlock(CFrame.new(200, 2, -40), Vector3.new(60, 4, 60), Enum.Material.Glacier)
    local c = workspace.CurrentCamera local sun = game.Lighting:GetSunDirection() local d = Vector3.new(sun.X, 0, sun.Z).Unit
    c.CFrame = CFrame.lookAt(Vector3.new(200, 12, -40) - d * 30, Vector3.new(200, 4, -40) + d * 10)`));
  await t.sim(10);
  const peak = () => E(async () => { const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(2);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, W = c.width, H = c.height, px = new Uint8Array(W * H * 4);
    g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); let mx = 0;
    for (let y = 0; y < H * 0.45; y += 2) for (let x = 0; x < W; x += 2) { const i = (y * W + x) * 4; mx = Math.max(mx, 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]); }
    return Math.round(mx); }); // (the lower part of the screen: the slab)
  const glossy = await peak();
  await E(() => { const o = window.studio.world.terrain.maps.orm, z = o.getSize(), d = new Uint8Array(z.width * z.height * o.depth * 4);
    for (let k = 0; k < d.length; k += 4) { d[k] = 255; d[k + 1] = 235; d[k + 2] = 0; d[k + 3] = 255; } o.update(d); });
  const matte = await peak();
  check(glossy > matte + 25, `roughness from the maps: Glacier's highlight (peak ${glossy}) over the same slab at one roughness (${matte})`);
  // WaterReflectance: the sky's reflection on the water, 0 to 1 (held there).
  const refl = await E(async () => { const S = window.studio, T = S.dm.workspace.children.find(c => c.ClassName === 'Terrain'), out = [];
    for (const v of [0.25, 3, 1]) { S.dm.set(T, 'WaterReflectance', v); out.push(S.world.terrain.waterMat.environmentIntensity); } return out; });
  check(JSON.stringify(refl) === '[0.25,1,1]', `WaterReflectance sets the water's reflection, held to 1 (${refl})`);
  // WaterWaveSize and WaterWaveSpeed (held to [0, 1] and [0, 100]): looking down at the pool, its surface moves over
  // half a second with waves, and stays still without.
  await E(() => window.studio.vm.run('wave', 'local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.lookAt(Vector3.new(24, 20, -40), Vector3.new(24, 2, -48))'));
  const { PNG } = await import('pngjs');
  const moved = async () => {
    await t.sim(1); await t.frames(2);
    const a = PNG.sync.read(await t.page.screenshot()); await t.sim(30); await t.frames(2); const b = PNG.sync.read(await t.page.screenshot());
    let n = 0; const W = a.width, H = a.height;
    for (let y = H * 0.35 | 0; y < H * 0.65; y++) for (let x = W * 0.35 | 0; x < W * 0.65; x++) { const i = (y * W + x) * 4; if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 12) n++; }
    return n;
  };
  const wv = await E(() => { const S = window.studio, T = S.dm.workspace.children.find(c => c.ClassName === 'Terrain'); S.dm.set(T, 'WaterWaveSize', 3); S.dm.set(T, 'WaterWaveSpeed', 500); const w = S.world.terrain.waves; return [w.size, w.speed]; });
  const live = await moved();
  await E(() => { const S = window.studio, T = S.dm.workspace.children.find(c => c.ClassName === 'Terrain'); S.dm.set(T, 'WaterWaveSize', 0); });
  const still = await moved();
  await E(() => { const S = window.studio, T = S.dm.workspace.children.find(c => c.ClassName === 'Terrain'); S.dm.set(T, 'WaterWaveSize', 0.15); S.dm.set(T, 'WaterWaveSpeed', 10); });
  check(JSON.stringify(wv) === '[1,100]' && live > 200 && still < live / 20, `waves: held to [0, 1] and [0, 100] (${wv}); the surface moves with them (${live} px changed), not without (${still})`);
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
