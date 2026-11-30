// Roblox's notifications (StarterGui:SetCore("SendNotification", ...)): the SendNotification part of its own CoreScript,
// NotificationScript2.lua (Roblox-Client-Tracker scripts/CoreScripts/CoreScripts/, v0.748, fetched 2026-11-30;
// mashup-research/ROBLOX_NOTIFICATIONS_2026-11-30.md), run by the page (web/play.js) into CoreGui.RobloxGui. Changed
// only where marked [Claude Studio].
export default String.raw`--!nonstrict
-- [Claude Studio] The SendNotification part of Roblox's NotificationScript2.lua (Roblox-Client-Tracker
-- scripts/CoreScripts/CoreScripts/NotificationScript2.lua at v0.748, fetched 2026-11-30), with its own code kept
-- as it is. Left out (marked where they were): the badge, points, friend, teleport and graphics-quality notifications
-- and the popup, the client-toast redirect (its flags taken as off), VR, translation (AutoLocalize: the text as
-- given), gamepad selection, and the ten-foot sizes. TweenPosition is GuiObject:TweenPosition here.
local TextService = game:GetService("TextService")
local Players = game:GetService("Players")
local StarterGui = game:GetService("StarterGui")
local CoreGui = game:GetService("CoreGui")
local RobloxGui = CoreGui:WaitForChild("RobloxGui") -- [Claude Studio] (made by the page)
local isTenFootInterface = false -- [Claude Studio]

local LocalPlayer
while not Players.LocalPlayer do
	Players:GetPropertyChangedSignal("LocalPlayer"):Wait()
end
LocalPlayer = Players.LocalPlayer
local RbxGui = RobloxGui -- [Claude Studio] (script.Parent)
local NotificationQueue = {}
local OverflowQueue = {}
local BindableEvent_SendNotificationInfo = Instance.new("BindableEvent")
BindableEvent_SendNotificationInfo.Name = "SendNotificationInfo"
BindableEvent_SendNotificationInfo.Parent = RobloxGui
local isPaused = false

local pointsNotificationsActive = true
local badgesNotificationsActive = true

local BG_TRANSPARENCY_DEFAULT = 0.6
local bgTransparency = BG_TRANSPARENCY_DEFAULT * 1 -- [Claude Studio] (UserGameSettings.PreferredTransparency: 1)
local MAX_NOTIFICATIONS = 3
local IMAGE_SIZE = isTenFootInterface and 72 or 48

local NOTIFICATION_Y_OFFSET = isTenFootInterface and 145 or 64
local NOTIFICATION_FRAME_WIDTH = isTenFootInterface and 450 or 200
local NOTIFICATION_PADDING = IMAGE_SIZE / 6.0

local NOTIFICATION_TITLE_HEIGHT = isTenFootInterface and 42 or 18
local NOTIFICATION_TITLE_HEIGHT_MAX = isTenFootInterface and 84 or 36
local NOTIFICATION_TITLE_Y_OFFSET = -NOTIFICATION_TITLE_HEIGHT
local NOTIFICATION_TITLE_FONT_SIZE = isTenFootInterface and Enum.FontSize.Size42 or Enum.FontSize.Size18

local NOTIFICATION_TEXT_HEIGHT = isTenFootInterface and 72 or 28
local NOTIFICATION_TEXT_HEIGHT_MAX = isTenFootInterface and 144 or 56
local NOTIFICATION_TEXT_Y_OFFSET = 1
local NOTIFICATION_TEXT_FONT_SIZE = isTenFootInterface and Enum.FontSize.Size36 or Enum.FontSize.Size14

local NOTIFICATION_BUTTON_HEIGHT = NOTIFICATION_Y_OFFSET / 2
local NOTIFICATION_BUTTON_PADDING = NOTIFICATION_PADDING / 2
local NOTIFICATION_BUTTON_FONT_SIZE = isTenFootInterface and Enum.FontSize.Size42 or Enum.FontSize.Size18
local NOTIFICATION_BUTTON_MAX_TEXT_SIZE = isTenFootInterface and 42 or 18
local NOTIFICATION_BUTTON_MIN_TEXT_SIZE = isTenFootInterface and 30 or 14

local EASE_DIR = Enum.EasingDirection.InOut
local EASE_STYLE = Enum.EasingStyle.Sine
local TWEEN_TIME = 0.35
local DEFAULT_NOTIFICATION_DURATION = 5

StarterGui:RegisterSetCore("PointsNotificationsActive", function(value)
	if type(value) == "boolean" then
		pointsNotificationsActive = value
	end
end)
StarterGui:RegisterSetCore("BadgesNotificationsActive", function(value)
	if type(value) == "boolean" then
		badgesNotificationsActive = value
	end
end)

StarterGui:RegisterGetCore("PointsNotificationsActive", function()
	return pointsNotificationsActive
end)
StarterGui:RegisterGetCore("BadgesNotificationsActive", function()
	return badgesNotificationsActive
end)

local function createFrame(name, size, position, bgt)
	local frame = Instance.new("Frame")
	frame.Name = name
	frame.Size = size
	frame.Position = position
	frame.BackgroundTransparency = bgt

	return frame
end

local function createTextButton(name, position)
	local button = Instance.new("TextButton")
	button.Name = name
	button.Size = UDim2.new(0.5, -1, 0, NOTIFICATION_BUTTON_HEIGHT)
	button.Position = position
	button.BackgroundTransparency = bgTransparency
	button.BackgroundColor3 = Color3.new(0, 0, 0)
	button.BorderSizePixel = 0
	button.Font = Enum.Font.SourceSansBold
	button.FontSize = NOTIFICATION_BUTTON_FONT_SIZE
	button.TextColor3 = Color3.new(1, 1, 1)
	button.TextTruncate = Enum.TextTruncate.AtEnd
	button.TextScaled = true

	local buttonPadding = Instance.new("UIPadding")
	buttonPadding.PaddingTop = UDim.new(0, NOTIFICATION_BUTTON_PADDING / 2)
	buttonPadding.PaddingBottom = UDim.new(0, NOTIFICATION_BUTTON_PADDING / 2)
	buttonPadding.PaddingLeft = UDim.new(0, NOTIFICATION_BUTTON_PADDING)
	buttonPadding.PaddingRight = UDim.new(0, NOTIFICATION_BUTTON_PADDING)
	buttonPadding.Parent = button

	local textSizeConstraint = Instance.new("UITextSizeConstraint")
	textSizeConstraint.MaxTextSize = NOTIFICATION_BUTTON_MAX_TEXT_SIZE
	textSizeConstraint.MinTextSize = NOTIFICATION_BUTTON_MIN_TEXT_SIZE
	textSizeConstraint.Parent = button

	return button
end

local NotificationFrame = createFrame(
	"NotificationFrame",
	UDim2.new(0, NOTIFICATION_FRAME_WIDTH, 0.42, 0),
	UDim2.new(1, -NOTIFICATION_FRAME_WIDTH - 4, 0.50, 0),
	1.0
)
if false then -- [Claude Studio] (FFlagCoreScriptShowTeleportPrompt: the teleport prompt is left out)
	NotificationFrame.ZIndex = 3
else
	NotificationFrame.ZIndex = 2
end
NotificationFrame.Parent = RbxGui

local function createDefaultNotification()
	local Frame =
		createFrame("Notification", UDim2.new(1, 0, 0, NOTIFICATION_Y_OFFSET), UDim2.new(0, 0, 0, 0), bgTransparency)
	Frame.BackgroundColor3 = Color3.new(0, 0, 0)
	Frame.BorderSizePixel = 0
	return Frame
end
local DefaultNotification = createDefaultNotification()

local NotificationTitle = Instance.new("TextLabel")
NotificationTitle.Name = "NotificationTitle"
NotificationTitle.Size = UDim2.new(1, -NOTIFICATION_PADDING * 2, 0, NOTIFICATION_TITLE_HEIGHT)
NotificationTitle.Position = UDim2.new(0, NOTIFICATION_PADDING, 0.5, NOTIFICATION_TITLE_Y_OFFSET)
NotificationTitle.BackgroundTransparency = 1
NotificationTitle.Font = Enum.Font.SourceSansBold
NotificationTitle.FontSize = NOTIFICATION_TITLE_FONT_SIZE
NotificationTitle.TextColor3 = Color3.new(0.97, 0.97, 0.97)

local NotificationText = Instance.new("TextLabel")
NotificationText.Name = "NotificationText"
NotificationText.Size = UDim2.new(1, -NOTIFICATION_PADDING * 2, 0, NOTIFICATION_TEXT_HEIGHT)
NotificationText.Position = UDim2.new(0, NOTIFICATION_PADDING, 0.5, NOTIFICATION_TEXT_Y_OFFSET)
NotificationText.BackgroundTransparency = 1
NotificationText.Font = Enum.Font.SourceSans
NotificationText.FontSize = NOTIFICATION_TEXT_FONT_SIZE
NotificationText.TextColor3 = Color3.new(0.92, 0.92, 0.92)
NotificationText.TextWrap = true
NotificationText.TextYAlignment = Enum.TextYAlignment.Top

local NotificationImage = Instance.new("ImageLabel")
NotificationImage.Name = "NotificationImage"
NotificationImage.Size = UDim2.new(0, IMAGE_SIZE, 0, IMAGE_SIZE)
NotificationImage.Position = UDim2.new(0, NOTIFICATION_PADDING, 0, 0.5 * (NOTIFICATION_Y_OFFSET - IMAGE_SIZE))
NotificationImage.BackgroundTransparency = 1
NotificationImage.Image = ""


-- [Claude Studio] (the popup: left out)

local insertNotification
local removeNotification

-- [Claude Studio] (getFriendImage: left out)

local function createNotification(title, text, image)
	local notificationFrame = DefaultNotification:Clone()
	notificationFrame.Position = UDim2.new(1, 4, 1, -NOTIFICATION_Y_OFFSET - 4)

	local notificationTitle = NotificationTitle:Clone()
	notificationTitle.Text = title
	notificationTitle.Parent = notificationFrame

	local notificationText = NotificationText:Clone()
	notificationText.Text = text
	notificationText.Parent = notificationFrame

	local isTitleMultipleLines = false
	local function updateNotificationForMultiLineTitle()
		isTitleMultipleLines = true
		notificationTitle.TextWrapped = true
		notificationTitle.TextTruncate = Enum.TextTruncate.AtEnd

		local textSize = TextService:GetTextSize(
			notificationTitle.Text,
			notificationTitle.TextSize,
			notificationTitle.Font,
			Vector2.new(notificationTitle.AbsoluteSize.X, 1000)
		)
		local addHeight = math.min(
			textSize.Y - notificationTitle.Size.Y.Offset,
			NOTIFICATION_TITLE_HEIGHT_MAX - notificationTitle.Size.Y.Offset
		)

		notificationTitle.Size = notificationTitle.Size + UDim2.new(0, 0, 0, addHeight)
		notificationTitle.Position = notificationTitle.Position - UDim2.new(0, 0, 0, addHeight / 2)
		notificationText.Position = notificationText.Position + UDim2.new(0, 0, 0, addHeight / 2)
		notificationFrame.Size = notificationFrame.Size + UDim2.new(0, 0, 0, addHeight)
	end

	-- Parent to NotificationFrame for sizing
	notificationFrame.Parent = NotificationFrame

	if image == nil or image == "" then
		if not notificationTitle.TextFits then
			isTitleMultipleLines = true
			updateNotificationForMultiLineTitle()
		end

		if not notificationText.TextFits then
			local textSize = TextService:GetTextSize(
				notificationText.Text,
				notificationText.TextSize,
				notificationText.Font,
				Vector2.new(notificationText.AbsoluteSize.X, 1000)
			)
			local addHeight = math.min(
				textSize.Y - notificationText.Size.Y.Offset,
				NOTIFICATION_TEXT_HEIGHT_MAX - notificationText.Size.Y.Offset
			)

			notificationText.Size = notificationText.Size + UDim2.new(0, 0, 0, addHeight)
			notificationTitle.Position = notificationTitle.Position - UDim2.new(0, 0, 0, addHeight / 2)
			notificationText.Position = notificationText.Position - UDim2.new(0, 0, 0, addHeight / 2)
			notificationFrame.Size = notificationFrame.Size + UDim2.new(0, 0, 0, addHeight)
		end
	else
		local leftPadding = IMAGE_SIZE + NOTIFICATION_PADDING * 2
		local rightPadding = NOTIFICATION_PADDING

		local notificationImage = NotificationImage:Clone()
		notificationImage.Image = image
		notificationImage.Parent = notificationFrame

		notificationTitle.Size = UDim2.new(1, -leftPadding - rightPadding, 0, notificationTitle.Size.Y.Offset)
		notificationTitle.Position =
			UDim2.new(0, leftPadding, notificationTitle.Position.Y.Scale, notificationTitle.Position.Y.Offset)
		notificationTitle.TextXAlignment = Enum.TextXAlignment.Left

		-- Indent
		notificationText.Size = UDim2.new(1, -leftPadding - rightPadding, 0, notificationText.Size.Y.Offset)
		notificationText.Position =
			UDim2.new(0, leftPadding, notificationText.Position.Y.Scale, notificationText.Position.Y.Offset)
		notificationText.TextXAlignment = Enum.TextXAlignment.Left

		if not notificationTitle.TextFits then
			updateNotificationForMultiLineTitle()

			-- Allow one full line of notificationText next to image
			local subtractHeight = notificationText.TextSize
			notificationText.Size = notificationText.Size - UDim2.new(0, 0, 0, subtractHeight)

			-- Slight vertical offset for consistent placement with 2 line notificationText
			local verticalOffset = 4
			notificationTitle.Position = notificationTitle.Position
				+ UDim2.new(0, 0, 0, subtractHeight / 2 - verticalOffset / 2)
			notificationText.Position = notificationText.Position
				+ UDim2.new(0, 0, 0, subtractHeight / 2 - verticalOffset / 2)
			notificationFrame.Size = notificationFrame.Size - UDim2.new(0, 0, 0, subtractHeight + verticalOffset)
		end

		if not notificationText.TextFits then
			local extraText = nil
			local text = notificationText.Text
			for i = string.len(text) - 1, 2, -1 do
				if string.sub(text, i, i) == " " then
					notificationText.Text = string.sub(text, 1, i - 1)
					if notificationText.TextFits then
						extraText = string.sub(text, i + 1)
						break
					end
				end
			end

			if extraText then
				local notificationText2 = NotificationText:Clone()
				notificationText2.TextXAlignment = Enum.TextXAlignment.Left
				notificationText2.Text = extraText
				notificationText2.Name = "ExtraText"
				notificationText2.TextTruncate = Enum.TextTruncate.AtEnd
				notificationText2.Parent = notificationFrame

				local textSize = TextService:GetTextSize(
					extraText,
					notificationText2.TextSize,
					notificationText2.Font,
					Vector2.new(notificationText2.AbsoluteSize.X, 1000)
				)
				local addHeight = math.min(textSize.Y, NOTIFICATION_TEXT_HEIGHT_MAX - notificationText.Size.Y.Offset)

				notificationText2.Size =
					UDim2.new(notificationText2.Size.X.Scale, notificationText2.Size.X.Offset, 0, addHeight)
				notificationTitle.Position = notificationTitle.Position - UDim2.new(0, 0, 0, addHeight / 2)
				notificationText.Position = notificationText.Position - UDim2.new(0, 0, 0, addHeight / 2)
				notificationFrame.Size = notificationFrame.Size + UDim2.new(0, 0, 0, addHeight)

				notificationText2.AnchorPoint = Vector2.new(0.5, 0)
				notificationText2.Position = UDim2.new(
					0.5,
					0,
					notificationText.Position.Y.Scale,
					notificationText.Position.Y.Offset + notificationText.AbsoluteSize.Y
				)
			else
				notificationText.Text = text
			end
		end
	end

	if isTitleMultipleLines and notificationText.TextFits then
		-- Ensure that notificationText's height is the minimum height required
		local textSize = TextService:GetTextSize(
			notificationText.Text,
			notificationText.TextSize,
			notificationText.Font,
			Vector2.new(notificationText.AbsoluteSize.X, 1000)
		)
		if textSize.Y < notificationText.Size.Y.Offset then
			local subtractHeight = notificationText.Size.Y.Offset - textSize.Y
			notificationText.Size = notificationText.Size - UDim2.new(0, 0, 0, subtractHeight)
			notificationTitle.Position = notificationTitle.Position + UDim2.new(0, 0, 0, subtractHeight / 2)
			notificationText.Position = notificationText.Position + UDim2.new(0, 0, 0, subtractHeight / 2)
			notificationFrame.Size = notificationFrame.Size - UDim2.new(0, 0, 0, subtractHeight)
		end
	end

	notificationFrame.Parent = nil;

	-- [Claude Studio] (AddSelectionParent, gamepad selection: left out)

	return notificationFrame
end

local function findNotification(notification)
	local index = nil
	for i = 1, #NotificationQueue do
		if NotificationQueue[i] == notification then
			return i
		end
	end
end

local function updateNotifications()
	local pos = 1
	local yOffset = 0
	for i = #NotificationQueue, 1, -1 do
		local currentNotification = NotificationQueue[i]
		if currentNotification then
			local frame = currentNotification.Frame
			if frame and frame.Parent then
				local thisOffset = currentNotification.IsFriend and (NOTIFICATION_Y_OFFSET + 2) * 1.5
					or NOTIFICATION_Y_OFFSET
				thisOffset = currentNotification.IsFriend and frame.Size.Y.Offset + ((NOTIFICATION_Y_OFFSET + 2) * 0.5)
					or frame.Size.Y.Offset
				yOffset = yOffset + thisOffset

				frame:TweenPosition(
					UDim2.new(0, 0, 1, -yOffset - (pos * 4)),
					EASE_DIR,
					EASE_STYLE,
					TWEEN_TIME,
					true,
					function()
						if currentNotification.TweenOutCallback then
							currentNotification.TweenOutCallback()
						end
					end
				)
				pos = pos + 1
			end
		end
	end
end

local lastTimeInserted = 0
insertNotification = function(notification)
	spawn(function()
		while isPaused do
			wait()
		end
		notification.IsActive = true
		local size = #NotificationQueue
		if size == MAX_NOTIFICATIONS then
			NotificationQueue[1].Duration = 0
			OverflowQueue[#OverflowQueue + 1] = notification
			return
		end

		NotificationQueue[size + 1] = notification
		notification.Frame.Parent = NotificationFrame

		spawn(function()
			wait(TWEEN_TIME * 2)
			-- Wait for it to tween in, and then wait that same amount of time before calculating lifetime.
			-- This is to have it not zoom out while half tweened in when the OverflowQueue forcibly
			-- makes room for itself.

			while notification.Duration > 0 do
				wait(0.2)
				notification.Duration = notification.Duration - 0.2
			end

			removeNotification(notification)
		end)

		while tick() - lastTimeInserted < TWEEN_TIME do
			wait()
		end
		lastTimeInserted = tick()

		updateNotifications()
	end)
end

removeNotification = function(notification)
	if not notification then
		return
	end
	--
	local index = findNotification(notification)
	table.remove(NotificationQueue, index)
	local frame = notification.Frame
	if frame and frame.Parent then
		notification.IsActive = false
		spawn(function()
			while isPaused do
				wait()
			end

			-- Tween out now, or set up to tween out immediately after current tween is finished, but don't interrupt.
			local function doTweenOut()
				if frame:IsDescendantOf(game) then
					return frame:TweenPosition(
						UDim2.new(1, 0, 1, frame.Position.Y.Offset),
						EASE_DIR,
						EASE_STYLE,
						TWEEN_TIME,
						false,
						function()
							frame:Destroy()
							notification = nil
						end
					)
				else
					return false
				end
			end

			if not doTweenOut() then
				notification.TweenOutCallback = doTweenOut
			end
		end)
	end
	if #OverflowQueue > 0 then
		local nextNotification = OverflowQueue[1]
		table.remove(OverflowQueue, 1)

		insertNotification(nextNotification)

		if #OverflowQueue > 0 and NotificationQueue[1] then
			NotificationQueue[1].Duration = 0
		end
	else
		updateNotifications()
	end
end

local function sendNotificationInfo(notificationInfo)
	notificationInfo.Duration = notificationInfo.Duration or DEFAULT_NOTIFICATION_DURATION
	BindableEvent_SendNotificationInfo:Fire(notificationInfo)
end


-- [Claude Studio] (createNotificationButtonDetails: the client-toast redirect's, left out)

local function onSendNotificationInfo(notificationInfo)
	-- [Claude Studio] (VR: left out)
	local callback = notificationInfo.Callback

	local button1Text = notificationInfo.Button1Text
	local button2Text = notificationInfo.Button2Text

	-- [Claude Studio] (the client-toast redirect: its flags taken as off)

	local notification = {}
	local notificationFrame

	if notificationInfo.AutoLocalize then
		-- AutoLocalize should only be used for Developer notifcations.
		notificationFrame = createNotification(
			notificationInfo.Title --[[ [Claude Studio] untranslated ]],
			notificationInfo.Text,
			notificationInfo.Image
		)
	else
		notificationFrame = createNotification(notificationInfo.Title, notificationInfo.Text, notificationInfo.Image)
	end

	local button1
	if button1Text and button1Text ~= "" then
		notification.IsFriend = true -- Prevents other notifications overlapping the buttons
		button1 = createTextButton("Button1", UDim2.new(0, 0, 1, 2))
		if notificationInfo.AutoLocalize then
			button1.Text = button1Text -- [Claude Studio] untranslated
		else
			button1.Text = button1Text
		end

		button1.Parent = notificationFrame
		local button1ClickedConnection = nil
		button1ClickedConnection = button1.MouseButton1Click:connect(function()
			if button1ClickedConnection then
				button1ClickedConnection:disconnect()
				button1ClickedConnection = nil
				removeNotification(notification)
				if callback and type(callback) ~= "function" then -- callback should be a bindable
					pcall(function()
						callback:Invoke(button1Text)
					end)
				elseif type(callback) == "function" then
					callback(button1Text)
				end
			end
		end)
	end

	local button2
	if button2Text and button2Text ~= "" then
		notification.IsFriend = true

		button2 = createTextButton("Button2", UDim2.new(0.5, 1, 1, 2))

		if notificationInfo.AutoLocalize then
			button2.Text = button2Text -- [Claude Studio] untranslated
		else
			button2.Text = button2Text
		end

		button2.Parent = notificationFrame
		local button2ClickedConnection = nil
		button2ClickedConnection = button2.MouseButton1Click:connect(function()
			if button2ClickedConnection then
				button2ClickedConnection:disconnect()
				button2ClickedConnection = nil
				removeNotification(notification)
				if callback and type(callback) ~= "function" then -- callback should be a bindable
					pcall(function()
						callback:Invoke(button2Text)
					end)
				elseif type(callback) == "function" then
					callback(notificationInfo.Button2Text)
				end
			end
		end)
	else
		-- Resize button1 to take up all the space under the notification if button2 doesn't exist
		if button1 then
			button1.Size = UDim2.new(1, 0, 0, NOTIFICATION_BUTTON_HEIGHT)
		end
	end

	notification.Frame = notificationFrame
	notification.Duration = notificationInfo.Duration
	insertNotification(notification)
end
BindableEvent_SendNotificationInfo.Event:connect(onSendNotificationInfo)

local function createDeveloperNotification(notificationTable)
	if type(notificationTable) == "table" then
		if type(notificationTable.Title) == "string" and type(notificationTable.Text) == "string" then
			local iconImage = (type(notificationTable.Icon) == "string" and notificationTable.Icon or "")
			local duration = (
				type(notificationTable.Duration) == "number" and notificationTable.Duration
				or DEFAULT_NOTIFICATION_DURATION
			)
			local bindable = (
				typeof(notificationTable.Callback) == "Instance"
					and notificationTable.Callback:IsA("BindableFunction")
					and notificationTable.Callback
				or nil
			)

			local button1Text
			local button2Text
			if false then -- [Claude Studio] (the client-toast redirect's flags: off)
				button1Text = (type(notificationTable.Button1) == "string" and notificationTable.Button1 or nil)
				button2Text = (type(notificationTable.Button2) == "string" and notificationTable.Button2 or nil)
			else
				button1Text = (type(notificationTable.Button1) == "string" and notificationTable.Button1 or "")
				button2Text = (type(notificationTable.Button2) == "string" and notificationTable.Button2 or "")
			end

			-- AutoLocalize allows developers to disable automatic localization if they have pre-localized it. Defaults true.
			local autoLocalize = notificationTable.AutoLocalize == nil or notificationTable.AutoLocalize == true
			local title = notificationTable.Title
			local text = notificationTable.Text

			sendNotificationInfo({
				GroupName = "Developer",
				Title = title,
				Text = text,
				Image = iconImage,
				Duration = duration,
				Callback = bindable,
				Button1Text = button1Text,
				Button2Text = button2Text,
				AutoLocalize = autoLocalize,
			})
		end
	end
end

StarterGui:RegisterSetCore("SendNotification", createDeveloperNotification)`;
