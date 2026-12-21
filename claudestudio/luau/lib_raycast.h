// Ray, RaycastParams, RaycastResult and WorldRoot:Raycast, written in Luau.
// They are plain data (Roblox docs: create.roblox.com/docs/reference/engine/
// datatypes/Ray, RaycastParams, RaycastResult); the geometry is the engine's
// (Workspace.__studioRaycast, web/raycast.js). typeof() reads each one's __type.
#pragma once
static const char* RAYCAST_LIB = R"LUA(
local lib = {}
local function locked(mt) mt.__metatable = "The metatable is locked" return mt end
local function fmt(v) return string.format("%g, %g, %g", v.X, v.Y, v.Z) end

-- Ray: an origin and a direction (not normalised), immutable.
local RayData = setmetatable({}, { __mode = "k" })
local RayMT = locked({ __type = "Ray" })
local Ray = {}
function Ray.new(origin, direction)
  if typeof(origin) ~= "Vector3" then error("invalid argument #1 to 'new' (Vector3 expected, got " .. typeof(origin) .. ")", 2) end
  if typeof(direction) ~= "Vector3" then error("invalid argument #2 to 'new' (Vector3 expected, got " .. typeof(direction) .. ")", 2) end
  local r = setmetatable({}, RayMT)
  RayData[r] = { origin, direction }
  return r
end
local RayMethods = {}
function RayMethods.ClosestPoint(self, p)
  local o, d = RayData[self][1], RayData[self][2]
  local m = d.Magnitude
  if m == 0 then return o end
  local u = d / m
  return o + u * math.max(0, (p - o):Dot(u))
end
function RayMethods.Distance(self, p) return (p - RayMethods.ClosestPoint(self, p)).Magnitude end
RayMT.__index = function(self, k)
  local d = RayData[self]
  if k == "Origin" then return d[1] elseif k == "Direction" then return d[2]
  elseif k == "Unit" then return Ray.new(d[1], d[2].Magnitude > 0 and d[2].Unit or d[2])
  elseif RayMethods[k] then return RayMethods[k] end
  error(tostring(k) .. " is not a valid member of Ray", 2)
end
RayMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
RayMT.__tostring = function(self) local d = RayData[self] return "{" .. fmt(d[1]) .. "}, {" .. fmt(d[2]) .. "}" end
RayMT.__eq = function(a, b) local x, y = RayData[a], RayData[b] return x ~= nil and y ~= nil and x[1] == y[1] and x[2] == y[2] end

-- RaycastParams: mutable settings, checked as they're set.
local ParamsData = setmetatable({}, { __mode = "k" })
local ParamsMT = locked({ __type = "RaycastParams" })
local RaycastParams = {}
local PARAM_TYPES = { FilterDescendantsInstances = "table", FilterType = "EnumItem", IgnoreWater = "boolean", CollisionGroup = "string", RespectCanCollide = "boolean", BruteForceAllSlow = "boolean" }
function RaycastParams.new(props)
  local p = setmetatable({}, ParamsMT)
  ParamsData[p] = { FilterDescendantsInstances = {}, FilterType = Enum.RaycastFilterType.Exclude, IgnoreWater = false, CollisionGroup = "Default", RespectCanCollide = false, BruteForceAllSlow = false }
  if props ~= nil then for k, v in pairs(props) do p[k] = v end end
  return p
end
local ParamsMethods = {}
function ParamsMethods.AddToFilter(self, x)
  local list = ParamsData[self].FilterDescendantsInstances
  if typeof(x) == "Instance" then table.insert(list, x)
  elseif type(x) == "table" then for _, i in ipairs(x) do if typeof(i) == "Instance" then table.insert(list, i) end end
  else error("invalid argument #1 to 'AddToFilter' (Instance or table expected, got " .. typeof(x) .. ")", 2) end
end
ParamsMT.__index = function(self, k)
  local d = ParamsData[self]
  if PARAM_TYPES[k] then return d[k] end
  if ParamsMethods[k] then return ParamsMethods[k] end
  error(tostring(k) .. " is not a valid member of RaycastParams", 2)
