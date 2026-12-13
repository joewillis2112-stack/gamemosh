# Roblox platform services, offline (2026-12-01) [Studio]

The problem: `game:GetService("MarketplaceService")`, and the same call for other platform services, returned nil. A script that sells a game pass, awards a badge or asks PolicyService died on its first line.

Sources: Roblox's creator-docs repository at commit 5a56d0d (2026-11-14), `content/en-us/reference/engine/classes/*.yaml` (local copy: `/tmp/claude-0/apisrc/cdocs`), and the API dump (`Full-API-Dump.json`) for member names and enum values.

How claims are marked:
- No tag: what a doc page says.
- **OURS:** our choice, because there is no Roblox backend here.
- **UNSURE:** from memory.

## What "offline" means here

Claude Studio is a Studio with one local player, and there's no Roblox account behind it. Roblox's own Studio already behaves like this for purchases. MarketplaceService.yaml says: "In Studio, mocked purchases don't check that the product belongs to the current game, so prompting a product purchase from another game might appear to succeed."

So:
- **Products, passes and badges are the place's own** (OURS). The place file keeps `store: { products, passes, badges }`. Each item has an id, name, description, price (products and passes), icon, and enabled (badges).
  - GetProductInfo and GetBadgeInfo read this list.
  - A prompt for an id that isn't in the list still shows. It names the item by its kind and id, as Studio's mocked purchase does.
- **Test purchases and badges persist** (OURS). They live in this browser's per-place storage, the same place as DataStores.
  - What is kept: passes owned, assets owned, unresolved developer-product receipts, and badges awarded.

## MarketplaceService (MarketplaceService.yaml)

### Prompts

| Method | Event when the prompt closes |
|---|---|
| `PromptProductPurchase(player, productId, equipIfPurchased = true, currencyType = Default)` | `PromptProductPurchaseFinished(userId, productId, isPurchased)`. It fires "with a Player.UserId instead of a reference to the Player object". |
| `PromptGamePassPurchase(player, gamePassId)` | `PromptGamePassPurchaseFinished(player, gamePassId, wasPurchased)` |
| `PromptPurchase(player, assetId, equipIfPurchased = true, currencyType = Default)` | `PromptPurchaseFinished(player, assetId, isPurchased)`. This event "does not fire for developer product or pass prompts". |

