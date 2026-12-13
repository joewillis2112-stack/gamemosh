# EditableImage and EditableMesh (2026-12-12) [Studio]

Research for batch 15. Source: the local reference copy (`/tmp/claude-0/apisrc/cdocs`: classes/EditableImage.yaml,
EditableMesh.yaml, AssetService.yaml). Found by `tools/api-gaps.mjs`: AssetService's CreateEditableImage(Async) and
CreateEditableMesh(Async) are missing, and neither class exists.

## EditableImage
- Made by `AssetService:CreateEditableImage({ Size = Vector2 })` (512x512 by default; nil when the memory budget is out)
  or `CreateEditableImageAsync(content, options)` (from an image).
- Shown through any image Content property: `ImageLabel.ImageContent = Content.fromObject(img)`, `MeshPart.TextureContent`
  and others. Coordinates from the top left, (0, 0) to (Size.X - 1, Size.Y - 1).
- Members:
  - Size;
  - DrawCircle, DrawLine and DrawRectangle (Color3 plus transparency, ImageCombineType, AntiAliasing, ImageAlphaType);
  - DrawImage and DrawImageTransformed (position, scale, rotation, options);
  - ReadPixelsBuffer and WritePixelsBuffer (RGBA bytes in a Luau buffer: alpha, not transparency);
  - Destroy;
  - DrawImageProjected and SampleImageProjected (through an EditableMesh: later).
- "Only a single EditableImage can be updated per frame on the display side" (Roblox's limit; ours can be looser).

## EditableMesh
- Made by `CreateEditableMesh(options)` (empty) or `CreateEditableMeshAsync(content | EditableMesh, options)`. FixedSize by
  default when loaded: data can change, not be added or removed. Shown by `AssetService:CreateMeshPartAsync(Content.fromObject(mesh))`
  (or MeshContent).
- About 100 members:
  - vertices, faces (triangles and quads), normals, UVs, colours (with alpha), per-corner attribute ids;
  - batches (BatchAdd, BatchGet*, BatchSet*, BatchRemove);
  - queries: RaycastLocal, FindClosestPointOnSurface, FindClosestVertex, FindVerticesWithinSphere, adjacency, GetCenter
    and GetSize;
  - MergeVertices, RemoveUnused, Triangulate, IdDebugString;
  - bones and skinning, FACS poses.
- IDs are int64 (opaque).

## Plan
1. The binding: a Luau `buffer` crosses to JS as a Uint8Array and back (`luau/binding.cpp`, `web/luau.js`). Nothing does
   that yet.
2. EditableImage: an RGBA Uint8ClampedArray with the draw calls done by our own code (no canvas, so node tests work).
   Shown in the GUI through a canvas `putImageData`, refreshed when it changes; on parts as a Babylon RawTexture.
3. EditableMesh: indexed geometry with per-corner attributes. Shown through the MeshData path (`web/modeling/`, Studio's
   own editable mesh already drawn and collided); its queries in JS. Bones and FACS last.
4. CreateMeshPartAsync with an object Content, and CreateEditableMeshAsync from a MeshPart's mesh or another EditableMesh.

Look rule: these are scriptable capabilities that draw whatever a game draws; nothing of ours looks like Roblox.
