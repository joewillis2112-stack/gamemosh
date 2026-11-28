-- Tools lab (runtime/tools.js): a Sword, a Wand (RequiresHandle, but no Handle) and a Spell (no Handle needed) in
-- StarterPack, and a Lantern lying in front of the spawn to be picked up. test/scenarios/tools.mjs uses them.
local base = Instance.new("Part")
base.Name = "Baseplate"; base.Size = Vector3.new(256, 4, 256); base.CFrame = CFrame.new(0, -2, 0); base.Anchored = true; base.Parent = workspace
local spawn = Instance.new("SpawnLocation")
spawn.Size = Vector3.new(6, 1, 6); spawn.CFrame = CFrame.new(0, 0.5, 12); spawn.Anchored = true; spawn.Parent = workspace
local function tool(name, parent, withHandle, size, color)
  local t = Instance.new("Tool"); t.Name = name
  if withHandle then
    local h = Instance.new("Part"); h.Name = "Handle"; h.Size = size; h.Color = color; h.CanCollide = false; h.Parent = t
  end
  t.Parent = parent
  return t
end
local sword = tool("Sword", game.StarterPack, true, Vector3.new(0.3, 0.3, 4), Color3.fromRGB(200, 200, 210))
sword.GripPos = Vector3.new(0, 0, -1.5); sword.GripForward = Vector3.new(-1, 0, 0); sword.GripRight = Vector3.new(0, 1, 0); sword.GripUp = Vector3.new(0, 0, 1) -- (the classic sword's grip)
sword.ToolTip = "A sword"
local guard = Instance.new("Part"); guard.Name = "Guard"; guard.Size = Vector3.new(1.2, 0.2, 0.2); guard.Color = Color3.fromRGB(120, 90, 40); guard.CanCollide = false; guard.CFrame = CFrame.new(0, 0, -0.5); guard.Parent = sword
local w = Instance.new("WeldConstraint"); w.Part0 = sword.Handle; w.Part1 = guard; w.Parent = sword.Handle
tool("Wand", game.StarterPack, false)
local spell = tool("Spell", game.StarterPack, false); spell.RequiresHandle = false
local lantern = tool("Lantern", workspace, true, Vector3.new(1, 1.5, 1), Color3.fromRGB(240, 200, 60))
lantern.Handle.CanCollide = true; lantern.Handle.CFrame = CFrame.new(0, 0.75, -6)
lantern.Grip = CFrame.new(0, -1.5, 0) * CFrame.Angles(math.rad(25), 0, 0)
-- An R15 NPC (a character, unanchored) to hold a tool: the scenario gives it a Sword.
local d = Instance.new("HumanoidDescription")
d.HeadColor = Color3.fromRGB(240, 200, 170); d.LeftArmColor = d.HeadColor; d.RightArmColor = d.HeadColor
d.TorsoColor = Color3.fromRGB(60, 90, 160); d.LeftLegColor = Color3.fromRGB(50, 50, 60); d.RightLegColor = d.LeftLegColor
Instance.new("BodyShape").Parent = d
local guard = game:GetService("Players"):CreateHumanoidModelFromDescriptionAsync(d, Enum.HumanoidRigType.R15)
guard.Name = "Guard"
guard:PivotTo(CFrame.new(-14, guard.HumanoidRootPart.Position.Y, 4))
guard.Parent = workspace
