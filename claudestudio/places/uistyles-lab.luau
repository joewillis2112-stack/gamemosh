-- UI styling lab (test/scenarios/gui-uistyles.mjs): a StyleSheet in ReplicatedStorage with a colour token, linked to a
-- ScreenGui by a StyleLink. Cards take their colour, size and rounded corners (a phantom UICorner) from the sheet; a
-- button turns to the accent on hover, over half a second; a label set by its script keeps its own colour.
local base = Instance.new("Part")
base.Name = "Baseplate" base.Anchored = true base.Size = Vector3.new(256, 4, 256) base.Position = Vector3.new(0, -2, 0)
base.Color = Color3.fromRGB(91, 93, 105) base.Parent = workspace
local spawn = Instance.new("SpawnLocation")
spawn.Anchored = true spawn.Size = Vector3.new(8, 1, 8) spawn.Position = Vector3.new(0, 0.5, 0) spawn.Parent = workspace

local sheet = Instance.new("StyleSheet")
sheet.Name = "LabSheet"
sheet:SetAttribute("Accent", Color3.fromRGB(240, 96, 72))
sheet:SetAttribute("Paper", Color3.fromRGB(246, 241, 232))
sheet.Parent = game:GetService("ReplicatedStorage")
local function rule(selector, props)
  local r = Instance.new("StyleRule")
  r.Selector = selector
  r:SetProperties(props)
  r.Parent = sheet
  return r
end
rule("Frame.Card", { BackgroundColor3 = "$Paper", Size = UDim2.fromOffset(220, 90), BorderSizePixel = 0 })
rule("Frame.Card::UICorner", { CornerRadius = UDim.new(0, 18) })
rule("TextButton.Btn", { BackgroundColor3 = Color3.fromRGB(60, 60, 70), TextColor3 = Color3.new(1, 1, 1), Size = UDim2.fromOffset(160, 50), BorderSizePixel = 0 })
local hover = rule(".Btn:Hover", { BackgroundColor3 = "$Accent" })
hover:SetPropertyTransition("BackgroundColor3", TweenInfo.new(0.5, Enum.EasingStyle.Linear))
rule("TextLabel", { TextColor3 = "$Accent", BackgroundTransparency = 1, Size = UDim2.fromOffset(240, 40) })

local gui = Instance.new("ScreenGui") gui.Name = "Styled"
local link = Instance.new("StyleLink") link.StyleSheet = sheet link.Parent = gui
local card = Instance.new("Frame") card.Name = "Card" card:AddTag("Card") card.Position = UDim2.fromOffset(24, 24) card.Parent = gui
local btn = Instance.new("TextButton") btn.Name = "Go" btn:AddTag("Btn") btn.Text = "Go" btn.AutoButtonColor = false btn.Position = UDim2.fromOffset(24, 140) btn.Parent = gui
local note = Instance.new("TextLabel") note.Name = "Note" note.Text = "styled" note.Position = UDim2.fromOffset(24, 210) note.Parent = gui
local own = Instance.new("TextLabel") own.Name = "Own" own.Text = "its own" own.TextColor3 = Color3.fromRGB(20, 120, 220) own.Position = UDim2.fromOffset(24, 250) own.Parent = gui
gui.Parent = game:GetService("StarterGui")
print("styles lab ready")
