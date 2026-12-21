// SerializationService:SerializeValue and DeserializeValue (classes/SerializationService.yaml), written in Luau: a value
// (a boolean, number, string, buffer, one of the listed datatypes, or an array or string-keyed dictionary of them) into
// a buffer and back. "Any script can call this method, and it doesn't yield"; "Buffers stay readable in later engine
// versions": the bytes are OURS (Roblox's layout isn't documented), led by a version byte, so a later layout can still
// read version 1.
// - Errors for nil, an Instance, a function, "a table that contains itself" or "any other type, such as DateTime,
//   Content or Enum"; a table appearing twice (not inside itself) is fine and "comes back as separate copies".
// - Tables: "A table that mixes array and dictionary entries keeps only its array entries, an array with nil gaps can
//   lose the entries after a gap" (here: a table with t[1] is an array up to its first nil), "other key types are
//   converted to strings", "Metatables aren't saved".
// - Limits, each an error: tables nested more than 100 deep, more than 250,000 table entries in all, more than 4 MiB of
//   variable-length data (strings, buffers, Font families, keys; here enum names too).
// - DeserializeValue: an error if the buffer "is empty, truncated, corrupted, has extra bytes after the value, or holds a
//   value nested deeper or with more table entries than SerializeValue allows".
// - format: "Only Enum.SerializationFormat.Binary is supported" (Json and Luau are errors, OURS wording).
// SecurityCapabilities isn't a datatype here yet, so no value can hold one.
#pragma once
static const char* SERIALIZE_LIB = R"LUA(
do
  local MAXDEPTH, MAXENTRIES, MAXDATA = 100, 250000, 4 * 1024 * 1024
  local VERSION = 1
  local T = { False = 0, True = 1, Number = 2, String = 3, Buffer = 4, Vector2 = 5, Vector2int16 = 6, Vector3 = 7,
    Vector3int16 = 8, CFrame = 9, Ray = 10, Rect = 11, Region3 = 12, Region3int16 = 13, NumberRange = 14, Color3 = 15,
    BrickColor = 16, ColorSequence = 17, ColorSequenceKeypoint = 18, NumberSequence = 19, NumberSequenceKeypoint = 20,
    UDim = 21, UDim2 = 22, Path2DControlPoint = 23, Font = 24, EnumItem = 25, Axes = 26, Faces = 27,
    PhysicalProperties = 28, TweenInfo = 29, Array = 30, Dictionary = 31 }
  local FACES = { "Right", "Top", "Back", "Left", "Bottom", "Front" }

  local function binaryOnly(format, name)
    if format == nil or format == Enum.SerializationFormat.Binary or format == 0 or format == "Binary" then return end
    if typeof(format) == "EnumItem" or format == 1 or format == 2 or format == "Json" or format == "Luau" then
      error(name .. ": only Enum.SerializationFormat.Binary is supported", 3)
    end
    error("Unable to cast value to SerializationFormat", 3)
  end

  function lib.methods.SerializeValue(self, value, format)
    member(self, "SerializationService", "SerializeValue")
    binaryOnly(format, "SerializeValue")
    local b, n = buffer.create(64), 0
    local entries, data, open = 0, 0, {}
    local function room(k)
      if n + k <= buffer.len(b) then return end
      local size = buffer.len(b) * 2
      while size < n + k do size *= 2 end
      local nb = buffer.create(size) buffer.copy(nb, 0, b, 0, n) b = nb
    end
    local function u8(v) room(1) buffer.writeu8(b, n, v) n += 1 end
    local function f64(v) room(8) buffer.writef64(b, n, v) n += 8 end
    local function i16(v) room(2) buffer.writei16(b, n, v) n += 2 end
    local function uv(v) repeat local byte = v % 128 v = v // 128 u8(if v > 0 then byte + 128 else byte) until v == 0 end
    local function bytes(s)
      data += #s
      if data > MAXDATA then error("SerializeValue: the value holds more than 4 MiB of variable-length data", 0) end
      uv(#s) room(#s) buffer.writestring(b, n, s) n += #s
    end
    local function v3(v) f64(v.X) f64(v.Y) f64(v.Z) end
    local function v2(v) f64(v.X) f64(v.Y) end
    local function c3(c) f64(c.R) f64(c.G) f64(c.B) end
    local function ud2(u) f64(u.X.Scale) f64(u.X.Offset) f64(u.Y.Scale) f64(u.Y.Offset) end
    local write
    function write(v, depth)
      local t = typeof(v)
      if t == "boolean" then u8(if v then T.True else T.False)
      elseif t == "number" then u8(T.Number) f64(v)
      elseif t == "string" then u8(T.String) bytes(v)
      elseif t == "buffer" then u8(T.Buffer) bytes(buffer.tostring(v))
      elseif t == "Vector2" then u8(T.Vector2) v2(v)
      elseif t == "Vector2int16" then u8(T.Vector2int16) i16(v.X) i16(v.Y)
      elseif t == "Vector3" then u8(T.Vector3) v3(v)
      elseif t == "Vector3int16" then u8(T.Vector3int16) i16(v.X) i16(v.Y) i16(v.Z)
      elseif t == "CFrame" then u8(T.CFrame) for _, c in { v:GetComponents() } do f64(c) end
      elseif t == "Ray" then u8(T.Ray) v3(v.Origin) v3(v.Direction)
      elseif t == "Rect" then u8(T.Rect) v2(v.Min) v2(v.Max)
      elseif t == "Region3" then u8(T.Region3) v3(v.CFrame.Position - v.Size / 2) v3(v.CFrame.Position + v.Size / 2)
      elseif t == "Region3int16" then u8(T.Region3int16) for _, c in { v.Min, v.Max } do i16(c.X) i16(c.Y) i16(c.Z) end
      elseif t == "NumberRange" then u8(T.NumberRange) f64(v.Min) f64(v.Max)
      elseif t == "Color3" then u8(T.Color3) c3(v)
      elseif t == "BrickColor" then u8(T.BrickColor) uv(v.Number)
      elseif t == "ColorSequence" then u8(T.ColorSequence) uv(#v.Keypoints) for _, k in v.Keypoints do f64(k.Time) c3(k.Value) end
      elseif t == "ColorSequenceKeypoint" then u8(T.ColorSequenceKeypoint) f64(v.Time) c3(v.Value)
      elseif t == "NumberSequence" then u8(T.NumberSequence) uv(#v.Keypoints) for _, k in v.Keypoints do f64(k.Time) f64(k.Value) f64(k.Envelope) end
      elseif t == "NumberSequenceKeypoint" then u8(T.NumberSequenceKeypoint) f64(v.Time) f64(v.Value) f64(v.Envelope)
      elseif t == "UDim" then u8(T.UDim) f64(v.Scale) f64(v.Offset)
      elseif t == "UDim2" then u8(T.UDim2) ud2(v)
      elseif t == "Path2DControlPoint" then u8(T.Path2DControlPoint) ud2(v.Position) ud2(v.LeftTangent) ud2(v.RightTangent)
      elseif t == "Font" then u8(T.Font) bytes(v.Family) bytes(v.Weight.Name) bytes(v.Style.Name)
      elseif t == "EnumItem" then u8(T.EnumItem) bytes(tostring(v.EnumType)) bytes(v.Name)
      elseif t == "Axes" then u8(T.Axes) u8((if v.X then 1 else 0) + (if v.Y then 2 else 0) + (if v.Z then 4 else 0))
      elseif t == "Faces" then
        local m = 0
        for i, f in FACES do if v[f] then m += 2 ^ (i - 1) end end
        u8(T.Faces) u8(m)
      elseif t == "PhysicalProperties" then
        u8(T.PhysicalProperties) f64(v.Density) f64(v.Friction) f64(v.Elasticity) f64(v.FrictionWeight) f64(v.ElasticityWeight) f64(v.AcousticAbsorption)
      elseif t == "TweenInfo" then
        u8(T.TweenInfo) f64(v.Time) bytes(v.EasingStyle.Name) bytes(v.EasingDirection.Name) f64(v.RepeatCount) u8(if v.Reverses then 1 else 0) f64(v.DelayTime)
      elseif t == "table" then
        if open[v] then error("SerializeValue: can't serialize a table that contains itself", 0) end
        if depth >= MAXDEPTH then error("SerializeValue: tables can be nested up to 100 levels deep", 0) end
        open[v] = true
        if rawget(v, 1) ~= nil then
          local count = 0
          while rawget(v, count + 1) ~= nil do count += 1 end
          entries += count
          if entries > MAXENTRIES then error("SerializeValue: the value holds more than 250,000 table entries", 0) end
          u8(T.Array) uv(count)
          for i = 1, count do write(rawget(v, i), depth + 1) end
        else
          local keys = {}
          for k in next, v do table.insert(keys, k) end
          entries += #keys
          if entries > MAXENTRIES then error("SerializeValue: the value holds more than 250,000 table entries", 0) end
          u8(T.Dictionary) uv(#keys)
          for _, k in keys do bytes(if type(k) == "string" then k else tostring(k)) write(rawget(v, k), depth + 1) end
        end
        open[v] = nil
      elseif t == "nil" then error("SerializeValue: can't serialize nil", 0)
      elseif t == "Instance" then error("SerializeValue: can't serialize an Instance", 0)
      else error("SerializeValue: can't serialize a value of type " .. t, 0) end
    end
    local ok, err = pcall(function() u8(VERSION) write(value, 0) end)
    if not ok then error(err, 2) end
    local out = buffer.create(n) buffer.copy(out, 0, b, 0, n)
    return out
  end

  function lib.methods.DeserializeValue(self, b, format)
    member(self, "SerializationService", "DeserializeValue")
    binaryOnly(format, "DeserializeValue")
    if type(b) ~= "buffer" then error("Unable to cast " .. typeof(b) .. " to buffer", 2) end
    local len = buffer.len(b)
    if len == 0 then error("DeserializeValue: the buffer is empty", 2) end
    local n, entries, data = 0, 0, 0
    local function need(k) if n + k > len then error("DeserializeValue: the buffer is truncated", 0) end end
    local function u8() need(1) local v = buffer.readu8(b, n) n += 1 return v end
    local function f64() need(8) local v = buffer.readf64(b, n) n += 8 return v end
    local function i16() need(2) local v = buffer.readi16(b, n) n += 2 return v end
    local function uv()
      local v, scale = 0, 1
      repeat
        local byte = u8()
        v += (byte % 128) * scale scale *= 128
        if scale > 2 ^ 35 then error("DeserializeValue: the buffer is corrupted", 0) end
      until byte < 128
      return v
    end
    local function str()
      local k = uv()
      data += k
      if data > MAXDATA then error("DeserializeValue: the value holds more than 4 MiB of variable-length data", 0) end
      need(k) local s = buffer.readstring(b, n, k) n += k return s
    end
    local function corrupt() error("DeserializeValue: the buffer is corrupted", 0) end
    local function enum(kind, name) local ok, e = pcall(function() return Enum[kind][name] end) if ok and e then return e end corrupt() end
    local function v3() return Vector3.new(f64(), f64(), f64()) end
    local function v2() return Vector2.new(f64(), f64()) end
    local function c3() return Color3.new(f64(), f64(), f64()) end
    local function ud2() return UDim2.new(f64(), f64(), f64(), f64()) end
    local function build(fn, ...) local ok, v = pcall(fn, ...) if ok then return v end corrupt() end
    local read
    function read(depth)
      local t = u8()
      if t == T.False then return false
      elseif t == T.True then return true
      elseif t == T.Number then return f64()
      elseif t == T.String then return str()
      elseif t == T.Buffer then return buffer.fromstring(str())
      elseif t == T.Vector2 then return v2()
      elseif t == T.Vector2int16 then return Vector2int16.new(i16(), i16())
      elseif t == T.Vector3 then return v3()
      elseif t == T.Vector3int16 then return Vector3int16.new(i16(), i16(), i16())
      elseif t == T.CFrame then local c = {} for i = 1, 12 do c[i] = f64() end return CFrame.new(table.unpack(c))
      elseif t == T.Ray then return Ray.new(v3(), v3())
      elseif t == T.Rect then return Rect.new(v2(), v2())
      elseif t == T.Region3 then return Region3.new(v3(), v3())
      elseif t == T.Region3int16 then return Region3int16.new(Vector3int16.new(i16(), i16(), i16()), Vector3int16.new(i16(), i16(), i16()))
      elseif t == T.NumberRange then local a, z = f64(), f64() return build(NumberRange.new, a, z)
      elseif t == T.Color3 then return c3()
      elseif t == T.BrickColor then return build(BrickColor.new, uv())
      elseif t == T.ColorSequence then
        local k = {} for i = 1, uv() do k[i] = ColorSequenceKeypoint.new(f64(), c3()) end
        return build(ColorSequence.new, k)
      elseif t == T.ColorSequenceKeypoint then return ColorSequenceKeypoint.new(f64(), c3())
      elseif t == T.NumberSequence then
        local k = {} for i = 1, uv() do local a, v, e = f64(), f64(), f64() k[i] = build(NumberSequenceKeypoint.new, a, v, e) end
        return build(NumberSequence.new, k)
      elseif t == T.NumberSequenceKeypoint then local a, v, e = f64(), f64(), f64() return build(NumberSequenceKeypoint.new, a, v, e)
      elseif t == T.UDim then return UDim.new(f64(), f64())
      elseif t == T.UDim2 then return ud2()
      elseif t == T.Path2DControlPoint then return Path2DControlPoint.new(ud2(), ud2(), ud2())
      elseif t == T.Font then local f, w, s = str(), str(), str() return build(Font.new, f, enum("FontWeight", w), enum("FontStyle", s))
      elseif t == T.EnumItem then local kind, name = str(), str() return enum(kind, name)
      elseif t == T.Axes then
        local m, a = u8(), {}
        if m > 7 then corrupt() end
        if m % 2 == 1 then table.insert(a, Enum.Axis.X) end
        if m // 2 % 2 == 1 then table.insert(a, Enum.Axis.Y) end
        if m // 4 == 1 then table.insert(a, Enum.Axis.Z) end
        return Axes.new(table.unpack(a))
      elseif t == T.Faces then
        local m, f = u8(), {}
        if m > 63 then corrupt() end
        for i, name in FACES do if m // 2 ^ (i - 1) % 2 == 1 then table.insert(f, Enum.NormalId[name]) end end
        return Faces.new(table.unpack(f))
      elseif t == T.PhysicalProperties then
        local p = {} for i = 1, 6 do p[i] = f64() end
        return build(PhysicalProperties.new, table.unpack(p))
      elseif t == T.TweenInfo then
        local time, style, dir, rep, rev, delay = f64(), str(), str(), f64(), u8(), f64()
        return build(TweenInfo.new, time, enum("EasingStyle", style), enum("EasingDirection", dir), rep, rev == 1, delay)
      elseif t == T.Array or t == T.Dictionary then
        if depth >= MAXDEPTH then error("DeserializeValue: tables can be nested up to 100 levels deep", 0) end
        local count = uv()
        entries += count
        if entries > MAXENTRIES then error("DeserializeValue: the value holds more than 250,000 table entries", 0) end
        local out = {}
        if t == T.Array then for i = 1, count do out[i] = read(depth + 1) end
        else for _ = 1, count do local k = str() out[k] = read(depth + 1) end end
        return out
      end
      corrupt()
    end
    local ok, v = pcall(function()
      if u8() ~= VERSION then corrupt() end
      local v = read(0)
      if n ~= len then error("DeserializeValue: the buffer has extra bytes after the value", 0) end
      return v
    end)
    if not ok then error(v, 2) end
    return v
  end
end
)LUA";
