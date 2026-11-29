# Roblox events between scripts: Bindable*, Remote* (2026-11-28) [Studio]

Sources: creator-docs reference YAML (clone at `/tmp/claude-0/apisrc/cdocs`): classes/BindableEvent.yaml,
BindableFunction.yaml, RemoteEvent.yaml, RemoteFunction.yaml, UnreliableRemoteEvent.yaml; the guides
https://create.roblox.com/docs/scripting/events/bindable and .../remote (read 2026-11-28 through the fetch agent,
quotes capped, so some points are paraphrased and marked). Dump v0.719: BaseRemoteEvent is RemoteEvent's and
UnreliableRemoteEvent's superclass; OnInvoke, OnServerInvoke, OnClientInvoke are Callback members.

## Stated
- BindableEvent:Fire "does not yield, even if no script has connected to the event, and even if a connected function
  yields". Handlers run in "an unpredictable order".
- BindableFunction: "The code invoking the function yields until the corresponding callback is found ... If the
  callback was never set, the script that invokes it will not resume execution." "Only one function can be bound";
  "only the last one assigned runs"; no return statement -> the invocation returns nil.
- Arguments (both guides): "Tables passed as arguments ... are copied"; "If a table has a metatable, all of the metatable
  information is lost in the transfer"; non-string indices (Instance, userdata, function) are converted to strings;
  don't pass mixed tables (elements may be removed) or nil at any index.
- Remotes: functions "will not be replicated across the client-server boundary ... the resulting argument on the
  receiving side will be nil"; a value only the sender can see (a ServerStorage descendant, a client-made part) arrives
  as nil.
- RemoteEvent with nothing connected: "Roblox queues it and delivers it, in order, as soon as a handler connects"
  (queue limited; overflow discarded with an error). RemoteFunction: invocations queue until a callback is assigned.
  UnreliableRemoteEvent: "discards the message immediately instead of queuing it".
- InvokeClient: "If the client throws an error, the server throws the error too"; "If the client doesn't return a
  value, the server yields forever" (paraphrase of the guide: no reply, no resume).
- FireServer's handler gets the Player first; FireClient(player, ...) and FireAllClients(...) don't pass one.

## Ours (marked OURS in the code)
- One process is the server and the one client: FireServer reaches OnServerEvent(LocalPlayer, ...); FireClient to the
  local player and FireAllClients reach OnClientEvent; nothing checks which side calls.
- Invoke / InvokeServer / InvokeClient run the callback in the invoking thread (Roblox runs it in its own); errors reach
  the invoker for all three (stated only for InvokeClient); functions arrive nil through bindables too (the bindable
  guide says nothing); mixed tables keep every element; no queue limits; a cyclic table errors "Tables cannot be cyclic".
- Implementation: functions don't cross the Luau binding; a callback member keeps its function in Luau
  (luau/lib_callbacks.h), the engine only records that one is set; reading a callback member errors as Roblox does
  ("... is a callback member of ...; you can only set the callback value, get is not available").
