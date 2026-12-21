// Platform services offline (web/datamodel.js, luau/lib_callbacks.h; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md),
// from Luau, against the creator docs:
// - the DataModel's ids;
// - MarketplaceService: prompts, receipts (ProcessReceipt and BindReceiptHandler), passes, product info;
// - BadgeService, TeleportService, PolicyService, groups and friends, SocialService, MessagingService, LogService;
// - LocalizationService, the VR / haptic / gamepad / analytics services, StarterGear;
// - the place file's store.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, buyPrompted, closePrompted } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const shared = new Map(); // one browser's storage, kept across DataModels
const store = { get: k => shared.has(k) ? shared.get(k) : null, set: (k, v) => shared.set(k, v), remove: k => shared.delete(k), keys: () => [...shared.keys()] };
const dm = new DataModel();
dm.hooks.storage = store;
dm.hooks.locale = () => 'en-GB';
let prompt = null; dm.hooks.purchase = r => { prompt = r; };
const notes = []; dm.hooks.notify = n => notes.push(n);
dm.store = { products: [{ id: 101, name: 'Gems', description: 'Ten gems', price: 25, icon: 'rbxassetid://555' }, { id: 102, name: 'Coins', price: 5 }], passes: [{ id: 201, name: 'VIP', price: 99 }], badges: [{ id: 301, name: 'Welcome', description: 'Joined', icon: 'rbxassetid://777' }, { id: 302, name: 'Retired', enabled: false }] };
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42;
for (const c of ['Backpack', 'StarterGear']) dm.setParent(new Instance(dm, c), pl);
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
const other = new Instance(dm, 'Player'); other.props.Name = 'Bo'; other.props.UserId = 43; dm.setParent(other, dm.service('Players'));
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const errs = () => out.filter(l => l.startsWith('ERR '));
const run = (name, src, n = 3) => { vm.run(name, src); frame(n); };
const receipts = () => [...shared.keys()].filter(k => k.includes('receipt|')).length;

// DataModel ids.
run('ids', `print("ids", game.PlaceId, game.GameId, game.JobId == "", game.PlaceVersion, game.CreatorId, game.CreatorType, game.PrivateServerId == "", game.PrivateServerOwnerId)
print("idro", pcall(function() game.PlaceId = 5 end))
local names = { "MarketplaceService", "BadgeService", "TeleportService", "PolicyService", "GroupService", "SocialService", "MessagingService", "LogService", "LocalizationService", "VRService", "HapticService", "GamepadService", "AnalyticsService" }
local n = 0 for _, s in names do if game:GetService(s) then n += 1 end end
print("svc", n, #names, Instance.new("TeleportOptions").ClassName, Instance.new("StarterGear").ClassName)`);
check(said('ids')[0] === '0 0 true 0 0 Enum.CreatorType.User true 0', `game's ids, as an unpublished place in Studio (${said('ids')[0]})`);
check(/^false.*read only/.test(said('idro')[0] || ''), 'game.PlaceId is read-only');
check(said('svc')[0] === '13 13 TeleportOptions StarterGear', `every platform service is there (${said('svc')[0]})`);

// A developer product with no handler: the receipt is "auto-acknowledged"; the prompt's Finished event fires on closing.
run('noHandler', `local M = game:GetService("MarketplaceService")
M.PromptProductPurchaseFinished:Connect(function(uid, id, bought) print("ppf", uid, id, bought) end)
M.PromptGamePassPurchaseFinished:Connect(function(p, id, bought) print("gpf", p.Name, id, bought) end)
M:PromptProductPurchase(game.Players.LocalPlayer, 101)`);
check(prompt && prompt.kind === 'Product' && prompt.name === 'Gems' && prompt.price === 25 && !prompt.owned, `PromptProductPurchase shows the place's product (${prompt && JSON.stringify({ kind: prompt.kind, name: prompt.name, price: prompt.price })})`);
buyPrompted(dm); frame(2);
check(receipts() === 0, 'no ProcessReceipt and no handler: the receipt is acknowledged at once');
closePrompted(dm); frame(2);
check(said('ppf')[0] === '42 101 true', `PromptProductPurchaseFinished(userId, productId, true) on closing (${said('ppf')[0]})`);

