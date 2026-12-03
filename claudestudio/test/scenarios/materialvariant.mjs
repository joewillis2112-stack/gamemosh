// MaterialVariants drawn (runtime/world.js; web/datamodel.js variantOf): a variant made as the editor makes one, its maps
// this site's CC0 files (assets/materials); a part naming it draws its ColorMap, NormalMap and RoughnessMap, tiled by
// StudsPerTile; MaterialService:SetBaseMaterialOverride gives every part of a material a variant; two maps (roughness
// and metalness) are packed into one; clearing the name goes back to the base look; a golden of the look.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('mv', s), src); await t.sim(3); };
  await t.sim(30);
  // Two variants, as the editor sets them (their maps are Studio's to set).
  await t.eval(() => {
    const { dm } = window.studio, svc = dm.service('MaterialService'), V = window.studio.dm.constructor;
    const make = (name, base, maps, tile) => { const v = dm.create('MaterialVariant'); v.props.Name = name; dm.set(v, 'BaseMaterial', base); for (const [k, u] of Object.entries(maps)) dm.set(v, k, u); dm.set(v, 'StudsPerTile', tile); dm.setParent(v, svc); };
    make('Bricky', 'Plastic', { ColorMap: 'assets/materials/Brick/albedo.jpg', NormalMap: 'assets/materials/Brick/normal.jpg', RoughnessMap: 'assets/materials/Brick/orm.jpg' }, 6);
    make('Plated', 'Metal', { ColorMap: 'assets/materials/DiamondPlate/albedo.jpg', RoughnessMap: 'assets/materials/DiamondPlate/orm.jpg', MetalnessMap: 'assets/materials/DiamondPlate/orm.jpg' }, 3);
  });
  await run(`local cam = workspace.CurrentCamera.CFrame
    local function part(name, x, mat, variant)
      local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(5, 5, 1)
      p.Material = mat p.Color = Color3.new(1, 1, 1) p.MaterialVariant = variant
      p.CFrame = CFrame.new(cam.Position + cam.LookVector * 16 + cam.RightVector * x) * (cam - cam.Position) p.Parent = workspace
    end
    part("BrickWall", -3.2, Enum.Material.Plastic, "Bricky")
    part("Plate", 3.2, Enum.Material.Metal, "")
    game:GetService("MaterialService"):SetBaseMaterialOverride(Enum.Material.Metal, "Plated")`);
  await t.sim(10); await t.page.waitForTimeout(1500); await t.frames(3);
  const look = name => t.eval(n => { const { dm, world } = window.studio, p = dm.workspace.children.find(c => c.props.Name === n), e = p && world.parts.get(p), m = e && e.mat; return m ? { albedo: m.albedoTexture && m.albedoTexture.url, normal: !!m.bumpTexture, rm: !!m.metallicTexture, rough: m.useRoughnessFromMetallicTextureGreen, metal: m.useMetallnessFromMetallicTextureBlue, variant: e.variant && e.variant.props.Name } : null; }, name);
  const a = await look('BrickWall'), b = await look('Plate');
  check(a && a.variant === 'Bricky' && /Brick\/albedo/.test(a.albedo) && a.normal && a.rm && a.rough && !a.metal, `MaterialVariant "Bricky": its ColorMap, NormalMap and RoughnessMap (${JSON.stringify(a)})`);
  check(b && b.variant === 'Plated' && /DiamondPlate\/albedo/.test(b.albedo) && b.rm && b.rough && b.metal, `SetBaseMaterialOverride(Metal, "Plated"): every Metal part draws it, roughness and metalness packed (${JSON.stringify(b)})`);
  if (t.shot) await t.golden('material-variant');
  await run(`workspace.BrickWall.MaterialVariant = ""`);
  const c = await look('BrickWall');
  check(c && !c.variant && !c.albedo, `clearing MaterialVariant goes back to the base material (${JSON.stringify(c)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
