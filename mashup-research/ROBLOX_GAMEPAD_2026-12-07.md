# Roblox gamepad defaults (2026-12-07) [Studio]

For Claude Studio's gamepad support (`claudestudio/web/runtime/gamepad.js`). Read from the Roblox docs and from the PlayerModule and
CoreScripts mirror (MaximumADHD/Roblox-Client-Tracker, branch `roblox`), through one fetch. Short quotes; "unverified" where the
fetch only summarised.

Sources:
- https://create.roblox.com/docs/input/gamepad
- .../PlayerModule.module/ControlModule/Gamepad.lua
- .../PlayerModule.module/CameraModule/CameraInput.lua
- .../CoreScripts/Modules/BackpackScript.lua (read verbatim to about two thirds; the rest only summarised)

## Moving and jumping (Gamepad.lua)
- `local thumbstickDeadzone = 0.2`, applied as `if inputObject.Position.magnitude > thumbstickDeadzone then`; else no movement.
- `self.moveVector = Vector3.new(inputObject.Position.X, 0, -inputObject.Position.Y)`: Thumbstick1's Position.Y is up (+Y forward),
  not rescaled past the deadzone.
- Jump: ButtonA (`"jumpAction" ... Enum.KeyCode.ButtonA`), held: `self.isJumping = (inputState == Enum.UserInputState.Begin)`.
- Tools: `ContextActionService:BindActivate(self.activeGamepad, Enum.KeyCode.ButtonR2)`.
- The active gamepad: the lowest connected Gamepad value (`GetHighestPriorityGamepad`); input from others passes.

## Camera (CameraInput.lua)
- `"RbxCameraThumbstick" ... Enum.KeyCode.Thumbstick2`.
- `local ROTATION_SPEED_GAMEPAD = Vector2.new(1, 0.77)*math.rad(4) * 60 -- (rad/s)`
- `kGamepad = gamepadState.Thumbstick2 * UserGameSettings.GamepadCameraSensitivity * dt`, then times ROTATION_SPEED_GAMEPAD;
  Y times `UserGameSettings:GetCameraYInvertValue()`.
- Curve per axis: `K_CURVATURE = 2`, `K_DEADZONE = 0.1`; `fDeadzone = (|x| - K_DEADZONE)/(1 - K_DEADZONE)`,
  `fCurve = (exp(K_CURVATURE*fDeadzone) - 1)/(exp(K_CURVATURE) - 1)`, result `sign(x)*clamp(fCurve, 0, 1)`; stored as
  `Vector2.new(curve(X), -curve(Y))`.
- Zoom: ButtonR3 (`"RbxCameraGamepadZoom"`) fires `gamepadZoomPress` on Begin; its handler (the step) isn't in this file. UNSURE.
- ButtonL3 (camera reset) only in VR.

## Hotbar (BackpackScript.lua, verbatim part)
- `ContextActionService:BindAction("RBXHotbarEquip", changeToolFunc, false, Enum.KeyCode.ButtonL1, Enum.KeyCode.ButtonR1)`:
  L1 moves the selection -1, R1 +1; handled after `local maxEquipDeltaTime = 0.06`, and L1 with R1 inside it unequips all tools.
- Unverified (summary only): ButtonB and ButtonStart close the inventory; ButtonX removes the selected hotbar slot.

## Not found
- Which button opens the menu, and the GUI selection toggle: not in the fetched files.
- Whether L2/R2 report their analog travel (Position.Z): no fetched code reads it. OURS: Position.Z is the trigger's travel.
- Whether thumbsticks fire InputBegan/InputEnded as well as InputChanged: the scripts bind them through ContextActionService.