// ProcessReceipt: the receipt's fields; NotProcessedYet leaves it unresolved, delivered again with the next purchase;
// PurchaseGranted resolves it.
run('receipt', `local M = game:GetService("MarketplaceService")
_G.grant = false
M.ProcessReceipt = function(r)
  print("rc", typeof(r.PurchaseId), #r.PurchaseId, r.PlayerId, r.ProductId, r.CurrencySpent, r.CurrencyType, r.ReceiptType, r.PlaceIdWherePurchased)
  return if _G.grant then Enum.ProductPurchaseDecision.PurchaseGranted else Enum.ProductPurchaseDecision.NotProcessedYet
end`);
prompt = null; run('buy1', `game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 101)`);
buyPrompted(dm); frame(3); closePrompted(dm); frame(2);
check(said('rc')[0] === 'string 36 42 101 25 Enum.CurrencyType.Robux Enum.ReceiptType.DeveloperProduct 0', `ProcessReceipt gets the receipt's fields (${said('rc')[0]})`);
check(receipts() === 1, `NotProcessedYet: the purchase stays unresolved (${receipts()})`);
run('grant', `_G.grant = true game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 102)`);
buyPrompted(dm); frame(3); closePrompted(dm); frame(2);
check(said('rc').length === 3 && said('rc').slice(1).some(l => / 101 /.test(l)) && said('rc').slice(1).some(l => / 102 /.test(l)) && receipts() === 0, `the next purchase delivers the unresolved one again; PurchaseGranted resolves both (${said('rc').length} calls, ${receipts()} left)`);
// An error in the callback: reported, not processed.
run('err', `game:GetService("MarketplaceService").ProcessReceipt = function() error("boom") end game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 101)`);
buyPrompted(dm); frame(3); closePrompted(dm); frame(2);
check(errs().some(l => /boom/.test(l)) && receipts() === 1, `an error in ProcessReceipt is reported and the purchase stays unresolved (${receipts()})`);

// BindReceiptHandler: a filtered handler, then a catch-all, before ProcessReceipt; duplicates refused; Disconnect unbinds.
run('bind', `local M = game:GetService("MarketplaceService")
M.ProcessReceipt = function(r) print("legacy", r.ProductId) return Enum.ProductPurchaseDecision.PurchaseGranted end
_G.c1 = M:BindReceiptHandler(Enum.ReceiptType.DeveloperProduct, function(r) print("filtered", r.ProductId) return Enum.ReceiptDecision.Processed end, { 101 })
_G.c2 = M:BindReceiptHandler(Enum.ReceiptType.DeveloperProduct, function(r) print("catchall", r.ProductId) return Enum.ReceiptDecision.Processed end)
print("dup", pcall(function() M:BindReceiptHandler(Enum.ReceiptType.DeveloperProduct, function() end, { 101 }) end))
print("dup2", pcall(function() M:BindReceiptHandler(Enum.ReceiptType.DeveloperProduct, function() end) end))
print("conn", typeof(_G.c1))`);
check(said('filtered')[0] === '101' && receipts() === 0, `binding a handler delivers the unresolved receipt to the filtered one (${said('filtered')}, ${receipts()} left)`);
check(/^false/.test(said('dup')[0] || '') && /^false/.test(said('dup2')[0] || '') && said('conn')[0] === 'RBXScriptConnection', 'a second handler for the same product or catch-all is refused; BindReceiptHandler returns a connection');
run('buy3', `game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 102)`); buyPrompted(dm); frame(3); closePrompted(dm); frame(2);
check(said('catchall')[0] === '102' && !said('legacy').length, `another product goes to the catch-all, not ProcessReceipt (${said('catchall')})`);
run('unbind', `_G.c1:Disconnect() _G.c2:Disconnect() game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 101)`); buyPrompted(dm); frame(3); closePrompted(dm); frame(2);
check(said('legacy')[0] === '101' && receipts() === 0, `with both disconnected, ProcessReceipt again (${said('legacy')})`);

