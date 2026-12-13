// EditableImage (web/editable/image.js, datamodel.js; classes/EditableImage.yaml, AssetService CreateEditableImage),
// from Luau: sizes, drawing (rectangles, circles, lines, images, transformed images), combine types and alpha locks,
// Read/WritePixelsBuffer through Luau buffers (luau/binding.cpp T_BUFFER, both ways), errors, Destroy, and
// CreateEditableImageAsync from another image; EditableMesh: vertices, faces and their attributes, queries, batches,
// fixed-size copies, CreateMeshPartAsync.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const lua = src => { vm.run('t', src); vm.flush(); };
const ask = src => { out.length = 0; lua(`print(${src})`); return out.join('\n'); };
const frames = n => { for (let i = 0; i < n; i++) { dm.flushDeferred(); vm.step(i / 60); vm.flush(); } };

lua(`local AS = game:GetService("AssetService")
_G.img = AS:CreateEditableImage({ Size = Vector2.new(16, 8) })
_G.px = function(im, x, y) local b = im:ReadPixelsBuffer(Vector2.new(x, y), Vector2.new(1, 1)) return string.format("%d,%d,%d,%d", buffer.readu8(b, 0), buffer.readu8(b, 1), buffer.readu8(b, 2), buffer.readu8(b, 3)) end`);
check(ask('_G.img.Size, typeof(_G.img), _G.px(_G.img, 0, 0)') === '16, 8 Instance 0,0,0,0', `CreateEditableImage: the size asked; a new image is clear (${ask('_G.img.Size, _G.px(_G.img, 0, 0)')})`);
check(ask('game:GetService("AssetService"):CreateEditableImage().Size') === '512, 512', 'the default size is 512x512');
check(/between 1 and 1024/.test(ask('select(2, pcall(function() game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(2000, 4) }) end))')), 'a side over 1024 is an error');

lua(`_G.img:DrawRectangle(Vector2.new(1, 1), Vector2.new(3, 2), Color3.new(1, 0, 0), 0)
_G.img:DrawRectangle(Vector2.new(2, 1), Vector2.new(1, 1), Color3.new(0, 0, 1), 0.5, Enum.ImageCombineType.AlphaBlend)`);
check(ask('_G.px(_G.img, 1, 1), _G.px(_G.img, 3, 2), _G.px(_G.img, 4, 2), _G.px(_G.img, 2, 1)') === '255,0,0,255 255,0,0,255 0,0,0,0 128,0,128,255',
  `DrawRectangle covers [x, x + w) by [y, y + h); AlphaBlend with transparency 0.5 mixes half (${ask('_G.px(_G.img, 2, 1)')})`);
lua(`_G.img:DrawCircle(Vector2.new(10, 4), 2, Color3.new(0, 1, 0), 0, Enum.ImageCombineType.Overwrite, Enum.AntiAliasing.Disabled)`);
check(ask('_G.px(_G.img, 10, 4), _G.px(_G.img, 12, 4), _G.px(_G.img, 13, 4), _G.px(_G.img, 12, 6)') === '0,255,0,255 0,255,0,255 0,0,0,0 0,0,0,0', 'DrawCircle without anti-aliasing: the pixels within the radius');
lua(`_G.img:DrawLine(Vector2.new(0, 7), Vector2.new(15, 7), Color3.new(1, 1, 1), 0, Enum.ImageCombineType.Overwrite, Enum.AntiAliasing.Disabled)`);
check(ask('_G.px(_G.img, 0, 7), _G.px(_G.img, 15, 7), _G.px(_G.img, 7, 6)') === '255,255,255,255 255,255,255,255 0,0,0,0', 'DrawLine: one pixel wide, end to end');

// Buffers both ways.
lua(`local b = buffer.create(2 * 1 * 4)
buffer.writeu8(b, 0, 10) buffer.writeu8(b, 1, 20) buffer.writeu8(b, 2, 30) buffer.writeu8(b, 3, 40)
buffer.writeu8(b, 4, 50) buffer.writeu8(b, 5, 60) buffer.writeu8(b, 6, 70) buffer.writeu8(b, 7, 255)
_G.img:WritePixelsBuffer(Vector2.new(14, 0), Vector2.new(2, 1), b)
_G.rb = _G.img:ReadPixelsBuffer(Vector2.new(14, 0), Vector2.new(2, 1))`);
check(ask('typeof(_G.rb), buffer.len(_G.rb), _G.px(_G.img, 14, 0), _G.px(_G.img, 15, 0)') === 'buffer 8 10,20,30,40 50,60,70,255', 'WritePixelsBuffer and ReadPixelsBuffer: RGBA bytes with alpha, through Luau buffers');
check(/must hold 8 bytes/.test(ask('select(2, pcall(function() _G.img:WritePixelsBuffer(Vector2.new(0, 0), Vector2.new(2, 1), buffer.create(4)) end))')) && /within/.test(ask('select(2, pcall(function() _G.img:ReadPixelsBuffer(Vector2.new(15, 0), Vector2.new(2, 1)) end))')),
  'a buffer of the wrong length, or a region outside the image, is an error');

