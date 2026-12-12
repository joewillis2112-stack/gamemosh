# Roblox selectors, Collections and fixed-frequency bindings (2026-12-12) [Studio]

Sources: the creator docs copy at `/tmp/claude-0/apisrc/cdocs` (classes/Instance.yaml QueryDescendants,
datatypes/Collection.yaml, classes/CollectionService.yaml, classes/RunService.yaml, enums/StepFrequency.yaml,
classes/Workspace.yaml UseFixedSimulation) and the API dump (`Full-API-Dump.json`).

## How the gap was found
`tools/api-gaps.mjs` stopped its walk up the class tree at Instance, so Instance's own members were never checked. Checked
directly, Luau couldn't reach FindFirstAncestorOfClass, FindFirstAncestorWhichIsA, GetActor, IsPropertyModified,
ResetPropertyToDefault or QueryDescendants. FindFirstAncestorWhichIsA was even called by our own `task.synchronize`
(luau/lib_callbacks.h actorOnly), so it would have errored there. The tool now lists Instance's members once.

## Selectors (QueryDescendants; the same grammar as Collection queries and StyleRule)
- Filters, all must hold: `ClassName` (IsA), `.Tag`, `#Name`, `[Property = value]`, `[$Attribute]`, `[$Attribute = value]`.
  Values are booleans, numbers or strings; "Letters, numbers, _, and - can be used without putting the value in quotation
  marks." The Collection page adds `>`, `<`, `>=`, `<=` for numbers.
- Combinators: `>` children, `>>` descendants. "This is the default first filter, meaning that SpotLight.Red is the same as
  >> SpotLight.Red". So a selector is anchored at the instance it's asked of. Commas make a union; no nil entries for
  non-matches.
- Pseudo-classes: `:not(complex-selector-list)`, `:has(relative-selector-list)` ("evaluated relative to each instance"),
  `:in-radius(studs, complex-selector-list)`. The QueryDescendants page says "effectively evaluating a join"; the
  Collection page says "BaseParts within studs of an instance matching selector".
- Not documented (Studio's choices, marked in web/selector.js):
  - whether spaces alone combine (we treat them as `>>`);
  - how values compare with Enum and BrickColor properties (by name);
  - what :in-radius measures (we use positions: a part's, a Model's pivot, an Attachment's world position) and whether an
    instance is within the radius of itself (no);
  - the wording of the error for an invalid selector.

## Collections (CollectionService:CreateCollection(query, root = Workspace))
- Live membership, with callbacks assigned as named functions, each "only once" ("Reassigning it raises an error").
  OnAdded and OnRemoved; OnX for any event; OnPropertyChanged.X; OnAttributeChanged.X; OnHeartbeat, OnPreRender,
  OnPreAnimation, OnPreSimulation, OnPostSimulation (with deltaTime, once per member per step).
- "When you first assign OnAdded, it also fires once for every instance already in the collection."
- The guarantees: a member is visible only after OnAdded has run; callbacks fire only on instances that currently match
  ("a pending callback is skipped if its instance stops matching first"); OnRemoved always fires when an instance stops
  matching.
- An event name that exists on no class raises an error; members without the named event or property are skipped.
- Enabled false fires OnRemoved for all; true re-evaluates and fires OnAdded. Destroy fires OnRemoved for all.
  ForEach after Destroy errors. ForEach iterates a snapshot. RunService callbacks and ForEach "cannot yield".
- "A collection keeps running after its variable goes out of scope"; a destroyed root stops it.
- GetCollections(instance): the collections it's currently a member of.
- Not documented: when membership is re-evaluated (we look each frame, before PreAnimation, and at creation), whether
  OnAdded runs deferred, and the error messages' words.

## Fixed-frequency bindings
- RunService:BindToSimulation(fn, frequency = Hz60, priority = 2000) → RBXScriptConnection. "Only available when
  Workspace.UseFixedSimulation is enabled". UseFixedSimulation is NotScriptable (a RolloutState). We behave as if it's on.
- BindToAnimation: "invoked before Animators update" with fixed simulation, the fixed counterpart to PreAnimation.
- The Parallel forms need a script in an Actor; serial bindings run first. "Lower numbers are called first"; "If two
  bindings have the same priority, the order between them is unspecified".
- Enum.StepFrequency: Hz60 0, Hz30 1, Hz15 2, Hz10 3, Hz5 4, Hz1 5 (the dump).
- Not documented: how many steps a slow frame catches up (we run at most 8 a frame).
- Also not documented in a form we follow: which properties count as "unsynchronized" (reading them in a binding is
  refused in Roblox; we don't refuse).
