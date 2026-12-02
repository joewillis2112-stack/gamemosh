-- Glass and ForceField lab (runtime/world.js glassLook, ForceFieldLook): see-through Glass panes refracting striped blocks and a ball
-- behind them, at Transparency 0 (solid gloss), 0.3, 0.6 and 0.9, one tinted; a ForceField ball and box beside.
local base = Instance.new("Part")
base.Name = "Baseplate" base.Anchored = true base.Size = Vector3.new(256, 20, 256) base.Position = Vector3.new(0, -10, 0)
base.Color = Color3.fromRGB(91, 93, 105) base.Parent = workspace
local spawn = Instance.new("SpawnLocation")
spawn.Anchored = true spawn.Size = Vector3.new(8, 1, 8) spawn.Position = Vector3.new(0, 0.5, -10) spawn.Parent = workspace
local function part(name, size, pos, color, material, props)
  local p = Instance.new("Part")
  p.Name = name p.Anchored = true p.Size = size p.Position = pos p.Color = color
  if material then p.Material = material end
  for k, v in pairs(props or {}) do p[k] = v end
  p.Parent = workspace
  return p
end
-- Behind the glass: stripes and a ball, so bending shows.
for i = 0, 7 do
  part("Stripe" .. i, Vector3.new(2, 10, 1), Vector3.new(-14 + i * 4, 5, 28), i % 2 == 0 and Color3.fromRGB(227, 107, 69) or Color3.fromRGB(43, 140, 130))
end
part("Ball", Vector3.new(5, 5, 5), Vector3.new(2, 3, 24), Color3.fromRGB(240, 200, 80), nil, { Shape = Enum.PartType.Ball })
-- The panes.
local t = { 0, 0.3, 0.6, 0.9 }
for i, tr in ipairs(t) do
  part("Glass" .. tr, Vector3.new(6.5, 8, 0.6), Vector3.new(-12 + (i - 1) * 7.5, 4, 18), Color3.fromRGB(200, 225, 235), Enum.Material.Glass, { Transparency = tr })
end
part("TintedGlass", Vector3.new(6, 6, 6), Vector3.new(16, 3, 22), Color3.fromRGB(120, 200, 150), Enum.Material.Glass, { Transparency = 0.5, Shape = Enum.PartType.Ball })
-- ForceField.
part("FieldBall", Vector3.new(7, 7, 7), Vector3.new(-20, 3.5, 8), Color3.fromRGB(255, 160, 90), Enum.Material.ForceField, { Shape = Enum.PartType.Ball })
part("FieldBox", Vector3.new(5, 6, 5), Vector3.new(-20, 3, 0), Color3.fromRGB(120, 200, 255), Enum.Material.ForceField, { Transparency = 0.3 })
print("glass lab loaded")
