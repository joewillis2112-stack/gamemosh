// An EditableMesh shown by a MeshPart (web/editable/mesh.js, runtime/world.js attachEditMesh; AssetService:
// CreateMeshPartAsync(Content.fromObject(mesh))), on the default place:
// - a quad facing the camera with red vertex colours: two triangles drawn, seen from the front (wound the right way),
//   red on screen;
// - moving a vertex (SetPosition) redraws the part's triangles on a later frame;
// - the part's Size scales the mesh (Size / MeshSize);
// - CreateEditableMeshAsync from a mesh file (assets/models/BoxTextured.glb): its triangles, each counter-clockwise seen
//   from outside (as EditableMesh winds faces), at the size CreateMeshPartAsync gives the same file; the file's UVs (0..6 by 0..1).
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, luau, shotPx, logs } = helpers(t);
  await t.sim(30);
  await luau(`local AS = game:GetService("AssetService")
    local m = AS:CreateEditableMesh() _G.em = m
    local a = m:AddVertex(Vector3.new(-2, -2, 0)) local b = m:AddVertex(Vector3.new(2, -2, 0)) local c = m:AddVertex(Vector3.new(2, 2, 0)) local d = m:AddVertex(Vector3.new(-2, 2, 0))
    _G.ev = c
    local f = m:AddFace(a, b, c, d)
    for _, id in m:GetFaceColors(f) do m:SetColor(id, Color3.new(1, 0, 0)) end
    task.spawn(function()
      local p = AS:CreateMeshPartAsync(Content.fromObject(m))
      p.Name = "EdQuad" p.Anchored = true p.CFrame = CFrame.new(0, 30, -40) p.Color = Color3.new(1, 1, 1) p.Parent = workspace
      local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 30, -28), Vector3.new(0, 30, -40))
    end)`, 3);
  await t.frames(3); await t.page.waitForTimeout(200);
  const info = () => t.eval(() => {
    const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'EdQuad'), e = p && S.world.parts.get(p), r = e && e.meshPart && e.meshPart.render[0];
    if (!r) return null;
    const pos = r.getVerticesData('position'), n = r.getVerticesData('normal');
    return { verts: r.getTotalVertices(), maxX: Math.max(...pos.filter((_, i) => i % 3 === 0)), nz: n[2], size: [p.props.Size.x, p.props.Size.y, p.props.MeshSize.x] };
  });
  const a = await info();
  check(a && a.verts === 6 && a.nz > 0.9, `the quad: two triangles, its normal toward +Z (the camera) (${JSON.stringify(a)})`);
  check(a && a.size.join(',') === '4,4,4', `the part at the mesh's size (${a && a.size})`);
  const px = await shotPx(), mid = px(await t.eval(() => innerWidth / 2), await t.eval(() => innerHeight / 2));
  check(mid[0] > 80 && mid[0] > mid[1] * 2 && mid[0] > mid[2] * 2, `seen from the front: red on screen, not culled (${mid})`);
  await luau('_G.em:SetPosition(_G.ev, Vector3.new(3, 2, 0))', 2);
  await t.frames(2);
  const b = await info();
  check(b && b.maxX > a.maxX + 0.5, `SetPosition: the part draws the moved vertex (${a && a.maxX} -> ${b && b.maxX})`);
  await luau('workspace.EdQuad.Size = Vector3.new(8, 4, 4)', 2);
  await t.frames(2);
  const sc = await t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'EdQuad'), r = S.world.parts.get(p).meshPart.render[0]; r.computeWorldMatrix(true); const bb = r.getBoundingInfo().boundingBox; return +(bb.maximumWorld.x - bb.minimumWorld.x).toFixed(2); });
  const sc0 = await t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'EdQuad'); return S.world.parts.get(p).meshPart.render[0].getBoundingInfo().boundingBox.extendSize.x * 2; });
  check(Math.abs(sc / sc0 - 2) < 0.05, `Size 8 wide over the mesh's 4: drawn twice as wide (the mesh ${sc0} studs across, drawn ${sc})`);
  await luau(`local AS = game:GetService("AssetService")
    task.spawn(function()
      local m = AS:CreateEditableMeshAsync(Content.fromUri("assets/models/BoxTextured.glb"))
      local p = AS:CreateMeshPartAsync("assets/models/BoxTextured.glb")
      local out, inside, lo, hi = 0, 0, Vector2.one * 99, -Vector2.one * 99
      for _, f in m:GetFaces() do
        local v = m:GetFaceVertices(f)
        local a, b, c = m:GetPosition(v[1]), m:GetPosition(v[2]), m:GetPosition(v[3])
        if (b - a):Cross(c - a):Dot((a + b + c) / 3) > 0 then out += 1 else inside += 1 end
        for _, u in m:GetFaceUVs(f) do local uv = m:GetUV(u) lo = lo:Min(uv) hi = hi:Max(uv) end
      end
      local sz, ps = m:GetSize(), p.MeshSize
      print("fileMesh " .. string.format('{"faces":%d,"out":%d,"inside":%d,"size":[%.3f,%.3f,%.3f],"part":[%.3f,%.3f,%.3f],"uv":[%.2f,%.2f,%.2f,%.2f]}', #m:GetFaces(), out, inside, sz.X, sz.Y, sz.Z, ps.X, ps.Y, ps.Z, lo.X, lo.Y, hi.X, hi.Y))
    end)`, 3);
  for (let i = 0; i < 40 && !logs().some(l => l.startsWith('fileMesh ')); i++) { await t.page.waitForTimeout(100); await t.sim(2); } // (the file loads)
  const line = logs().find(l => l.startsWith('fileMesh ')), fm = line ? JSON.parse(line.slice(9)) : null;
  check(fm && fm.faces === 12 && fm.out === 12, `the box file: 12 triangles, all wound counter-clockwise from outside (${JSON.stringify(fm)})`);
  check(fm && fm.size.every((v, i) => Math.abs(v - fm.part[i]) < 0.01), 'at the size CreateMeshPartAsync gives the file');
  check(fm && fm.uv.join(',') === '0,0,6,1', `its UVs: the file's, 0 to 6 across and 0 to 1 down (${fm && fm.uv})`);
  done();
}