// Passes: owned once bought (and the Finished event says so); prompting again says it's owned.
run('pass', `local M = game:GetService("MarketplaceService")
print("own0", M:UserOwnsGamePassAsync(42, 201))
M:PromptGamePassPurchase(game.Players.LocalPlayer, 201)`);
buyPrompted(dm); closePrompted(dm); frame(2);
run('pass2', `print("own1", game:GetService("MarketplaceService"):UserOwnsGamePassAsync(42, 201), game:GetService("MarketplaceService"):UserOwnsGamePassAsync(43, 201))`);
check(said('own0')[0] === 'false' && said('own1')[0] === 'true false' && said('gpf')[0] === 'Ann 201 true', `a test-bought pass is owned at once, by that user only (${said('own0')}, ${said('own1')}, ${said('gpf')})`);
prompt = null; run('pass3', `game:GetService("MarketplaceService"):PromptGamePassPurchase(game.Players.LocalPlayer, 201)`);
const already = prompt && prompt.owned, boughtAgain = buyPrompted(dm); closePrompted(dm); frame(2);
check(already && !boughtAgain && said('gpf')[1] === 'Ann 201 false', `prompting an owned pass: shown as owned, can't be bought, Finished false (${said('gpf')[1]})`);
prompt = null; run('cancel', `game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.LocalPlayer, 999)`);
const unlisted = prompt && prompt.name === null && prompt.price === null; closePrompted(dm); frame(2);
check(unlisted && said('ppf').at(-1) === '42 999 false', `a product the place doesn't list still prompts (as Studio's mocked purchases); Cancel: Finished false (${said('ppf').at(-1)})`);
prompt = null; run('notlocal', `game:GetService("MarketplaceService"):PromptProductPurchase(game.Players.Bo, 101)
print("badp", pcall(function() game:GetService("MarketplaceService"):PromptProductPurchase("Ann", 101) end))`);
check(prompt === null && /^false/.test(said('badp')[0] || ''), "another player's prompt isn't shown here; a non-Player errors");

// Product info.
run('info', `local M = game:GetService("MarketplaceService")
local p = M:GetProductInfo(101, Enum.InfoType.Product)
print("pinfo", p.Name, p.Description, p.PriceInRobux, p.ProductId, p.IconImageAssetId, p.IsForSale, p.Creator.CreatorType, typeof(p.Created))
local g = M:GetProductInfoAsync(201, Enum.InfoType.GamePass)
print("ginfo", g.Name, g.PriceInRobux, g.Description, g.ProductId)
print("pbad", pcall(function() return M:GetProductInfo(999, Enum.InfoType.Product) end))
print("abad", pcall(function() return M:GetProductInfo(101) end))
local pages = M:GetDeveloperProductsAsync()
local list = pages:GetCurrentPage()
print("dev", #list, list[1].Name, list[1].PriceInRobux, list[2].ProductId, pages.IsFinished)`);
check(said('pinfo')[0] === 'Gems Ten gems 25 101 555 true User string', `GetProductInfo of a developer product (${said('pinfo')[0]})`);
check(said('ginfo')[0] === 'VIP 99 nil nil', `GetProductInfoAsync of a pass: no Description when blank, no ProductId (${said('ginfo')[0]})`);
check(/^false/.test(said('pbad')[0] || '') && /^false/.test(said('abad')[0] || ''), 'an id that does not exist errors (and InfoType Asset: no assets here)');
check(said('dev')[0] === '2 Gems 25 102 true', `GetDeveloperProductsAsync: a page of the place's products (${said('dev')[0]})`);

// Ownership persists in the browser's storage: a new session sees the pass.
const dm2 = new DataModel(); dm2.hooks.storage = store; dm2.store = dm.store;
const vm2 = await startLuau(createLuau, dm2, (s) => out.push(s));
vm2.run('persist', `print("persist", game:GetService("MarketplaceService"):UserOwnsGamePassAsync(42, 201))`);
for (let i = 0; i < 3; i++) { dm2.flushDeferred(); vm2.step(i / 60); vm2.flush(); }
check(said('persist')[0] === 'true', 'a test-bought pass is still owned in a later session');

