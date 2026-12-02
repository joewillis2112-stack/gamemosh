// Purchase prompts in Claude Studio's own look (runtime/purchases.js) and the platform services' page side
// (mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md):
// - PromptProductPurchase: a paper card in the middle of the screen: "Test purchase", the place's product name and
//   price, Buy and Cancel; a golden of the look;
// - a real click on Buy: ProcessReceipt gets the receipt, and the card says "Purchase complete"; OK closes it and
//   PromptProductPurchaseFinished fires (true);
// - a pass: Escape cancels (PromptGamePassPurchaseFinished false); bought, it's owned;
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
  await t.eval(() => { window.studio.dm.store = { products: [{ id: 101, name: 'Bag of Gems', description: 'Ten gems', price: 25 }], passes: [{ id: 201, name: 'Double Jump', price: 99 }], badges: [{ id: 301, name: 'First Steps', description: 'Joined the game' }] }; });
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
