# ContextActionService (2026-11-29) [Studio]

Source: creator-docs reference YAML (clone at `/tmp/claude-0/apisrc/cdocs`), classes/ContextActionService.yaml; API
dump v0.719 (Enum.ContextActionPriority Low 1000, Medium/Default 2000, High 3000; Enum.ContextActionResult Sink 0,
Pass 1). The page now says BindAction and its family "aren't recommended for new work and are planned for
deprecation" in favour of the Input Action System (InputContext, InputAction, InputBinding: not built here).

## Stated
- "If two actions are bound to the same input, the most recently bound will take priority. When the most recent action
  is unbound, the one bound before that takes control again."
- Handler arguments: (actionName, UserInputState, InputObject). "Cancel is sent if some input was in progress and
  another action bound over that in-progress input, or if the in-progress bound action was unbound"; with Cancel the
  InputObject is "Enum.KeyCode.Unknown and Enum.UserInputType.None".
- Returning Pass calls the next most recently bound handler; "Anything other than Pass will be treated as ...Sink,
  including nil. It will also sink if the callback is yielded."
- BindActionAtPriority: "the higher priority function is called regardless of the order"; BindAction uses Default,
  2000 ("Priority level will still be included even if BindActionAtPriority wasn't used - by default it will be 2000").
- Inputs: Enum.KeyCode, Enum.UserInputType or Enum.PlayerActions.
- Touch buttons (createTouchButton, TouchEnabled devices): ScreenGui "ContextActionGui" in PlayerGui, Frame
  "ContextButtonFrame" inside, ImageButtons there; "A maximum of 7 touch buttons". SetTitle sets a TextLabel's Text in
  the button, SetImage an ImageLabel's Image, SetPosition the button's Position; each does nothing (no error) when
  there's no button. SetDescription only stores text.
- GetBoundActionInfo keys: stackOrder, priorityLevel, createTouchButton, inputTypes, description†, title†, image†
  († nil unless set). GetAllBoundActionInfo maps names to those. UnbindAction doesn't error for an unknown name.
- LocalToolEquipped / LocalToolUnequipped: a Tool added to / removed from the local player's Character.
- GetCurrentLocalToolIcon: the equipped Tool's TextureId, or nil.
- The docs say WASD may already be bound by "default character movement scripts" and the camera script can "steal
  right-click input".

## Ours
- Written in Luau (luau/lib_callbacks.h): functions can't cross the binding. The engine records which inputs are
  bound (__SetBound) and runtime/input.js hands those to the Luau side (__Input); UserInputService's
  InputBegan/Changed/Ended then fire from there (UserInputService.__FireInput), gameProcessedEvent true when an action
  sank the input. Unbound inputs take the old direct path.
- The action that sank an input's Begin hears its Change and End; a Change with no Begin (mouse movement) runs the
  stack.
- Inputs the page's own UI took (typing in a TextBox, the menu) reach no action.
- A key an action sank doesn't move the character (runtime/controls.js asks input.casSunk), standing in for Roblox's
  movement being itself a bound action that a newer binding outranks.
- PlayerActions map to the default keys: CharacterForward W / Up, CharacterBackward S / Down, CharacterLeft A,
  CharacterRight D, CharacterJump Space.
- The touch buttons' look (a dark round button ringed in white, white title) and their seven places beside the jump
  button; BindActivate / UnbindActivate are kept but do nothing; GetButton doesn't yield.