// Badges.
run('badge', `local B = game:GetService("BadgeService")
print("aw", B:AwardBadgeAsync(42, 301), B:AwardBadge(42, 301), B:UserHasBadgeAsync(42, 301), B:UserHasBadge(43, 301))
local owned = B:CheckUserBadgesAsync(42, { 301, 302, 303 })
print("chk", #owned, owned[1])
print("off", pcall(function() return B:AwardBadgeAsync(42, 302) end))
print("unk", pcall(function() return B:AwardBadgeAsync(42, 399) end))
print("gone", pcall(function() return B:AwardBadgeAsync(7, 301) end))
print("many", pcall(function() return B:CheckUserBadgesAsync(42, { 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11 }) end))
local i = B:GetBadgeInfoAsync(301)
print("binfo", i.Name, i.Description, i.IconImageId, i.IsEnabled, i.AwardCount, B:GetBadgeInfoAsync(302).IsEnabled, B:IsDisabled(302), B:IsLegal(1))`, 20);
check(said('aw')[0] === 'true false true false', `AwardBadge: true, then false once owned; UserHasBadge (${said('aw')[0]})`);
check(said('chk')[0] === '1 301', `CheckUserBadgesAsync: the owned ones (${said('chk')[0]})`);
check(['off', 'unk', 'gone', 'many'].every(k => /^false/.test(said(k)[0] || '')), 'a disabled badge, one not this place\'s, a player not in the game, more than 10 ids: errors');
check(said('binfo')[0] === 'Welcome Joined 777 true 1 false true true', `GetBadgeInfoAsync; IsDisabled; IsLegal (${said('binfo')[0]})`);
check(notes.length === 1 && notes[0].title === 'Badge earned' && notes[0].text === 'Welcome', `the award shows a notification, once (${JSON.stringify(notes.map(n => n.text))})`);
dm.coreSettings.BadgesNotificationsActive = false;
dm.store.badges.push({ id: 303, name: 'Quiet' });
run('quiet', `print("q", game:GetService("BadgeService"):AwardBadgeAsync(42, 303))`);
check(said('q')[0] === 'true' && notes.length === 1, 'with BadgesNotificationsActive off, no notification');

// Teleports: nowhere to go.
run('tp', `local T = game:GetService("TeleportService")
T.TeleportInitFailed:Connect(function(p, result, msg, placeId) print("tif", p.Name, result, placeId, msg ~= "") end)
print("tpa", pcall(function() T:TeleportAsync(1234, { game.Players.LocalPlayer }) end))
print("tpbad", pcall(function() T:TeleportAsync(1234, {}) end))
local o = Instance.new("TeleportOptions") o.ReservedServerId = "a" o.ServerInstanceId = "b"
print("tpopt", pcall(function() T:TeleportAsync(1234, { game.Players.LocalPlayer }, o) end))
o.ServerInstanceId = "" o:SetTeleportData({ level = 3 })
print("tdata", o:GetTeleportData().level, T:GetLocalPlayerTeleportData(), T:GetArrivingTeleportGui())
T:SetTeleportSetting("k", 5) print("tset", T:GetTeleportSetting("k"), T:GetTeleportSetting("none"))
T:Teleport(1234)
print("party", pcall(function() T:TeleportPartyAsync(1234, { game.Players.LocalPlayer }) end))
print("join", next(game.Players.LocalPlayer:GetJoinData()))`);
check(/^false.*no other places/.test(said('tpa')[0] || '') && /^false.*non-empty/.test(said('tpbad')[0] || '') && /^false.*only one of/.test(said('tpopt')[0] || ''), 'TeleportAsync errors: nowhere to go, no players, two routing options');
check(said('tdata')[0] === '3 nil nil' && said('tset')[0] === '5 nil' && /^false/.test(said('party')[0] || '') && said('join')[0] === 'nil', `teleport data, settings, TeleportPartyAsync, GetJoinData (${said('tdata')}, ${said('tset')}, ${said('join')})`);
check(said('tif')[0] === 'Ann Enum.TeleportResult.Failure 1234 true', `the deprecated Teleport fires TeleportInitFailed (Failure) (${said('tif')[0]})`);

