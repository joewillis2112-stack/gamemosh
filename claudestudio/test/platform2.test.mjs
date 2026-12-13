// Platform services offline, the rest (web/datamodel.js; batch 16 in PLAN.md), from Luau, against the creator docs:
// - MarketplaceService subscriptions: the prompt, PromptSubscriptionPurchaseFinished and then
//   Players.UserSubscriptionStatusChanged, status, details, payment history, product info; renewing a period; cancelling,
//   then expiring at the period's end;
// - bundles, bulk avatar purchases (their checks and results), the shop, ranked and recommended products;
// - Roblox Plus, Premium and private servers: prompts that say they can't be bought here;
// - BadgeService:GetUserBadgesAsync, KeyframeSequenceProvider's async calls, MemoryStoreDistributedCounter,
//   DataStoreService:SetRateLimitForRequestType;
// - the kept settings properties; the place file's subscriptions.
import createLuau from '../web/luau.mjs';
import { DataModel, Instance, buyPrompted, closePrompted } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';
import { savePlace, loadPlace } from '../web/placefile.js';

const out = [];
const shared = new Map();
const store = { get: k => shared.has(k) ? shared.get(k) : null, set: (k, v) => shared.set(k, v), remove: k => shared.delete(k), keys: () => [...shared.keys()] };
const dm = new DataModel();
dm.hooks.storage = store;
let prompt = null; dm.hooks.purchase = r => { prompt = r; };
let shop = null; dm.hooks.shop = (items, choose) => { shop = { items, choose }; };
dm.store = {
  products: [{ id: 101, name: 'Gems', price: 25 }, { id: 102, name: 'Coins', price: 5 }],
  passes: [{ id: 201, name: 'VIP', price: 99 }],
  badges: [{ id: 301, name: 'Welcome' }, { id: 302, name: 'Second' }],
  subscriptions: [{ id: 'EXP-100', name: 'Club', description: 'Monthly perks', price: 300, icon: 'rbxassetid://12' }],
};
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : lvl === 1 ? 'WARN ' : '') + s));
const pl = new Instance(dm, 'Player'); pl.props.Name = 'Ann'; pl.props.UserId = 42;
dm.setParent(pl, dm.service('Players')); dm.service('Players').props.LocalPlayer = pl;
let t = 0, fails = 0;
const frame = (n = 1) => { for (let i = 0; i < n; i++) { t += 1 / 60; dm.stepClock(1 / 60); dm.flushDeferred(); vm.step(t); vm.flush(); } };
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const said = tag => out.filter(l => l === tag || l.startsWith(tag + ' ')).map(l => l.slice(tag.length + 1));
const last = tag => said(tag).pop();
const errs = () => out.filter(l => l.startsWith('ERR '));
const run = (name, src, n = 16) => { vm.run(name, src); frame(n); }; // (each async call resumes a frame later)
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew; // (to step through subscription periods)
const DAY = 86400e3;