// Images into images.
lua(`_G.dot = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(2, 2) })
_G.dot:DrawRectangle(Vector2.new(0, 0), Vector2.new(2, 2), Color3.new(1, 1, 0), 0)
_G.canvas = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(8, 8) })
_G.canvas:DrawImage(Vector2.new(0, 0), _G.dot)
_G.canvas:DrawImageTransformed(Vector2.new(5, 5), Vector2.new(2, 2), 0, _G.dot, { SamplingMode = Enum.ResamplerMode.Pixelated })`);
check(ask('_G.px(_G.canvas, 1, 1), _G.px(_G.canvas, 2, 2), _G.px(_G.canvas, 3, 3), _G.px(_G.canvas, 6, 6), _G.px(_G.canvas, 7, 7)') === '255,255,0,255 0,0,0,0 255,255,0,255 255,255,0,255 0,0,0,0',
  'DrawImage at its position; DrawImageTransformed scaled 2x about its centre, the pivot put at (5, 5)');
lua(`_G.lock = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(1, 1) })
_G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(1, 0, 0), 0.5)
_G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(0, 0, 1), 0, Enum.ImageCombineType.Overwrite, Enum.ImageAlphaType.LockCanvasAlpha)`);
check(ask('_G.px(_G.lock, 0, 0)') === '0,0,255,128', 'LockCanvasAlpha keeps the canvas alpha while the colour changes');
check(/ImageCombineType/.test(ask('select(2, pcall(function() _G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(), 0, Enum.AntiAliasing.Enabled) end))')), 'an item of the wrong enum is an error');

// From another image; Destroy.
lua(`task.spawn(function() _G.copy = game:GetService("AssetService"):CreateEditableImageAsync(Content.fromObject(_G.dot)) end)`);
frames(3);
check(ask('_G.copy and _G.copy.Size, _G.copy and _G.px(_G.copy, 1, 1)') === '2, 2 255,255,0,255', 'CreateEditableImageAsync from an EditableImage: a copy');
lua('_G.dot:Destroy()');
check(/destroyed/.test(ask('select(2, pcall(function() _G.dot:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(), 0) end))')) && ask('_G.px(_G.copy, 0, 0)') === '255,255,0,255', 'after Destroy its methods are errors; the copy is its own');
// EditableMesh (web/editable/mesh.js).
lua(`local AS = game:GetService("AssetService")
_G.m = AS:CreateEditableMesh()
local m = _G.m
_G.a = m:AddVertex(Vector3.new(0, 0, 0)) _G.b = m:AddVertex(Vector3.new(2, 0, 0)) _G.c = m:AddVertex(Vector3.new(2, 0, 2)) _G.d = m:AddVertex(Vector3.new(0, 0, 2))
_G.q = m:AddFace(_G.a, _G.d, _G.c, _G.b)
_G.t = m:AddTriangle(_G.b, _G.c, m:AddVertex(Vector3.new(4, 0, 1)))`);
check(ask('#_G.m:GetVertices(), #_G.m:GetFaces(), #_G.m:GetFaceVertices(_G.q), _G.m.FixedSize, _G.m:GetSize(), _G.m:GetCenter()') === '5 2 4 false 4, 0, 2 2, 0, 1', `vertices, a quad and a triangle; size and centre (${ask('#_G.m:GetVertices(), #_G.m:GetFaces(), _G.m:GetSize(), _G.m:GetCenter()')})`);
check(ask('_G.m:GetVertexFaceNormal(_G.b, _G.q) == _G.m:GetVertexFaceNormal(_G.b, _G.t), _G.m:GetVertexFaceUV(_G.c, _G.q) == _G.m:GetVertexFaceUV(_G.c, _G.t), _G.m:GetNormal(_G.m:GetFaceNormals(_G.q)[1]), _G.m:GetUV(_G.m:GetFaceUVs(_G.q)[1]), _G.m:GetColor(_G.m:GetFaceColors(_G.q)[1])') === 'true true 0, 1, 0 0, 0 1, 1, 1',
  'a shared vertex reuses its normal and UV; new ones: an automatic normal (up, from the faces), UV (0, 0), white');