// PolicyService, groups and friends, SocialService.
run('policy', `local P = game:GetService("PolicyService")
local i = P:GetPolicyInfoForPlayerAsync(game.Players.LocalPlayer)
local n = 0 for _ in i do n += 1 end
print("pol", n, i.AreAdsAllowed, i.ArePaidRandomItemsRestricted, i.IsSubjectToChinaPolicies, typeof(i.AllowedExternalLinkReferences))
print("polbad", pcall(function() return P:GetPolicyInfoForPlayerAsync(workspace) end))
local me, G = game.Players.LocalPlayer, game:GetService("GroupService")
print("grp", me:IsInGroupAsync(1), me:IsInGroup(1), me:GetRankInGroupAsync(1), me:GetRankInGroup(1), me:GetRoleInGroupAsync(1), me:GetRoleInGroup(1), me:IsFriendsWithAsync(9), #G:GetGroupsAsync(42), G:GetRolesInGroupAsync(42, 1).IsMember, #G:GetRolesInGroupAsync(42, 1).Roles, G:PromptJoinAsync(1))
print("grpinfo", pcall(function() return G:GetGroupInfoAsync(1) end))
print("fr", #me:GetFriendsOnlineAsync(), pcall(function() return game.Players.Bo:GetFriendsOnline() end))
print("misc", me:GetNetworkPing(), me.FollowUserId, me.LocaleId)
local S = game:GetService("SocialService")
S.GameInvitePromptClosed:Connect(function(p, ids) print("inv", p.Name, #ids) end)
print("soc", S:CanSendGameInviteAsync(me), S:CanSendCallInviteAsync(me))
S:PromptGameInvite(me)`, 30);
check(said('pol')[0] === '11 false false false table' && /^false.*not a player/.test(said('polbad')[0] || ''), `GetPolicyInfoForPlayerAsync: the 11 documented keys; a non-player errors (${said('pol')[0]})`);
check(said('grp')[0] === 'false false 0 0 Guest Guest false 0 false 0 Enum.GroupMembershipStatus.None', `no groups or friends: rank 0, role Guest, not a member, can't join (${said('grp')[0]})`);
check(/^false/.test(said('grpinfo')[0] || '') && /^0 false.*LocalPlayer/.test(said('fr')[0] || ''), `GetGroupInfoAsync errors; GetFriendsOnline only on the LocalPlayer (${said('grpinfo')[0]}; ${said('fr')[0]})`);
check(said('soc')[0] === 'false false' && said('inv')[0] === 'Ann 0', `SocialService: no invites; PromptGameInvite reports closing (${said('soc')}, ${said('inv')})`);

// MessagingService: this server's subscribers get its messages, next frame, as { Data, Sent }.
run('msg', `local MS = game:GetService("MessagingService")
_G.sub = MS:SubscribeAsync("news", function(m) print("got", typeof(m.Data), m.Data.n, type(m.Sent), m.Sent > 1.7e9) end)
MS:PublishAsync("news", { n = 7 })
print("long", pcall(function() MS:PublishAsync(string.rep("x", 81), 1) end))
print("big", pcall(function() MS:PublishAsync("news", string.rep("x", 1100)) end))`, 6);
check(said('got')[0] === 'table 7 number true', `SubscribeAsync's callback gets { Data, Sent } (${said('got')[0]})`);
check(/^false/.test(said('long')[0] || '') && /^false.*1kB/.test(said('big')[0] || ''), 'a topic over 80 characters, a message over 1kB: errors');
run('unsub', `_G.sub:Disconnect() game:GetService("MessagingService"):PublishAsync("news", { n = 8 })`, 4);
check(said('got').length === 1, 'Disconnect unsubscribes');

