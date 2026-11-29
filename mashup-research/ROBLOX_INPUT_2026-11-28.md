# Roblox input: UserInputService, InputObject, GuiObject input events (2026-11-28) [Studio]

Sources: creator-docs reference YAML (clone at `/tmp/claude-0/apisrc/cdocs`, CC-BY-4.0): classes/UserInputService.yaml,
InputObject.yaml, GuiObject.yaml; enums/UserInputState.yaml, UserInputType.yaml, MouseBehavior.yaml. Enum values and
defaults: Roblox-Client-Tracker Full-API-Dump.json (v0.719). Roblox's own camera scripts (Roblox-Client-Tracker,
branch roblox, `scripts/PlayerScripts/StarterPlayerScripts/PlayerModule.module/CameraModule/`: CameraInput.lua,
BaseCamera.lua, ClassicCamera.lua, CameraUtils.lua, CameraModule.lua; fetched 2026-11-28, copies in /tmp/claude-0/rct).
Quotes exact.

## Stated
- InputObject: "Once created at the beginning of an input, the same object persists and is updated until the input
  ends." Position: "For mouse and touch input, this is the screen position of the mouse/touch ... The inset applied to
  GUI elements (such as from the top bar) is accounted for in the position. For the mouse wheel input, the Z component
  describes whether the wheel was moved forward (positive number), backwards (negative number)". MouseButton1/2
  objects from InputBegan "will not have its Delta or Position updated once created, except for when the mouse input
  ends"; touch objects "will have their delta and position updated every frame throughout their lifetime".
- InputBegan "does not capture mouse wheel movements".
- GetMouseLocation: "relative to the top-left corner. This does not account for the Enum.ScreenInsets".
- GetMouseDelta: "only if the mouse has been locked using the MouseBehavior property; otherwise the returned
  Vector2 values will be 0."
- MouseBehavior: Default "moves freely", LockCenter "locked and cannot move from the center", LockCurrentPosition
  "locked and cannot move from its current position ... at the time of locking". "if the mouse is locked, InputChanged
  will still fire when the player moves the mouse and will pass in the delta that the mouse attempted to move by."
- MouseDeltaSensitivity: maximum 10, minimum 0; at 0 "all parameters and properties indicating the change in mouse
  position will return 0".
- JumpRequest: "fires when there is a jump request from the client, for example when the client presses the spacebar
  or jump button on mobile ... fires multiple times for a single jump request".
- GetStringForKeyCode: QWERTY Q "Q", W "W", Equals "=", At "2" ("because @ is typed with Shift 2"); Abbreviated gives
  e.g. "LCtrl", "Bksp", "Esc".
- KeyCode 0 is `None`, legacy name `Unknown` (dump). ContextActionPriority Medium 2000 has the legacy name `Default`.
- GuiObject.InputBegan: "fires when a user begins interacting with the GuiObject via a Human-Computer Interface device
  (Mouse button down, touch begin, keyboard button down, etc)". MouseEnter "fires even when the GUI element renders
  beneath another element". MouseMoved's x, y are "screen coordinates that include" the inset (AbsolutePosition is
  "measured inside the screen's GUI inset").
- GuiObject.Active: "whether the GuiObject will sink input to 3D space, such as underlying models with a
  ClickDetector"; InputBegan/Changed/Ended "work as normal no matter the value of this property".

## From Roblox's camera scripts
- CameraInput.getRotation adds `mouseState.Movement` (every MouseMovement InputObject's Delta, set in inputChanged
  with no condition) times ROTATION_SPEED_MOUSE = Vector2.new(1, 0.77) * math.rad(0.5); ClassicCamera:Update applies
  getRotation every frame. The default camera turns with the mouse only while it is locked, so a free mouse's
  MouseMovement Delta must read 0 (INFERRED; it agrees with GetMouseDelta's docs).
- CameraModule:Update calls BaseCamera:UpdateMouseBehavior every frame: first person or mouse-lock mode ->
  CameraUtils.setMouseBehaviorOverride(LockCenter); else while rotation is activated (right button held: panInputCount)
  -> setMouseBehaviorOverride(LockCurrentPosition); else restoreMouseBehavior. setOverride saves the current value
  unless it is the last override; restore puts the saved one back only if the current value is still the override.
- The right button only counts when not sunk: `MouseButton2 and not sunk then incPanInputCount()`.

## Ours (marked OURS in the code)
- gameProcessedEvent: true for a key while a TextBox has the keyboard or the menu is open, and for a press, move or
  wheel over the page's own UI (GUI buttons, TextBoxes, Active frames, the hotbar, the menu, the jump button) or a touch
  in the thumbstick zone (Roblox's TouchGui sinks it).
- Keys reach the GuiObjects under the mouse (GuiObject.InputBegan/Ended); GUI events for objects under the pointer at
  the time (not the object a drag began on); rotation and clipping ignored in the hit test; BillboardGui/SurfaceGui
  contents get none.
- JumpRequest once per press. TouchTap: let go within 0.5 s and 10 px. A touch device reports no keyboard or mouse.
- The browser's pointer lock is asked for when a script (or first person) locks the mouse, and again on the next press
  in the view; the right-drag override doesn't lock it. GetStringForKeyCode assumes US QWERTY.
