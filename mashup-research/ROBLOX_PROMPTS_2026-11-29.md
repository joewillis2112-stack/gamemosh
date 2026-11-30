# ProximityPrompt and ProximityPromptService (2026-11-29) [Studio]

Sources: creator-docs reference YAML (`/tmp/claude-0/apisrc/cdocs`), classes/ProximityPrompt.yaml and
ProximityPromptService.yaml; API dump v0.719; Roblox's default prompt UI, Roblox-Client-Tracker
`scripts/CoreScripts/CoreScripts/ProximityPrompt.lua` at cb94b7e6 (the commit before ef54b101, v0.719), fetched with
a blobless clone and `git show`. A copy is in the session scratchpad (rct/ProximityPrompt.lua).

## The class (dump defaults)
ActionText "Interact", AutoLocalize true, ClickablePrompt true, Enabled true, Exclusivity OnePerButton,
GamepadKeyCode ButtonX, HoldDuration 0, KeyboardKeyCode E, MaxActivationDistance 10, MaxIndicatorDistance 0,
ObjectText "", RequiresLineOfSight true, RootLocalizationTable nil, Style Default, UIOffset (0, 0). Methods
InputHoldBegin / InputHoldEnd. Events IndicatorHidden, IndicatorShown, PromptButtonHoldBegan(player),
PromptButtonHoldEnded(player), PromptHidden, PromptShown(inputType), TriggerEnded(player), Triggered(player).
Enums: ProximityPromptExclusivity OnePerButton 0, OneGlobally 1, AlwaysShow 2; ProximityPromptInputType Keyboard 0,
Gamepad 1, Touch 2; ProximityPromptStyle Default 0, Custom 1.
Service: Enabled true, MaxIndicatorsVisible 16 (clamped 0..64), MaxPromptsVisible 16; events IndicatorHidden(prompt),
IndicatorShown(prompt), PromptButtonHoldBegan(prompt, player), PromptButtonHoldEnded(prompt, player),
PromptHidden(prompt), PromptShown(prompt, inputType), PromptTriggerEnded(prompt, player), PromptTriggered(prompt, player).

## Stated behaviour
- Works under a BasePart, an Attachment, or a Model with PrimaryPart, in the Workspace; the UI appears when the
  character is within MaxActivationDistance.
- RequiresLineOfSight: hidden if the path from the player's Camera to the object is obstructed; the prompt's parent
  part or model is excluded from the check.
- HoldDuration: seconds to hold; PromptButtonHoldBegan/Ended for a non-zero HoldDuration; Triggered on the press, or
  after the hold; TriggerEnded on release.
- ClickablePrompt: clicking or tapping the UI activates it (InputHoldBegin/End); false: not by click, except on mobile.
- Style Custom: no default UI; scripts use PromptShown/PromptHidden and the hold events.
- Indicators: shown while farther than MaxActivationDistance but within MaxIndicatorDistance (0 disables), capped by
  MaxIndicatorsVisible; IndicatorHidden when farther, or when the prompt becomes active.
- Service.Enabled false: no prompts shown. MaxPromptsVisible caps shown prompts.

## The default UI (ProximityPrompt.lua, Roblox's own)
- ScreenGui "ProximityPrompts" in PlayerGui (ResetOnSpawn false, IgnoreGuiInset true); per shown prompt (not Custom)
  a BillboardGui "Prompt" (AlwaysOnTop, Size 72 x 72 then the frame's width, SizeOffset = UIOffset / size, Adornee the
  prompt's parent).
- Frame: BackgroundColor (0.07, 0.07, 0.07) at 0.2 transparency when faded in, AutomaticSize X, UICorner (default),
  UIPadding right 24 (15 when ObjectText is set) if there's any text, UIListLayout horizontal with Padding
  UDim(-0.25, 0) tweened to 0 on fade-in.
- InputFrame (SizeConstraint RelativeYY) with a centred frame and a UIScale (hold: 1.33, touch 1.6); RoundFrame 48 x 48
  UICorner 0.5, at 0.5 transparency faded in; keyboard: key_single.png 28 x 30 and the key's text
  (GetStringForKeyCode; KeyCodeToTextMapping: Ctrl, Alt, F1..F12, PgUp, PgDn, Home, End, Ins, Del; sizes
  KeyCodeToFontSize, default 14; BuilderSans Medium), or an icon for Backspace, Return, Shift, Tab and ' , ` . space;
  touch: TouchTapIcon.png 25 x 31.
- ActionText 19 px, ObjectText 14 px (colour 0.7 grey, 10 px up), ActionText 9 px down when there's ObjectText;
  white; Left aligned; AutomaticSize X.
- With ClickablePrompt (or touch): a transparent TextButton over it calling InputHoldBegin / InputHoldEnd.
- HoldDuration > 0: a 58 x 58 circular progress bar (RadialFill.png halves masked by UIGradients, rotated by a
  NumberValue "Progress" tweened to 1 over HoldDuration on hold, back to 0 over 0.5 s Quad Out on release).
- Tweens: quick 0.06 s Linear, fast 0.2 s Quad Out. Triggered fades it out, TriggerEnded back in; PromptHidden or
  Destroying: fade out, then removed after 0.2 s.
- Indicator: BillboardGui "Indicator" 15 x 15, a round frame (0.07 grey at 0.2) with a 1.5 px white UIStroke at 0.2.

## How Claude Studio draws it (2026-11-30) [Studio]
Not Roblox's UI any more: the user ruled Claude Studio must not look like Roblox (RESEARCH.md §1), so the CoreScript
port (`web/corescripts/proximityprompt.js`) and its ring texture are gone. `web/runtime/promptui.js` draws our own card
(paper card over the part's top, key in a coral badge, ActionText over ObjectText, a coral bar along the foot for
holds, Lexend). The behaviour above (what shows, holds, ClickablePrompt, indicators, fade) is kept; the look is not.

## Needed here first
GuiObject.AutomaticSize (not implemented yet). Images are Roblox's (rbxasset textures): stand-ins drawn by us.

## Not stated (to decide, OURS)
Which prompts win under OnePerButton / OneGlobally (nearest first), the inputType on desktop (Keyboard) and phone
(Touch), and whether a prompt's key press is gameProcessed.