// LogService.
run('log', `local L = game:GetService("LogService")
L.MessageOut:Connect(function(m, ty, ctx) if m:sub(1, 3) == "lo:" then print("mo", m, ty, ctx and ctx.name or "-") end end)
print("lo: plain") warn("lo: careful")
L:Info("lo: {name} has {{x}} {missing}", { name = "Alice" })
print("lerr", pcall(function() L:Error("Failed: {why}", { why = "timeout" }) end))
local h = L:GetLogHistory()
print("hist", #h > 0, typeof(h[#h].messageType), type(h[#h].timestamp))`, 4);
const mo = said('mo');
check(mo.includes('lo: plain Enum.MessageType.MessageOutput -') && mo.includes('lo: careful Enum.MessageType.MessageWarning -') && mo.includes('lo: Alice has {x} {missing} Enum.MessageType.MessageInfo Alice'), `MessageOut: print, warn and Info with its template and context (${JSON.stringify(mo)})`);
check(/^false.*Failed: timeout/.test(said('lerr')[0] || '') && said('hist')[0] === 'true EnumItem number', `Error throws the rendered message; GetLogHistory (${said('lerr')}, ${said('hist')})`);
run('clear', `local L = game:GetService("LogService") L:ClearOutput() print("after", #L:GetLogHistory())`);
check(said('after')[0] === '0', `ClearOutput empties the history (${said('after')[0]})`);

// Locale, VR, haptics, gamepad, analytics.
run('loc', `local Lo = game:GetService("LocalizationService")
print("loc", Lo.RobloxLocaleId, Lo.SystemLocaleId, Lo:GetCountryRegionForPlayerAsync(game.Players.LocalPlayer))
local V, H, Gp = game:GetService("VRService"), game:GetService("HapticService"), game:GetService("GamepadService")
Gp:EnableGamepadCursor(nil)
print("vr", V.VREnabled, V:GetUserCFrameEnabled(Enum.UserCFrame.Head), V:GetUserCFrame(Enum.UserCFrame.Head) == CFrame.new(), H:IsVibrationSupported(Enum.UserInputType.Gamepad1), Gp.GamepadCursorEnabled)
game:GetService("AnalyticsService"):LogCustomEvent(game.Players.LocalPlayer, "x", 1)
local tp = {} V.TouchpadModeChanged:Connect(function(pad, mode) table.insert(tp, pad.Name .. "=" .. mode.Name) end)
local before = V:GetTouchpadMode(Enum.VRTouchpad.Left).Name
V:SetTouchpadMode(Enum.VRTouchpad.Left, Enum.VRTouchpadMode.ABXY) V:SetTouchpadMode(Enum.VRTouchpad.Left, Enum.VRTouchpadMode.ABXY)
task.wait()
print("vr2", V.LaserPointer.Name, V.ControllerModels.Name, V.FadeOutViewOnCollision, (pcall(function() V.ThirdPersonFollowCamEnabled = true end)), before, V:GetTouchpadMode(Enum.VRTouchpad.Left).Name, table.concat(tp, ","))
local SP = game:GetService("StarterPlayer") SP:SetLoadCharacterLayeredClothing(Enum.LoadCharacterLayeredClothing.Disabled)
print("lcl", SP:GetLoadCharacterLayeredClothing().Name)
print("ana", "ok")`);
check(said('vr2')[0] === 'Pointer Transparent true false Touch ABXY Left=ABXY' && said('lcl')[0] === 'Disabled', `VRService's settings; SetTouchpadMode fires once per change; StarterPlayer's layered clothing setting (${said('vr2')[0]}; ${said('lcl')[0]})`);
check(said('loc')[0] === 'en-gb en-gb GB', `LocalizationService: the browser's locale and its region (${said('loc')[0]})`);
check(said('vr')[0] === 'false false true false true' && said('ana')[0] === 'ok', `VRService off, no haptics, the gamepad cursor flag, analytics accepted (${said('vr')[0]})`);

// The place file keeps the store; an empty store isn't written.
const file = savePlace(dm), back = new DataModel(); loadPlace(back, JSON.parse(JSON.stringify(file)));
check(file.store && file.store.products.length === 2 && back.store.badges.find(b => b.id === 302).enabled === false && back.store.passes[0].price === 99 && !('store' in savePlace(new DataModel())), 'the place file saves and loads products, passes and badges (and leaves an empty store out)');

check(!errs().filter(l => !/boom/.test(l)).length, `no other errors (${errs().filter(l => !/boom/.test(l)).join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
