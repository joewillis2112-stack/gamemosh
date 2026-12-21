-- StarterCharacter lab: StarterPlayer holds a StarterCharacter (a robot built of parts, R6-style joints), so every
-- spawned character is a copy of it, drawn as its own parts (test/scenarios/startercharacter.mjs).
local TEAL, CORAL, INK, PAPER = Color3.fromRGB(46, 139, 135), Color3.fromRGB(227, 107, 69), Color3.fromRGB(42, 36, 32), Color3.fromRGB(251, 246, 236)

local base = Instance.new("Part")
base.Name = "Baseplate" base.Size = Vector3.new(256, 20, 256) base.Position = Vector3.new(0, -10, 0) base.Anchored = true
base.Color = Color3.new(0.46, 0.49, 0.43) -- sage (OURS)
base.Parent = workspace
local spawn = Instance.new("SpawnLocation") spawn.Size = Vector3.new(6, 1, 6) spawn.Position = Vector3.new(0, 0.5, 0) spawn.Anchored = true spawn.Duration = 0 spawn.Color = PAPER spawn.Parent = workspace

local SP = game:GetService("StarterPlayer")
SP.CharacterWalkSpeed = 20
game:GetService("Players").RespawnTime = 1

local robot = Instance.new("Model") robot.Name = "StarterCharacter"
local function part(name, size, pos, color)
  local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = CFrame.new(pos) p.Color = color p.TopSurface = Enum.SurfaceType.Smooth p.BottomSurface = Enum.SurfaceType.Smooth p.Parent = robot return p
end
local root = part("HumanoidRootPart", Vector3.new(2, 2, 1), Vector3.new(0, 3.5, 40), PAPER) root.Transparency = 1 root.CanCollide = false
local torso = part("Torso", Vector3.new(2.4, 2, 1.4), Vector3.new(0, 3.5, 40), TEAL)
local head = part("Head", Vector3.new(1.6, 1.4, 1.4), Vector3.new(0, 5.2, 40), PAPER)
local eye = part("Eye", Vector3.new(1, 0.3, 0.1), Vector3.new(0, 5.3, 39.25), CORAL) eye.Material = Enum.Material.Neon
local ra = part("Right Arm", Vector3.new(0.8, 2, 0.8), Vector3.new(1.6, 3.5, 40), INK)
local la = part("Left Arm", Vector3.new(0.8, 2, 0.8), Vector3.new(-1.6, 3.5, 40), INK)
local rl = part("Right Leg", Vector3.new(0.9, 2.5, 0.9), Vector3.new(0.6, 1.25, 40), INK)
local ll = part("Left Leg", Vector3.new(0.9, 2.5, 0.9), Vector3.new(-0.6, 1.25, 40), INK)
local function motor(name, p0, p1)
  local j = Instance.new("Motor6D") j.Name = name j.Part0 = p0 j.Part1 = p1 j.C0 = p0.CFrame:ToObjectSpace(p1.CFrame) j.Parent = p0 return j
end
motor("RootJoint", root, torso) motor("Neck", torso, head)
-- The limbs on R6's joint frames (each turns about its joint's Z, across the body), placed for this robot's sizes.
local R = CFrame.new(0, 0, 0, 0, 0, 1, 0, 1, 0, -1, 0, 0)
local RL = CFrame.new(0, 0, 0, 0, 0, -1, 0, 1, 0, 1, 0, 0)
local function limb(name, p1, c0, c1)
  local j = Instance.new("Motor6D") j.Name = name j.Part0 = torso j.Part1 = p1 j.C0 = c0 j.C1 = c1 j.Parent = torso return j
end
limb("Right Shoulder", ra, CFrame.new(1.2, 0.5, 0) * R, CFrame.new(-0.4, 0.5, 0) * R)
limb("Left Shoulder", la, CFrame.new(-1.2, 0.5, 0) * RL, CFrame.new(0.4, 0.5, 0) * RL)
limb("Right Hip", rl, CFrame.new(0.6, -1, 0) * R, CFrame.new(0, 1.25, 0) * R)
limb("Left Hip", ll, CFrame.new(-0.6, -1, 0) * RL, CFrame.new(0, 1.25, 0) * RL)
local w = Instance.new("Weld") w.Part0 = head w.Part1 = eye w.C0 = head.CFrame:ToObjectSpace(eye.CFrame) w.Parent = head
local hum = Instance.new("Humanoid") hum.WalkSpeed = 5 hum.Parent = robot
robot.PrimaryPart = root
robot.Parent = SP
print("lab ready")
