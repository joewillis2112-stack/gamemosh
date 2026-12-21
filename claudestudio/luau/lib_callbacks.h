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

local receiptHook -- (MarketplaceService, below)
function lib.set(self, key, fn)
  if key == "ProcessReceipt" and fn ~= nil then receiptHook(self) end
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

-- RBXScriptSignal:Once(fn) (datatypes/RBXScriptSignal.yaml): "Connects the given function to the event (for a single
-- invocation) and returns an RBXScriptConnection": disconnected before fn runs, so it runs once even when the event fires
-- twice before it's called.
function lib.once(sig, fn)
  if type(fn) ~= "function" then error("Attempt to connect failed: Passed value is not a function", 2) end
  local c, done
  c = sig:Connect(function(...)
    if done then return end
    done = true
    c:Disconnect()
    fn(...)
  end)
  return c
end

-- Methods written here replace the engine's stubs of the same name (binding.cpp inst_index).
lib.methods = {}

-- Path2D (classes/Path2D.yaml): its control points kept by the engine as UDim2 triples (datamodel.js, which also works
-- out the curve). GetControlPoint errors out of range; Insert, Remove and Update warn ("Throws a warning"); at most
-- GetMaxControlPoints (100: its docs; Insert's and Set's say 50, UNSURE) or an error; the curve's queries need two points.
local MAX_PATH_POINTS = 100
local function cpParts(v, name)
  if typeof(v) ~= "Path2DControlPoint" then error(name .. ": expected a Path2DControlPoint, got " .. typeof(v), 3) end
  return { v.Position, v.LeftTangent, v.RightTangent }
end
local function pathPoints(self) local out = {} for i, t in ipairs(self:__studioPath2DPoints()) do out[i] = Path2DControlPoint.new(t[1], t[2], t[3]) end return out end
local function pathPut(self, list, name) local raw = {} for i, c in ipairs(list) do raw[i] = cpParts(c, name) end self:__studioPath2DSetPoints(raw) end
function lib.methods.GetControlPoints(self) member(self, "Path2D", "GetControlPoints") return pathPoints(self) end
function lib.methods.GetMaxControlPoints(self) member(self, "Path2D", "GetMaxControlPoints") return MAX_PATH_POINTS end
function lib.methods.GetControlPoint(self, i)
  member(self, "Path2D", "GetControlPoint") local all = pathPoints(self)
  if type(i) ~= "number" or all[i] == nil then error("GetControlPoint: index " .. tostring(i) .. " is out of bounds", 2) end
  return all[i]
end
function lib.methods.SetControlPoints(self, list)
  member(self, "Path2D", "SetControlPoints")
  if type(list) ~= "table" then error("SetControlPoints: expected an array of Path2DControlPoint", 2) end
  if #list > MAX_PATH_POINTS then error("SetControlPoints: at most " .. MAX_PATH_POINTS .. " control points", 2) end
  pathPut(self, list, "SetControlPoints")
end
function lib.methods.InsertControlPoint(self, i, cp)
  member(self, "Path2D", "InsertControlPoint") cpParts(cp, "InsertControlPoint") local all = pathPoints(self)
  if type(i) ~= "number" or i < 1 or i > #all + 1 or i ~= math.floor(i) then warn("InsertControlPoint: index " .. tostring(i) .. " is out of bounds") return end
  if #all >= MAX_PATH_POINTS then error("InsertControlPoint: at most " .. MAX_PATH_POINTS .. " control points", 2) end
  table.insert(all, i, cp) pathPut(self, all, "InsertControlPoint")
end
function lib.methods.RemoveControlPoint(self, i)
  member(self, "Path2D", "RemoveControlPoint") local all = pathPoints(self)
  if type(i) ~= "number" or all[i] == nil then warn("RemoveControlPoint: index " .. tostring(i) .. " is out of bounds") return end
  table.remove(all, i) pathPut(self, all, "RemoveControlPoint")
end
function lib.methods.UpdateControlPoint(self, i, cp)
  member(self, "Path2D", "UpdateControlPoint") cpParts(cp, "UpdateControlPoint") local all = pathPoints(self)
  if type(i) ~= "number" or all[i] == nil then warn("UpdateControlPoint: index " .. tostring(i) .. " is out of bounds") return end
  all[i] = cp pathPut(self, all, "UpdateControlPoint")
end
local function pathCurve(self, name, what, t)
  member(self, "Path2D", name)
  if #self:__studioPath2DPoints() < 2 then error(name .. ": the Path2D needs at least 2 control points", 3) end
  if type(t) ~= "number" then error(name .. ": t must be a number", 3) end
  return self:__studioPath2DCurve(what, t)
end
function lib.methods.GetPositionOnCurve(self, t) return pathCurve(self, "GetPositionOnCurve", "pos", t) end
function lib.methods.GetPositionOnCurveArcLength(self, t) return pathCurve(self, "GetPositionOnCurveArcLength", "posArc", t) end
function lib.methods.GetTangentOnCurve(self, t) return pathCurve(self, "GetTangentOnCurve", "tan", t) end
function lib.methods.GetTangentOnCurveArcLength(self, t) return pathCurve(self, "GetTangentOnCurveArcLength", "tanArc", t) end
function lib.methods.GetLength(self) member(self, "Path2D", "GetLength") return self:__studioPath2DCurve("length", 0) end
function lib.methods.GetBoundingRect(self) member(self, "Path2D", "GetBoundingRect") return self:__studioPath2DCurve("rect", 0) end


-- RunService:BindToRenderStep(name, priority, fn) / UnbindFromRenderStep(name): each frame, "during PreRender", the
-- bound functions run in priority order ("The lower this number, the sooner"; OURS: equal priorities in binding order,
-- and a name bound again replaces the earlier binding). An error in one is reported and the rest still run.
local bound, seq, hooked = {}, 0, false
function lib.methods.BindToRenderStep(self, name, priority, fn)
  member(self, "RunService", "BindToRenderStep")
  if type(name) ~= "string" then error("BindToRenderStep: name must be a string", 2) end
  if type(fn) ~= "function" then error("BindToRenderStep: function expected", 2) end
  for i = #bound, 1, -1 do if bound[i][1] == name then table.remove(bound, i) end end
  seq += 1
  table.insert(bound, { name, tonumber(priority) or 0, fn, seq })
  table.sort(bound, function(a, b) if a[2] ~= b[2] then return a[2] < b[2] end return a[4] < b[4] end)
  if not hooked then
    hooked = true
    self.__RenderStep:Connect(function(dt)
      for _, b in ipairs(table.clone(bound)) do
        local ok, err = pcall(b[3], dt)
        if not ok then task.spawn(error, err, 0) end
      end
    end)
  end
end
function lib.methods.UnbindFromRenderStep(self, name)
  member(self, "RunService", "UnbindFromRenderStep")
  for i = #bound, 1, -1 do if bound[i][1] == name then table.remove(bound, i) end end
end

-- Actor:SendMessage(topic, ...) / BindToMessage(topic, fn) / BindToMessageParallel(topic, fn) (classes/Actor.yaml): a
-- message runs every callback bound to its topic on that Actor, later (task.defer: "Messages are sent asynchronously"),
-- with copies of its arguments ("passed by copy": tables copied deep; SharedTables, Instances and other values as they
-- are; functions refused). The parallel ones run serially, as everything does here. OURS: "Only the scripts which are
-- descendants of an Actor may bind" isn't checked; a message with nothing bound yet is dropped.
local actorBinds = setmetatable({}, { __mode = "k" })
local function copyMsg(v, seen)
  if type(v) == "function" then error("SendMessage: functions can't be sent in messages", 4) end
  if typeof(v) ~= "table" then return v end
  if seen[v] then return seen[v] end
  local c = {} seen[v] = c
  for k, x in pairs(v) do c[copyMsg(k, seen)] = copyMsg(x, seen) end
  return c
end
local function bindMessage(self, topic, fn, name)
  member(self, "Actor", name)
  if type(topic) ~= "string" then error(name .. ": topic must be a string", 3) end
  if type(fn) ~= "function" then error(name .. ": function expected", 3) end
  local list = actorBinds[self] or {} actorBinds[self] = list
  local conn = Instance.new("BindableEvent").Event:Connect(function() end) -- (returned: its Disconnect unbinds)
  table.insert(list, { topic = topic, fn = fn, conn = conn })
  return conn
end
function lib.methods.BindToMessage(self, topic, fn) return bindMessage(self, topic, fn, "BindToMessage") end
function lib.methods.BindToMessageParallel(self, topic, fn) return bindMessage(self, topic, fn, "BindToMessageParallel") end
function lib.methods.SendMessage(self, topic, ...)
  member(self, "Actor", "SendMessage")
  if type(topic) ~= "string" then error("SendMessage: topic must be a string", 2) end
  local args, seen = table.pack(...), {}
  for i = 1, args.n do args[i] = copyMsg(args[i], seen) end
  task.defer(function()
    for _, b in ipairs(table.clone(actorBinds[self] or {})) do
      if b.topic == topic and b.conn.Connected then task.spawn(b.fn, table.unpack(args, 1, args.n)) end
    end
  end)
end
-- SharedTableRegistry (classes/SharedTableRegistry.yaml): SharedTables by name; GetSharedTable makes one for a new name;
-- SetSharedTable(name, nil) unregisters it.
local sharedTables = {}
function lib.methods.GetSharedTable(self, name)
  member(self, "SharedTableRegistry", "GetSharedTable")
  if type(name) ~= "string" then error("GetSharedTable: name must be a string", 2) end
  local st = sharedTables[name]
  if st == nil then st = SharedTable.new() sharedTables[name] = st end
  return st
