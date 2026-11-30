# Roblox notifications and SetCore — [Studio] 2026-11-30

Sources (fetched 2026-11-30):
- `StarterGui:SetCore` / `GetCore` reference (creator-docs `reference/engine/classes/StarterGui.yaml`): the names
  CoreScripts register (ChatActive, PointsNotificationsActive, BadgesNotificationsActive, ResetButtonCallback,
  ChatMakeSystemMessage, SendNotification, TopbarEnabled, ...); "it may be necessary to call this method multiple times
  using pcall in case the respective core script has not yet loaded".
- Roblox's own `NotificationScript2.lua` (Roblox-Client-Tracker `scripts/CoreScripts/CoreScripts/`, tracker version
  0.748.0.7481526).

## What the notification script does (desktop, not ten-foot)
- `NotificationFrame`: 200 wide, 0.42 of the screen tall, at (1, -204, 0.5, 0) in RobloxGui; transparent.
- Each notification: 200 x 64 (`NOTIFICATION_Y_OFFSET`), black, BackgroundTransparency 0.6 x PreferredTransparency
  (1 by default). Title SourceSansBold Size18, colour 0.97; text SourceSans Size14, colour 0.92, wrapped, top-aligned;
  an optional 48 px image 8 px in (`IMAGE_SIZE / 6` padding). Long titles or texts grow the frame (TextFits,
  TextService:GetTextSize), up to 36 / 56 px.
- Buttons (Button1, Button2): half width each (one: full width), 32 px tall, below the frame, black at the same
  transparency, SourceSansBold, TextScaled 14..18. A click removes the notification and invokes the Callback (a
  BindableFunction for SetCore) with the button's text.
- Stacking: newest at the bottom; each at (0, 0, 1, -yOffset - pos * 4), slid with TweenPositionInternal (Sine InOut,
  0.35 s); in from (1, 4, ...), out to (1, 0, ...) then destroyed. At most 3: a fourth sets the oldest's Duration to 0
  and waits in an overflow queue. Lifetime: wait 0.7 s, then Duration (default 5) in 0.2 s steps. Insertions are spaced
  0.35 s apart by `tick()` (wall clock).
- `SendNotification` (developer): Title and Text must be strings or nothing happens; Icon, Duration, Callback
  (BindableFunction only), Button1, Button2, AutoLocalize.

## How Claude Studio runs it
- [Studio] 2026-11-30, later: the port of Roblox's toast is gone (the user ruled Claude Studio must not look like
  Roblox, RESEARCH.md §1). `web/runtime/notifications.js` draws our own cards (paper, coral stripe, Lexend) at the top
  centre, newest on top. Behaviour kept from the notes above: Title and Text required, Icon, Duration (5), Callback
  (BindableFunction only) with Button1 / Button2, at most 3 (a new one sends the oldest away). `web/corescripts/setcore.js`
  registers SendNotification and invokes the callback.
- Earlier, `web/corescripts/notifications.js` ran the SendNotification part as Roblox's code; left out then: badge,
  points, friend, teleport, graphics-quality notifications, the popup, VR, translation, gamepad selection, the
  client-toast redirect.
- Engine pieces it needed and didn't have: CoreGui (drawn over PlayerGui), StarterGui SetCore / GetCore / RegisterSetCore
  / RegisterGetCore, TextService:GetTextSize, GuiObject TweenPosition / TweenSize / TweenSizeAndPosition, Enum.FontSize
  and the FontSize / TextWrap members, RBXScriptSignal `connect` and `Once` (Once was missing outright), AbsoluteSize /
  TextFits current when read.
- `web/corescripts/setcore.js` (OURS): TopbarEnabled (hides the menu button) and ResetButtonCallback (Reset Character
  in the menu follows it).
