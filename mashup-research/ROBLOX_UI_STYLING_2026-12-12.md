# Roblox UI styling (StyleSheet, StyleRule, StyleLink, StyleDerive, StyleQuery) (2026-12-12) [Studio]

Research for batch 13. Sources:
- the local reference copy (`/tmp/claude-0/apisrc/cdocs`, classes/Style*.yaml, Instance.yaml GetStyled*, enums/GuiState.yaml);
- the guides https://create.roblox.com/docs/ui/styling and https://create.roblox.com/docs/ui/styling/css-comparisons, read
  through the web-fetch agent on 2026-12-12 and summarised, so its quotes are short.

## Classes
- StyleBase (StyleSheet and StyleRule): GetStyleRules, InsertStyleRule, SetStyleRules, StyleRulesChanged. It "Holds a list of
  child StyleRules, as well as token definitions which are stored as attributes".
- StyleSheet: GetDerives, SetDerives. "may exist outside the DataModel, but it cannot be derived or linked to a DataModel
  tree in such a case."
- StyleLink.StyleSheet: "Links a StyleSheet to the instance tree whose root is the parent of the StyleLink ... placing a
  StyleLink under a ScreenGui applies the referenced StyleSheet to both the ScreenGui and all of the GuiObjects within it.
  Only one StyleSheet can apply to a given tree."
- StyleDerive (under a StyleSheet): StyleSheet and Priority; the parent "inherits StyleRules and token definitions".
- StyleRule: Priority ("Higher priority values take precedence over lower"), Selector, SelectorError (read-only),
  GetProperty / GetProperties / SetProperty / SetProperties, and Set/Get(Default)PropertyTransition(s). An invalid
  property name in SetProperty "will silently fail"; a type mismatch fails with an Output error.
- StyleQuery: IsActive, Get/SetCondition(s). The conditions:
  - AspectRatioRange (NumberRange, the parent AbsoluteSize's width to height);
  - MaxSize (Vector2: "AbsoluteSize is less than");
  - MinSize (Vector2: "greater than or equal to");
  - PreferredInput (UserInputService.PreferredInput);
  - ViewportDisplaySize (GuiService.ViewportDisplaySize);
  - ReducedMotionEnabled;
  - the table's last rows weren't read here.
  Invalid names and type mismatches "silently fail".
- Instance:GetStyled(name, selector?): "returns the styled or explicitly modified value of the specified property, or else
  the default property value if it hasn't been styled/modified. This differs slightly from accessing the property value
  directly, such as [GuiObject].Rotation, which returns the default or modified value of the property."
- GetStyledPropertyChangedSignal(name) (no arguments) and StyledPropertiesChanged ("fires whenever any style property is
  changed on the instance, including when a property is set to nil").
- IsPropertyModified: "if this method returns true, styling will not affect the property because explicitly modifying a
  property takes precedence over styling it". ResetPropertyToDefault lets styling apply again.

## Selectors (StyleRule.Selector)
- `Class` (GuiObject or UIComponent classes), `.Tag`, `#Name`, `:State` (Enum.GuiState: Idle, Hover, Press,
  NonInteractable), `@QueryName`.
- Combinators: `>` and `>>` (as in web/selector.js), `,`, and `::Class` ("Creates a phantom UIComponent instance under the
  previous filter matches and applies the style rule's properties to it"; "Multiple instances can be created for
  StyleQuery and UIStroke by aliasing the instance with a name selector": `::UIStroke #Outer`; nested ones such as a
  UIGradient under a UIStroke).
- Built-in queries:
  - `@ViewportDisplaySizeSmall`, `@ViewportDisplaySizeMedium`, `@ViewportDisplaySizeLarge`;
  - `@PreferredInputKeyboardAndMouse`, `@PreferredInputTouch`, `@PreferredInputGamepad`;
  - `@ReducedMotionEnabledTrue`, `@ReducedMotionEnabledFalse`.
- A query is defined by a rule `::StyleQuery #Name` whose properties are its conditions; `@Name` matches while it's active.
- Nested rules: "can be nested together and their selectors will merge". A child rule `> TextButton` under `#MenuFrame`
  matches the frame's buttons; `:Hover` under `> TextButton` is the buttons' hover state.

## Tokens
- Attributes on a StyleSheet (or a StyleRule); a property value "$Name" refers to one "in a StyleRule or StyleSheet
  inheritance chain". A derived sheet can set an attribute to "$Other" from the sheet it derives from.
- Not documented (Studio decides; mark it in the code): what a missing token does.

## Not documented (Studio decides; mark it in the code)
- Precedence between rules of equal Priority. CSS-like: later in sheet order wins? Specificity?
- How derived sheets rank against their own rules.
- Exactly when Hover and Press apply. GuiState already exists on GuiObjects in our engine (check `runtime/gui*`).

## Design for the engine (Studio's own)
Scripts must keep reading the unstyled value while the screen shows the styled one, and the renderer reads `inst.props`
in many places. So:
- `inst.props` holds what's shown, the styled value where a style applies;
- `inst.unstyled[key]` keeps the default or set value under a style;
- the host's property read returns `unstyled` when it's there;
- a script's write is explicit: it removes the style's hold on that property (so styles skip a modified property until
  ResetPropertyToDefault);
- IsPropertyModified compares the unstyled value with the default;
- GetStyled reads `props`.
Style resolution runs when sheets, rules, tags, names, states, parents or queries change, using web/selector.js with
GuiState and @query pseudo-filters added. Transitions tween the shown value.

## Built (batch 13, 2026-12-12) [Studio]
`web/uistyles.js` (the engine, with every Studio decision marked OURS or UNSURE in its header), `web/selector.js` (style
mode), the Style* classes in `web/datamodel.js`, `runtime/gui.js` (phantom components), `play.js` (once a frame, before the
layout). The open questions above were settled there: equal priorities, the later rule; derived sheets below the sheet's own
rules; a nested rule starting with a class, .Tag or #Name is a descendant; a missing token leaves the property alone.