// Subscribing: the prompt, then on closing PromptSubscriptionPurchaseFinished and UserSubscriptionStatusChanged.
run('sub', `local M, P = game:GetService("MarketplaceService"), game:GetService("Players")
M.PromptSubscriptionPurchaseFinished:Connect(function(u, id, tried) print("spf", u.Name, id, tried) end)
P.UserSubscriptionStatusChanged:Connect(function(u, id) print("usc", u.Name, id) end)
local function status(tag) local s = M:GetUserSubscriptionStatusAsync(game.Players.LocalPlayer, "EXP-100") print(tag, s.IsSubscribed, s.IsRenewing) end
_G.status = status
status("st0")
local d = M:GetUserSubscriptionDetailsAsync(game.Players.LocalPlayer, "EXP-100")
print("det0", d.SubscriptionState, d.NextRenewTime, d.ExpireTime, d.ExpirationDetails)
print("bad", pcall(function() M:GetUserSubscriptionStatusAsync(game.Players.LocalPlayer, "EXP-999") end))
M:PromptSubscriptionPurchase(game.Players.LocalPlayer, "EXP-100")`);
check(last('st0') === 'false false' && last('det0') === 'Enum.SubscriptionState.NeverSubscribed nil nil nil', `never subscribed: not subscribed, no times (${last('st0')}; ${last('det0')})`);
check(/^false.*no subscription with id EXP-999/.test(last('bad') || ''), `an id the place doesn't have is an error (${last('bad')})`);
check(prompt && prompt.kind === 'Subscription' && prompt.name === 'Club' && prompt.price === 300 && !prompt.owned, `PromptSubscriptionPurchase shows the place's subscription (${prompt && JSON.stringify({ kind: prompt.kind, name: prompt.name, price: prompt.price })})`);
buyPrompted(dm); frame(2);
check(!said('spf').length && !said('usc').length, 'nothing fires while the prompt is open');
closePrompted(dm); frame(2);
check(last('spf') === 'Ann EXP-100 true' && last('usc') === 'Ann EXP-100' && out.indexOf('spf Ann EXP-100 true') < out.indexOf('usc Ann EXP-100'), `on closing: PromptSubscriptionPurchaseFinished(user, id, true), then UserSubscriptionStatusChanged (${said('spf')}, ${said('usc')})`);
run('sub2', `local M = game:GetService("MarketplaceService")
_G.status("st1")
local d = M:GetUserSubscriptionDetailsAsync(game.Players.LocalPlayer, "EXP-100")
print("det1", d.SubscriptionState, typeof(d.NextRenewTime), d.ExpireTime, math.round((d.NextRenewTime.UnixTimestampMillis - DateTime.now().UnixTimestampMillis) / 86400000))
local h = M:GetUserSubscriptionPaymentHistoryAsync(game.Players.LocalPlayer, "EXP-100")
print("hist1", #h, h[1].PaymentStatus, typeof(h[1].CycleStartTime), math.round((h[1].CycleEndTime.UnixTimestampMillis - h[1].CycleStartTime.UnixTimestampMillis) / 86400000))
local i = M:GetSubscriptionProductInfoAsync("EXP-100")
print("info", i.Name, i.Description, i.IconImageAssetId, i.SubscriptionPeriod, i.DisplaySubscriptionPeriod, i.IsForSale, i.PriceInRobux)
M:PromptSubscriptionPurchase(game.Players.LocalPlayer, "EXP-100")`);
check(last('st1') === 'true true', `subscribed and renewing (${last('st1')})`);
check(last('det1') === 'Enum.SubscriptionState.SubscribedWillRenew DateTime nil 30', `details: SubscribedWillRenew, renewing in a period of 30 days (OURS), no ExpireTime (${last('det1')})`);
check(last('hist1') === '1 Enum.SubscriptionPaymentStatus.Paid DateTime 30', `payment history: one paid period (${last('hist1')})`);
check(last('info') === 'Club Monthly perks 12 Enum.SubscriptionPeriod.Month /month true 300', `GetSubscriptionProductInfoAsync (${last('info')})`);
check(prompt && prompt.kind === 'Subscription' && prompt.owned === true, 'prompting again: it says you are already subscribed');
closePrompted(dm); frame(2);
check(said('spf').length === 2 && last('spf') === 'Ann EXP-100 false' && said('usc').length === 1, `closed without buying: Finished(false) and no status change (${said('spf')}; ${said('usc').length})`);

// A period later it has renewed itself: a second paid period.
skew = 31 * DAY;
run('renew', `local M = game:GetService("MarketplaceService")
_G.status("st2")
local h = M:GetUserSubscriptionPaymentHistoryAsync(game.Players.LocalPlayer, "EXP-100")
print("hist2", #h, h[1].CycleStartTime.UnixTimestampMillis == h[2].CycleEndTime.UnixTimestampMillis, h[1].CycleStartTime.UnixTimestampMillis > h[2].CycleStartTime.UnixTimestampMillis)
M:PromptCancelSubscription(game.Players.LocalPlayer, "EXP-100")`);
check(last('st2') === 'true true' && last('hist2') === '2 true true', `after a period: renewed, two paid periods, the newest first (${last('st2')}; ${last('hist2')})`);
check(prompt && prompt.kind === 'CancelSubscription' && !prompt.unavailable, 'PromptCancelSubscription asks to cancel');
buyPrompted(dm); closePrompted(dm); frame(2);
run('cancelled', `local M = game:GetService("MarketplaceService")
_G.status("st3")
local d = M:GetUserSubscriptionDetailsAsync(game.Players.LocalPlayer, "EXP-100")
print("det3", d.SubscriptionState, d.NextRenewTime, typeof(d.ExpireTime))`);
check(said('usc').length === 2 && last('st3') === 'true false' && last('det3') === 'Enum.SubscriptionState.SubscribedWillNotRenew nil DateTime', `cancelled: UserSubscriptionStatusChanged; still subscribed to the period's end, not renewing, an ExpireTime (${last('st3')}; ${last('det3')})`);
skew = 70 * DAY;
run('expired', `local M = game:GetService("MarketplaceService")
_G.status("st4")
local d = M:GetUserSubscriptionDetailsAsync(game.Players.LocalPlayer, "EXP-100")
print("det4", d.SubscriptionState, d.NextRenewTime, d.ExpirationDetails and d.ExpirationDetails.ExpirationReason)
print("hist4", #M:GetUserSubscriptionPaymentHistoryAsync(game.Players.LocalPlayer, "EXP-100"))
M:PromptCancelSubscription(game.Players.LocalPlayer, "EXP-100")`);
check(last('st4') === 'false false' && last('det4') === 'Enum.SubscriptionState.Expired nil Enum.SubscriptionExpirationReason.SubscriberCancelled' && last('hist4') === '2', `after the period: Expired (SubscriberCancelled); no more payments (${last('st4')}; ${last('det4')}; ${last('hist4')})`);
check(prompt && prompt.kind === 'CancelSubscription' && prompt.unavailable === true && !buyPrompted(dm), 'nothing left to cancel: the prompt says so and cannot confirm');
closePrompted(dm); frame(2);
skew = 0;

