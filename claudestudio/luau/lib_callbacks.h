// Callbacks (BindableFunction.OnInvoke, RemoteFunction.OnServerInvoke / OnClientInvoke) and the methods that call
// them, written in Luau (mashup-research/ROBLOX_EVENTS_2026-11-28.md). A function assigned to a callback member stays
// here (functions don't cross to the engine); the engine only hears that one is set. Invoke runs it in the invoking
// thread, so the invoker yields while it does ("The code invoking the function yields until the corresponding
// callback is found"; "the LocalScript that invokes the RemoteFunction yields until the callback returns"), waits
// while none is set ("If the callback was never set, the script that invokes it will not resume"; remotes queue
// invocations "until one is"), and gets its error ("If the client throws an error, the server throws the error too";
// OURS for Invoke and InvokeServer, where the docs say nothing). Arguments and results are copied as Roblox copies
// them: "Tables passed as arguments ... are copied", "all of the metatable information is lost", non-string indices
// become strings, functions "will be nil" (remotes; OURS for bindables).
#pragma once
static const char* CALLBACK_LIB = R"LUA(
local lib = {}
local held = {}     -- instance -> { [member] = function }
local waiting = {}  -- instance -> { [member] = { thread } }: invoked before a callback was set

function lib.set(self, key, fn)
  local t = held[self]
  if fn == nil then
    if t then t[key] = nil if next(t) == nil then held[self] = nil end end
    return
  end
  if not t then t = {} held[self] = t end
  t[key] = fn
  local w = waiting[self] and waiting[self][key]
  if w then
    waiting[self][key] = nil
    for _, th in ipairs(w) do task.spawn(th) end
  end
end
function lib.forget(self) held[self] = nil waiting[self] = nil end

local function await(self, key)
  local fn = held[self] and held[self][key]
  while not fn do
    local w = waiting[self] or {}
    waiting[self] = w
    w[key] = w[key] or {}
    table.insert(w[key], coroutine.running())
    coroutine.yield()
    fn = held[self] and held[self][key]
  end
  return fn
end

-- A value as it arrives on the other side.
local function copy(v, seen)
  local ty = type(v)
  if ty == "function" then return nil end
  if ty ~= "table" then return v end
  if seen[v] then error("Tables cannot be cyclic", 0) end
  seen[v] = true
  local out = {}
  for k, x in pairs(v) do
    local kt = type(k)
    if kt ~= "string" and kt ~= "number" then k = tostring(k) end
    out[k] = copy(x, seen)
  end
  seen[v] = nil
  return out
end
local function copyAll(...)
  local t = table.pack(...)
  for i = 1, t.n do t[i] = copy(t[i], {}) end
  return table.unpack(t, 1, t.n)
end

local function member(self, cls, name)
  if typeof(self) ~= "Instance" then error("Expected ':' not '.' calling member function " .. name, 3) end
  if not self:IsA(cls) then error(name .. " is not a valid member of " .. self.ClassName .. ' "' .. self:GetFullName() .. '"', 3) end
end

function lib.Invoke(self, ...)
  member(self, "BindableFunction", "Invoke")
  local fn = await(self, "OnInvoke")
  return copyAll(fn(copyAll(...)))
end
function lib.InvokeServer(self, ...)
  member(self, "RemoteFunction", "InvokeServer")
  local fn = await(self, "OnServerInvoke")
  return copyAll(fn(game:GetService("Players").LocalPlayer, copyAll(...)))
end
function lib.InvokeClient(self, player, ...)
  member(self, "RemoteFunction", "InvokeClient")
  if typeof(player) ~= "Instance" or not player:IsA("Player") then error("InvokeClient: player argument must be a Player object", 2) end
  local fn = await(self, "OnClientInvoke")
  return copyAll(fn(copyAll(...)))
end
return lib
)LUA";
