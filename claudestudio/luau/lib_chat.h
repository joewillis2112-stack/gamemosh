// Chat, written in Luau (mashup-research/ROBLOX_CHAT_2026-12-01.md; classes/TextChatService.yaml, TextChannel.yaml,
// TextChatCommand.yaml, TextChatMessageProperties.yaml, Chat.yaml). It joins the callback library (lib_callbacks.h:
// binding.cpp loads CALLBACK_LIB, then this, then "return lib") because a message runs scripts' callbacks, which only
// live there (`held`). The engine (web/datamodel.js) makes the instances scripts can't (TextSource, TextChatMessage, the
// configurations) and fires the chat's events (TextChatService.__Fire); runtime/chat.js draws (__Show, __Bubble).
// Here one page is the server and the one client: the local player sends, and every message is theirs or a script's.
#pragma once
static const char* CHAT_LIB = R"LUA(
do
local function players() return game:GetService("Players") end
local chat = { started = false, target = nil, muted = {}, callbacks = {} }
local function svcOf() return game:GetService("TextChatService") end
local function cbOf(inst, key) return held[inst] and held[inst][key] end
-- A callback run as the engine runs one: its error is reported (as a script's) and the message goes on without it.
local function try(f, ...)
  local r = table.pack(pcall(f, ...))
  if not r[1] then task.spawn(error, r[2], 0) return nil end
  return table.unpack(r, 2, r.n)
end
local function fire(inst, ev, ...) svcOf():__Fire(inst, ev, ...) end

-- "If this callback returns a TextChatMessageProperties, those properties are merged with the TextChatMessage";
-- "If you return empty strings for any of these properties, TextChatService ignores them". (OURS: merged into the same
-- message, where Roblox makes a new one.)
local function merge(msg, props)
  if typeof(props) ~= "Instance" or not props:IsA("TextChatMessageProperties") then return end
  for _, k in ipairs({ "PrefixText", "Text", "Translation" }) do
    local v = props[k]
    if v ~= "" then msg[k] = v end
  end
end
-- TextChatService.OnIncomingMessage, then the channel's: "TextChannel.OnIncomingMessage callbacks always run after the
-- TextChatService.OnIncomingMessage callback".
local function incoming(svc, channel, msg)
  local f = cbOf(svc, "OnIncomingMessage")
  if f then merge(msg, try(f, msg)) end
  f = channel and cbOf(channel, "OnIncomingMessage")
  if f then merge(msg, try(f, msg)) end
end
local function playerOf(source) return source and players():GetPlayerByUserId(source.UserId) or nil end
local function config(svc, cls) return svc:FindFirstChildOfClass(cls) end

-- Into the window: OnChatWindowAdded's ChatWindowMessageProperties is kept on the message ("stored here on the
-- resulting TextChatMessage") for the window to draw it with. A muted user's messages aren't shown.
local function show(svc, msg)
  local src = msg.TextSource
  if src and chat.muted[src.UserId] then return false end
  local f = cbOf(svc, "OnChatWindowAdded")
  if f then
    local r = try(f, msg)
    if typeof(r) == "Instance" and r:IsA("ChatWindowMessageProperties") then msg.ChatWindowMessageProperties = r end
  end
  svc:__Show(msg)
  return true
end
-- A bubble over `target` (a part or a character), when bubbles are on: OnBubbleAdded(message, adornee) may return a
-- BubbleChatMessageProperties for it ("If the chat message is sent by a player ... adornee will be nil").
local function bubble(svc, msg, target, adornee)
  local cfg = config(svc, "BubbleChatConfiguration")
  if not (cfg and cfg.Enabled) or not target then return end
  local f = cbOf(svc, "OnBubbleAdded")
  if f then
    local r = try(f, msg, adornee)
    if typeof(r) == "Instance" and r:IsA("BubbleChatMessageProperties") then msg.BubbleChatMessageProperties = r end
  end
  svc:__Bubble(target, msg)
end

-- The text a user typed, as the server passes it on: no filter here (OURS), but rich text is escaped, so a user's
-- "<b>" shows as typed (UNSURE that Roblox's TextChatMessage.Text holds it escaped).
local function escape(s) return (string.gsub(s, "[&<>\"']", { ["&"] = "&amp;", ["<"] = "&lt;", [">"] = "&gt;", ['"'] = "&quot;", ["'"] = "&apos;" })) end

-- The TextChatCommands a message matches (TextChatCommand.yaml, enums/TextChatCommandMatchMode.yaml): enabled ones under
-- TextChatService, those inside a TextChannel only for messages in that channel. "Matching is case-insensitive"; the
-- primary alias is tested first ("The primary alias wins when both match"). MatchMode StartsWith: "the alias must be
-- followed by the end of the message or a space"; Exact: "The whole message equals the alias"; WholeWord: "The byte
-- before it is the start of the message or whitespace, and the byte after it is the end, whitespace, or punctuation".
-- OURS: no minimum length for Exact and WholeWord (the docs say "aliases shorter than the minimum length never match"
-- without saying what it is).
local function matches(alias, text, mode)
  if alias == "" then return false end
  local a, t = string.lower(alias), string.lower(text)
  if mode == "Exact" then return t == a end
  if mode == "WholeWord" then
    local from = 1
    while true do
      local s, e = string.find(t, a, from, true)
      if not s then return false end
      local before, after = string.sub(t, s - 1, s - 1), string.sub(t, e + 1, e + 1)
      if (s == 1 or string.match(before, "%s")) and (after == "" or string.match(after, "[%s%p]")) then return true end
      from = s + 1
    end
  end
  if string.sub(t, 1, #a) ~= a then return false end
  local nx = string.sub(t, #a + 1, #a + 1)
  return nx == "" or nx == " "
end
local function commandsFor(svc, channel, text)
  local hits, seen = {}, {}
  local function look(root)
    for _, d in ipairs(root:GetDescendants()) do
      if d:IsA("TextChatCommand") and d.Enabled and not seen[d] then
        seen[d] = true
        local ch = d:FindFirstAncestorWhichIsA("TextChannel")
        if ch == nil or ch == channel then
          local mode = d.MatchMode.Name
          if matches(d.PrimaryAlias, text, mode) then table.insert(hits, { cmd = d, alias = d.PrimaryAlias })
          elseif matches(d.SecondaryAlias, text, mode) then table.insert(hits, { cmd = d, alias = d.SecondaryAlias }) end
        end
      end
    end
  end
  look(svc)
  if channel and not channel:IsDescendantOf(svc) then look(channel) end
  return hits
end

-- TextChannel:SendAsync(message, metadata?) (a LocalScript's; here any script's, sent as the local player):
-- - from the local player's TextSource in the channel ("The corresponding TextSource of the user with
--   TextSource.CanSend = true must be in that channel"; otherwise Status InvalidTextChannelPermissions, OURS);
-- - metadata over 200 characters: "the message will not be sent to other users. Instead, the sender will receive a
--   TextChatMessage with the Metadata and Text properties set to empty strings";
-- - a command's alias (commandsFor): with DeliverMessage false, "Triggered receives the full message text,
--   SendingMessage does not fire, and other users do not receive the message"; "If any matching command has
--   DeliverMessage set to false, only those commands fire and the message is sunk" (UNSURE what SendAsync returns then:
--   the message, Success). With DeliverMessage true, "Triggered receives the matched alias as it was authored, and the
--   message continues through the normal send and delivery path";
-- - SendingMessage fires, and OnIncomingMessage runs on the sender ("run twice; first when the message is initially
--   sent and received locally, and again when the client receives the result of the filtered message");
-- - a frame later (the server's answer), ShouldDeliverCallback is asked for each TextSource in the channel ("the sender
--   will see the message regardless"), the message is Success, OnIncomingMessage runs again, MessageReceived fires
--   on the channel then TextChatService, and it shows in the window and as a bubble over the sender's character.
function lib.methods.SendAsync(self, text, metadata)
  member(self, "TextChannel", "SendAsync")
  if type(text) ~= "string" then error("SendAsync: message must be a string", 2) end
  if metadata ~= nil and type(metadata) ~= "string" then error("SendAsync: metadata must be a string", 2) end
  metadata = metadata or ""
  local svc, lp, source = svcOf(), players().LocalPlayer, nil
  if lp then for _, d in ipairs(self:GetDescendants()) do if d:IsA("TextSource") and d.UserId == lp.UserId then source = d break end end end
  local msg = svc:__NewMessage(self, source, text, metadata)
  if #metadata > 200 then msg.Text = "" msg.Metadata = "" msg.Status = Enum.TextChatMessageStatus.Success task.wait() return msg end
  if not source or not source.CanSend then msg.Status = Enum.TextChatMessageStatus.InvalidTextChannelPermissions task.wait() return msg end
  local hits, sunk = commandsFor(svc, self, text), false
  for _, h in ipairs(hits) do if not h.cmd.DeliverMessage then sunk = true fire(h.cmd, "Triggered", source, text) end end
  if sunk then
    msg.Status = Enum.TextChatMessageStatus.Success
    task.wait()
    return msg
  end
  for _, h in ipairs(hits) do fire(h.cmd, "Triggered", source, h.alias) end
  local prefix = msg.PrefixText
  fire(svc, "SendingMessage", msg)
  incoming(svc, self, msg)
  task.wait()
  -- The server: the text as sent (the sender's own callbacks changed only their copy).
  msg.Text, msg.PrefixText, msg.Translation = escape(text), prefix, ""
  local should = cbOf(self, "ShouldDeliverCallback")
  if should then for _, d in ipairs(self:GetDescendants()) do if d:IsA("TextSource") then try(should, msg, d) end end end
  msg.Status = Enum.TextChatMessageStatus.Success
  incoming(svc, self, msg)
  fire(self, "MessageReceived", msg)
  fire(svc, "MessageReceived", msg)
  if show(svc, msg) then
    local p = playerOf(source)
    if p and p.Character then bubble(svc, msg, p.Character, nil) end
  end
  return msg
end

-- TextChannel:DisplaySystemMessage(text, metadata?): "Messages are only visible to that user and aren't automatically
-- filtered or localized". It goes through the same callbacks and events as a received message, at once.
function lib.methods.DisplaySystemMessage(self, text, metadata)
  member(self, "TextChannel", "DisplaySystemMessage")
  if type(text) ~= "string" then error("DisplaySystemMessage: systemMessage must be a string", 2) end
  if metadata ~= nil and type(metadata) ~= "string" then error("DisplaySystemMessage: metadata must be a string", 2) end
  local svc = svcOf()
  local msg = svc:__NewMessage(self, nil, text, metadata or "")
  msg.Status = Enum.TextChatMessageStatus.Success
  incoming(svc, self, msg)
  fire(self, "MessageReceived", msg)
  fire(svc, "MessageReceived", msg)
  show(svc, msg)
  return msg
end

-- TextChatService:DisplayBubble(partOrCharacter, message): "Displays a chat bubble above the provided part or player
-- character, and fires the BubbleDisplayed event"; for NPCs too.
function lib.methods.DisplayBubble(self, target, text)
  member(self, "TextChatService", "DisplayBubble")
  if typeof(target) ~= "Instance" then error("DisplayBubble: partOrCharacter must be an Instance", 2) end
  if type(text) ~= "string" then error("DisplayBubble: message must be a string", 2) end
  local msg = self:__NewMessage(nil, nil, text, "")
  msg.Status = Enum.TextChatMessageStatus.Success
  bubble(self, msg, target, target)
  fire(self, "BubbleDisplayed", target, msg)
end

-- Chat:RegisterChatCallback(type, fn) / InvokeChatCallback(type, ...): "It will return the result of the registered
-- function, or raise an error if no function has been registered".
function lib.methods.RegisterChatCallback(self, kind, fn)
  member(self, "Chat", "RegisterChatCallback")
  if typeof(kind) ~= "EnumItem" or not string.match(tostring(kind), "^Enum%.ChatCallbackType%.") then error("RegisterChatCallback: callbackType must be an Enum.ChatCallbackType", 2) end
  if type(fn) ~= "function" then error("RegisterChatCallback: callbackFunction must be a function", 2) end
  chat.callbacks[kind] = fn
end
function lib.methods.InvokeChatCallback(self, kind, ...)
  member(self, "Chat", "InvokeChatCallback")
  local fn = chat.callbacks[kind]
  if not fn then error("InvokeChatCallback: no callback is registered for " .. tostring(kind), 2) end
  return fn(...)
end

-- ---- The default chat (Roblox's own chat scripts' part, OURS where marked).
-- Name colours: the default RBXGeneral callback gives "chatting players their distinctive name color", the team's when
-- they have one. Ours: one of eight in Claude Studio's palette, picked by a hash of the name (not Roblox's colours or
-- its hash).
local NAME_COLORS = { "#E36B45", "#2B8C82", "#8A5BA8", "#B7821C", "#3D6FB0", "#4E8A3E", "#C2577A", "#5E6C79" }
local function hex(c) return string.format("#%02X%02X%02X", math.floor(c.R * 255 + 0.5), math.floor(c.G * 255 + 0.5), math.floor(c.B * 255 + 0.5)) end
local function nameColor(name)
  local h = 5381
  for i = 1, #name do h = (h * 33 + string.byte(name, i)) % 2147483647 end
  return NAME_COLORS[h % #NAME_COLORS + 1]
end
local function colorOf(msg)
  local p = playerOf(msg.TextSource)
  if p and p.Team and not p.Neutral then return hex(p.TeamColor.Color) end
  return nameColor(msg.PrefixText)
end
local function tint(color, s) return '<font color="' .. color .. '">' .. s .. "</font>" end
local function props(fields)
  local p = Instance.new("TextChatMessageProperties")
  for k, v in pairs(fields) do p[k] = v end
  return p
end
-- RBXGeneral: the prefix in the name colour. RBXSystem: "Text is given a light grey color tag by default, or a red
-- color tag if TextChatMessage.Metadata contains the word "Error"" (our grey and red). RBXTeam…: "colored according to
-- the Player.TeamColor and is prepended with [Team]". RBXWhisper…: "PrefixText is modified to show whether a message was
-- sent from or received by the local user" (OURS: "To name" / "From name").
local DEFAULT_INCOMING = {
  general = function(msg) if msg.TextSource then return props({ PrefixText = tint(colorOf(msg), msg.PrefixText) }) end end,
  system = function(msg) return props({ Text = tint(string.find(msg.Metadata, "Error", 1, true) and "#C4452F" or "#857A6E", msg.Text) }) end,
  team = function(msg) if msg.TextSource then return props({ PrefixText = tint(colorOf(msg), "[Team] " .. msg.PrefixText) }) end end,
  whisper = function(msg)
    local src, lp = msg.TextSource, players().LocalPlayer
    if not src then return nil end
    if lp and src.UserId == lp.UserId then
      local other
      for _, d in ipairs(msg.TextChannel:GetChildren()) do if d:IsA("TextSource") and d.UserId ~= src.UserId then other = d end end
      return props({ PrefixText = tint(colorOf(msg), "To " .. (other and other.Name or "?")) })
    end
    return props({ PrefixText = tint(colorOf(msg), "From " .. msg.PrefixText) })
  end,
}

local function channelsFolder(svc)
  local f = svc:FindFirstChild("TextChannels")
  if not f then f = Instance.new("Folder") f.Name = "TextChannels" f.Parent = svc end
  return f
end
local function channel(folder, name, kind)
  local c = folder:FindFirstChild(name)
  if not (c and c:IsA("TextChannel")) then c = Instance.new("TextChannel") c.Name = name c.Parent = folder end
  if not cbOf(c, "OnIncomingMessage") then c.OnIncomingMessage = DEFAULT_INCOMING[kind] end
  return c
end
local function system(text, metadata)
  local f = svcOf():FindFirstChild("TextChannels")
  local s = f and f:FindFirstChild("RBXSystem")
  if s and s:IsA("TextChannel") then s:DisplaySystemMessage(text, metadata) end
end
local function setTarget(c) chat.target = c svcOf():__Target(c) end
-- Team channels: "RBXTeam followed by the Team.TeamColor name", one per colour in use by a Team, holding the
-- non-Neutral players of that colour; "removed if there are no remaining teams" of it.
local function refreshTeams(svc)
  local folder = svc:FindFirstChild("TextChannels")
  if not folder then return end
  local want = {}
  local teams = game:FindService("Teams") -- (not made here: a place without teams keeps none)
  if teams then for _, t in ipairs(teams:GetTeams()) do want["RBXTeam" .. t.TeamColor.Name] = t.TeamColor end end
  for _, c in ipairs(folder:GetChildren()) do
    if c:IsA("TextChannel") and string.sub(c.Name, 1, 7) == "RBXTeam" and not want[c.Name] then
      if chat.target == c then setTarget(nil) end
      c:Destroy()
    end
  end
  for name, color in pairs(want) do
    local c = channel(folder, name, "team")
    for _, p in ipairs(players():GetPlayers()) do
      local on = not p.Neutral and p.TeamColor == color
      local s
      for _, d in ipairs(c:GetChildren()) do if d:IsA("TextSource") and d.UserId == p.UserId then s = d end end
      if on and not s then task.spawn(function() c:AddUserAsync(p.UserId) end)
      elseif s and not on then s:Destroy() end
    end
  end
end
local function find(name)
  local q = string.lower(name)
  if string.sub(q, 1, 1) == "@" then q = string.sub(q, 2) end
  for _, p in ipairs(players():GetPlayers()) do if string.lower(p.Name) == q or string.lower(p.DisplayName) == q then return p end end
  return nil
end
local function argOf(text) return string.match(text, "^%S+%s+(.-)%s*$") or "" end
-- The default commands ("a Folder named TextChatCommands inside TextChatService"), each [name, primary, secondary].
-- What they do is ours where it can't be Roblox's: no console (unless the editor's Output is open), no emotes.
local COMMANDS = {
  { "RBXClearCommand", "/clear", "/cls", function() svcOf():__Clear() end },
  { "RBXConsoleCommand", "/console", "", function() svcOf():__Console() end },
  { "RBXEmoteCommand", "/emote", "/e", function() system("You can't use emotes here.", "Error") end },
  { "RBXHelpCommand", "/help", "/?", function()
    local lines = { "Chat commands:" }
    for _, d in ipairs(svcOf():GetDescendants()) do
      if d:IsA("TextChatCommand") and d.Enabled and d.AutocompleteVisible and d.PrimaryAlias ~= "" then table.insert(lines, d.PrimaryAlias .. (d.SecondaryAlias ~= "" and (" or " .. d.SecondaryAlias) or "")) end
    end
    system(table.concat(lines, "\n"))
  end },
  { "RBXMuteCommand", "/mute", "/m", function(_, text)
    local p = find(argOf(text))
    if not p then system("No one called \"" .. argOf(text) .. "\" is here.", "Error")
    elseif p == players().LocalPlayer then system("You can't mute yourself.", "Error")
    else chat.muted[p.UserId] = true system(p.DisplayName .. " is muted.") end
  end },
  { "RBXTeamCommand", "/team", "/t", function()
    local lp = players().LocalPlayer
    local c = lp and not lp.Neutral and lp.Team and svcOf():FindFirstChild("TextChannels") and svcOf().TextChannels:FindFirstChild("RBXTeam" .. lp.TeamColor.Name)
    if not c then system("You aren't on a team.", "Error") return end
    setTarget(chat.target == c and nil or c)
  end },
  { "RBXUnmuteCommand", "/unmute", "/um", function(_, text)
    local p = find(argOf(text))
    if not p then system("No one called \"" .. argOf(text) .. "\" is here.", "Error") else chat.muted[p.UserId] = nil system(p.DisplayName .. " is unmuted.") end
  end },
  { "RBXVersionCommand", "/version", "/v", function() system("Chat: TextChatService (Claude Studio)") end },
  { "RBXWhisperCommand", "/whisper", "/w", function(_, text)
    local p, lp = find(argOf(text)), players().LocalPlayer
    if not p then system("No one called \"" .. argOf(text) .. "\" is here.", "Error") return end
    if p == lp then system("You can't whisper to yourself.", "Error") return end
    local a, b = math.min(lp.UserId, p.UserId), math.max(lp.UserId, p.UserId)
    local c = channel(channelsFolder(svcOf()), "RBXWhisper:" .. a .. "_" .. b, "whisper")
    task.spawn(function() c:AddUserAsync(lp.UserId) c:AddUserAsync(p.UserId) end)
    setTarget(c)
  end },
}

-- What the input bar sends (runtime/chat.js fires __Submit): Player.Chatted fires ("when a Player types a message and
-- presses Enter in Roblox's provided chat bar"), then the message goes to ChatInputBarConfiguration.TargetTextChannel,
-- else the team or whisper channel a command chose, else RBXGeneral. Under the legacy chat (ChatVersion
-- LegacyChatService; its ChatService modules aren't here), it's shown in the window, as a bubble when
-- Chat.BubbleChatEnabled.
local function submit(svc, text)
  local lp = players().LocalPlayer
  if not lp or text == "" then return end
  fire(lp, "Chatted", text)
  if svc.ChatVersion ~= Enum.ChatVersion.TextChatService then
    local msg = svc:__NewMessage(nil, nil, escape(text), "")
    msg.PrefixText, msg.Status = tint(nameColor(lp.DisplayName), lp.DisplayName), Enum.TextChatMessageStatus.Success
    svc:__Show(msg)
    if game:GetService("Chat").BubbleChatEnabled and lp.Character then svc:__Bubble(lp.Character, msg) end
    return
  end
  local bar = config(svc, "ChatInputBarConfiguration")
  local target = bar and bar.TargetTextChannel or chat.target
  if target and (not target:IsA("TextChannel") or not target:IsDescendantOf(game)) then target = nil end
  if not target then
    local f = svc:FindFirstChild("TextChannels")
    target = f and f:FindFirstChild("RBXGeneral")
  end
  if target then target:SendAsync(text) end
end

-- The chat starting (web/play.js, before the place's scripts): the configurations, the default channels and commands
-- (CreateDefaultTextChannels / CreateDefaultCommands), each player in RBXGeneral and in the channels with
-- AddPlayersOnJoin, team channels kept up, whisper channels gone with either player, and the input bar's messages.
function lib.methods.__ChatStart(self)
  member(self, "TextChatService", "__ChatStart")
  if chat.started then return end
  chat.started = true
  self:__Configs()
  self.__Submit:Connect(function(text) submit(self, text) end)
  -- A TextChannelWindow's input bar (runtime/gui.js): Player.Chatted, as from the chat bar, then to the window's channel.
  self.__WindowSubmit:Connect(function(channel, text)
    local lp = players().LocalPlayer
    if not lp or type(text) ~= "string" or text == "" then return end
    fire(lp, "Chatted", text)
    if typeof(channel) == "Instance" and channel:IsA("TextChannel") and channel:IsDescendantOf(game) then channel:SendAsync(text) end
  end)
  if self.ChatVersion ~= Enum.ChatVersion.TextChatService then return end
  local folder
  if self.CreateDefaultTextChannels then
    folder = channelsFolder(self)
    channel(folder, "RBXGeneral", "general")
    channel(folder, "RBXSystem", "system")
  end
  if self.CreateDefaultCommands then
    local cf = self:FindFirstChild("TextChatCommands")
    if not cf then cf = Instance.new("Folder") cf.Name = "TextChatCommands" cf.Parent = self end
    for _, c in ipairs(COMMANDS) do
      local cmd = cf:FindFirstChild(c[1])
      if not cmd then
        cmd = Instance.new("TextChatCommand")
        cmd.Name, cmd.PrimaryAlias, cmd.SecondaryAlias = c[1], c[2], c[3]
        cmd.Parent = cf
      end
      local run = c[4]
      cmd.Triggered:Connect(function(source, text) run(source, text) end)
    end
  end
  local function join(p)
    for _, c in ipairs(self:GetDescendants()) do
      if c:IsA("TextChannel") and (c.AddPlayersOnJoin or (folder and c.Parent == folder and c.Name == "RBXGeneral")) then task.spawn(function() c:AddUserAsync(p.UserId) end) end
    end
    p:GetPropertyChangedSignal("Team"):Connect(function() refreshTeams(self) end)
    p:GetPropertyChangedSignal("Neutral"):Connect(function() refreshTeams(self) end)
    p:GetPropertyChangedSignal("TeamColor"):Connect(function() refreshTeams(self) end)
    refreshTeams(self)
  end
  players().PlayerAdded:Connect(join)
  for _, p in ipairs(players():GetPlayers()) do join(p) end
  players().PlayerRemoving:Connect(function(p)
    local f = self:FindFirstChild("TextChannels")
    if not f then return end
    for _, c in ipairs(f:GetChildren()) do
      if c:IsA("TextChannel") and string.sub(c.Name, 1, 11) == "RBXWhisper:" then
        for _, d in ipairs(c:GetChildren()) do if d:IsA("TextSource") and d.UserId == p.UserId then if chat.target == c then setTarget(nil) end c:Destroy() break end end
      end
    end
  end)
  local function watchTeams(teams)
    teams.ChildAdded:Connect(function() refreshTeams(self) end)
    teams.ChildRemoved:Connect(function() refreshTeams(self) end)
  end
  local teams = game:FindService("Teams")
  if teams then watchTeams(teams) else game.ServiceAdded:Connect(function(s) if s.ClassName == "Teams" then watchTeams(s) end end) end
end
end
)LUA";