// Bundles and bulk purchases.
run('bundle', `local M = game:GetService("MarketplaceService")
M.PromptBundlePurchaseFinished:Connect(function(p, id, ok) print("bpf", p.Name, id, ok) end)
M.PromptBulkPurchaseFinished:Connect(function(p, st, res) local ids = {} for _, it in res.Items do table.insert(ids, it.type.Name .. ":" .. it.id .. ":" .. it.status.Name) end print("bulk", p.Name, st, res.RobuxSpent, table.concat(ids, ",")) end)
print("own0", M:PlayerOwnsBundleAsync(game.Players.LocalPlayer, 77))
M:PromptBundlePurchase(game.Players.LocalPlayer, 77)`);
check(last('own0') === 'false' && prompt && prompt.kind === 'Bundle' && prompt.id === 77, 'PromptBundlePurchase prompts the bundle');
buyPrompted(dm); closePrompted(dm); frame(2);
run('bundle2', `local M = game:GetService("MarketplaceService")
print("own1", M:PlayerOwnsBundleAsync(game.Players.LocalPlayer, 77))
local T, B = Enum.MarketplaceProductType.AvatarAsset, Enum.MarketplaceProductType.AvatarBundle
print("e20", pcall(function() local l = {} for i = 1, 21 do l[i] = { Type = T, Id = tostring(i) } end M:PromptBulkPurchase(game.Players.LocalPlayer, l, {}) end))
print("etimed", pcall(function() M:PromptBulkPurchase(game.Players.LocalPlayer, { { Type = T, Id = "5", PurchaseOptions = { { Type = Enum.PurchaseOption.TimedOption, Value = 1 } } } }, {}) end))
print("etwo", pcall(function() M:PromptBulkPurchase(game.Players.LocalPlayer, { { Type = T, Id = "5", PurchaseOptions = { { Type = Enum.PurchaseOption.Permanent }, { Type = Enum.PurchaseOption.Permanent } } } }, {}) end))
M:PromptBulkPurchase(game.Players.LocalPlayer, { { Type = T, Id = "5" }, { Type = B, Id = "77", PurchaseOptions = { { Type = Enum.PurchaseOption.Permanent } } } }, {})`);
check(last('bpf') === 'Ann 77 true' && last('own1') === 'true', `bought: PromptBundlePurchaseFinished(player, id, true); PlayerOwnsBundleAsync (${last('bpf')}, ${last('own1')})`);
check(/^false.*20/.test(last('e20') || '') && /^false.*TimedOption/.test(last('etimed') || '') && /^false.*one entry/.test(last('etwo') || ''), `bulk: more than 20 items, TimedOption, or two options are errors (${last('e20')} | ${last('etimed')} | ${last('etwo')})`);
check(prompt && prompt.kind === 'Bulk' && prompt.items.length === 2, 'PromptBulkPurchase prompts both items');
buyPrompted(dm); closePrompted(dm); frame(2);
check(last('bulk') === 'Ann Enum.MarketplaceBulkPurchasePromptStatus.Completed 0 AvatarAsset:5:Success,AvatarBundle:77:AlreadyOwned', `PromptBulkPurchaseFinished: Completed, each item's status (the bundle already owned) (${last('bulk')})`);
run('bulk2', `game:GetService("MarketplaceService"):PromptBulkPurchase(game.Players.LocalPlayer, { { Type = Enum.MarketplaceProductType.AvatarAsset, Id = "9" } }, {})`);
closePrompted(dm); frame(2);
check(last('bulk') === 'Ann Enum.MarketplaceBulkPurchasePromptStatus.Aborted 0 ', `cancelled: Aborted, no items (${last('bulk')})`);