check(ask('#_G.m:GetAdjacentVertices(_G.b), #_G.m:GetAdjacentFaces(_G.q), _G.m:FindClosestVertex(Vector3.new(1.9, 1, 0.1)) == _G.b, #_G.m:FindVerticesWithinSphere(Vector3.new(0, 0, 0), 2.1)') === '3 1 true 3', 'adjacency, the closest vertex, vertices within a sphere');
lua(`local f, p, bary, vs = _G.m:RaycastLocal(Vector3.new(0.5, 5, 1.5), Vector3.new(0, -10, 0)) _G.ray = { f, p, bary, vs }
local f2, p2 = _G.m:FindClosestPointOnSurface(Vector3.new(1, 3, 1)) _G.cp = { f2, p2 }`);
check(ask('_G.ray[1] == _G.q, _G.ray[2], #_G.ray[4], math.abs(_G.ray[3].X + _G.ray[3].Y + _G.ray[3].Z - 1) < 1e-6, _G.cp[1] == _G.q, _G.cp[2]') === 'true 0.5, 0, 1.5 3 true true 1, 0, 1',
  'RaycastLocal: the quad, the point, barycentric coordinates over three of its vertices; FindClosestPointOnSurface');
lua(`local uv = _G.m:AddUV(Vector2.new(1, 1)) local uvs = _G.m:GetFaceUVs(_G.t) uvs[1] = uv _G.m:SetFaceUVs(_G.t, uvs)
_G.m:SetPosition(_G.a, Vector3.new(0, 1, 0))
_G.m:Triangulate()`);
check(ask('#_G.m:GetFaces(), _G.m:GetVertexFaceUV(_G.b, _G.t) ~= _G.m:GetVertexFaceUV(_G.b, _G.q), _G.m:GetPosition(_G.a)') === '3 true 0, 1, 0', 'a UV seam (SetFaceUVs); SetPosition; Triangulate splits the quad');
lua(`_G.m:RemoveFace(_G.t) _G.removed = _G.m:RemoveUnused()`);
check(ask('#_G.m:GetFaces(), #_G.m:GetVertices(), #_G.removed > 0, _G.m:IdDebugString(_G.a)') === '2 4 true v1', 'RemoveFace leaves its vertices; RemoveUnused removes what no face uses; IdDebugString');
lua(`local ids = _G.m:BatchAdd(Enum.MeshAttribute.Vertex, { Vector3.new(9, 9, 9), Vector3.new(8, 8, 8) })
_G.bv = { _G.m:BatchGetValues(ids) }
_G.m:BatchSetValues(ids, { Vector3.new(1, 2, 3), Vector3.new(4, 5, 6) })
_G.bv2 = _G.m:BatchGetValues(ids)
_G.fa = _G.m:BatchGetFaceAttributes(Enum.MeshAttribute.Vertex, _G.m:GetFaces())`);
check(ask('#_G.bv[1], _G.bv[1][1], _G.bv2[2], #_G.fa, #_G.fa[1]') === '2 9, 9, 9 4, 5, 6 2 3', 'BatchAdd, BatchGetValues, BatchSetValues, BatchGetFaceAttributes');
lua(`_G.fixed = game:GetService("AssetService"):CreateEditableMeshAsync(Content.fromObject(_G.m))`);
frames(2);
check(ask('_G.fixed.FixedSize, #_G.fixed:GetFaces()') === 'true 2' && /fixed%-size|fixed.size/.test(ask('select(2, pcall(function() _G.fixed:AddVertex(Vector3.new()) end))')) && ask('pcall(function() _G.fixed:SetPosition(_G.fixed:GetVertices()[1], Vector3.new(1, 1, 1)) end)') === 'true',
  'CreateEditableMeshAsync from another mesh: a fixed-size copy (values change; nothing added)');
lua(`task.spawn(function() _G.mp = game:GetService("AssetService"):CreateMeshPartAsync(Content.fromObject(_G.m)) end)`);
frames(3);
check(ask('_G.mp and _G.mp.ClassName, _G.mp and _G.mp.Size == _G.m:GetSize(), _G.mp and _G.mp.MeshSize == _G.m:GetSize()') === 'MeshPart true true', `CreateMeshPartAsync(Content.fromObject(mesh)): a MeshPart at the mesh's size (${ask('_G.mp and _G.mp.Size, _G.m:GetSize()')})`);
check(/face/.test(ask('select(2, pcall(function() _G.m:AddFace(_G.a, _G.b) end))')), 'a face of 2 vertices is an error');
check(!out.some(l => l.startsWith('ERR ')), 'no script errors: ' + out.filter(l => l.startsWith('ERR ')).join(' | '));

console.log(fails ? fails + ' FAILED' : 'PASS');
process.exit(fails ? 1 : 0);
