# Roblox Tools (2026-11-28) [Studio]

Sources: creator-docs reference YAML (the clone at `/tmp/claude-0/apisrc/cdocs`, commit 5a56d0d, CC-BY-4.0):
classes/Tool.yaml, BackpackItem.yaml, Backpack.yaml, Humanoid.yaml; and the guide
https://create.roblox.com/docs/players/tools (read 2026-11-28). Quotes are exact; anything else is marked.

## Stated
- Tool: "an object that a Humanoid object can equip. For players, they are stored in a Backpack object parented to a
  Player object. In-experience, players may have multiple tools which appear as icons at the bottom of the screen.
  Equipping a tool moves it from the Backpack and into a Player.Character model in the Workspace. By default, tools
  are held in the right hand and have a handle in them, which is a BasePart named Handle inside (although one isn't
  required if Tool.RequiresHandle is false)."
- Guide: "one part of the tool needs to be named Handle. This is where the tool will attach to the character model's
  RightHand body part (R15) or Right Arm part (R6)." "The tool's Grip property is a CFrame which specifies how the tool
  is positioned and oriented relative to the character holding it." Example: a lantern with "Grip.Position of
  (0, -1.5, 0) and Grip.Orientation of (25, 0, 0)".
- Guide, pickup: "Collected tools will be automatically equipped and added to the player's inventory (you do not need
  to add extra collision detection for characters to grab the tool)." "If you anchor the tool in 3D space, player
  characters will get stuck in place when they pick up or equip the tool."
- Guide, equipping: "the player can equip the tool by clicking its inventory icon or by pressing the associated hotkey
  such as 1 or 2." "tools are copied to the player's inventory (Backpack) in the order they were added to StarterPack."
- CanBeDropped: "If true, when the backspace button is pressed, the tool will be parented to Workspace and removed from
  the player's Backpack. If false, nothing will happen when backspace is pressed, and the tool will remain equipped."
- Enabled false: "prevents the tool from being activated or deactivated by the Tool:Activate() and Tool:Deactivate()
  methods, and it prevents the Tool.Activated and Tool.Deactivated events from firing."
- ManualActivationOnly true: "the tool will only fire Tool.Activated when Tool:Activate() is called"; false: "mouse
  clicks (when the tool is equipped) will also fire Tool.Activated."
- RequiresHandle: "When set to true, the tool will function only with a handle." Equipped/Unequipped: "this event does
  not fire when Tool.RequiresHandle is enabled and no handle is present."
- Activated: "fires when the player clicks while the Tool is equipped. It is not fired if the Ctrl key is pressed
  during the click." Guide: "Fires when the player starts activating the tool (clicks, taps, or presses the back-right
  trigger on a gamepad)." Deactivated: "Fires when the player stops the activation input (releases the button or
  touch)."
- Tool:Activate: "The tool must be equipped for this function to work."
- Grip: GripPos, GripForward ("R02, R12, R22"), GripRight ("R00, R10, R20"), GripUp ("R01, R11, R21") are views of it.
- Humanoid:EquipTool: "will first automatically unequip all Tools that it currently has equipped".
  UnequipTools: "The unequipped Tool will be parented to the Backpack of the Player ... this method only works on
  Humanoids with a corresponding Player".
- Backpack: on spawn "the contents of StarterPack and the player's StarterGear clone to Backpack"; on death it is
  replaced and filled again.
- BackpackItem.TextureId: "If this property is left blank, the Backpack GUI will display the name of the tool instead."

## Not stated (ours, marked OURS in the code)
- The RightGrip weld's C0 (here R6 CFrame.new(0, -1, 0) * CFrame.Angles(-pi/2, 0, 0), R15 the RightGripAttachment's
  place turned the same way: from memory of Roblox's characters, UNSURE). GripForward: the reference says "the R02,
  R12, and R22 values", but taken literally the classic sword's grip (GripForward (-1, 0, 0), GripRight (0, 1, 0),
  GripUp (0, 0, 1), remembered) is a reflection, not a rotation; as the column negated (the LookVector) it's a
  rotation, and a new Tool's GripForward reads (0, 0, -1) (remembered too). So GripForward is the Grip's LookVector
  here (UNSURE), and a new Tool's Grip is identity.
- What touching counts as for a pickup (here the Handle's box meeting the character's), whether a held tool goes to
  the Backpack when another is picked up (here: yes, the new one is equipped), whether NPCs pick tools up (here: no).
- Touch activation: here a touch on the view (not the stick, the jump button or a GUI) activates at its start and
  deactivates at its end.
- The hold and the swings, from memory of Roblox's classic Animate script (not found in Roblox-Client-Tracker at the
  guessed path): when the character holds a Tool with a Handle, "toolnone" (R6: RightShoulder.DesiredAngle = 1.57);
  a StringValue named "toolanim" in the tool is read, removed (Parent = nil), and its Value plays: "Slash"
  (RightShoulder.MaxVelocity 0.5, DesiredAngle 0) or "Lunge" (RightShoulder and RightHip 1.57, LeftShoulder and
  LeftHip 1.0, MaxVelocity 0.5), for toolAnimTime 0.3 s, then "None" again; the shoulders' usual MaxVelocity 0.15.
  UNSURE throughout.
- Mouse (classes/Mouse.yaml): X and Y "in pixels relative to the top left corner, under the topbar"; Hit "the point of
  intersection between the mouse's internal Ray ... and an object"; "The mouse's internal ray extends for 1,000 studs.
  If the mouse is not pointing at an object ... this property will be 1,000 studs away from the CurrentCamera"; its
  orientation the ray's, without the camera's roll; Target nil over the sky; TargetFilter and its descendants ignored;
  TargetSurface "set to 'Right'" when nothing is hit.

## The hotbar: Roblox's own CoreScript
Roblox-Client-Tracker `scripts/CoreScripts/Modules/BackpackScript.lua` (branch roblox, fetched 2026-11-28; a copy in
/tmp/claude-0/rct): ICON_SIZE 60, ICON_BUFFER 5, BACKGROUND_COLOR (31, 31, 31), slotFadeLocked 0.5, SLOT_EQUIP_COLOR
(90, 142, 233), SLOT_EQUIP_THICKNESS 0.1, TOOLTIP_HEIGHT 16, TOOLTIP_BUFFER 6, TOOLTIP_OFFSET -25, tooltip background
(0.4, 0.4, 0.4); HOTBAR_SLOTS_FULL 10, HOTBAR_SLOTS_MINI 3 when "UserInputService.TouchEnabled and
GuiService:GetScreenResolution().X < HOTBAR_SLOTS_WIDTH_CUTOFF" (1024); HotbarFrame.Position (0.5, -w/2, 1, -h);
slot:Readjust centres the filled slots; numbers "1-9 and 0 (zero is always last slot when > 10 total)", shown when
KeyboardEnabled; ToolName in SourceSans Size14, white, wrapped; slot:Select equips (tool.Parent = Character after
UnequipAllTools) or, if equipped, Humanoid:UnequipTools(); hotkeys pass through "when not typing into a TextBox and not
disabled (except for the Drop key)"; ` (Backquote) opens the inventory.