// Roblox's memberships and private servers: no account or servers here.
run('plus', `local M = game:GetService("MarketplaceService")
M.PromptRobloxSubscriptionPurchaseFinished:Connect(function(u, tried) print("rpf", u.Name, tried) end)
M.PromptPremiumPurchaseFinished:Connect(function(...) print("ppf", select("#", ...)) end)
local d = M:GetRobloxSubscriptionDetailsAsync(game.Players.LocalPlayer)
print("rsd", d.IsSubscribed, d.IsOriginExperience, d.StartTime)
M:PromptRobloxSubscriptionPurchase(game.Players.LocalPlayer)`);
check(last('rsd') === 'false false nil', `GetRobloxSubscriptionDetailsAsync: not subscribed (${last('rsd')})`);
check(prompt && prompt.kind === 'RobloxSubscription' && prompt.unavailable && !buyPrompted(dm), 'PromptRobloxSubscriptionPurchase: a prompt that says it is not available');
closePrompted(dm); frame(2);
run('prem', `game:GetService("MarketplaceService"):PromptPremiumPurchase(game.Players.LocalPlayer)`);
closePrompted(dm); frame(2);
run('vip', `game:GetService("MarketplaceService"):PromptVIPServerPurchase(game.Players.LocalPlayer)`);
check(prompt && prompt.kind === 'VIPServer' && prompt.unavailable, 'PromptVIPServerPurchase: unavailable');
closePrompted(dm); frame(2);
check(last('rpf') === 'Ann false' && last('ppf') === '0', `Finished events: Roblox Plus (user, false); Premium with no arguments (${last('rpf')}; ${last('ppf')})`);

// The shop, ranking and recommendations.
run('shop', `local M = game:GetService("MarketplaceService")
M:OpenShop(game.Players.LocalPlayer)
local r = M:RankProductsAsync({ { InfoType = Enum.InfoType.Product, Id = 102 }, { InfoType = Enum.InfoType.GamePass, Id = 201 } })
print("rank", #r, r[1].ProductIdentifier.Id, r[1].ProductInfo.Name, r[2].ProductIdentifier.InfoType, r[2].ProductInfo.PriceInRobux)
print("rbad", pcall(function() M:RankProductsAsync({ { InfoType = Enum.InfoType.Asset, Id = 1 } }) end))
local top = M:RecommendTopProductsAsync({ Enum.InfoType.GamePass, Enum.InfoType.Product })
local names = {} for _, it in top do table.insert(names, it.ProductInfo.Name) end
print("top", #top, table.concat(names, ","))`);
check(shop && shop.items.map(i => i.kind + ':' + i.name).join(',') === 'GamePass:VIP,Product:Gems,Product:Coins', `OpenShop lists the place's passes, then its products (${shop && shop.items.map(i => i.name)})`);
check(last('rank') === '2 102 Coins Enum.InfoType.GamePass 99' && /^false/.test(last('rbad') || ''), `RankProductsAsync: the items in the order given, with their product info; an Asset is an error (${last('rank')}; ${last('rbad')})`);
check(last('top') === '3 VIP,Gems,Coins', `RecommendTopProductsAsync: the place's passes and products (${last('top')})`);
shop.choose(shop.items[0]); frame(1);
check(prompt && prompt.kind === 'GamePass' && prompt.id === 201, 'choosing a shop item prompts it');
closePrompted(dm); frame(2);