end
function lib.methods.SetSharedTable(self, name, st)
  member(self, "SharedTableRegistry", "SetSharedTable")
  if type(name) ~= "string" then error("SetSharedTable: name must be a string", 2) end
  if st ~= nil and typeof(st) ~= "SharedTable" then error("SetSharedTable: SharedTable expected, got " .. typeof(st), 2) end
  sharedTables[name] = st
end

-- Terrain's voxel methods (classes/Terrain.yaml): the Region3 (or Region3int16) and resolution checked here, then its
-- corners to the engine (web/datamodel.js Terrain.__studio...). ReadVoxels' arrays carry a Size (their dimensions in
-- voxels, as Roblox's do).
local function region3(r, name)
  if typeof(r) ~= "Region3" then error("Unable to cast " .. typeof(r) .. " to Region3", 3) end
  local h = r.Size / 2 return r.CFrame.Position - h, r.CFrame.Position + h
end
local function res4(res, name) if res ~= 4 then error(name .. ": resolution must be 4", 3) end end
local function sized(t, n) t.Size = n return t end
function lib.methods.ReadVoxels(self, region, res)
  member(self, "Terrain", "ReadVoxels") local lo, hi = region3(region) res4(res, "ReadVoxels")
  local m, o = self:__studioReadVoxels(lo, hi)
  local n = (hi - lo) / 4
  return sized(m, n), sized(o, n)
end
function lib.methods.WriteVoxels(self, region, res, materials, occupancy)
  member(self, "Terrain", "WriteVoxels") local lo, hi = region3(region) res4(res, "WriteVoxels")
  if type(materials) ~= "table" or type(occupancy) ~= "table" then error("WriteVoxels: materials and occupancy must be arrays", 2) end
  self:__studioWriteVoxels(lo, hi, materials, occupancy)
end
function lib.methods.ReadVoxelChannels(self, region, res, ids)
  member(self, "Terrain", "ReadVoxelChannels") local lo, hi = region3(region) res4(res, "ReadVoxelChannels")
  if type(ids) ~= "table" then error("ReadVoxelChannels: channelIds must be an array", 2) end
  local out, n = self:__studioReadVoxelChannels(lo, hi, ids), (hi - lo) / 4
  for _, v in pairs(out) do sized(v, n) end
  return out
end
function lib.methods.WriteVoxelChannels(self, region, res, channels)
  member(self, "Terrain", "WriteVoxelChannels") local lo, hi = region3(region) res4(res, "WriteVoxelChannels")
  if type(channels) ~= "table" then error("WriteVoxelChannels: channels must be a dictionary", 2) end
  if channels.SolidMaterial ~= nil and channels.SolidMaterialIndex ~= nil then error("WriteVoxelChannels: SolidMaterial and SolidMaterialIndex can't both be given", 2) end
  self:__studioWriteVoxelChannels(lo, hi, channels)
end
function lib.methods.FillRegion(self, region, res, material)
  member(self, "Terrain", "FillRegion") local lo, hi = region3(region) res4(res, "FillRegion")
  self:__studioFillRegion(lo, hi, material)
end
function lib.methods.ReplaceMaterial(self, region, res, from, to)
  member(self, "Terrain", "ReplaceMaterial") local lo, hi = region3(region) res4(res, "ReplaceMaterial")
  self:__studioReplaceMaterial(lo, hi, from, to)
end
local function v3of(v) return Vector3.new(v.X, v.Y, v.Z) end
function lib.methods.CopyRegion(self, region)
  member(self, "Terrain", "CopyRegion")
  if typeof(region) ~= "Region3int16" then error("Unable to cast " .. typeof(region) .. " to Region3int16", 2) end
  return self:__studioCopyRegion(v3of(region.Min), v3of(region.Max))
end
function lib.methods.PasteRegion(self, region, corner, pasteEmpty)
  member(self, "Terrain", "PasteRegion")
  if typeof(corner) ~= "Vector3int16" then error("Unable to cast " .. typeof(corner) .. " to Vector3int16", 2) end
  self:__studioPasteRegion(region, v3of(corner), pasteEmpty == true)
end

-- DragDetector's functions (classes/DragDetector.yaml). SetDragStyleFunction(fn): with DragStyle Scriptable, fn(cursorRay)
-- gives the pivot's world CFrame (nil: no move). AddConstraintFunction(priority, fn): fn(proposed DragFrame) gives the
-- DragFrame to use, in the reference frame, chained in priority order (OURS: lowest first, equal ones in the order
-- added; a nil answer keeps the proposal); it returns a connection whose Disconnect removes it. SetPermissionPolicyFunction
-- (fn): with PermissionPolicy Scriptable, fn(player, part) says whether that player may drag (no function: nobody).
-- The engine asks through __DragPropose(cursorRay, proposal or nil) and __DragPermit(player, part); the answers go back
-- through __studioDragAnswer and __studioDragPermit.
local dragFns = setmetatable({}, { __mode = "k" })
local function dragOf(self)
  local st = dragFns[self]
  if st then return st end
  st = { constraints = {}, seq = 0 }
  dragFns[self] = st
  self.__DragPropose:Connect(function(ray, proposal)
    if proposal == nil then
      local ok, world = pcall(st.style or function() return nil end, ray)
      if not ok then task.spawn(error, world, 0) world = nil end
      if typeof(world) ~= "CFrame" then self:__studioDragAnswer(nil) return end
      proposal = self:GetReferenceFrame():Inverse() * world
    end
    local live = {}
    for _, c in ipairs(st.constraints) do if c.conn.Connected then table.insert(live, c) end end
    st.constraints = live
    for _, c in ipairs(table.clone(live)) do
      local ok, out = pcall(c.fn, proposal)
      if not ok then task.spawn(error, out, 0) elseif typeof(out) == "CFrame" then proposal = out end
    end
    self:__studioDragAnswer(proposal)
  end)
  self.__DragPermit:Connect(function(player, part)
    local ok, yes = false, false
    if st.permit then ok, yes = pcall(st.permit, player, part) if not ok then task.spawn(error, yes, 0) end end
    self:__studioDragPermit(ok and yes == true)
  end)
  return st
