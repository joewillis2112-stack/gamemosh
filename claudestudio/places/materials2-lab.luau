-- Materials lab 2: the materials added on 2026-11-30 (ambientCG CC0; CrackedLava ours, tools/gen-materials.py), one
-- 6-stud cube of each on a slab of the same (and Glass, glossy, and ForceField, our glow; both untextured), coloured as builders typically colour them. Rows at z = 20, 40, 60, 80.
local base = Instance.new("Part")
base.Name = "Baseplate" base.Anchored = true base.Size = Vector3.new(256, 20, 256) base.Position = Vector3.new(0, -10, 0)
base.Color = Color3.fromRGB(91, 93, 105) base.Parent = workspace
local spawn = Instance.new("SpawnLocation")
spawn.Anchored = true spawn.Size = Vector3.new(8, 1, 8) spawn.Position = Vector3.new(0, 0.5, -10) spawn.Parent = workspace
local mats = {
  { "Slate", Color3.fromRGB(90, 95, 100) }, { "Rock", Color3.fromRGB(120, 115, 110) }, { "Basalt", Color3.fromRGB(70, 68, 72) },
  { "Sandstone", Color3.fromRGB(200, 160, 110) }, { "Limestone", Color3.fromRGB(215, 205, 180) }, { "CrackedLava", Color3.fromRGB(210, 90, 40) },
  { "Pavement", Color3.fromRGB(150, 150, 150) }, { "Foil", Color3.fromRGB(200, 200, 205) }, { "LeafyGrass", Color3.fromRGB(80, 140, 60) },
  { "Snow", Color3.fromRGB(240, 245, 250) }, { "Mud", Color3.fromRGB(100, 75, 55) }, { "Ground", Color3.fromRGB(120, 95, 70) },
  { "Asphalt", Color3.fromRGB(70, 70, 72) }, { "Salt", Color3.fromRGB(230, 228, 220) }, { "Glacier", Color3.fromRGB(180, 220, 240) },
  { "Cardboard", Color3.fromRGB(190, 150, 100) }, { "Carpet", Color3.fromRGB(150, 60, 60) }, { "CeramicTiles", Color3.fromRGB(230, 230, 225) },
  { "ClayRoofTiles", Color3.fromRGB(180, 90, 60) }, { "RoofShingles", Color3.fromRGB(80, 80, 85) }, { "Leather", Color3.fromRGB(110, 70, 45) },
  { "Plaster", Color3.fromRGB(225, 220, 210) }, { "Rubber", Color3.fromRGB(40, 40, 42) }, { "Glass", Color3.fromRGB(180, 210, 230) }, { "ForceField", Color3.fromRGB(90, 200, 255) },
}
for i, m in ipairs(mats) do
  local row, col = (i - 1) // 6, (i - 1) % 6
  local x, z = -35 + col * 14, 20 + row * 20
  local slab = Instance.new("Part")
  slab.Name = m[1] .. "Slab" slab.Anchored = true slab.Size = Vector3.new(12, 1, 12) slab.Position = Vector3.new(x, 0.5, z)
  slab.Material = Enum.Material[m[1]] slab.Color = m[2] slab.Parent = workspace
  local cube = Instance.new("Part")
  cube.Name = m[1] cube.Anchored = true cube.Size = Vector3.new(6, 6, 6) cube.Position = Vector3.new(x, 4, z)
  cube.Material = Enum.Material[m[1]] cube.Color = m[2] cube.Parent = workspace
end