- **When the events fire:** each fires "when a purchase prompt ... closes. For example, when a user receives the purchase prompt and clicks Cancel, or when they receive a success or error message and click OK."
- **Our dialog (OURS):**
  - It's our own look (`runtime/purchases.js`): Buy and Cancel; Escape cancels.
  - After Buy it shows "Purchase complete" with OK.
  - Cancel, or OK after a purchase, closes it and fires the event.
  - One prompt shows at a time; a prompt asked for while one is open is dropped (OURS).
  - A prompt for a player who isn't the local player isn't shown (OURS: that player's client would show it, and there is only one client here).
- **A pass the player already owns:** the dialog says so and the event fires with false (OURS, UNSURE: I don't know exactly what Roblox does).

### Receipts

#### ProcessReceipt (a callback, server)

- **The receipt (`receiptInfo`).** Fields, from BindReceiptHandler's table, the same receipt:
  - `PurchaseId` (string)
  - `PlayerId`
  - `PlaceIdWherePurchased`
  - `ReceiptType` (Enum.ReceiptType)
  - `ProductId`
  - `CurrencyType`
  - `CurrencySpent` ("this is the product's price")
- **Return value.** The callback returns `Enum.ProductPurchaseDecision`:
  - PurchaseGranted resolves the purchase.
  - NotProcessedYet leaves it unresolved.
- **When it is called.** It "is called for all unresolved developer product purchases when":
  - "A user successfully completes the purchase of a developer product."
  - "A successful developer product purchase prompt appears to the user."
  - "A user joins the server."
- **Retries.** "no time-based retry mechanism": an unresolved purchase is called again only when "The user successfully initiates another developer product purchase" or "re-joins".
- **Yielding.** It may yield for as long as it likes: "the callback result is still accepted when the result returns".
- **No callback set.** "If you don't implement a ProcessReceipt callback, your receipts will be auto-acknowledged."
- **Our timing (OURS).** Roblox delivers unresolved receipts on joining. Here they're delivered when a handler is first set in a session (a script sets ProcessReceipt at start, so the effect is the same).
- **An error in the callback.** It counts as NotProcessedYet and is reported (OURS: the page doesn't say).

#### BindReceiptHandler(transactionType, handler, filter?)

- **Return value.** It returns an RBXScriptConnection.
- **The handler.** It returns `Enum.ReceiptDecision` (Processed or NotProcessedYet).
- **Which handler gets a receipt.** Precedence: a filtered handler whose filter holds the ProductId, then a catch-all, then ProcessReceipt.
- **Errors.** It errors when "A handler is already registered for the same Enum.ReceiptType and product ID combination".
- **Robux transfer receipts.** Never delivered here: there are no transfers.

### Ownership

- **UserOwnsGamePassAsync(userId, gamePassId).**
  - "You can use this method on both the client and the server."
  - Cached: "When the PromptGamePassPurchaseFinished event fires, the cache gets updated".
  - Here the answer is read from storage each time (OURS), so a test-bought pass is owned at once.
- **PlayerOwnsAsset / PlayerOwnsAssetAsync(player, assetId).**
  - "should not be used for passes" and can't check developer products.
  - Here it is true for an asset test-bought through PromptPurchase (OURS).

### Product info

- **GetProductInfo / GetProductInfoAsync(assetId, infoType = Asset).** "If an item with the given ID does not exist, this method throws an error."
  - **Fields here:**
    - Name
    - Description ("can be nil if blank")
    - PriceInRobux
    - Created / Updated (ISO 8601)
    - ContentRatingTypeId 0
    - MinimumMembershipLevel 0
    - IsPublicDomain false
    - TargetId
    - Creator { CreatorType "User", CreatorTargetId 0, HasVerifiedBadge false, Name "", Id 0 }
    - IconImageAssetId ("or 0 if there isn't one")
    - IsForSale true
    - IsLimited / IsLimitedUnique / IsNew false
    - Sales 0
    - ProductId (InfoType Product)
    - AssetId / AssetTypeId (InfoType Asset; no assets are listed here, so InfoType Asset errors)
  - **Not given:** ProductType. The page only calls it "A string describing what the product is". I don't know its values.
- **GetDeveloperProductsAsync().** It returns "a Pages object which contains information for all of the current experience's developer products".
  - The entry fields aren't on the page.
  - Here: ProductId, DeveloperProductId, Name, Description, IconImageAssetId, PriceInRobux (UNSURE, from memory).

### Not yet

[Studio] 2026-12-13, built in batch 16 (below): subscriptions, bundles, bulk purchases, Premium and Roblox Plus prompts, private servers, OpenShop, RankProductsAsync, RecommendTopProductsAsync.

Still not built: Robux transfers (PromptRobuxTransferAsync; CanUsersTransferRobuxAsync isn't in the reference) and GetUsersPriceLevelsAsync (its PriceLevelInfo's shape is unclear: "an array of PriceLevelInfo objects with a dictionary where the keys are user IDs (strings)"). Calling one errors as a missing member.

### [Studio] Batch 16 (2026-12-13): the rest of MarketplaceService

- **Subscriptions.** The place's own (`store.subscriptions`, ids like "EXP-…", saved in the place file).
  - PromptSubscriptionPurchase: closing fires PromptSubscriptionPurchaseFinished(user, id, didTryPurchasing), then Players.UserSubscriptionStatusChanged(user, id) if the status changed ("the server only attempts to check and update the status after the Subscription Purchase modal has been closed"). Already subscribed: the prompt says so.
  - GetUserSubscriptionStatusAsync { IsSubscribed, IsRenewing }; GetUserSubscriptionDetailsAsync { SubscriptionState, NextRenewTime (nil unless renewing), ExpireTime (nil unless cancelled), ExpirationDetails (nil unless Expired) }; GetUserSubscriptionPaymentHistoryAsync, newest first, up to a year; GetSubscriptionProductInfoAsync's ten keys.
  - OURS: a period is 30 days; it renews itself, paid, until cancelled; cancelled, it lasts to the period's end, then is Expired (SubscriberCancelled); no payment is ever pending; prices are Robux (DisplayPrice "R$300").
  - PromptCancelSubscription: confirming fires UserSubscriptionStatusChanged ("Once the user successfully cancels").
- **Bundles and bulk purchases.** PromptBundlePurchase / PlayerOwnsBundleAsync / PromptBundlePurchaseFinished as assets are. PromptBulkPurchase: at most 20 line items; TimedOption and more than one PurchaseOption are errors; PromptBulkPurchaseFinished(player, Completed or Aborted, { RobuxSpent, Items = { { type, id, status } } }). OURS: no catalog, so prices are 0 and an item owned already is AlreadyOwned.
- **Roblox Plus, Premium, private servers:** no account or servers here, so their prompts say they can't be bought (as for "Ineligible users"). PromptRobloxSubscriptionPurchaseFinished(user, false); PromptPremiumPurchaseFinished(); PromptVIPServerPurchase reports nothing. GetRobloxSubscriptionDetailsAsync: { IsSubscribed = false, IsOriginExperience = false }.
- **OpenShop:** our own card of the place's passes then products (OURS order; nothing personalised); Buy closes it and prompts the item.
- **RankProductsAsync:** the items in the order given (at most 50; GamePass or Product), each { ProductIdentifier, ProductInfo }. **RecommendTopProductsAsync:** the place's items of those types, up to 50.

## BadgeService (BadgeService.yaml)

### AwardBadge / AwardBadgeAsync(userId, badgeId)

- **Return value.** It returns a boolean.
- **The rules.** To succeed:
  - "The player must be presently connected"
  - "must not already have the badge"
  - awarded "from a server script"
  - "in a place that is part of the experience associated with the badge"
  - "The badge must be enabled"
- **The docs' sample.** It wraps the call in pcall and warns on error.
- **Here (OURS: which failures error):**
  - errors when the player isn't in the game, the badge isn't in this place's list, or the badge is disabled.
  - returns false when the player already has it (UNSURE).
  - true when awarded.
- **Side checks.** Nothing checks which side calls (OURS, as for remotes).
- **Notification (OURS look; UNSURE that Roblox shows one).** An award shows a notification, unless `SetCore("BadgesNotificationsActive", false)`.

### Other members

- **UserHasBadge / UserHasBadgeAsync(userId, badgeId).** Returns a boolean.
- **CheckUserBadgesAsync(userId, badgeIds).** "supports batches of up to 10 badges" and returns the owned ids.
- **GetBadgeInfoAsync(badgeId).**
  - Fields: Name, Description, IconImageId, IsEnabled, AwardCount, PastDayAwardCount, Rarity.
  - Here AwardCount is 1 if the local player has the badge, else 0 (OURS). PastDayAwardCount is the same; Rarity is 0.
  - Unknown ids error (OURS).
- **IsDisabled (deprecated).** Returns `not IsEnabled`. OURS: the old Studio quirk ("returns true" for an enabled badge, with a warning) isn't kept.
- **IsLegal (deprecated).** "will always return true".
- **Not yet: GetUserBadgesAsync.** Its entries carry AwardedDate as a DateTime, and the DateTime datatype isn't built.

## TeleportService (TeleportService.yaml, TeleportOptions.yaml; the teleport guide, via its page)

- **What Studio does.** In Studio's test modes, TeleportAsync opens the destination place as a new test server, and only within the same experience. "Deprecated methods like Teleport(), TeleportPartyAsync(), and TeleportToPlaceAsync() aren't supported in testing."
- **Here.** There are no other places to go to (OURS: places are separate files, not an experience), so:
  - **TeleportAsync(placeId, players, options).** It throws. The guide says "wrap TeleportAsync() in a protected call" and retry. It checks that players is a non-empty array of Players.
  - **Teleport, TeleportToPlaceInstance, TeleportToSpawnByName, TeleportToPrivateServer.** These fire `TeleportInitFailed(player, Enum.TeleportResult.Failure, message, placeId, nil)` a frame later. The guide: teleports "can still fail ... When this happens, it triggers the TeleportService.TeleportInitFailed event."
  - **TeleportPartyAsync, ReserveServer / ReserveServerAsync.** These error. **GetPlayerPlaceInstanceAsync** errors too: it "doesn't work in testing".
- **Teleport data, GUIs and settings.**
  - **GetLocalPlayerTeleportData()** is nil: nobody arrived by teleport.
  - **SetTeleportGui(gui)** keeps the GUI. **GetArrivingTeleportGui()** is nil.
  - **SetTeleportSetting / GetTeleportSetting** keep values for the session (OURS: Roblox carries them across a teleport).
- **TeleportOptions.**
  - Properties: ReservedServerId, ServerInstanceId, VipServerId, and the deprecated ShouldReserveServer / ReservedServerAccessCode.
  - "Only one of the following private server routing fields may be set at a time. Setting more than one causes an error" (checked when TeleportAsync reads them).
  - SetTeleportData / GetTeleportData keep a copy.
- **Player:GetJoinData().** An empty dictionary. Its fields "Only present if the player teleports" and the like; none apply here.

## DataModel ids (DataModel.yaml)

- PlaceId 0 (OURS: never published; Roblox gives an unpublished place its template's id).
- GameId 0.
- JobId "" ("Defaults to an empty string in Studio").
- PlaceVersion 0 ("0 for all unpublished experiences").
- CreatorId 0 and CreatorType User.
- PrivateServerId "" and PrivateServerOwnerId 0 (not a private server).
- All are read-only.

## PolicyService (PolicyService.yaml)

**GetPolicyInfoForPlayerAsync(player).**
- **Errors:** "Instance was not a player"; "This method cannot be called on the client for a non-local player".
- **Keys** (the docs' table). Values here are OURS: a permissive Studio default with no ads and no commerce.

| Key | Value here |
|---|---|
| AreAdsAllowed | false |
| ArePaidRandomItemsRestricted | false |
| IsContentSharingAllowed | true |
| IsEligibleToPurchaseCommerceProduct | false |
| IsEligibleToPurchaseSubscription | false |
| IsPaidItemTradingAllowed | true |
| IsPhotoToAvatarAllowed | false |
| IsSubjectToChinaPolicies | false |
| AllowedExternalLinkReferences | {} |
| IsEndlessContentLoadAllowed | true |
| IsEndlessContentAutoplayAllowed | true |

**CanViewBrandProjectAsync.** Always false.

## Groups and friends (GroupService.yaml, Player.yaml)

There are no groups or friends here (OURS: no account).
- **Player:IsInGroup / IsInGroupAsync.** False.
- **GetRankInGroup / GetRankInGroupAsync.** 0 ("0 is a non-member").
- **GetRoleInGroup / GetRoleInGroupAsync.** "Guest" ("or Guest if the player isn't part of the group").
- **IsFriendsWith / IsFriendsWithAsync.** False.
- **GetFriendsOnline / GetFriendsOnlineAsync.** {}. These are "only on the LocalPlayer; calling it on any other Player raises an error".
- **GroupService:GetGroupsAsync.** {}.
- **GetRolesInGroupAsync.** { IsMember = false, Roles = {} }.
- **GetGroupInfoAsync / GetAlliesAsync / GetEnemiesAsync.** Error: no group can be found (OURS).
- **PromptJoinAsync.** Enum.GroupMembershipStatus.None ("If the player is ineligible, this method will return None").
- **Player:GetNetworkPing().** 0 (one machine).
- **Player.FollowUserId.** 0 ("0 if the player did not follow anyone in").
- **Player.LocaleId.** The browser's locale, for example "en-us".

## SocialService (SocialService.yaml)

- **CanSendGameInviteAsync, CanSendCallInviteAsync.** False: there's nobody to invite (OURS). The docs say "You should always use the result of this method before calling PromptGameInvite".
- **PromptGameInvite.** Shows nothing. GameInvitePromptClosed(player, {}) fires a frame later (OURS).
- **PromptPhoneBook.** PhoneBookPromptClosed(player) fires a frame later (OURS).

## MessagingService (MessagingService.yaml)

- **SubscribeAsync(topic, callback).**
  - "The callback is invoked with a single argument, a table with": Data ("Developer supplied payload") and Sent ("Unix time in seconds at which the message was sent").
  - It "yields until the subscription is properly registered and returns a connection object". Disconnect stops it.
- **PublishAsync(topic, message).** It "sends the provided message to all subscribers to the topic"; "Yields until the message is received by the backend".
- **Limits.**
  - Topics are "developer-defined strings (1–80 characters)".
  - "Size of message: 1kB".
- **Here.** This one server is the whole game, so this server's subscribers receive its messages (UNSURE: that Roblox delivers a server's messages back to itself; the page doesn't say). Delivery is next frame.

## LogService (LogService.yaml)

- **MessageOut(message, messageType, context).** "Fires whenever a message is logged through the engine's output system, including calls to print(), warn(), and the structured logging methods".
- **GetLogHistory().** Entries of message, messageType (MessageOutput, MessageInfo, MessageWarning, MessageError), timestamp ("in seconds") and context. "capped at a maximum of 512 entries". ClearOutput "empties the history".
- **Output / Info / Warn(message, context?).** Templates: `{key}` is replaced from the context; `{{` and `}}` are literal braces.
- **Context values.**
  - Instances are stored "as their full path".
  - Functions as `" "`.
  - Other non-primitive types by `tostring()`.
  - Numeric keys become strings.
- **Error / Log(MessageError).**
  - The docs: they throw "a structured error ... a table with message, template, context, and stack fields".
  - Here they throw the rendered message as a string (not yet the table).
- **Not yet: GetLogger (the Logger class).**
- **Re-entrancy.** A MessageOut handler that prints fires MessageOut again on the next resumption: no guard. UNSURE what Roblox does; a handler should filter its own lines.

## LocalizationService (LocalizationService.yaml)

- **RobloxLocaleId, SystemLocaleId.** The browser's locale, lowercased (for example "en-gb"); "en-us" when there is none (OURS).
- **GetCountryRegionForPlayerAsync.** The locale's region in capitals, else "US" (OURS: Roblox uses "the player's client IP geolocation").
- **Not yet:** translators and LocalizationTables (GetTranslatorForPlayerAsync and the rest). That's its own piece of work.

## StarterGear (StarterGear.yaml)

- "When a player spawns, the contents of that player's StarterGear is copied into the player's Backpack."
- It "isn't a service but rather a child of each Player object, so its contents are player-specific".
- Copied after StarterPack's (OURS order).

## VRService, HapticService, GamepadService, AnalyticsService

Nothing to drive yet (OURS):

| Service | Here |
|---|---|
| VRService | VREnabled false; GetUserCFrameEnabled false; GetUserCFrame is the identity CFrame |
| HapticService (deprecated) | IsVibrationSupported / IsMotorSupported false; SetMotor kept and ignored; GetMotor 0 |
| GamepadService | GamepadCursorEnabled follows EnableGamepadCursor / DisableGamepadCursor; no cursor drawn |
| AnalyticsService | The Log*Event calls are accepted and dropped: they report to the Creator Dashboard, and there's none here |