end
local function dragTell(self, st) self:__studioDragFunctions(st.style ~= nil, #st.constraints > 0, st.permit ~= nil) end
-- UIDragDetector's (classes/UIDragDetector.yaml), the same two names: SetDragStyleFunction(fn): with DragStyle Scriptable,
-- fn(inputPosition) gives the motion (a UDim2 and a rotation, and optionally a DragRelativity and a DragSpace for them;
-- nil: no move). AddConstraintFunction(priority, fn): fn(proposed UDim2, proposed rotation) gives the motion to use
-- (optionally with a DragRelativity and DragSpace), chained in priority order (OURS: lowest first, as DragDetector's
-- here). runtime/uidragdetectors.js asks through __DragProposal(inputPosition, proposed UDim2, rotation); the answer goes
-- back through __ApplyDrag.
local uiDragFns = setmetatable({}, { __mode = "k" })
local function uiDragOf(self)
  local st = uiDragFns[self]
  if st then return st end
  st = { constraints = {}, seq = 0 }
  uiDragFns[self] = st
  self.__DragProposal:Connect(function(input, pos, rot)
    local rel, space = self.DragRelativity, self.DragSpace
    if self.DragStyle == Enum.UIDragDetectorDragStyle.Scriptable then
      if not st.style then return end
      local ok, p, r, rel2, space2 = pcall(st.style, input)
      if not ok then task.spawn(error, p, 0) return end
      if typeof(p) ~= "UDim2" then return end -- ("If the function returns nil, the object will not be moved")
      pos, rot, rel, space = p, tonumber(r) or 0, rel2 or rel, space2 or space
    end
    local live = {}
    for _, c in ipairs(st.constraints) do if c.conn.Connected then table.insert(live, c) end end
    st.constraints = live
    for _, c in ipairs(table.clone(live)) do
      local ok, p, r, rel2, space2 = pcall(c.fn, pos, rot)
      if not ok then task.spawn(error, p, 0)
      elseif typeof(p) == "UDim2" then pos, rot = p, tonumber(r) or rot if rel2 then rel = rel2 end if space2 then space = space2 end end
    end
    self:__ApplyDrag(pos, rot, rel, space)
  end)
  return st
end
local function uiDragTell(self, st) self:__SetScripted(st.style ~= nil or #st.constraints > 0) end
function lib.methods.SetDragStyleFunction(self, fn)
  if typeof(self) == "Instance" and self:IsA("UIDragDetector") then
    if fn ~= nil and type(fn) ~= "function" then error("SetDragStyleFunction: function expected", 2) end
    local st = uiDragOf(self) st.style = fn uiDragTell(self, st)
    return
  end
  member(self, "DragDetector", "SetDragStyleFunction")
  if fn ~= nil and type(fn) ~= "function" then error("SetDragStyleFunction: function expected", 2) end
  local st = dragOf(self) st.style = fn dragTell(self, st)
end
function lib.methods.SetPermissionPolicyFunction(self, fn)
  member(self, "DragDetector", "SetPermissionPolicyFunction")
  if fn ~= nil and type(fn) ~= "function" then error("SetPermissionPolicyFunction: function expected", 2) end
  local st = dragOf(self) st.permit = fn dragTell(self, st)
end
function lib.methods.AddConstraintFunction(self, priority, fn)
  local ui = typeof(self) == "Instance" and self:IsA("UIDragDetector")
  if not ui then member(self, "DragDetector", "AddConstraintFunction") end
  if type(fn) ~= "function" then error("AddConstraintFunction: function expected", 2) end
  local st = ui and uiDragOf(self) or dragOf(self)
  st.seq += 1
  local token = Instance.new("BindableEvent") -- (its connection is the one returned: Disconnect removes the function)
  local conn = token.Event:Connect(function() end)
  table.insert(st.constraints, { priority = tonumber(priority) or 0, fn = fn, seq = st.seq, conn = conn })
  table.sort(st.constraints, function(a, b) if a.priority ~= b.priority then return a.priority < b.priority end return a.seq < b.seq end)
  if ui then uiDragTell(self, st) else dragTell(self, st) end
  return conn
end

-- GuiObject:TweenPosition / TweenSize / TweenSizeAndPosition(goal(s), easingDirection = Out, easingStyle = Quad, time = 1,
-- override = false, callback) (classes/GuiObject.yaml, deprecated for TweenService but still used): a TweenService tween
-- of Position and/or Size. Returns whether it plays: not while another of these acts on the object, unless override.
-- The callback gets Enum.TweenStatus: Completed when it finishes, Canceled when a later one overrides it (OURS, from
-- memory: the page doesn't say what the callback gets). Bezier and Spring are errors (the page).
local guiTweens = setmetatable({}, { __mode = "k" })
local function guiTween(self, name, goal, dir, style, time, override, callback)
  member(self, "GuiObject", name)
  if type(dir) == "string" then dir = Enum.EasingDirection[dir] end
  if type(style) == "string" then style = Enum.EasingStyle[style] end
  dir = dir or Enum.EasingDirection.Out
  style = style or Enum.EasingStyle.Quad
  if style.Name == "Bezier" or style.Name == "Spring" then error(name .. ": EasingStyle " .. style.Name .. " isn't supported", 3) end
  local cur = guiTweens[self]
  if cur then
    if not override then return false end
    guiTweens[self] = nil
    cur.tween:Cancel()
  end
  local tw = game:GetService("TweenService"):Create(self, TweenInfo.new(tonumber(time) or 1, style, dir), goal)
  local rec = { tween = tw }
  guiTweens[self] = rec
  tw.Completed:Connect(function(state)
    if guiTweens[self] == rec then guiTweens[self] = nil end
    if type(callback) == "function" then task.spawn(callback, state == Enum.PlaybackState.Completed and Enum.TweenStatus.Completed or Enum.TweenStatus.Canceled) end
  end)
  tw:Play()
  return true
end
local function udim2(v, name, what) if typeof(v) ~= "UDim2" then error(name .. ": " .. what .. " must be a UDim2", 3) end return v end
function lib.methods.TweenPosition(self, pos, dir, style, time, override, callback)
  return guiTween(self, "TweenPosition", { Position = udim2(pos, "TweenPosition", "endPosition") }, dir, style, time, override, callback)
end
function lib.methods.TweenSize(self, size, dir, style, time, override, callback)
  return guiTween(self, "TweenSize", { Size = udim2(size, "TweenSize", "endSize") }, dir, style, time, override, callback)
end
function lib.methods.TweenSizeAndPosition(self, size, pos, dir, style, time, override, callback)
  return guiTween(self, "TweenSizeAndPosition", { Size = udim2(size, "TweenSizeAndPosition", "endSize"), Position = udim2(pos, "TweenSizeAndPosition", "endPosition") }, dir, style, time, override, callback)
end

-- StarterGui:SetCore(name, ...) / GetCore(name) (classes/StarterGui.yaml): call what Roblox's CoreScripts registered under
-- the name with RegisterSetCore / RegisterGetCore (only CoreScripts call those: web/corescripts). The page says to retry
-- with pcall "in case the respective core script has not yet loaded": an unregistered name is an error (OURS: the
-- wording, "SetCore: <name> has not been registered by the CoreScripts", from memory).
local coreSet, coreGet = {}, {}
function lib.methods.RegisterSetCore(self, name, fn) member(self, "StarterGui", "RegisterSetCore") coreSet[name] = fn end
function lib.methods.RegisterGetCore(self, name, fn) member(self, "StarterGui", "RegisterGetCore") coreGet[name] = fn end
function lib.methods.SetCore(self, name, ...)
  member(self, "StarterGui", "SetCore")
  local f = coreSet[name]
  if not f then error("SetCore: " .. tostring(name) .. " has not been registered by the CoreScripts", 0) end
  f(...)
end
function lib.methods.GetCore(self, name)
  member(self, "StarterGui", "GetCore")
  local f = coreGet[name]
  if not f then error("GetCore: " .. tostring(name) .. " has not been registered by the CoreScripts", 0) end
  return f()
end

-- GlobalDataStore:UpdateAsync(key, transform): the value and key info (GetAsync), the callback's new value written
-- (SetAsync), or nothing written when it returns nil ("the write operation is cancelled"). Returns (value, keyInfo).
-- MemoryStoreSortedMap / MemoryStoreHashMap:UpdateAsync(key, transform, expiration) (classes/MemoryStoreSortedMap.yaml,
-- MemoryStoreHashMap.yaml): "If the key does not exist, the old value ... passed to the function will be nil"; "If the
-- function returns nil, the update is canceled"; the sorted map's transform takes and returns the value and the sort
-- key, and UpdateAsync returns "the last value and sort key returned by the transform function". (No other server
-- writes here, so the transform runs once.)
local function memoryUpdate(self, key, transform, expiration)
  if type(transform) ~= "function" then error("UpdateAsync: transformFunction must be a function", 3) end
  local sorted = self:IsA("MemoryStoreSortedMap")
  local old, oldSort = self:GetAsync(key)
  local new, newSort
  if sorted then new, newSort = transform(old, oldSort) else new = transform(old) end
  if new == nil then return nil end
  if sorted then self:SetAsync(key, new, expiration, newSort) return new, newSort end
  self:SetAsync(key, new, expiration)
  return new
end
function lib.methods.UpdateAsync(self, key, transform, expiration)
  if typeof(self) == "Instance" and (self:IsA("MemoryStoreSortedMap") or self:IsA("MemoryStoreHashMap")) then return memoryUpdate(self, key, transform, expiration) end
  member(self, "GlobalDataStore", "UpdateAsync")
  if type(transform) ~= "function" then error("UpdateAsync: the transform function is missing", 2) end
  local old, info = self:GetAsync(key)
  local new, userIds, metadata = transform(old, info)
  if new == nil then return nil end
  local opts = nil
  if metadata ~= nil then opts = Instance.new("DataStoreSetOptions"); opts:SetMetadata(metadata) end
  self:SetAsync(key, new, userIds, opts)
  return self:GetAsync(key)
end

-- ContextActionService (classes/ContextActionService.yaml): actions live here, as their functions can't cross to the
-- engine. The engine hands an input some action is bound to to __Input (runtime/input.js); after the actions run,
-- UserInputService's event fires (UserInputService.__FireInput), gameProcessedEvent true if one sank the input.
-- - The stack: higher priorityLevel first (BindAction: Default, 2000), then the most recently bound; a handler returning
--   Enum.ContextActionResult.Pass passes the input on; anything else, nil included, sinks it, and so does a handler
--   that yields ("It will also sink if the callback is yielded"). The action that sank an input's Begin hears its
--   Change and End (OURS: the docs don't say); a Change with no Begin (mouse movement) goes down the stack.
-- - Cancel, with an InputObject of KeyCode Unknown and UserInputType None, reaches an action handling an input in
--   progress when it's unbound or another action is bound over that input.
-- - Inputs: Enum.KeyCode, Enum.UserInputType, Enum.PlayerActions (OURS: CharacterForward W / Up, CharacterBackward
--   S / Down, CharacterLeft A, CharacterRight D, CharacterJump Space, the default keys).
-- - Touch buttons (createTouchButton, on TouchEnabled devices): an ImageButton per action, at most 7, in
--   PlayerGui.ContextActionGui.ContextButtonFrame; SetTitle / SetImage / SetPosition change it, GetButton returns it.
--   OURS: its look (Claude Studio's own: a warm paper disc ringed in coral, titled in ink; not Roblox's art) and its
--   places beside the jump button.
-- - OURS: inputs the page's own UI took (typing, the menu) reach no action; BindActivate is kept but does nothing.
local cas = { actions = {}, active = {}, seq = 0, hooked = false, activate = {} }
local PLAYER_ACTION_KEYS = {
  CharacterForward = { "W", "Up" }, CharacterBackward = { "S", "Down" }, CharacterLeft = { "A" }, CharacterRight = { "D" }, CharacterJump = { "Space" },
}
-- The engine's names for what an input entry stands for: "K:<KeyCode>" or "T:<UserInputType>".
local function casKeys(entry)
  if typeof(entry) ~= "EnumItem" then return {} end
  local t = tostring(entry.EnumType)
  if t == "KeyCode" then return { "K:" .. entry.Name } end
  if t == "UserInputType" then return { "T:" .. entry.Name } end
  if t == "PlayerActions" then local out = {} for _, k in ipairs(PLAYER_ACTION_KEYS[entry.Name] or {}) do table.insert(out, "K:" .. k) end return out end
  return {}
end
-- An input's names: a key's KeyCode; a gamepad's KeyCode, then its pad (an action bound to either hears it); else its type.
local function casInputKeys(io)
  if io.UserInputType == Enum.UserInputType.Keyboard then return { "K:" .. io.KeyCode.Name } end
  if string.sub(io.UserInputType.Name, 1, 7) == "Gamepad" then return { "K:" .. io.KeyCode.Name, "T:" .. io.UserInputType.Name } end
  return { "T:" .. io.UserInputType.Name }
end
local function casPublish(svc)
  local set, list = {}, {}
  for _, a in pairs(cas.actions) do for _, e in ipairs(a.inputs) do for _, k in ipairs(casKeys(e)) do set[k] = true end end end
  for k in pairs(set) do table.insert(list, k) end
  svc:__SetBound(list)
end
local function casStack(keys)
  local out, seen, want = {}, {}, {}
  for _, k in ipairs(keys) do want[k] = true end
  for _, a in pairs(cas.actions) do
    for _, e in ipairs(a.inputs) do for _, k in ipairs(casKeys(e)) do if want[k] and not seen[a] then seen[a] = true table.insert(out, a) end end end
  end
  table.sort(out, function(x, y) if x.priority ~= y.priority then return x.priority > y.priority end return x.seq > y.seq end)
  return out
end
-- A handler run: true when it sinks the input.
local function casCall(a, state, io)
  local co = coroutine.create(a.fn)
  local ok, res = coroutine.resume(co, a.name, state, io)
  if not ok then task.spawn(error, res, 0) return true end
  if coroutine.status(co) ~= "dead" then return true end
  return res ~= Enum.ContextActionResult.Pass
end
local function casCancelInputs(svc, name)
  local a = cas.actions[name]
  if not a then return end
  for key, n in pairs(cas.active) do
    if n == name then cas.active[key] = nil casCall(a, Enum.UserInputState.Cancel, svc:__CancelObject()) end
  end
end
local function casDispatch(svc, ev, io, processed)
  local keys, sunk = casInputKeys(io), false
  local key = keys[1] -- (what an action that took it is held under)
  if not processed then
    local state, owner = io.UserInputState, cas.active[key] and cas.actions[cas.active[key]]
    if owner then
      sunk = true
      casCall(owner, state, io)
      if state == Enum.UserInputState.End or state == Enum.UserInputState.Cancel then cas.active[key] = nil end
    elseif state == Enum.UserInputState.Begin or state == Enum.UserInputState.Change then
      for _, a in ipairs(casStack(keys)) do
        if casCall(a, state, io) then sunk = true if state == Enum.UserInputState.Begin then cas.active[key] = a.name end break end
      end
    end
  end
  game:GetService("UserInputService"):__FireInput(ev, io, processed or sunk, sunk)
end
local CAS_SLOTS = { UDim2.new(1, -170, 1, -95), UDim2.new(1, -165, 1, -165), UDim2.new(1, -100, 1, -195), UDim2.new(1, -235, 1, -85), UDim2.new(1, -230, 1, -155), UDim2.new(1, -175, 1, -230), UDim2.new(1, -105, 1, -260) }
local function casButton(a)
  local used, count = {}, 0
  for _, b in pairs(cas.actions) do if b.button then used[b.slot] = true count += 1 end end
  if count >= 7 then return end
  local lp = game:GetService("Players").LocalPlayer
  local pg = lp and lp:FindFirstChildOfClass("PlayerGui")
  if not pg then return end
  local gui = pg:FindFirstChild("ContextActionGui")
  if not gui then gui = Instance.new("ScreenGui") gui.Name = "ContextActionGui" gui.ResetOnSpawn = false gui.Parent = pg end
  local frame = gui:FindFirstChild("ContextButtonFrame")
  if not frame then frame = Instance.new("Frame") frame.Name = "ContextButtonFrame" frame.Size = UDim2.fromScale(1, 1) frame.BackgroundTransparency = 1 frame.Parent = gui end
  local slot = 1
  while used[slot] do slot += 1 end
  local btn = Instance.new("ImageButton")
  btn.Name = "ContextActionButton" btn.Size = UDim2.fromOffset(60, 60) btn.AnchorPoint = Vector2.new(0.5, 0.5) btn.Position = CAS_SLOTS[slot]
  btn.BackgroundColor3 = Color3.fromRGB(251, 246, 236) btn.BackgroundTransparency = 0.1 btn.Image = "" btn.AutoButtonColor = false
  local corner = Instance.new("UICorner") corner.CornerRadius = UDim.new(0.5, 0) corner.Parent = btn
  local ring = Instance.new("UIStroke") ring.Color = Color3.fromRGB(227, 107, 69) ring.Thickness = 2.5 ring.Transparency = 0 ring.Parent = btn
  local icon = Instance.new("ImageLabel") icon.Name = "ActionIcon" icon.BackgroundTransparency = 1 icon.Size = UDim2.fromScale(0.7, 0.7) icon.AnchorPoint = Vector2.new(0.5, 0.5) icon.Position = UDim2.fromScale(0.5, 0.5) icon.Image = a.image or "" icon.Parent = btn
  local title = Instance.new("TextLabel") title.Name = "ActionTitle" title.BackgroundTransparency = 1 title.Size = UDim2.fromScale(0.84, 0.42) title.AnchorPoint = Vector2.new(0.5, 0.5) title.Position = UDim2.fromScale(0.5, 0.5)
  title.Text = a.title or "" title.TextColor3 = Color3.fromRGB(42, 36, 32) title.TextScaled = true title.Font = Enum.Font.Nunito title.Parent = btn
  local function press(state) return function(io)
    if io.UserInputType ~= Enum.UserInputType.Touch and io.UserInputType ~= Enum.UserInputType.MouseButton1 then return end
    if cas.actions[a.name] == a then casCall(a, state, io) end
  end end
  btn.InputBegan:Connect(press(Enum.UserInputState.Begin))
  btn.InputEnded:Connect(press(Enum.UserInputState.End))
  btn.Parent = frame
  a.button, a.slot = btn, slot
end
local function casUnbind(svc, name)
  local a = cas.actions[name]
  if not a then return end
  casCancelInputs(svc, name)
  cas.actions[name] = nil
  if a.button then a.button:Destroy() a.button = nil end
  casPublish(svc)
end
local function casBind(svc, name, fn, touch, priority, ...)
  if type(name) ~= "string" then error("Argument 1 missing or nil", 3) end
  if type(fn) ~= "function" then error("Argument 2 missing or nil", 3) end
  if not cas.hooked then cas.hooked = true svc.__Input:Connect(function(ev, io, processed) casDispatch(svc, ev, io, processed) end) end
  local old = cas.actions[name]
  if old then casUnbind(svc, name) end
  local inputs = { ... }
  cas.seq += 1
  local a = { name = name, fn = fn, touch = touch and true or false, priority = tonumber(priority) or 2000, inputs = inputs, seq = cas.seq,
    title = old and old.title, image = old and old.image, description = old and old.description }
  -- An input in progress that this action now comes first for: its old handler hears Cancel.
  for _, e in ipairs(inputs) do for _, k in ipairs(casKeys(e)) do
    local was = cas.active[k] and cas.actions[cas.active[k]]
    if was and a.priority >= was.priority then cas.active[k] = nil casCall(was, Enum.UserInputState.Cancel, svc:__CancelObject()) end
  end end
  cas.actions[name] = a
  if a.touch and game:GetService("UserInputService").TouchEnabled then casButton(a) end
  casPublish(svc)
end
local function casInfo(a)
  local order = 0
  for _, b in pairs(cas.actions) do if b.seq <= a.seq then order += 1 end end
  return { stackOrder = order, priorityLevel = a.priority, createTouchButton = a.touch, inputTypes = table.clone(a.inputs), description = a.description, title = a.title, image = a.image }
end
local function casMember(self, name) member(self, "ContextActionService", name) end
function lib.methods.BindAction(self, name, fn, touch, ...) casMember(self, "BindAction") casBind(self, name, fn, touch, 2000, ...) end
function lib.methods.BindActionToInputTypes(self, name, fn, touch, ...) casMember(self, "BindActionToInputTypes") casBind(self, name, fn, touch, 2000, ...) end
function lib.methods.BindActionAtPriority(self, name, fn, touch, priority, ...) casMember(self, "BindActionAtPriority") casBind(self, name, fn, touch, priority, ...) end
function lib.methods.UnbindAction(self, name) casMember(self, "UnbindAction") casUnbind(self, name) end
function lib.methods.UnbindAllActions(self) casMember(self, "UnbindAllActions") for name in pairs(table.clone(cas.actions)) do casUnbind(self, name) end end
function lib.methods.GetBoundActionInfo(self, name) casMember(self, "GetBoundActionInfo") local a = cas.actions[name] return a and casInfo(a) or {} end
function lib.methods.GetAllBoundActionInfo(self) casMember(self, "GetAllBoundActionInfo") local out = {} for n, a in pairs(cas.actions) do out[n] = casInfo(a) end return out end
function lib.methods.GetButton(self, name)
  if typeof(self) == "Instance" and self:IsA("Controller") then return self:getButton(name) end -- (a skateboard's Controller: the engine's, by its old name)
  casMember(self, "GetButton") local a = cas.actions[name] return a and a.button or nil
end
function lib.methods.SetTitle(self, name, text) casMember(self, "SetTitle") local a = cas.actions[name] if not a then return end a.title = text if a.button then a.button.ActionTitle.Text = tostring(text) end end
function lib.methods.SetImage(self, name, image) casMember(self, "SetImage") local a = cas.actions[name] if not a then return end a.image = image if a.button then a.button.ActionIcon.Image = tostring(image) end end
-- (A method written here stands in for every class's method of its name: EditableMesh:SetPosition is the engine's, reached
-- by its own name, __SetPosition. test/apibatch.test.mjs fails on a new such clash.)
function lib.methods.SetPosition(self, name, pos)
  if typeof(self) == "Instance" and self:IsA("EditableMesh") then return self:__SetPosition(name, pos) end
  casMember(self, "SetPosition") local a = cas.actions[name] if a and a.button and typeof(pos) == "UDim2" then a.button.Position = pos end
end
function lib.methods.SetDescription(self, name, text) casMember(self, "SetDescription") local a = cas.actions[name] if a then a.description = text end end
function lib.methods.BindActivate(self, inputType, ...) casMember(self, "BindActivate") cas.activate[tostring(inputType)] = { ... } end
function lib.methods.UnbindActivate(self, inputType) casMember(self, "UnbindActivate") cas.activate[tostring(inputType)] = nil end
function lib.methods.GetCurrentLocalToolIcon(self)
  casMember(self, "GetCurrentLocalToolIcon")
  local lp = game:GetService("Players").LocalPlayer
  local tool = lp and lp.Character and lp.Character:FindFirstChildOfClass("Tool")
  return tool and tool.TextureId or nil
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
lib.methods.Invoke, lib.methods.InvokeServer, lib.methods.InvokeClient = lib.Invoke, lib.InvokeServer, lib.InvokeClient

-- MarketplaceService receipts (mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md, classes/MarketplaceService.yaml).
-- The engine fires __Receipt with each unresolved developer-product receipt; "A bound handler takes precedence" (one
-- whose filter holds the ProductId, then a catch-all), else ProcessReceipt; with neither, "your receipts will be
-- auto-acknowledged". The handler may yield ("the callback result is still accepted when the result returns"); an error
-- counts as not processed and is reported (OURS). __ReceiptDone tells the engine whether the purchase is resolved.
local receiptHandlers, receiptHooked = {}, false
local function receiptHandlerFor(id)
  for _, h in ipairs(receiptHandlers) do if h.conn.Connected and h.kind == Enum.ReceiptType.DeveloperProduct and h.filter and h.filter[id] then return h.fn end end
  for _, h in ipairs(receiptHandlers) do if h.conn.Connected and h.kind == Enum.ReceiptType.DeveloperProduct and not h.filter then return h.fn end end
  return nil
end
receiptHook = function(svc)
  if receiptHooked then return end
  receiptHooked = true
  svc.__Receipt:Connect(function(r)
    local fn, bound = receiptHandlerFor(r.ProductId), true
    if not fn then fn, bound = held[svc] and held[svc].ProcessReceipt, false end
    if not fn then svc:__ReceiptDone(r.PurchaseId, true) return end
    local ok, res = pcall(fn, r)
    if not ok then task.spawn(error, res, 0) end
    svc:__ReceiptDone(r.PurchaseId, ok and (if bound then res == Enum.ReceiptDecision.Processed else res == Enum.ProductPurchaseDecision.PurchaseGranted))
  end)
end
-- BindReceiptHandler(transactionType, handler, filter?): "registers a callback to process receipts of a specific
-- Enum.ReceiptType"; returns an RBXScriptConnection (Disconnect unbinds it). Errors when "A handler is already registered
-- for the same Enum.ReceiptType and product ID combination". (Robux transfer receipts never come here: no transfers.)
function lib.methods.BindReceiptHandler(self, kind, handler, filter)
  member(self, "MarketplaceService", "BindReceiptHandler")
  if typeof(kind) ~= "EnumItem" or not (kind == Enum.ReceiptType.DeveloperProduct or kind == Enum.ReceiptType.RobuxTransferSender or kind == Enum.ReceiptType.RobuxTransferReceiver) then error("BindReceiptHandler: transactionType must be an Enum.ReceiptType", 2) end
  if type(handler) ~= "function" then error("BindReceiptHandler: handler must be a function", 2) end
  local set
  if filter ~= nil then
    if type(filter) ~= "table" then error("BindReceiptHandler: filter must be an array of product ids", 2) end
    set = {}
    for _, id in ipairs(filter) do set[id] = true end
  end
  for _, h in ipairs(receiptHandlers) do
    if h.conn.Connected and h.kind == kind then
      if set == nil and h.filter == nil then error("BindReceiptHandler: a handler is already registered for " .. tostring(kind), 2) end
      if set and h.filter then for id in pairs(set) do if h.filter[id] then error("BindReceiptHandler: a handler is already registered for product " .. tostring(id), 2) end end end
    end
  end
  local conn = Instance.new("BindableEvent").Event:Connect(function() end)
  table.insert(receiptHandlers, { kind = kind, fn = handler, filter = set, conn = conn })
  if kind == Enum.ReceiptType.DeveloperProduct then receiptHook(self) self:__ReceiptHandlerBound() end
  return conn
end

-- DataModel:BindToClose(fn): "Bound functions are called in parallel and run at the same time", each passed an
-- Enum.CloseReason (classes/DataModel.yaml); the engine fires __Close as the session ends (DataModel:close).
local closeFns, closeHooked = {}, false
function lib.methods.BindToClose(self, fn)
  member(self, "DataModel", "BindToClose")
  if type(fn) ~= "function" then error("BindToClose: function expected", 2) end
  table.insert(closeFns, fn)
  if not closeHooked then
    closeHooked = true
    self.__Close:Connect(function(reason) for _, f in ipairs(table.clone(closeFns)) do task.spawn(f, reason) end end)
  end
end

-- task.synchronize / task.desynchronize (libraries/task.yaml): "Only scripts which are descendants of an Actor may call
-- this method. If a script outside of an Actor calls this method, an error will be raised." Here every script runs in
-- the serial phase and there's no parallel one (OURS), so inside an Actor both return at once. A ModuleScript may call
-- them when "required by a script that is a descendant of an Actor": OURS, a ModuleScript is let through (who required
-- it isn't known here).
local function actorOnly(name)
  local ok, env = pcall(getfenv, 3)
  local s = ok and type(env) == "table" and env.script
  if typeof(s) == "Instance" and (s:IsA("ModuleScript") or s:FindFirstAncestorWhichIsA("Actor")) then return end
  error(name .. " can only be called from a script that is a descendant of an Actor", 3)
end
function lib.synchronize() actorOnly("task.synchronize") end
function lib.desynchronize() actorOnly("task.desynchronize") end

-- RunService:BindToSimulation / BindToAnimation (fn, frequency, priority) and their Parallel forms
-- (classes/RunService.yaml): fn(deltaTime) at a fixed Enum.StepFrequency (default Hz60), lower priorities first (default
-- 2000), returning an RBXScriptConnection that unbinds. Animation bindings run each frame after PreAnimation, before
-- the animators; simulation ones after PreSimulation (play.js: __Animation, __Simulation), as with
-- Workspace.UseFixedSimulation on (OURS: always on). A binding runs as many fixed steps as its frequency owes (at most 8
-- a frame), each passed 1 / frequency. The Parallel forms need a script in an Actor and run after the serial ones,
-- serially here. OURS: equal priorities in binding order; reading unsynchronized properties isn't refused; a yield in
-- one isn't refused either.
local STEP_HZ = { Hz60 = 60, Hz30 = 30, Hz15 = 15, Hz10 = 10, Hz5 = 5, Hz1 = 1 }
local fixedBinds, fixedSeq, fixedHooked = { Animation = {}, Simulation = {} }, 0, {}
local function bindFixed(self, phase, name, parallel, fn, freq, priority)
  if type(fn) ~= "function" then error(name .. ": function expected", 3) end
  local hz = 60
  if freq ~= nil then
    if typeof(freq) ~= "EnumItem" or freq.EnumType ~= Enum.StepFrequency then error(name .. ": frequency must be an Enum.StepFrequency", 3) end
    hz = STEP_HZ[freq.Name]
  end
  if priority ~= nil and type(priority) ~= "number" then error(name .. ": priority must be a number", 3) end
  local conn = Instance.new("BindableEvent").Event:Connect(function() end) -- (returned: its Disconnect unbinds)
  fixedSeq += 1
  local list = fixedBinds[phase]
  table.insert(list, { fn = fn, step = 1 / hz, acc = 0, prio = priority or 2000, par = parallel, seq = fixedSeq, conn = conn })
  table.sort(list, function(a, b)
    if a.par ~= b.par then return not a.par end
    if a.prio ~= b.prio then return a.prio < b.prio end
    return a.seq < b.seq
  end)
  if not fixedHooked[phase] then
    fixedHooked[phase] = true
    self["__" .. phase]:Connect(function(dt)
      for _, b in ipairs(table.clone(list)) do
        if not b.conn.Connected then
          local i = table.find(list, b) if i then table.remove(list, i) end
        else
          b.acc += dt
          local n = 0
          while b.acc >= b.step - 1e-6 and n < 8 and b.conn.Connected do
            b.acc -= b.step n += 1
            local ok, err = pcall(b.fn, b.step)
            if not ok then task.spawn(error, err, 0) end
          end
          if n == 8 then b.acc = 0 end
        end
      end
    end)
  end
  return conn
end
function lib.methods.BindToSimulation(self, fn, freq, priority) member(self, "RunService", "BindToSimulation") return bindFixed(self, "Simulation", "BindToSimulation", false, fn, freq, priority) end
function lib.methods.BindToAnimation(self, fn, freq, priority) member(self, "RunService", "BindToAnimation") return bindFixed(self, "Animation", "BindToAnimation", false, fn, freq, priority) end
function lib.methods.BindToSimulationParallel(self, fn, freq, priority)
  member(self, "RunService", "BindToSimulationParallel") actorOnly("BindToSimulationParallel")
  return bindFixed(self, "Simulation", "BindToSimulationParallel", true, fn, freq, priority)
end
function lib.methods.BindToAnimationParallel(self, fn, freq, priority)
  member(self, "RunService", "BindToAnimationParallel") actorOnly("BindToAnimationParallel")
  return bindFixed(self, "Animation", "BindToAnimationParallel", true, fn, freq, priority)
end

-- BasePart:BindToCollisionSummaries(callback) (classes/BasePart.yaml): the callback gets, once a frame after the
-- simulation, the part's contact summaries (runtime/collisionsummaries.js fires __CollisionSummaries with them). "Throws
-- an error if callback is nil, or if the part is not a descendant of Workspace." The connection's Disconnect ends it;
-- destroying the part disconnects it. OURS: the error messages' words.
function lib.methods.BindToCollisionSummaries(self, callback)
  member(self, "BasePart", "BindToCollisionSummaries")
  if type(callback) ~= "function" then error("BindToCollisionSummaries: a callback function was expected, got " .. typeof(callback), 2) end
  if not self:IsDescendantOf(workspace) then error("BindToCollisionSummaries: the part must be a descendant of the Workspace", 2) end
  return self.__CollisionSummaries:Connect(callback)
end

-- GuiService:SendNotification(notificationInfo) and DismissNotification(id) (classes/GuiService.yaml): the card is
-- runtime/notifications.js's, in Claude Studio's own look. notificationInfo: Title, Text, Icon, Buttons (each a Text, a
-- ButtonType (Enum.NotificationButtonType, Primary unless Secondary) and an OnActivated function; OnActivate taken too,
-- the reference names it both ways), OnDisplay and OnDismiss. Returns the notification's id ("" if it couldn't be
-- queued). OnDisplay runs when it shows (it can wait its turn: three show at a time), a button's OnActivated when it's
-- pressed (which dismisses it), OnDismiss when it goes, however it goes. OURS: the error messages' words; at most two
-- buttons show.
local guiNotes
local function guiNoteEvent(key, what, index)
  local n = guiNotes[key]
  if not n then return end
  if what == "Display" then
    if n.display then task.spawn(n.display) end
  elseif what == "Button" then
    local f = n.buttons[index]
    if f then task.spawn(f) end
  elseif what == "Dismiss" then
    guiNotes[key] = nil
    if n.dismiss then task.spawn(n.dismiss) end
  end
end
function lib.methods.SendNotification(self, info)
  member(self, "GuiService", "SendNotification")
  if type(info) ~= "table" then error("SendNotification: notificationInfo must be a table", 2) end
  for _, k in { "OnDisplay", "OnDismiss" } do
    if info[k] ~= nil and type(info[k]) ~= "function" then error("SendNotification: " .. k .. " must be a function", 2) end
  end
  if not guiNotes then guiNotes = {} self.__GuiNotification:Connect(guiNoteEvent) end
  local shown, fns = {}, {}
  if info.Buttons ~= nil then
    if type(info.Buttons) ~= "table" then error("SendNotification: Buttons must be an array of button tables", 2) end
    for i, b in info.Buttons do
      if type(b) ~= "table" then error("SendNotification: button " .. i .. " must be a table", 2) end
      local f = b.OnActivated or b.OnActivate
      if f ~= nil and type(f) ~= "function" then error("SendNotification: button " .. i .. "'s OnActivated must be a function", 2) end
      table.insert(shown, { tostring(b.Text or ""), b.ButtonType ~= Enum.NotificationButtonType.Secondary })
      fns[i] = f
    end
  end
  local key = self:__Notify(info.Title, info.Text, info.Icon, shown)
  if key ~= "" then guiNotes[key] = { display = info.OnDisplay, dismiss = info.OnDismiss, buttons = fns } end
  return key
end
function lib.methods.DismissNotification(self, id)
  member(self, "GuiService", "DismissNotification")
  return self:__Dismiss(id)
end

-- ContentProvider:PreloadAsync(contentIdList, callback) (classes/ContentProvider.yaml; the fetching is web/datamodel.js
-- __PreloadStart): yields until every asset the list links to has finished loading; the callback runs for each as it
-- finishes, with its content id and final Enum.AssetFetchStatus. "The method itself will not error" for a failed asset.
function lib.methods.PreloadAsync(self, list, callback)
  member(self, "ContentProvider", "PreloadAsync")
  if callback ~= nil and type(callback) ~= "function" then error("PreloadAsync: callbackFunction must be a function", 2) end
  local token = self:__PreloadStart(list)
  local conn = callback and self.__PreloadStep:Connect(function(t, id, status) if t == token then callback(id, status) end end)
  self:__PreloadWait(token)
  if conn then conn:Disconnect() end
end

-- The curve key methods (classes/FloatCurve.yaml, RotationCurve.yaml, ValueCurve.yaml): keys are Luau datatypes
-- (lib_raycast.h), kept by the engine as plain values (web/datamodel.js __CurveKeyAt, __CurveInsert, __CurveSet).
local KEY_TYPE = { FloatCurve = "FloatCurveKey", RotationCurve = "RotationCurveKey", ValueCurve = "ValueCurveKey" }
local function keyTypeOf(self, name)
  local kt = typeof(self) == "Instance" and KEY_TYPE[self.ClassName]
  if not kt then error(name .. " is not a valid member of " .. (typeof(self) == "Instance" and self.ClassName or typeof(self)), 3) end
  return kt
end
local function keyParts(k, kt, name)
  if typeof(k) ~= kt then error(name .. ": expected a " .. kt .. ", got " .. typeof(k), 3) end
  return k.Time, k.Value, k.Interpolation, k.LeftTangent or false, k.RightTangent or false
end
local function makeKey(kt, t, v, mode, lt, rt)
  local m = Enum.KeyInterpolationMode[mode]
  local k = (kt == "FloatCurveKey" and FloatCurveKey or kt == "RotationCurveKey" and RotationCurveKey or ValueCurveKey).new(t, v, m)
  if type(lt) == "number" then k.LeftTangent = lt end
  if type(rt) == "number" and m == Enum.KeyInterpolationMode.Cubic then k.RightTangent = rt end
  return k
end
function lib.methods.GetKeyAtIndex(self, i)
  local kt = keyTypeOf(self, "GetKeyAtIndex")
  if type(i) ~= "number" then error("GetKeyAtIndex: index must be a number", 2) end
  return makeKey(kt, self:__CurveKeyAt(i))
end
function lib.methods.GetKeys(self)
  local kt = keyTypeOf(self, "GetKeys")
  local out = {}
  for i = 1, self.Length do out[i] = makeKey(kt, self:__CurveKeyAt(i)) end
  return out
end
function lib.methods.InsertKey(self, key)
  local kt = keyTypeOf(self, "InsertKey")
  local added, at = self:__CurveInsert(keyParts(key, kt, "InsertKey"))
  return { added, at }
end
function lib.methods.InsertKeyValue(self, time, value, interp)
  member(self, "ValueCurve", "InsertKeyValue")
  local added, at = self:__CurveInsert(keyParts(ValueCurveKey.new(time, value, interp), "ValueCurveKey", "InsertKeyValue"))
  return { added, at }
end
function lib.methods.SetKeys(self, keys)
  local kt = keyTypeOf(self, "SetKeys")
  if type(keys) ~= "table" then error("SetKeys: keys must be an array", 2) end
  local raw = {}
  for i, k in ipairs(keys) do raw[i] = { keyParts(k, kt, "SetKeys") } end
  return self:__CurveSet(raw)
end

-- HapticEffect:SetWaveformKeys(keys) and GetWaveformKeys() (classes/HapticEffect.yaml): FloatCurveKeys, times in
-- milliseconds, values 0 to 1; GetWaveformKeys only for Type Custom (web/datamodel.js __HapticKeys, __HapticSetKeys).
function lib.methods.SetWaveformKeys(self, keys)
  member(self, "HapticEffect", "SetWaveformKeys")
  if type(keys) ~= "table" then error("SetWaveformKeys: keys must be an array of FloatCurveKey", 2) end
  local raw = {}
  for i, k in ipairs(keys) do raw[i] = { keyParts(k, "FloatCurveKey", "SetWaveformKeys") } end
  self:__HapticSetKeys(raw)
end
function lib.methods.GetWaveformKeys(self)
  member(self, "HapticEffect", "GetWaveformKeys")
  local out = {}
  for i, k in ipairs(self:__HapticKeys()) do out[i] = makeKey("FloatCurveKey", k[1], k[2], k[3], k[4], k[5]) end
  return out
end

-- CaptureService's callbacks (classes/CaptureService.yaml; the capturing is web/datamodel.js __CaptureShot and the rest,
-- and web/runtime/captures.js): each call gets a token, and its callback runs when __CaptureDone carries that token.
local function captureDone(self, token, f)
  local conn
  conn = self.__CaptureDone:Connect(function(t, ...) if t == token then conn:Disconnect() f(...) end end)
end
local function needFn(f, method, what, optional)
  if (f ~= nil or not optional) and type(f) ~= "function" then error(method .. ": " .. what .. " must be a function", 3) end
end
-- CaptureScreenshot(onCaptureReady): the callback gets the capture's temporary content id.
function lib.methods.CaptureScreenshot(self, onCaptureReady)
  member(self, "CaptureService", "CaptureScreenshot")
  needFn(onCaptureReady, "CaptureScreenshot", "onCaptureReady")
  captureDone(self, self:__CaptureShot(false, false), function(result, id) if result == "Success" then onCaptureReady(id) end end)
end
-- TakeScreenshotCaptureAsync(onCaptureReady, captureParams): the callback gets an Enum.ScreenshotCaptureResult and, on
-- success, a ScreenshotCapture. captureParams.UICaptureMode: Enum.UICaptureMode.All keeps the UI.
function lib.methods.TakeScreenshotCaptureAsync(self, onCaptureReady, captureParams)
  member(self, "CaptureService", "TakeScreenshotCaptureAsync")
  needFn(onCaptureReady, "TakeScreenshotCaptureAsync", "onCaptureReady")
  if captureParams ~= nil and type(captureParams) ~= "table" then error("TakeScreenshotCaptureAsync: captureParams must be a table", 2) end
  local ui = captureParams ~= nil and captureParams.UICaptureMode == Enum.UICaptureMode.All
  captureDone(self, self:__CaptureShot(true, ui), onCaptureReady)
end
-- StartVideoCaptureAsync(onCaptureReady, captureParams): an Enum.VideoCaptureStartedResult now; the callback, when
-- the recording ends, gets an Enum.VideoCaptureResult and a VideoCapture.
function lib.methods.StartVideoCaptureAsync(self, onCaptureReady, captureParams)
  member(self, "CaptureService", "StartVideoCaptureAsync")
  needFn(onCaptureReady, "StartVideoCaptureAsync", "onCaptureReady")
  local result, token = self:__VideoStart()
  if result == Enum.VideoCaptureStartedResult.Success then captureDone(self, token, onCaptureReady) end
  return result
end
-- PromptSaveCapturesToGallery(captures, resultCallback): the callback gets each capture mapped to whether it was saved.
function lib.methods.PromptSaveCapturesToGallery(self, captures, resultCallback)
  member(self, "CaptureService", "PromptSaveCapturesToGallery")
  if type(captures) ~= "table" then error("PromptSaveCapturesToGallery: captures must be an array", 2) end
  needFn(resultCallback, "PromptSaveCapturesToGallery", "resultCallback")
  captureDone(self, self:__SavePrompt(captures), function(saved)
    local results = {}
    for _, c in captures do results[c] = saved end
    resultCallback(results)
  end)
end
-- PromptShareCapture(captureContent, launchData, onAcceptedCallback, onDeniedCallback).
function lib.methods.PromptShareCapture(self, content, launchData, onAccepted, onDenied)
  member(self, "CaptureService", "PromptShareCapture")
  needFn(onAccepted, "PromptShareCapture", "onAcceptedCallback", true)
  needFn(onDenied, "PromptShareCapture", "onDeniedCallback", true)
  captureDone(self, self:__SharePrompt(content, launchData), function(shared)
    if shared then if onAccepted then onAccepted() end elseif onDenied then onDenied() end
  end)
end

-- EncodingService:ComputeStringHash(input, algorithm) (classes/EncodingService.yaml): ComputeBufferHash over the
-- string's bytes, as a string of the digest's bytes. Written here so binary strings cross unchanged.
function lib.methods.ComputeStringHash(self, input, algorithm)
  member(self, "EncodingService", "ComputeStringHash")
  if type(input) ~= "string" then error("ComputeStringHash: input must be a string", 2) end
  return buffer.tostring(self:ComputeBufferHash(buffer.fromstring(input), algorithm))
end

-- CollectionService:CreateCollection(query, root) and GetCollections(instance) (classes/CollectionService.yaml,
-- datatypes/Collection.yaml): a Collection tracks root's descendants (root: Workspace by default) that match the query
-- (web/selector.js). Each frame, before PreAnimation (play.js: __Collections), what changed is looked at: an instance
-- that stopped matching leaves (its callbacks disconnected, then OnRemoved), one that started matching joins (OnAdded,
-- then it's a member and its callbacks connect). Callbacks, each assigned once: OnAdded and OnRemoved; OnX for any
-- class's event X (connected on the members that have it; the instance first, then the event's arguments);
-- OnPropertyChanged.X and OnAttributeChanged.X; OnHeartbeat, OnPreRender, OnPreAnimation, OnPreSimulation and
-- OnPostSimulation (once a step for each member, with deltaTime). A callback whose instance stopped matching before it
-- ran is skipped, and the instance leaves then. Assigning OnAdded runs it for the members already there. Enabled false
-- empties it (OnRemoved for each); true finds the members again. Destroy empties and stops it. A collection runs until
-- destroyed, whatever holds it. OURS: the error messages' words; a yield in a RunService callback or ForEach isn't
-- refused; a collection is looked at once a frame (and when made), so OnAdded runs then, not at once.
local collections, collState = {}, setmetatable({}, { __mode = "k" })
local RUN_CB = { OnHeartbeat = "Heartbeat", OnPreRender = "PreRender", OnPreAnimation = "PreAnimation", OnPreSimulation = "PreSimulation", OnPostSimulation = "PostSimulation" }
local collHooked = false
local function collLeave(c, inst)
  if not c.members[inst] then return end
  c.members[inst] = nil
  local i = table.find(c.list, inst) if i then table.remove(c.list, i) end
  for _, cn in ipairs(c.conns[inst] or {}) do cn:Disconnect() end
  c.conns[inst] = nil
  if c.cbs.OnRemoved then task.spawn(c.cbs.OnRemoved, inst) end
end
-- A member's callback, run only while it's a member and still matches.
local function collGuard(c, inst, fn)
  return function(...)
    if not c.members[inst] then return end
    if not c.cs:__studioCollectionMatches(c.id, inst) then collLeave(c, inst) return end
    fn(inst, ...)
  end
end
local function collConnectOne(c, inst, kind, name, fn)
  local ok, sig
  if kind == "event" then ok, sig = pcall(function() return inst[name] end) ok = ok and typeof(sig) == "RBXScriptSignal"
  elseif kind == "prop" then ok, sig = pcall(inst.GetPropertyChangedSignal, inst, name)
  else ok, sig = true, inst:GetAttributeChangedSignal(name) end
  if not ok then return end -- (members without it are skipped)
  table.insert(c.conns[inst], sig:Connect(collGuard(c, inst, fn)))
end
local function collJoin(c, inst)
  if not (c.alive and c.enabled) or c.members[inst] then return end
  if c.cbs.OnAdded then task.spawn(c.cbs.OnAdded, inst) end
  if not (c.alive and c.enabled) or c.members[inst] then return end -- (OnAdded may have changed that)
  c.members[inst] = true
  table.insert(c.list, inst)
  c.conns[inst] = {}
  for name, fn in pairs(c.events) do collConnectOne(c, inst, "event", name, fn) end
  for name, fn in pairs(c.props) do collConnectOne(c, inst, "prop", name, fn) end
  for name, fn in pairs(c.attrs) do collConnectOne(c, inst, "attr", name, fn) end
end
local function collUpdate(c, force)
  if not (c.alive and c.enabled) then return end
  local now = c.cs:__studioCollectionScan(c.id, force)
  if now == nil then return end
  local set = {}
  for _, i in ipairs(now) do set[i] = true end
  for _, i in ipairs(table.clone(c.list)) do if not set[i] then collLeave(c, i) end end
  for _, i in ipairs(now) do if not c.members[i] and c.alive and c.enabled then collJoin(c, i) end end
end
local function collAlive(c, name) if not c.alive then error(name .. ": the collection has been destroyed", 3) end end
local function collAssign(c, where, kind, key, name, fn)
  if type(fn) ~= "function" then error("a collection's " .. name .. " must be a function", 3) end
  if where[key] ~= nil then error(name .. " has already been assigned (each callback can be assigned only once)", 3) end
  where[key] = fn
  for _, inst in ipairs(c.list) do collConnectOne(c, inst, kind, key, fn) end
end
local function namedProxy(c, where, kind, label)
  return setmetatable({}, {
    __index = function(_, k) return where[k] end,
    __newindex = function(_, k, fn)
      if type(k) ~= "string" then error(label .. ": a name was expected", 2) end
      if kind == "prop" and not c.cs:__studioMemberName(k, "prop") then error(label .. "." .. k .. ": no class has a property named " .. k, 2) end
      collAssign(c, where, kind, k, label .. "." .. k, fn)
    end,
    __metatable = "The metatable is locked",
  })
end
local CollectionMT = { __type = "Collection", __metatable = "The metatable is locked" }
function CollectionMT.__tostring() return "Collection" end
local collMethods = {}
function collMethods.Destroy(obj)
  local c = collState[obj]
  if not c or not c.alive then return end
  for _, i in ipairs(table.clone(c.list)) do collLeave(c, i) end
  for _, cn in pairs(c.run) do cn:Disconnect() end
  c.alive = false
  local i = table.find(collections, c) if i then table.remove(collections, i) end
  c.cs:__studioCollectionFree(c.id)
end
function collMethods.ForEach(obj, fn)
  local c = collState[obj]
  if not c then error("Expected ':' not '.' calling member function ForEach", 2) end
  collAlive(c, "ForEach")
  if type(fn) ~= "function" then error("ForEach: function expected", 2) end
  for _, i in ipairs(table.clone(c.list)) do if c.members[i] then fn(i) end end
end
function collMethods.GetCount(obj)
  local c = collState[obj]
  if not c then error("Expected ':' not '.' calling member function GetCount", 2) end
  return #c.list
end
function CollectionMT.__index(obj, k)
  local c = collState[obj]
  if k == "Enabled" then return c.enabled elseif k == "Query" then return c.query elseif k == "Root" then return c.root end
  if collMethods[k] then return collMethods[k] end
  if k == "OnPropertyChanged" then return c.propProxy elseif k == "OnAttributeChanged" then return c.attrProxy end
  if type(k) == "string" and k:sub(1, 2) == "On" and #k > 2 then return c.cbs[k] or c.events[k:sub(3)] end
  error(tostring(k) .. " is not a valid member of Collection", 2)
end
function CollectionMT.__newindex(obj, k, v)
  local c = collState[obj]
  if k == "Enabled" then
    if type(v) ~= "boolean" then error("Collection.Enabled must be a boolean", 2) end
    if v == c.enabled then return end
    if not v then for _, i in ipairs(table.clone(c.list)) do collLeave(c, i) end c.enabled = false
    else c.enabled = true collUpdate(c, true) end
    return
  end
  if k == "Query" or k == "Root" then error("Collection." .. k .. " is read-only", 2) end
  if type(k) ~= "string" or k:sub(1, 2) ~= "On" or #k <= 2 or k == "OnPropertyChanged" or k == "OnAttributeChanged" or collMethods[k] then error("can't assign " .. tostring(k) .. " on a Collection", 2) end
  if type(v) ~= "function" then error("a collection's " .. k .. " must be a function", 2) end
  if k == "OnAdded" or k == "OnRemoved" or RUN_CB[k] then
    if c.cbs[k] ~= nil then error(k .. " has already been assigned (each callback can be assigned only once)", 2) end
    c.cbs[k] = v
    if k == "OnAdded" then for _, i in ipairs(table.clone(c.list)) do task.spawn(v, i) end
    elseif RUN_CB[k] then
      c.run[k] = game:GetService("RunService")[RUN_CB[k]]:Connect(function(dt)
        if not (c.alive and c.enabled) then return end
        collUpdate(c) -- (only members that still match: a cheap check unless something changed)
        for _, i in ipairs(table.clone(c.list)) do
          if c.members[i] then local ok, err = pcall(v, i, dt) if not ok then task.spawn(error, err, 0) end end
        end
      end)
    end
    return
  end
  local ev = k:sub(3)
  if not c.cs:__studioMemberName(ev, "event") then error(k .. ": no class has an event named " .. ev, 2) end
  if c.events[ev] ~= nil then error(k .. " has already been assigned (each callback can be assigned only once)", 2) end
  c.events[ev] = v
  for _, inst in ipairs(c.list) do collConnectOne(c, inst, "event", ev, v) end
end
function lib.methods.CreateCollection(self, query, root)
  member(self, "CollectionService", "CreateCollection")
  if type(query) ~= "string" then error("CreateCollection: query must be a string", 2) end
  if root ~= nil and typeof(root) ~= "Instance" then error("CreateCollection: root must be an Instance", 2) end
  local id = self:__studioCollectionNew(query, root)
  local obj = setmetatable({}, CollectionMT)
  local c = { id = id, cs = self, obj = obj, query = query, root = root or game:GetService("Workspace"), enabled = true, alive = true,
    members = {}, list = {}, conns = {}, cbs = {}, events = {}, props = {}, attrs = {}, run = {} }
  c.propProxy = namedProxy(c, c.props, "prop", "OnPropertyChanged")
  c.attrProxy = namedProxy(c, c.attrs, "attr", "OnAttributeChanged")
  collState[obj] = c
  table.insert(collections, c)
  collUpdate(c, true)
  if not collHooked then
    collHooked = true
    game:GetService("RunService").__Collections:Connect(function()
      for _, cc in ipairs(table.clone(collections)) do collUpdate(cc) end
    end)
  end
  return obj
end
function lib.methods.GetCollections(self, inst)
  member(self, "CollectionService", "GetCollections")
  local out = {}
  for _, c in ipairs(collections) do if c.members[inst] then table.insert(out, c.obj) end end
  return out
end

-- MessagingService (classes/MessagingService.yaml): this one server is the whole game, so a message goes to this
-- server's subscribers (UNSURE that Roblox hands a server its own messages), the next frame. Topics are "1-80
-- characters"; "Size of message: 1kB" (as JSON here, OURS). The callback gets { Data = the message, Sent = "Unix time in
-- seconds" }; Disconnect on the returned connection unsubscribes. Both yield a frame.
local topics = {}
local function topicOf(self, name, topic)
  member(self, "MessagingService", name)
  if type(topic) ~= "string" or #topic < 1 or #topic > 80 then error(name .. ": topic must be a string of 1 to 80 characters", 3) end
end
function lib.methods.SubscribeAsync(self, topic, callback)
  topicOf(self, "SubscribeAsync", topic)
  if type(callback) ~= "function" then error("SubscribeAsync: callback must be a function", 2) end
  local ev = topics[topic]
  if not ev then ev = Instance.new("BindableEvent") topics[topic] = ev end
  local conn = ev.Event:Connect(callback)
  task.wait()
  return conn
end
function lib.methods.PublishAsync(self, topic, message)
  topicOf(self, "PublishAsync", topic)
  local data = copy(message, {})
  if #game:GetService("HttpService"):JSONEncode(data) > 1024 then error("PublishAsync: the message is larger than 1kB", 2) end
  local ev = topics[topic]
  task.wait()
  if ev then ev:Fire({ Data = data, Sent = os.time() }) end
end
-- loadstring(contents, chunkname?) (globals/LuaGlobals.yaml): "disabled by default"; ServerScriptService's
-- LoadStringEnabled "Toggles whether or not the loadstring function can be used by server scripts". Here a server
-- script is a Script (not a LocalScript, nor one whose RunContext is Client), or a ModuleScript outside the client's places (OURS: who required
-- it isn't known here). Otherwise, as Roblox's: nil, "loadstring() is not available". The function's environment is
-- the calling script's. stats(): "Returns the Stats service" (deprecated).
local compile = __studio_compile
local CLIENT_PLACES = { "StarterPlayer", "StarterGui", "StarterPack", "ReplicatedFirst", "Players" }
local function serverScript(s)
  if typeof(s) ~= "Instance" then return true end -- (no script: the engine's own)
  if s:IsA("LocalScript") then return false end
  if s:IsA("Script") then return s.RunContext ~= Enum.RunContext.Client end
  if s:IsA("ModuleScript") then
    for _, name in ipairs(CLIENT_PLACES) do local c = game:FindService(name) if c and s:IsDescendantOf(c) then return false end end
    return true
  end
  return false
end
function lib.loadstring(contents, chunkname)
  if type(contents) ~= "string" then error("invalid argument #1 to 'loadstring' (string expected, got " .. typeof(contents) .. ")", 2) end
  if chunkname ~= nil and type(chunkname) ~= "string" then error("invalid argument #2 to 'loadstring' (string expected, got " .. typeof(chunkname) .. ")", 2) end
  local env = getfenv(2) -- (the caller's: level 1 is this function)
  if type(env) ~= "table" then env = getfenv(0) end
  local sss = game:FindService("ServerScriptService")
  if not (sss and sss.LoadStringEnabled) or not serverScript(env.script) then return nil, "loadstring() is not available" end
  return compile(contents, chunkname, env)
end
function lib.stats() return game:GetService("Stats") end
-- require(module) (globals/RobloxGlobals.yaml): "Returns the value that was returned by the given ModuleScript, running
-- it if it has not been run yet"; it runs once and its single return value is kept for it (by the instance: a clone runs
-- again; a changed Source doesn't). It runs in a thread of its own (task.spawn), so it may yield (WaitForChild,
-- task.wait at its top) while the requirer waits, and one that doesn't returns at once. Another thread requiring it
-- meanwhile waits for the same value. A module that errors (or doesn't compile) has its error reported as any
-- thread's, and require raises "Requested module experienced an error while loading" (as Roblox's output shows it);
-- one requiring a module whose load is under it (round a cycle) raises "Requested module was required recursively";
-- code that returns no value, or more than one, makes require raise "Module code did not return exactly one value".
-- OURS: a module that failed runs again on a later require.
local requireId, requireLoad = __studio_requireId, __studio_requireLoad
local modules = {}   -- handle -> { requirer = the requiring thread, thread = its own, done, value, err }
local loadingBy = {} -- a module's thread -> its handle, while it loads
local function loadChain(t, id) -- is module id's load among those under thread t?
  local n = 0
  while t and n < 1000 do
    local h = loadingBy[t]
    if h == nil then return false end
    if h == id then return true end
    t = modules[h] and modules[h].requirer
    n += 1
  end
  return false
end
-- require-by-string (globals/LuaGlobals.yaml): a path resolved from the script that called require ("./" from
-- script.Parent, "../" from script.Parent.Parent, "@self/" from script, "@game/" from game); each further component is a
-- child by name, ".." the parent. Non-blocking: a module that isn't there yet is an error. OURS: the errors' wording
-- (Luau's for a path without a prefix; ours for one that doesn't resolve); require(assetId) isn't served (no network).
local function byPath(path, level)
  local env = getfenv(level + 1)
  local from = env and rawget(env, "script")
  if from == nil then from = rawget(getfenv(0), "script") end
  local start, rest
  for _, pre in { "./", "../", "@self/", "@game/" } do
    if string.sub(path, 1, #pre) == pre then start, rest = pre, string.sub(path, #pre + 1) break end
  end
  if not start then error("require path must start with a valid prefix: ./, ../, or @", level + 1) end
  local at
  if start == "@game/" then at = game
  elseif typeof(from) ~= "Instance" then error("require: no script to resolve \"" .. path .. "\" from", level + 1)
  elseif start == "@self/" then at = from
  elseif start == "./" then at = from.Parent
  else at = from.Parent and from.Parent.Parent end
  for part in string.gmatch(rest, "[^/]+") do
    if at == nil then break end
    if part == ".." then at = at.Parent elseif part ~= "." then at = at:FindFirstChild(part) end
  end
  if at == nil then error("require: \"" .. path .. "\" doesn't name an instance", level + 1) end
  return at
end
function lib.require(m)
  if type(m) == "string" then m = byPath(m, 2) end
  local id = requireId(m)
  if not id then error("Attempted to call require with invalid argument(s).", 2) end
  local e = modules[id]
  if e and e.done then return e.value end
  if e then
    if loadChain(coroutine.running(), id) then error("Requested module was required recursively", 2) end
  else
    local fn, cerr = requireLoad(id, m:GetFullName())
    e = { requirer = coroutine.running() }
    modules[id] = e
    e.thread = task.spawn(function()
      loadingBy[coroutine.running()] = id
      if not fn then error(cerr, 0) end
      local r = table.pack(fn())
      if r.n ~= 1 then e.err = "Module code did not return exactly one value" return end
      e.done, e.value = true, r[1]
    end)
  end
  while not e.done and e.err == nil and (e.thread == nil or coroutine.status(e.thread) ~= "dead") do task.wait() end -- (nil: required from a thread its own code spawned, before it yielded)
  loadingBy[e.thread] = nil
  if e.done then return e.value end
  if modules[id] == e then modules[id] = nil end
  error(e.err or "Requested module experienced an error while loading", 2)
end
-- (binding.cpp appends lib_chat.h, lib_serialize.h and lib_test.h, then "return lib")
)LUA";