end
ParamsMT.__newindex = function(self, k, v)
  local want = PARAM_TYPES[k]
  if not want then error(tostring(k) .. " is not a valid member of RaycastParams", 2) end
  if k == "FilterType" and type(v) ~= "userdata" then
    local ok, item = pcall(function() return Enum.RaycastFilterType[v] end)
    if not ok then item = nil end
    if item == nil then -- by value: the first item with it (Exclude before its deprecated alias Blacklist)
      for _, e in ipairs(Enum.RaycastFilterType:GetEnumItems()) do if e.Value == v then item = e break end end
    end
    if item == nil then error("Invalid value for enum RaycastFilterType", 2) end
    v = item
  end
  if typeof(v) ~= want then error("Unable to assign property " .. k .. ". " .. want .. " expected, got " .. typeof(v), 2) end
  if k == "FilterDescendantsInstances" then
    local copy = {} -- Roblox keeps its own copy of the list (later edits to the table don't apply)
    for _, i in ipairs(v) do if typeof(i) == "Instance" then table.insert(copy, i) end end
    v = copy
  end
  ParamsData[self][k] = v
end
ParamsMT.__tostring = function() return "RaycastParams{...}" end

-- OverlapParams (datatypes/OverlapParams.yaml): mutable settings for the spatial queries, checked as they're set.
local OverlapData = setmetatable({}, { __mode = "k" })
local OverlapMT = locked({ __type = "OverlapParams" })
local OverlapParams = {}
local OVERLAP_TYPES = { FilterDescendantsInstances = "table", FilterType = "EnumItem", MaxParts = "number", CollisionGroup = "string", Tolerance = "number", RespectCanCollide = "boolean", BruteForceAllSlow = "boolean" }
function OverlapParams.new(props)
  local p = setmetatable({}, OverlapMT)
  OverlapData[p] = { FilterDescendantsInstances = {}, FilterType = Enum.RaycastFilterType.Exclude, MaxParts = 0, CollisionGroup = "Default", Tolerance = 0, RespectCanCollide = false, BruteForceAllSlow = false }
  if props ~= nil then for k, v in pairs(props) do p[k] = v end end
  return p
end
local OverlapMethods = {}
function OverlapMethods.AddToFilter(self, x)
  local list = OverlapData[self].FilterDescendantsInstances
  if typeof(x) == "Instance" then table.insert(list, x)
  elseif type(x) == "table" then for _, i in ipairs(x) do if typeof(i) == "Instance" then table.insert(list, i) end end
  else error("invalid argument #1 to 'AddToFilter' (Instance or table expected, got " .. typeof(x) .. ")", 2) end
end
OverlapMT.__index = function(self, k)
  if OVERLAP_TYPES[k] then return OverlapData[self][k] end
  if OverlapMethods[k] then return OverlapMethods[k] end
  error(tostring(k) .. " is not a valid member of OverlapParams", 2)
end
OverlapMT.__newindex = function(self, k, v)
  local want = OVERLAP_TYPES[k]
  if not want then error(tostring(k) .. " is not a valid member of OverlapParams", 2) end
  if k == "FilterType" and type(v) ~= "userdata" then
    local ok, item = pcall(function() return Enum.RaycastFilterType[v] end)
    if not ok then item = nil end
    if item == nil then for _, e in ipairs(Enum.RaycastFilterType:GetEnumItems()) do if e.Value == v then item = e break end end end
    if item == nil then error("Invalid value for enum RaycastFilterType", 2) end
    v = item
  end
  if typeof(v) ~= want then error("Unable to assign property " .. k .. ". " .. want .. " expected, got " .. typeof(v), 2) end
  if k == "FilterDescendantsInstances" then local copy = {} for _, i in ipairs(v) do if typeof(i) == "Instance" then table.insert(copy, i) end end v = copy end
  OverlapData[self][k] = v
end
OverlapMT.__tostring = function() return "OverlapParams{...}" end
local function overlapData(params, name)
  if params == nil then return OverlapData[OverlapParams.new()] end
  if typeof(params) ~= "OverlapParams" then error("Unable to cast " .. typeof(params) .. " to OverlapParams", 3) end
  return OverlapData[params]
end
-- WorldRoot:GetPartBoundsInBox(cframe, size, params?), GetPartBoundsInRadius(position, radius, params?),
-- GetPartsInPart(part, params?): the engine's geometry (WorldRoot.__studioOverlap, web/overlap.js), over the WorldRoot's parts.
local function workspaceOnly(self, name) if typeof(self) ~= "Instance" or not self:IsA("WorldRoot") then error(name .. " is not a valid member of " .. (typeof(self) == "Instance" and self.ClassName or typeof(self)), 3) end end
function lib.GetPartBoundsInBox(self, cframe, size, params)
  workspaceOnly(self, "GetPartBoundsInBox")
  if typeof(cframe) ~= "CFrame" then error("Unable to cast " .. typeof(cframe) .. " to CFrame", 2) end
  if typeof(size) ~= "Vector3" then error("Unable to cast " .. typeof(size) .. " to Vector3", 2) end
  local d = overlapData(params)
  return self:__studioOverlap("box", cframe, size, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.MaxParts, d.Tolerance, d.CollisionGroup)
end
function lib.GetPartBoundsInRadius(self, position, radius, params)
  workspaceOnly(self, "GetPartBoundsInRadius")
  if typeof(position) ~= "Vector3" then error("Unable to cast " .. typeof(position) .. " to Vector3", 2) end
  if type(radius) ~= "number" then error("Unable to cast " .. typeof(radius) .. " to float", 2) end
  local d = overlapData(params)
  return self:__studioOverlap("sphere", position, radius, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.MaxParts, d.Tolerance, d.CollisionGroup)
end
function lib.GetPartsInPart(self, part, params)
  workspaceOnly(self, "GetPartsInPart")
  if typeof(part) ~= "Instance" or not part:IsA("BasePart") then error("Unable to cast " .. typeof(part) .. " to BasePart", 2) end
  local d = overlapData(params)
  return self:__studioOverlap("part", part, nil, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.MaxParts, d.Tolerance, d.CollisionGroup)
end
lib.OverlapParams = OverlapParams

-- The deprecated ray and Region3 queries (classes/WorldRoot.yaml, before those entries were taken out), over the same
-- geometry. FindPartOnRay(ray, ignoreDescendantsInstance?, terrainCellsAreCubes?, ignoreWater?) and its IgnoreList and
-- Whitelist forms return the part (or Terrain) hit, the point, the surface normal and the Material; nothing hit: nil,
-- the ray's end, a zero normal and Air (UNSURE: the normal and Material on a miss). OURS: terrainCellsAreCubes changes
-- nothing. FindPartsInRegion3(region, ignoreDescendantsInstance?, maxParts = 20) and its IgnoreList and WhiteList forms:
-- the parts whose boxes meet the region (GetPartBoundsInBox's geometry), at most maxParts; IsRegion3Empty(region,
-- ignore?) and IsRegion3EmptyWithIgnoreList: whether there are none. A nil in a list ends it ("instances after it will
-- be disregarded"). CanCollide doesn't matter, CanQuery does, as for Raycast.
local function oneOf(v) if v == nil then return {} end if typeof(v) ~= "Instance" then error("Unable to cast " .. typeof(v) .. " to Instance", 3) end return { v } end
local function listOf(t) if t == nil then return {} end if type(t) ~= "table" then error("Unable to cast " .. typeof(t) .. " to Objects", 3) end local out = {} for _, v in ipairs(t) do table.insert(out, v) end return out end
local function onRay(self, name, ray, list, include, ignoreWater)
  workspaceOnly(self, name)
  if typeof(ray) ~= "Ray" then error("Unable to cast " .. typeof(ray) .. " to Ray", 3) end
  local o, d = RayData[ray][1], RayData[ray][2]
  local inst, pos, normal, material = self:__studioRaycast(o, d, list, include and 1 or 0, false, not not ignoreWater, "Default")
  if inst == nil then return nil, o + d, Vector3.zero, Enum.Material.Air end
  return inst, pos, normal, material
end
function lib.FindPartOnRay(self, ray, ignore, _, ignoreWater) return onRay(self, "FindPartOnRay", ray, oneOf(ignore), false, ignoreWater) end
function lib.FindPartOnRayWithIgnoreList(self, ray, list, _, ignoreWater) return onRay(self, "FindPartOnRayWithIgnoreList", ray, listOf(list), false, ignoreWater) end
function lib.FindPartOnRayWithWhitelist(self, ray, list, ignoreWater) return onRay(self, "FindPartOnRayWithWhitelist", ray, listOf(list), true, ignoreWater) end
lib.findPartOnRay = lib.FindPartOnRay
local function inRegion(self, name, region, list, include, max)
  workspaceOnly(self, name)
  if typeof(region) ~= "Region3" then error("Unable to cast " .. typeof(region) .. " to Region3", 3) end
  if max == nil then max = 20 elseif type(max) ~= "number" then error("Unable to cast " .. typeof(max) .. " to int", 3) end
  return self:__studioOverlap("box", region.CFrame, region.Size, list, include and 1 or 0, false, max, 0, "Default")
end
function lib.FindPartsInRegion3(self, region, ignore, max) return inRegion(self, "FindPartsInRegion3", region, oneOf(ignore), false, max) end
function lib.FindPartsInRegion3WithIgnoreList(self, region, list, max) return inRegion(self, "FindPartsInRegion3WithIgnoreList", region, listOf(list), false, max) end
function lib.FindPartsInRegion3WithWhiteList(self, region, list, max) return inRegion(self, "FindPartsInRegion3WithWhiteList", region, listOf(list), true, max) end
lib.findPartsInRegion3 = lib.FindPartsInRegion3
function lib.IsRegion3Empty(self, region, ignore) return #inRegion(self, "IsRegion3Empty", region, oneOf(ignore), false, 1) == 0 end
function lib.IsRegion3EmptyWithIgnoreList(self, region, list) return #inRegion(self, "IsRegion3EmptyWithIgnoreList", region, listOf(list), false, 1) == 0 end

-- RaycastResult: read-only.
local ResultData = setmetatable({}, { __mode = "k" })
local ResultMT = locked({ __type = "RaycastResult" })
local RESULT_FIELDS = { Instance = 1, Position = 2, Normal = 3, Material = 4, Distance = 5 }
ResultMT.__index = function(self, k)
  local i = RESULT_FIELDS[k]
  if i then return ResultData[self][i] end
  error(tostring(k) .. " is not a valid member of RaycastResult", 2)
end
ResultMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
ResultMT.__tostring = function(self) local d = ResultData[self] return "RaycastResult{" .. d[1]:GetFullName() .. " @ " .. fmt(d[2]) .. "; " .. fmt(d[3]) .. "; " .. tostring(d[4]) .. "}" end

-- WorldRoot:Raycast(origin, direction, params?)
function lib.Raycast(self, origin, direction, params)
  if not self:IsA("WorldRoot") then error("Raycast is not a valid member of " .. self.ClassName, 2) end
  if typeof(origin) ~= "Vector3" then error("Unable to cast " .. typeof(origin) .. " to Vector3", 2) end
  if typeof(direction) ~= "Vector3" then error("Unable to cast " .. typeof(direction) .. " to Vector3", 2) end
  local d
  if params ~= nil then
    if typeof(params) ~= "RaycastParams" then error("Unable to cast " .. typeof(params) .. " to RaycastParams", 2) end
    d = ParamsData[params]
  else
    d = ParamsData[RaycastParams.new()]
  end
  local inst, pos, normal, material, dist = self:__studioRaycast(origin, direction, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.IgnoreWater, d.CollisionGroup)
  if inst == nil then return nil end
  local r = setmetatable({}, ResultMT)
  ResultData[r] = { inst, pos, normal, material, dist }
  return r
end

-- WorldRoot:Blockcast(cframe, size, direction, params?), Spherecast(position, radius, direction, params?),
-- Shapecast(part, direction, params?, cframeOverride?, sizeOverride?): the first part the shape meets moving along
-- direction (as far as its length), as a RaycastResult; parts it starts inside are skipped (Workspace.__studioCast,
-- web/overlap.js castSolid).
local function castResult(inst, pos, normal, material, dist)
  if inst == nil then return nil end
  local r = setmetatable({}, ResultMT)
  ResultData[r] = { inst, pos, normal, material, dist }
  return r
end
local function castParams(params)
  if params == nil then return ParamsData[RaycastParams.new()] end
  if typeof(params) ~= "RaycastParams" then error("Unable to cast " .. typeof(params) .. " to RaycastParams", 3) end
  return ParamsData[params]
end
local function needs(v, t, name) if typeof(v) ~= t then error("Unable to cast " .. typeof(v) .. " to " .. t .. " (" .. name .. ")", 3) end end
function lib.Blockcast(self, cframe, size, direction, params)
  workspaceOnly(self, "Blockcast"); needs(cframe, "CFrame", "cframe"); needs(size, "Vector3", "size"); needs(direction, "Vector3", "direction")
  local d = castParams(params)
  return castResult(self:__studioCast("block", cframe, size, direction, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.CollisionGroup))
end
function lib.Spherecast(self, position, radius, direction, params)
  workspaceOnly(self, "Spherecast"); needs(position, "Vector3", "position"); needs(direction, "Vector3", "direction")
  if type(radius) ~= "number" or radius <= 0 then error("Spherecast: radius must be a positive number", 2) end
  local d = castParams(params)
  return castResult(self:__studioCast("sphere", position, radius, direction, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.CollisionGroup))
end
function lib.Shapecast(self, part, direction, params, cframeOverride, sizeOverride)
  workspaceOnly(self, "Shapecast"); needs(direction, "Vector3", "direction")
  if typeof(part) ~= "Instance" or not part:IsA("BasePart") then error("Unable to cast " .. typeof(part) .. " to BasePart", 2) end
  local d = castParams(params)
  return castResult(self:__studioCast("part", part, { cframeOverride, sizeOverride }, direction, d.FilterDescendantsInstances, d.FilterType.Value, d.RespectCanCollide, d.CollisionGroup))
end

-- PathWaypoint (datatype): Position, Action (PathWaypointAction), Label; read-only. Path:GetWaypoints builds them
-- from the engine's path (web/pathfinding.js, Path.__studioWaypoints: position, action name, label in turn).
local WaypointData = setmetatable({}, { __mode = "k" })
local WaypointMT = locked({ __type = "PathWaypoint" })
local WP_FIELDS = { Position = 1, Action = 2, Label = 3 }
WaypointMT.__index = function(self, k)
  local i = WP_FIELDS[k]
  if i then return WaypointData[self][i] end
  error(tostring(k) .. " is not a valid member of PathWaypoint", 2)
end
WaypointMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
WaypointMT.__tostring = function(self) local d = WaypointData[self] return fmt(d[1]) .. ", " .. tostring(d[2]) .. ", " .. d[3] end
WaypointMT.__eq = function(a, b) local x, y = WaypointData[a], WaypointData[b] return x[1] == y[1] and x[2] == y[2] and x[3] == y[3] end
local function waypoint(pos, action, label)
  local w = setmetatable({}, WaypointMT)
  WaypointData[w] = { pos, action, label }
  return w
end
local PathWaypoint = {}
function PathWaypoint.new(position, action, label)
  if position ~= nil and typeof(position) ~= "Vector3" then error("invalid argument #1 to 'new' (Vector3 expected, got " .. typeof(position) .. ")", 2) end
  if action ~= nil and (typeof(action) ~= "EnumItem" or action.EnumType ~= Enum.PathWaypointAction) then error("invalid argument #2 to 'new' (PathWaypointAction expected, got " .. typeof(action) .. ")", 2) end
  if label ~= nil and type(label) ~= "string" then error("invalid argument #3 to 'new' (string expected, got " .. typeof(label) .. ")", 2) end
  return waypoint(position or Vector3.new(0, 0, 0), action or Enum.PathWaypointAction.Walk, label or "")
end

-- Path:GetWaypoints()
function lib.GetWaypoints(self)
  if not self:IsA("Path") then error("GetWaypoints is not a valid member of " .. self.ClassName, 2) end
  local flat, out = self:__studioWaypoints(), {}
  for i = 1, #flat, 3 do table.insert(out, waypoint(flat[i], Enum.PathWaypointAction[flat[i + 1]], flat[i + 2])) end
  return out
end
lib.PathWaypoint = PathWaypoint

-- Camera:ViewportPointToRay / ScreenPointToRay(x, y, depth?): a unit Ray through that pixel,
-- starting depth studs from the camera (the engine's pinhole, Camera.__studioPointToRay).
local function pointToRay(name, inset)
  return function(self, x, y, depth)
    if not self:IsA("Camera") then error(name .. " is not a valid member of " .. self.ClassName, 2) end
    if type(x) ~= "number" then error("invalid argument #1 to '" .. name .. "' (number expected, got " .. typeof(x) .. ")", 2) end
    if type(y) ~= "number" then error("invalid argument #2 to '" .. name .. "' (number expected, got " .. typeof(y) .. ")", 2) end
    if depth ~= nil and type(depth) ~= "number" then error("invalid argument #3 to '" .. name .. "' (number expected, got " .. typeof(depth) .. ")", 2) end
    local o, d = self:__studioPointToRay(x, y, depth or 0, inset)
    return Ray.new(o, d)
  end
end
lib.ViewportPointToRay = pointToRay("ViewportPointToRay", 0)
lib.ScreenPointToRay = pointToRay("ScreenPointToRay", 58) -- the GUI inset (runtime/gui.js)

-- Content (datatypes/Content.yaml): a reference to an asset by URI (fromUri; fromAssetId makes "rbxassetid://<id>"), to an
-- object (fromObject), or none (Content.none). SourceType, Uri (nil unless a Uri), Object (nil unless an Object);
-- immutable; equal when they hold the same. It crosses to the engine (binding.cpp T_CONTENT): the ...Content properties.
local ContentData = setmetatable({}, { __mode = "k" })
local ContentMT = locked({ __type = "Content" })
local Content = {}
local function newContent(kind, uri, obj) local c = setmetatable({}, ContentMT) ContentData[c] = { kind, uri, obj } return c end
function Content.fromUri(uri)
  if type(uri) ~= "string" then error("invalid argument #1 to 'fromUri' (string expected, got " .. typeof(uri) .. ")", 2) end
  return newContent("Uri", uri)
end
function Content.fromAssetId(id)
  if type(id) ~= "number" then error("invalid argument #1 to 'fromAssetId' (number expected, got " .. typeof(id) .. ")", 2) end
  return newContent("Uri", "rbxassetid://" .. string.format("%d", id))
end
function Content.fromObject(obj)
  if typeof(obj) ~= "Instance" then error("invalid argument #1 to 'fromObject' (Object expected, got " .. typeof(obj) .. ")", 2) end
  return newContent("Object", nil, obj)
end
Content.none = newContent("None")
ContentMT.__index = function(self, k)
  local d = ContentData[self]
  if k == "SourceType" then return Enum.ContentSourceType[d[1]]
  elseif k == "Uri" then return d[2]
  elseif k == "Object" then return d[3] end
  error(tostring(k) .. " is not a valid member of Content", 2)
end
ContentMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
ContentMT.__tostring = function(self) local d = ContentData[self] return d[1] == "Uri" and d[2] or d[1] == "Object" and tostring(d[3]) or "None" end
ContentMT.__eq = function(a, b) local x, y = ContentData[a], ContentData[b] return x ~= nil and y ~= nil and x[1] == y[1] and x[2] == y[2] and x[3] == y[3] end
lib.Content = Content

-- InstanceHandle (datatypes/InstanceHandle.yaml): a reference to an Instance (or none: new(nil)) to pick up once it's
-- there. Get(): the target if it's available, else nil (empty, or destroyed: OURS, everything else is always here);
-- Wait(timeout): returns at once when available or empty; for a target that's gone, nil after the timeout, or never
-- without one ("a handle that never resolves"); timeout must be a number above zero. Equal when they name the same
-- target (all empty handles equal); immutable. It crosses to the engine (binding.cpp T_HANDLE): an attribute set to an
-- Instance or a handle holds one, so GetAttribute gives one back. OURS: it holds its target as any reference does (the
-- engine's instances aren't collected by Luau here); tostring is "InstanceHandle".
local HandleData = setmetatable({}, { __mode = "k" })
local HandleMT = locked({ __type = "InstanceHandle" })
local InstanceHandle = {}
local function handleOf(self, name)
  local d = HandleData[self]
  if not d then error("Expected ':' not '.' calling member function " .. name, 3) end
  return d
end
local function present(i) return i ~= nil and not i:__studioDestroyed() end
local function handleGet(self) local i = handleOf(self, "Get")[1] if present(i) then return i end return nil end
local function handleWait(self, timeout)
  local i = handleOf(self, "Wait")[1]
  if timeout ~= nil and (type(timeout) ~= "number" or not (timeout > 0)) then error("InstanceHandle:Wait: timeout must be a number greater than zero", 2) end
  if i == nil then return nil end
  if present(i) then return i end
  if timeout then task.wait(timeout) return nil end
  while true do task.wait(3600) end
end
function InstanceHandle.new(inst)
  if inst ~= nil and typeof(inst) ~= "Instance" then error("invalid argument #1 to 'new' (Instance or nil expected, got " .. typeof(inst) .. ")", 2) end
  local h = setmetatable({}, HandleMT)
  HandleData[h] = { inst }
  return h
end
HandleMT.__index = function(self, k)
  if k == "Get" then return handleGet elseif k == "Wait" then return handleWait end
  if k == "__studioTarget" then local d = HandleData[self] return d and d[1] end -- (binding.cpp, sending it to the engine)
  error(tostring(k) .. " is not a valid member of InstanceHandle", 2)
end
HandleMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
HandleMT.__tostring = function() return "InstanceHandle" end
HandleMT.__eq = function(a, b) local x, y = HandleData[a], HandleData[b] return x ~= nil and y ~= nil and rawequal(x[1], y[1]) end
lib.InstanceHandle = InstanceHandle

-- User (datatypes/User.yaml; players/users.md): a user's identity in a domain: Id, DomainType, DomainId; ToString and
-- fromString round-trip ("stable, URL-safe, and compact"); fromId(id) in this experience's domain. Player.User (below):
-- users haven't been moved to scoped IDs yet ("a user's effective user ID currently remains their global user ID"), so
-- its Id is the player's UserId, in the Experience domain of game.GameId. OURS: the string form ("<type>.<domain>.<id>",
-- the type's EnumItem value); fromId takes any whole number above zero (the page says above the global user ID range,
-- the guide that it takes a player's effective ID, which is still the global one); tostring is ToString's.
local UserData = setmetatable({}, { __mode = "k" })
local UserMT = locked({ __type = "User" })
local User = {}
local function newUser(id, dtype, did) local u = setmetatable({}, UserMT) UserData[u] = { id, dtype, did } return u end
local function wholeId(v) return type(v) == "number" and v == math.floor(v) and v > 0 and v < 2 ^ 53 end
function User.fromId(id)
  if not wholeId(id) then error("User.fromId: a domain user ID (a whole number above 0) was expected", 2) end
  return newUser(id, Enum.DomainType.Experience, game.GameId)
end
function User.fromString(str)
  if type(str) ~= "string" then error("invalid argument #1 to 'fromString' (string expected, got " .. typeof(str) .. ")", 2) end
  local t, d, i = string.match(str, "^(%d+)%.(%d+)%.(%d+)$")
  local kind = t and Enum.DomainType:FromValue(tonumber(t))
  if not kind or not wholeId(tonumber(i)) then error("User.fromString: \"" .. str .. "\" isn't a User's string", 2) end
  return newUser(tonumber(i), kind, tonumber(d))
end
local function userString(u) local d = UserData[u] return string.format("%d.%d.%d", d[2].Value, d[3], d[1]) end
UserMT.__index = function(self, k)
  local d = UserData[self]
  if k == "Id" then return d[1] elseif k == "DomainType" then return d[2] elseif k == "DomainId" then return d[3] end
  if k == "ToString" then return function(u) if not UserData[u] then error("Expected ':' not '.' calling member function ToString", 2) end return userString(u) end end
  error(tostring(k) .. " is not a valid member of User", 2)
end
UserMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
UserMT.__tostring = userString
UserMT.__eq = function(a, b) local x, y = UserData[a], UserData[b] return x ~= nil and y ~= nil and x[1] == y[1] and x[2] == y[2] and x[3] == y[3] end
lib.User = User

-- Path2DControlPoint (datatypes/Path2DControlPoint.yaml): a Path2D's control point, its Position, LeftTangent and
-- RightTangent (UDim2s; new() all {0, 0}, {0, 0}); immutable; equal when all three are. It reaches the engine as its
-- three UDim2s (lib_callbacks.h's Path2D methods).
local CPData = setmetatable({}, { __mode = "k" })
local CPMT = locked({ __type = "Path2DControlPoint" })
local Path2DControlPoint = {}
local function cpPart(v, what)
  if v == nil then return UDim2.new() end
  if typeof(v) ~= "UDim2" then error("Path2DControlPoint.new: " .. what .. " must be a UDim2", 3) end
  return v
end
function Path2DControlPoint.new(p, l, r)
  local c = setmetatable({}, CPMT) CPData[c] = { cpPart(p, "Position"), cpPart(l, "LeftTangent"), cpPart(r, "RightTangent") } return c
end
CPMT.__index = function(self, k)
  local d = CPData[self]
  if k == "Position" then return d[1] elseif k == "LeftTangent" then return d[2] elseif k == "RightTangent" then return d[3] end
  error(tostring(k) .. " is not a valid member of Path2DControlPoint", 2)
end
CPMT.__newindex = function(_, k) error(tostring(k) .. " cannot be assigned to", 2) end
CPMT.__tostring = function(self) local d = CPData[self] return "{" .. tostring(d[1]) .. "}, {" .. tostring(d[2]) .. "}, {" .. tostring(d[3]) .. "}" end -- (OURS: the format)
CPMT.__eq = function(a, b) local x, y = CPData[a], CPData[b] return x ~= nil and y ~= nil and x[1] == y[1] and x[2] == y[2] and x[3] == y[3] end
lib.Path2DControlPoint = Path2DControlPoint

-- FloatCurveKey, RotationCurveKey and ValueCurveKey (datatypes/FloatCurveKey.yaml, RotationCurveKey.yaml,
-- ValueCurveKey.yaml): a curve's key: Time, Value (a number; a CFrame, whose rotation is used; any value),
-- Interpolation (Enum.KeyInterpolationMode: new's default Cubic, a ValueCurveKey's Constant), LeftTangent and
-- RightTangent (nil until set; "attempting to set a RightTangent value on a key that doesn't use the cubic interpolation
-- mode will result in a runtime error", and it's cleared when the key stops being Cubic). Their fields can be set (OURS:
-- Time and Value too); equal when all five are. They reach the engine as plain values (lib_callbacks.h's curve methods).
local CurveKeyData = setmetatable({}, { __mode = "k" })
local function curveKeyType(name, checkValue, defaultMode)
  local MT = locked({ __type = name })
  local T = {}
  local function checkMode(v, lvl)
    if typeof(v) ~= "EnumItem" or v.EnumType ~= Enum.KeyInterpolationMode then error(name .. ": Interpolation must be an Enum.KeyInterpolationMode", lvl + 1) end
  end
  function T.new(time, value, interp)
    if type(time) ~= "number" then error("invalid argument #1 to 'new' (number expected, got " .. typeof(time) .. ")", 2) end
    checkValue(value, 2)
    if interp ~= nil then checkMode(interp, 2) end
    local k = setmetatable({}, MT)
    CurveKeyData[k] = { Time = time, Value = value, Interpolation = interp or Enum.KeyInterpolationMode[defaultMode] }
    return k
  end
  MT.__index = function(self, k)
    local d = CurveKeyData[self]
    if k == "Time" or k == "Value" or k == "Interpolation" or k == "LeftTangent" or k == "RightTangent" then return d[k] end
    error(tostring(k) .. " is not a valid member of " .. name, 2)
  end
  MT.__newindex = function(self, k, v)
    local d = CurveKeyData[self]
    if k == "Time" then if type(v) ~= "number" then error(name .. ": Time must be a number", 2) end
    elseif k == "Value" then checkValue(v, 2)
    elseif k == "Interpolation" then checkMode(v, 2) if v ~= Enum.KeyInterpolationMode.Cubic then d.RightTangent = nil end
    elseif k == "LeftTangent" then if v ~= nil and type(v) ~= "number" then error(name .. ": LeftTangent must be a number", 2) end
    elseif k == "RightTangent" then
      if d.Interpolation ~= Enum.KeyInterpolationMode.Cubic then error(name .. ": RightTangent can only be set on a key whose Interpolation is Cubic", 2) end
      if v ~= nil and type(v) ~= "number" then error(name .. ": RightTangent must be a number", 2) end
    else error(tostring(k) .. " is not a valid member of " .. name, 2) end
    d[k] = v
  end
  MT.__tostring = function(self) local d = CurveKeyData[self] return name .. "(" .. tostring(d.Time) .. ", " .. tostring(d.Value) .. ", " .. d.Interpolation.Name .. ")" end -- (OURS: the format)
  MT.__eq = function(a, b)
    local x, y = CurveKeyData[a], CurveKeyData[b]
    return x ~= nil and y ~= nil and x.Time == y.Time and x.Value == y.Value and x.Interpolation == y.Interpolation and x.LeftTangent == y.LeftTangent and x.RightTangent == y.RightTangent
  end
  return T
end
lib.FloatCurveKey = curveKeyType("FloatCurveKey", function(v, lvl) if type(v) ~= "number" then error("FloatCurveKey: Value must be a number, got " .. typeof(v), lvl + 1) end end, "Cubic")
lib.RotationCurveKey = curveKeyType("RotationCurveKey", function(v, lvl) if typeof(v) ~= "CFrame" then error("RotationCurveKey: Value must be a CFrame, got " .. typeof(v), lvl + 1) end end, "Cubic")
lib.ValueCurveKey = curveKeyType("ValueCurveKey", function(v, lvl) if v == nil then error("ValueCurveKey: Value can't be nil", lvl + 1) end end, "Constant")

-- SharedTable (datatypes/SharedTable.yaml): a table for Parallel Luau's Actors to share (one VM here, so shared by
-- reference). Keys: strings, or whole numbers in [0, 2^32); values: booleans, numbers, vectors, strings, SharedTables
-- or other datatypes (not tables or functions; SharedTable.new turns a table's tables into SharedTables). Distinct
-- ones never compare equal. Frozen ones are read-only. Iterated with `for k, v in st do`.
local STData = setmetatable({}, { __mode = "k" })
local STMT = locked({ __type = "SharedTable" })
local SharedTable = {}
local function isST(v) return type(v) == "table" and STData[v] ~= nil end
local function stKey(k)
  if type(k) == "string" then return k end
  if type(k) == "number" and k >= 0 and k < 4294967296 and k == math.floor(k) then return k end
  error("invalid SharedTable key (a string or a whole number from 0 to 2^32 - 1)", 3)
end
local function stValue(v)
  local t = type(v)
  if t == "function" or t == "thread" then error("can't store a " .. t .. " in a SharedTable", 3) end
  if t == "table" and not isST(v) then
    if getmetatable(v) ~= nil then return v end -- (a datatype written in Luau: Ray, Content...)
    error("can't store a table in a SharedTable (SharedTable.new converts them)", 3)
  end
  return v
end
local function stNew(data, frozen) local st = setmetatable({}, STMT) STData[st] = { data = data or {}, frozen = frozen or false } return st end
local function stCheck(st, name) if not isST(st) then error("invalid argument #1 to '" .. name .. "' (SharedTable expected, got " .. typeof(st) .. ")", 3) end return STData[st] end
local function stWritable(d) if d.frozen then error("attempt to modify a frozen SharedTable", 3) end end
function SharedTable.new(t)
  local st = stNew()
  if t ~= nil then
    if type(t) ~= "table" then error("invalid argument #1 to 'new' (table expected, got " .. typeof(t) .. ")", 2) end
    local data = STData[st].data
    for k, v in pairs(t) do
      if type(v) == "table" and not isST(v) and getmetatable(v) == nil then v = SharedTable.new(v) end
      data[stKey(k)] = stValue(v)
    end
  end
  return st
end
STMT.__index = function(self, k) return STData[self].data[k] end
STMT.__newindex = function(self, k, v) local d = STData[self] stWritable(d) d.data[stKey(k)] = v ~= nil and stValue(v) or nil end
STMT.__iter = function(self) return next, STData[self].data end
STMT.__tostring = function() return "SharedTable" end
function SharedTable.clear(st) local d = stCheck(st, "clear") stWritable(d) table.clear(d.data) end
local function stClone(st, deep, freeze)
  local data = {}
  for k, v in pairs(STData[st].data) do data[k] = (deep and isST(v)) and stClone(v, true, freeze) or v end
  return stNew(data, freeze)
end
function SharedTable.clone(st, deep) stCheck(st, "clone") return stClone(st, deep == true, false) end
function SharedTable.cloneAndFreeze(st, deep) stCheck(st, "cloneAndFreeze") return stClone(st, deep == true, true) end
function SharedTable.isFrozen(st) return stCheck(st, "isFrozen").frozen end
function SharedTable.size(st) local n = 0 for _ in pairs(stCheck(st, "size").data) do n += 1 end return n end
function SharedTable.increment(st, key, delta)
  local d = stCheck(st, "increment") stWritable(d)
  local old = d.data[key]
  if type(old) ~= "number" then error("SharedTable.increment: the element must exist and be a number", 2) end
  if type(delta) ~= "number" then error("invalid argument #3 to 'increment' (number expected)", 2) end
  d.data[key] = old + delta
  return old
end
function SharedTable.update(st, key, f)
  local d = stCheck(st, "update") stWritable(d)
  if type(f) ~= "function" then error("invalid argument #3 to 'update' (function expected)", 2) end
  local v = f(d.data[stKey(key)])
  d.data[key] = v ~= nil and stValue(v) or nil
end
lib.SharedTable = SharedTable
lib.isSharedTable = isST

-- Mouse.UnitRay (classes/Mouse.yaml): "a unit Ray pointing toward the mouse's 3D position", from the camera: its Origin's
-- position along its LookVector. nil for anything that isn't a Mouse (the binding then looks the name up as usual).
-- Path2D.SelectedControlPoint's point (classes/Path2D.yaml: "a read-only computed property"; with no points, a
-- default Path2DControlPoint). Player.User (above). The binding asks for these names here.
function lib.UnitRay(self, key)
  if key == "User" then -- (Player.User, above)
    if not self:IsA("Player") then return nil end
    return newUser(self.UserId, Enum.DomainType.Experience, game.GameId)
  end
  if key == "SelectedControlPointData" then
    if not self:IsA("Path2D") then return nil end
    local t = self:__studioPath2DPoints()[self.SelectedControlPoint]
    return t and Path2DControlPoint.new(t[1], t[2], t[3]) or Path2DControlPoint.new()
  end
  if not self:IsA("Mouse") then return nil end
  local o = self.Origin
  return Ray.new(o.Position, o.LookVector)
end

lib.Ray = Ray
lib.RaycastParams = RaycastParams
return lib
)LUA";
