// The engine's own StarterGui:SetCore entries. ResetButtonCallback behaves as Roblox's SettingsHub registers it
// (true or a BindableEvent enable Reset Character, false disables it; a wrong type warns). TopbarEnabled (OURS) shows
// or hides the menu button. SendNotification checks its table as Roblox's notification script does (nothing happens
// unless Title and Text are strings; Icon, Duration, Button1 / Button2 and a BindableFunction Callback are optional)
// and hands it to runtime/notifications.js, which draws it in Claude Studio's own look; a pressed button comes back as
// StarterGui.__NotificationButton and the Callback is invoked with the button's text. PointsNotificationsActive is kept
// (no points here); BadgesNotificationsActive also tells the engine whether a badge award shows a notification.
export default String.raw`--!nonstrict
local StarterGui = game:GetService("StarterGui")

-- [Claude Studio] TopbarEnabled (OURS).
StarterGui:RegisterSetCore("TopbarEnabled", function(on)
	if type(on) ~= "boolean" then error("SetCore: TopbarEnabled takes a boolean", 3) end
	StarterGui:__studioSetCore("TopbarEnabled", on)
end)
StarterGui:RegisterGetCore("TopbarEnabled", function() return StarterGui:__studioGetCore("TopbarEnabled") end)

-- ResetButtonCallback (SettingsHub.lua): true or a BindableEvent enable Reset Character (the event fired instead of
-- resetting), false disables it; GetCore says whether it's enabled.
local resetEnabled = true
StarterGui:RegisterSetCore("ResetButtonCallback", function(callback)
	local isBindableEvent = typeof(callback) == "Instance" and callback:IsA("BindableEvent")
	if isBindableEvent or type(callback) == "boolean" then
		StarterGui:__studioSetCore("ResetButtonCallback", callback) -- [Claude Studio] (this.ResetCharacterPage:SetResetCallback(callback))
	else
		warn("ResetButtonCallback must be set to a BindableEvent or a boolean")
	end
	if callback == false then
		resetEnabled = false
	elseif not resetEnabled and (isBindableEvent or callback == true) then
		resetEnabled = true
	end
	StarterGui:__studioSetCore("ResetEnabled", resetEnabled) -- [Claude Studio] (setResetEnabled: the button's look)
end)
StarterGui:RegisterGetCore("ResetButtonCallback", function()
	return resetEnabled
end)

-- SendNotification.
local callbacks, nextId = {}, 0
StarterGui:RegisterSetCore("SendNotification", function(t)
	if type(t) ~= "table" or type(t.Title) ~= "string" or type(t.Text) ~= "string" then return end
	nextId += 1
	local cb = t.Callback
	if typeof(cb) == "Instance" and cb:IsA("BindableFunction") then callbacks[nextId] = cb end
	StarterGui:__studioNotify(nextId, t.Title, t.Text, type(t.Icon) == "string" and t.Icon or "", type(t.Duration) == "number" and t.Duration or 5,
		type(t.Button1) == "string" and t.Button1 or "", type(t.Button2) == "string" and t.Button2 or "")
end)
StarterGui.__NotificationButton:Connect(function(id, text)
	local cb = callbacks[id]
	callbacks[id] = nil
	if cb then pcall(function() cb:Invoke(text) end) end
end)
StarterGui.__NotificationGone:Connect(function(id) callbacks[id] = nil end)
local points, badges = true, true
StarterGui:RegisterSetCore("PointsNotificationsActive", function(v) if type(v) == "boolean" then points = v end end)
StarterGui:RegisterSetCore("BadgesNotificationsActive", function(v) if type(v) == "boolean" then badges = v StarterGui:__studioSetCore("BadgesNotificationsActive", v) end end) -- [Claude Studio] (BadgeService's notification reads it)
StarterGui:RegisterGetCore("PointsNotificationsActive", function() return points end)
StarterGui:RegisterGetCore("BadgesNotificationsActive", function() return badges end)
`;
