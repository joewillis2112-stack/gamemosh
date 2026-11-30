// The engine's own StarterGui:SetCore entries. ResetButtonCallback: Roblox's own registration (Roblox-Client-Tracker
// scripts/CoreScripts/Modules/Settings/SettingsHub.lua, v0.748, fetched 2026-11-30), kept as it is but for the store it
// writes to (the menu's Reset Character: runtime/menu.js, web/play.js). TopbarEnabled: OURS (Roblox's top bar script
// wasn't fetched): it shows or hides the top bar's menu button.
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
`;
