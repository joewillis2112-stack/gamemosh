// Meshes under parts (DataModelMesh; runtime/world.js special): the part's own mesh hides and the look is drawn,
// sized by DataModelMesh.Scale's rules (Brick / Sphere by Size x Scale; Cylinder along X and CylinderMesh along Y,
// round across the smaller other size; Head round across the smaller of X and Z; FileMesh by the file's own size x
// Scale), placed at Offset in the part's own axes; the collider stays the part's box; Transparency and Color reach the
// look; changing MeshType rebuilds it; removing the mesh brings the part's own look back; a FileMesh of a place's glTF
// file draws it with the part's Color times VertexColor; Roblox's ids draw nothing.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('mesh', s), src); await t.sim(2); };
  const near = (a, b, e = 0.02) => a.length === b.length && a.every((x, i) => Math.abs(x - b[i]) < e);
  await t.sim(10);
  await run(`local function part(name, x, size, cls, props, cf)
      local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = size p.CFrame = cf or CFrame.new(x, size.Y / 2 + 1, -20) p.Parent = workspace
      local m = Instance.new(cls) for k, v in pairs(props) do m[k] = v end m.Parent = p return p, m end
    part("Ball", -16, Vector3.new(4, 2, 2), "SpecialMesh", { MeshType = Enum.MeshType.Sphere })
    part("CylX", -10, Vector3.new(6, 2, 4), "SpecialMesh", { MeshType = Enum.MeshType.Cylinder, Scale = Vector3.new(1, 2, 1) })
    part("CylY", -4, Vector3.new(2, 6, 4), "CylinderMesh", {})
    part("Block", 2, Vector3.new(2, 2, 2), "BlockMesh", { Scale = Vector3.new(0.5, 0.5, 0.5), Offset = Vector3.new(0, 3, 0) }, CFrame.new(2, 4, -20) * CFrame.Angles(0, 0, math.pi / 2))
    part("Head", 8, Vector3.new(2, 1, 1), "SpecialMesh", { Scale = Vector3.new(1.25, 1.25, 1.25) })
    part("Wedge", 12, Vector3.new(2, 2, 3), "SpecialMesh", { MeshType = Enum.MeshType.Wedge })
    part("Torso", 16, Vector3.new(2, 2, 1), "SpecialMesh", { MeshType = Enum.MeshType.Torso })
    part("File", 22, Vector3.new(2, 2, 2), "SpecialMesh", { MeshType = Enum.MeshType.FileMesh, MeshId = "assets/models/BoxTextured.glb", Scale = Vector3.new(2, 3, 2), VertexColor = Vector3.new(1, 0.5, 0.5) })
    part("Rbx", 28, Vector3.new(2, 2, 2), "SpecialMesh", { MeshType = Enum.MeshType.FileMesh, MeshId = "rbxassetid://1234" })
    workspace.File.Color = Color3.new(1, 1, 1)`);
  for (let i = 0; i < 40 && !(await t.eval(() => { const S = window.studio, f = S.dm.workspace.children.find(c => c.props.Name === 'File'), e = S.world.parts.get(f); return e && e.special && e.special.render.length > 0; })); i++) { await t.sim(5); await t.page.waitForTimeout(100); }
  // Each look's world box (size, centre), its part mesh's visibility, the look's.
  const look = () => t.eval(() => {
    const S = window.studio, out = {};
    for (const [inst, e] of S.world.parts) {
      if (!e.special) continue;
      let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const r of e.special.render) { r.computeWorldMatrix(true); r.refreshBoundingInfo(); const b = r.getBoundingInfo().boundingBox; min = min.map((v, k) => Math.min(v, b.minimumWorld.asArray()[k])); max = max.map((v, k) => Math.max(v, b.maximumWorld.asArray()[k])); }
      const m = e.special.render[0];
      out[inst.props.Name] = {
        kind: e.special.kind, n: e.special.render.length, native: e.special.native, size: max.map((v, k) => +(v - min[k]).toFixed(3)), centre: max.map((v, k) => +((v + min[k]) / 2).toFixed(3)),
        own: e.mesh.isVisible, shown: !!m && m.isVisible, alpha: m ? +m.visibility.toFixed(2) : null,
        albedo: m && m.material && m.material.albedoColor ? m.material.albedoColor.asArray().map(v => +v.toFixed(3)) : null, shared: !!m && m.material === e.mat,
      };
    }
    return out;
  });
  const L = await look();
  const sz = n => L[n] && L[n].size, ce = n => L[n] && L[n].centre;
  check(L.Ball && L.Ball.kind === 'Sphere' && near(sz('Ball'), [4, 2, 2]) && !L.Ball.own && L.Ball.shown && L.Ball.shared, `Sphere: the part's Size (${JSON.stringify(L.Ball)})`);
  check(near(sz('CylX') || [], [6, 4, 2]), `Cylinder: along X, round across the smaller of Y and Z (2), times Scale (1, 2, 1) (${sz('CylX')})`);
  check(near(sz('CylY') || [], [2, 6, 2]), `CylinderMesh: along Y, round across the smaller of X and Z (${sz('CylY')})`);
  check(near(sz('Block') || [], [1, 1, 1]) && near(ce('Block') || [], [-1, 4, -20]), `BlockMesh: Scale 0.5, Offset (0, 3, 0) in the part's own axes (turned 90° about Z: 3 studs toward -X) (${sz('Block')} at ${ce('Block')})`);
  check(near(sz('Head') || [], [1.25, 1.25, 1.25]), `Head: round across the smaller of X and Z, times 1.25 (${sz('Head')})`);
  check(near(sz('Wedge') || [], [2, 2, 3]) && L.Wedge.kind === 'Wedge', `Wedge: the part's Size (${sz('Wedge')})`);
  check(near(sz('Torso') || [], [2, 2, 1]), `Torso: the part's Size, narrower below (${sz('Torso')})`);
  const file = L.File || {};
  check(file.kind === 'File' && file.n > 0 && file.native && near(file.size || [], file.native.map((v, k) => v * [2, 3, 2][k]), 0.05) && near(file.albedo || [], [1, 0.5, 0.5]), `FileMesh: the file's own size x Scale (2, 3, 2), white x VertexColor (${JSON.stringify(file)})`);
  check(L.Rbx && L.Rbx.n === 0 && !L.Rbx.own, `a Roblox id draws nothing (not fetched), the part hidden too (${JSON.stringify(L.Rbx)})`);
  // The collider stays the box: a ray down through the Ball part's corner (outside the sphere) hits it at the box top.
  await run(`local r = workspace:Raycast(Vector3.new(-17.8, 10, -19.2), Vector3.new(0, -20, 0)) print("ray", r and r.Instance.Name, r and string.format("%.2f", r.Position.Y))`);
  const ray = (t.logs.filter(l => l.includes('[luau] ray ')).pop() || '').split(' ').slice(-2);
  check(ray[0] === 'Ball' && Math.abs(+ray[1] - 3) < 0.01, `the collider is still the part's box (a ray at its corner hits it at y 3: ${ray})`);
  if (t.shot) { await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(6, 9, 2), Vector3.new(6, 2, -20))`); await t.frames(3); await t.shot('meshes'); }
  // Changes reach the look.
  await run(`workspace.Ball.Transparency = 0.5 workspace.Ball.Color = Color3.new(1, 0, 0) workspace.CylX.Mesh.MeshType = Enum.MeshType.Brick workspace.CylY.Mesh.Scale = Vector3.new(2, 1, 1)
    workspace.Wedge.Size = Vector3.new(4, 2, 3)`);
  const L2 = await look();
  check(L2.Ball.alpha === 0.5 && L2.Ball.shared && L2.Ball.albedo && L2.Ball.albedo[0] > 0.5 && L2.Ball.albedo[1] < 0.05, `Transparency and Color reach the look (${L2.Ball.alpha}, ${L2.Ball.albedo})`);
  check(L2.CylX.kind === 'Brick' && near(L2.CylX.size, [6, 4, 4]), `MeshType Cylinder -> Brick rebuilds it: Size x Scale (${JSON.stringify(L2.CylX)})`);
  check(near(L2.CylY.size, [4, 6, 2]), `a new Scale resizes it (${L2.CylY.size})`);
  check(near(L2.Wedge.size, [4, 2, 3]) && L2.Wedge.shown, `the part resized (rebuilt, a wedge): the look follows (${L2.Wedge.size})`);
  await run(`workspace.Ball.Mesh:Destroy() local m = Instance.new("SpecialMesh") m.MeshType = Enum.MeshType.Sphere m.Parent = workspace.Rbx`);
  const own = await t.eval(() => { const S = window.studio, b = S.dm.workspace.children.find(c => c.props.Name === 'Ball'), e = S.world.parts.get(b); return { special: !!e.special, own: e.mesh.isVisible, map: S.world.specialOf.size }; });
  const L3 = await look();
  check(!own.special && own.own && !L3.Ball, `the mesh removed: the part's own look again (${JSON.stringify(own)})`);
  check(L3.Rbx && L3.Rbx.kind === 'File' && L3.Rbx.n === 0, `a second mesh under a part doesn't replace the first (${JSON.stringify(L3.Rbx)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