// BadgeService:GetUserBadgesAsync; KeyframeSequenceProvider; the distributed counter; data store rate limits.
const awardedAt = Date.now() - 5000;
shared.set('cs-badge|42|302', String(awardedAt));
run('misc', `local B = game:GetService("BadgeService")
local got = B:GetUserBadgesAsync(42, { 301, 302 })
print("badges", #got, got[1].BadgeId, typeof(got[1].AwardedDate), got[1].AwardedDate.UnixTimestampMillis)
print("b100", pcall(function() local l = {} for i = 1, 101 do l[i] = i end B:GetUserBadgesAsync(42, l) end))
local K = game:GetService("KeyframeSequenceProvider")
local ks = Instance.new("KeyframeSequence") ks.Name = "Wave" Instance.new("Keyframe", ks)
local id = K:RegisterKeyframeSequence(ks)
local copy = K:GetKeyframeSequenceAsync(id)
print("kfs", copy.ClassName, copy.Name, copy ~= ks, #copy:GetChildren())
print("kbad", pcall(function() K:GetKeyframeSequenceAsync("rbxassetid://1") end))
local pages = K:GetAnimationsAsync(42)
print("anims", pages.ClassName, pages.IsFinished, #pages:GetCurrentPage())
local C = game:GetService("MemoryStoreService"):GetDistributedCounter("visits")
print("ctr", C.ClassName, C:GetAsync(), C:IncrementAsync(5, 60), C:IncrementAsync(-2, 60), C:GetAsync())
local D = game:GetService("DataStoreService")
print("dsb0", D:GetRequestBudgetForRequestType(Enum.DataStoreRequestType.GetAsync))
D:SetRateLimitForRequestType(Enum.DataStoreRequestType.GetAsync, 50, 10)
print("dsb1", D:GetRequestBudgetForRequestType(Enum.DataStoreRequestType.GetAsync), D:GetRequestBudgetForRequestType(Enum.DataStoreRequestType.StandardRead))
print("dse", pcall(function() D:SetRateLimitForRequestType(Enum.DataStoreRequestType.UpdateAsync, 1, 1) end))
print("dsr", pcall(function() D:SetRateLimitForRequestType(Enum.DataStoreRequestType.ListAsync, 6, 0) end))`, 24);
check(last('badges') === `1 302 DateTime ${awardedAt}`, `GetUserBadgesAsync: the owned badge with the date it was awarded (${last('badges')})`);
check(/^false.*100/.test(last('b100') || ''), 'more than 100 ids is an error');
check(last('kfs') === 'KeyframeSequence Wave true 1' && /^false/.test(last('kbad') || ''), `GetKeyframeSequenceAsync: a copy of the registered sequence; an unknown id errors (${last('kfs')})`);
check(last('anims') === 'InventoryPages true 0', `GetAnimationsAsync: empty InventoryPages (${last('anims')})`);
check(last('ctr') === 'MemoryStoreDistributedCounter 0 5 3 3', `the distributed counter: 0, then increments (${last('ctr')})`);
check(last('dsb0') === '1000' && last('dsb1') === '60 1000', `SetRateLimitForRequestType: the budget is base + perPlayer x players; other types unchanged (${last('dsb0')}, ${last('dsb1')})`);
check(/^false.*UpdateAsync/.test(last('dse') || '') && /^false.*from 0 to 5/.test(last('dsr') || ''), `UpdateAsync can't be set; ListAsync's base is at most 5 (${last('dse')} | ${last('dsr')})`);

// The kept settings properties.
run('props', `local function kind(o, p) return tostring(o[p]) end
print("pp", kind(Instance.new("ScreenGui"), "InputSinkEnabled"), kind(game:GetService("StarterGui"), "InteractionMode"), kind(game:GetService("Lighting"), "LightAttenuationMode"),
  kind(workspace, "ReplicationFrequency"), kind(Instance.new("ColorCorrectionEffect"), "ColorLutIntensity"), kind(Instance.new("SurfaceAppearance"), "SurfaceSlot"),
  kind(Instance.new("TeleportOptions"), "ForcePublicServer"), kind(Instance.new("StarterGear"), "Loaded"), kind(game:GetService("SoundService"), "AcousticSimulationEnabled"),
  kind(game:GetService("SoundService"), "ReverbEnabled"), kind(Instance.new("Sound"), "AcousticSimulationEnabled"), kind(Instance.new("ProximityPrompt"), "CollisionGroup"),
  kind(Instance.new("BoxHandleAdornment"), "DoubleSided"), typeof(Instance.new("Model").ExplorerIconContent))
print("ro", pcall(function() Instance.new("StarterGear").Loaded = true end))`);
check(last('pp') === 'Enum.RolloutState.Default Enum.UIInteractionMode.AllowUserChoice Enum.LightAttenuationMode.Legacy Enum.ReplicationMode.Automatic 1 -1 false false false true true Default false Content', `the kept settings and their defaults (${last('pp')})`);
check(/^false.*read only/i.test(last('ro') || ''), `StarterGear.Loaded is read-only (${last('ro')})`);

// The place file keeps subscriptions (string ids).
const file = savePlace(dm), back = new DataModel(); loadPlace(back, JSON.parse(JSON.stringify(file)));
check(back.store.subscriptions.length === 1 && back.store.subscriptions[0].id === 'EXP-100' && back.store.subscriptions[0].price === 300, `the place file keeps subscriptions (${JSON.stringify(back.store.subscriptions)})`);

Date.now = realNow;
check(!errs().length, `no script errors (${errs().join(' | ')})`);
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
