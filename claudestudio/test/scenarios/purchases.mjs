// Purchase prompts in Claude Studio's own look (runtime/purchases.js) and the platform services' page side
// (mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md):
// - PromptProductPurchase: a paper card in the middle of the screen: "Test purchase", the place's product name and
//   price, Buy and Cancel; a golden of the look;
// - a real click on Buy: ProcessReceipt gets the receipt, and the card says "Purchase complete"; OK closes it and
//   PromptProductPurchaseFinished fires (true);
// - a pass: Escape cancels (PromptGamePassPurchaseFinished false); bought, it's owned;
// - a subscription: Subscribe, then "Subscribed"; ending it (End it / Keep it); what can't be bought here (a private
//   server): one message and OK; a bulk purchase lists its items;
// - OpenShop: a card listing the place's pass (owned by then) and product with Buy; Buy closes it and prompts the
//   product; a golden of the shop;
// - BadgeService:AwardBadgeAsync shows a "Badge earned" notification;
// - StarterGear: its tools are in the Backpack after a spawn.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('pu', s), src); await t.sim(3); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const shown = () => t.eval(() => window.studio.purchases.state());
  const click = async sel => { const r = await t.eval(s => { const el = document.querySelector(s); const b = el && el.getBoundingClientRect(); return b ? { x: b.left + b.width / 2, y: b.top + b.height / 2 } : null; }, sel); if (r) await t.page.mouse.click(r.x, r.y); await t.sim(3); await t.frames(1); return !!r; };
  await t.sim(30);
  await t.eval(() => { window.studio.dm.store = { products: [{ id: 101, name: 'Bag of Gems', description: 'Ten gems', price: 25 }], passes: [{ id: 201, name: 'Double Jump', price: 99 }], badges: [{ id: 301, name: 'First Steps', description: 'Joined the game' }], subscriptions: [{ id: 'EXP-7', name: 'Gem Club', price: 300 }] }; });
  const W = await t.eval(() => innerWidth), H = await t.eval(() => innerHeight);
  await run(`local M = game:GetService("MarketplaceService")
    M.ProcessReceipt = function(r) print("receipt", r.ProductId, r.CurrencySpent) return Enum.ProductPurchaseDecision.PurchaseGranted end
    M.PromptProductPurchaseFinished:Connect(function(uid, id, bought) print("ppf", id, bought) end)
    M.PromptGamePassPurchaseFinished:Connect(function(p, id, bought) print("gpf", id, bought) end)
    M:PromptProductPurchase(game.Players.LocalPlayer, 101)`);
  await t.frames(2);
  const a = await shown() || {};
  check(a.kind === 'Product' && a.title === 'Bag of Gems' && a.price === 25 && a.stage === 'ask' && a.head === 'Test purchase' && a.buttons.join() === 'Buy,Cancel' && Math.abs(a.x + a.w / 2 - W / 2) <= 1 && Math.abs(a.y + a.h / 2 - H / 2) <= 1,
    `PromptProductPurchase: a card in the middle, the product's name and price, Buy and Cancel (${JSON.stringify(a)})`);
  if (t.shot) await t.golden('purchase-prompt');
  const clicked = await click('[data-p=buy]');
  const b = await shown() || {};
  check(clicked && said('receipt') === '101 25' && b.stage === 'done' && b.head === 'Purchase complete' && b.buttons.join() === 'OK', `a click on Buy: ProcessReceipt gets the receipt; "Purchase complete" with OK (receipt ${said('receipt')}; ${JSON.stringify(b)})`);
  await click('[data-p=ok]');
  check(!(await shown()) && said('ppf') === '101 true', `OK closes it; PromptProductPurchaseFinished(…, 101, true) (${said('ppf')})`);
  // A pass: Escape cancels; then bought, it's owned.
  await run(`game:GetService("MarketplaceService"):PromptGamePassPurchase(game.Players.LocalPlayer, 201)`);
  await t.page.keyboard.press('Escape'); await t.sim(3);
  check(!(await shown()) && said('gpf') === '201 false', `Escape cancels the pass prompt (Finished ${said('gpf')})`);
  await run(`game:GetService("MarketplaceService"):PromptGamePassPurchase(game.Players.LocalPlayer, 201)`);
  await click('[data-p=buy]'); await click('[data-p=ok]');
  await run(`print("owns", game:GetService("MarketplaceService"):UserOwnsGamePassAsync(game.Players.LocalPlayer.UserId, 201))`); await t.sim(3);
  check(said('gpf') === '201 true' && said('owns') === 'true', `bought, the pass is owned (Finished ${said('gpf')}; owns ${said('owns')})`);
  // A subscription; ending it; what can't be bought here; a bulk purchase.
  await run(`local M = game:GetService("MarketplaceService")
    M.PromptSubscriptionPurchaseFinished:Connect(function(u, id, tried) print("spf", id, tried) end)
    game.Players.UserSubscriptionStatusChanged:Connect(function(u, id) print("usc", id) end)
    M:PromptSubscriptionPurchase(game.Players.LocalPlayer, "EXP-7")`);
  await t.frames(1);
  const sa = await shown() || {};
  check(sa.kind === 'Subscription' && sa.title === 'Gem Club' && sa.head === 'Test subscription' && sa.buttons.join() === 'Subscribe,Cancel', `PromptSubscriptionPurchase: "Test subscription", Subscribe and Cancel (${JSON.stringify(sa)})`);
  await click('[data-p=buy]');
  const sb = await shown() || {};
  check(sb.head === 'Subscribed' && sb.buttons.join() === 'OK', `Subscribe: "Subscribed" (${sb.head})`);
  await click('[data-p=ok]');
  check(said('spf') === 'EXP-7 true' && said('usc') === 'EXP-7', `OK: PromptSubscriptionPurchaseFinished(…, true), then UserSubscriptionStatusChanged (${said('spf')}; ${said('usc')})`);
  await run(`game:GetService("MarketplaceService"):PromptCancelSubscription(game.Players.LocalPlayer, "EXP-7")`); await t.frames(1);
  const sc = await shown() || {};
  check(sc.head === 'End subscription' && sc.buttons.join() === 'End it,Keep it', `PromptCancelSubscription: End it / Keep it (${JSON.stringify(sc.buttons)})`);
  await click('[data-p=buy]'); await click('[data-p=ok]');
  await run(`local s = game:GetService("MarketplaceService"):GetUserSubscriptionStatusAsync(game.Players.LocalPlayer, "EXP-7") print("sst", s.IsSubscribed, s.IsRenewing)`); await t.sim(3);
  check(said('sst') === 'true false', `ended: still subscribed to the period's end, not renewing (${said('sst')})`);
  await run(`game:GetService("MarketplaceService"):PromptVIPServerPurchase(game.Players.LocalPlayer)`); await t.frames(1);
  const sv = await shown() || {};
  check(sv.head === 'Not available here' && sv.buttons.join() === 'OK', `PromptVIPServerPurchase: "Not available here" with OK (${JSON.stringify(sv)})`);
  await click('[data-p=ok]');
  await run(`game:GetService("MarketplaceService"):PromptBulkPurchase(game.Players.LocalPlayer, { { Type = Enum.MarketplaceProductType.AvatarAsset, Id = "5" }, { Type = Enum.MarketplaceProductType.AvatarBundle, Id = "8" } }, {})`); await t.frames(1);
  const bl = await t.eval(() => [...document.querySelectorAll('[data-p=items] div')].map(d => d.textContent));
  check(bl.join() === 'Avatar item 5,Bundle 8', `PromptBulkPurchase lists its items (${bl})`);
  await t.page.keyboard.press('Escape'); await t.sim(3);
  // The shop.
  await run(`game:GetService("MarketplaceService"):OpenShop(game.Players.LocalPlayer)`); await t.frames(1);
  const sh = await shown() || {};
  const owned = await t.eval(() => document.querySelector('[data-p=shop]').textContent.includes('Owned'));
  check(sh.shop && sh.shop.join() === 'Double Jump,Bag of Gems' && sh.buttons.join() === 'Close,Buy' && owned, `OpenShop: the pass (owned, bought above) and the product with Buy (${JSON.stringify(sh)})`);
  if (t.shot) await t.golden('purchase-shop');
  await click('[data-i="1"]');
  const sp = await shown() || {};
  check(!sp.shop && sp.kind === 'Product' && sp.title === 'Bag of Gems', `Buy in the shop: it closes and prompts the product (${JSON.stringify(sp)})`);
  await t.page.keyboard.press('Escape'); await t.sim(3);
  // A badge: its notification.
  await run(`print("awarded", game:GetService("BadgeService"):AwardBadgeAsync(game.Players.LocalPlayer.UserId, 301))`);
  await t.sim(5); await t.page.waitForTimeout(350); await t.frames(1);
  const n = await t.eval(() => window.studio.notifications.state());
  check(said('awarded') === 'true' && n.some(x => x.title === 'Badge earned' && x.text === 'First Steps'), `AwardBadgeAsync: a "Badge earned" notification (${said('awarded')}; ${JSON.stringify(n.map(x => [x.title, x.text]))})`);
  // StarterGear: copied into the Backpack on each spawn.
  await run(`local tool = Instance.new("Tool") tool.Name = "GearTool" tool.RequiresHandle = false tool.Parent = game.Players.LocalPlayer:WaitForChild("StarterGear")
    game.Players.LocalPlayer:LoadCharacter()`);
  await t.sim(30);
  await run(`print("gear", game.Players.LocalPlayer.Backpack:FindFirstChild("GearTool") ~= nil, #game.Players.LocalPlayer.StarterGear:GetChildren())`); await t.sim(3);
  check(said('gear') === 'true 1', `StarterGear's tool is in the Backpack after a spawn, and stays in StarterGear (${said('gear')})`);
  check(!t.logs.some(l => /\[luau\].*(error|Error)/.test(l) && !/^\s*$/.test(l)), `no script errors (${t.logs.filter(l => /\[luau\].*(error|Error)/.test(l)).join(' | ')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
