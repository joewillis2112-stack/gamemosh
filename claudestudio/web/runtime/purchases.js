// MarketplaceService's purchase prompt (PromptProductPurchase, PromptGamePassPurchase, PromptPurchase) in Claude Studio's
// own look (runtime/uikit.js; not Roblox's prompt): a paper card over a dimmed screen, with:
// - our own tag glyph, or the item's icon when it is an image the page can load;
// - "Test purchase", the item's name (or its kind and id when the place doesn't list it), its price beside our own
//   coin mark (not Roblox's currency icon), and a note that nothing is charged;
// - Buy (coral) and Cancel.
// After Buy it says "Purchase complete" with OK; a pass already owned says so with OK. Escape cancels.
// The other kinds: a subscription (Subscribe; "Already subscribed"), cancelling one (End it / Keep it), a bundle, a bulk
// purchase (its items listed), and what can't be bought here (Roblox Plus, Premium, a private server: one message, OK).
// OpenShop's shop: a card listing the place's passes and products, each with its price and Buy (or Owned); choosing one
// closes the shop and prompts it. The engine side is
// web/datamodel.js (buyPrompted, closePrompted; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md): Buy makes the
// purchase, and closing fires the prompt's Finished event.
import { UI, injectKit, esc } from './uikit.js';
import { buyPrompted, closePrompted } from '../datamodel.js';

const KIND = { Product: 'Developer product', GamePass: 'Pass', Asset: 'Item', Bundle: 'Bundle', Subscription: 'Subscription', CancelSubscription: 'Subscription', NotifyOptIn: 'Notifications', SaveCaptures: 'Capture', ShareCapture: 'Capture' };
// The words for each kind and stage: [heading, note, buttons] (buttons: [key, label, primary]).
const UNAVAILABLE = { RobloxSubscription: 'Roblox Plus can\'t be bought in a test: there is no account here.', Premium: 'Premium can\'t be bought in a test: there is no account here.', VIPServer: 'Private servers can\'t be bought here: this place runs on one machine.', CancelSubscription: 'You aren\'t subscribed to this, or it already won\'t renew.' };
function words(r, stage) {
  const ok = [['ok', 'OK', true]];
  if (stage === 'unavailable') return [r.kind === 'CancelSubscription' ? 'Nothing to cancel' : 'Not available here', UNAVAILABLE[r.kind] || 'This can\'t be bought here.', ok];
  if (r.kind === 'Subscription') return stage === 'ask' ? ['Test subscription', 'This is a test: nothing is charged. It renews every 30 days until you cancel it.', [['buy', 'Subscribe', true], ['cancel', 'Cancel', false]]]
    : stage === 'done' ? ['Subscribed', 'It renews every 30 days until you cancel it.', ok] : ['Already subscribed', 'You are already subscribed to this.', ok];
  if (r.kind === 'SaveCaptures') return stage === 'ask' ? ['Save', r.items.length > 1 ? 'These go to your downloads.' : 'This goes to your downloads.', [['buy', 'Save', true], ['cancel', 'Cancel', false]]]
    : ['Saved', r.items.length > 1 ? 'They are in your downloads.' : 'It is in your downloads.', ok];
  if (r.kind === 'ShareCapture') return stage === 'ask' ? ['Share', 'Share it with a link to this experience. Where this device can\'t share, it goes to your downloads.', [['buy', 'Share', true], ['cancel', 'Cancel', false]]]
    : ['Shared', 'Sent to your device\'s share options, or to your downloads.', ok];
  if (r.kind === 'NotifyOptIn') return stage === 'ask' ? ['Notifications', 'Turn on notifications from this experience to hear when something new happens.', [['buy', 'Turn on', true], ['cancel', 'Not now', false]]]
    : ['Notifications on', 'You\'ll hear from this experience when something new happens.', ok];
  if (r.kind === 'CancelSubscription') return stage === 'ask' ? ['End subscription', 'It stays active until the end of this period, then stops.', [['buy', 'End it', true], ['cancel', 'Keep it', false]]]
    : ['Subscription ended', 'It stays active until the end of this period.', ok];
  if (stage === 'ask') return ['Test purchase', 'This is a test: nothing is charged.', [['buy', 'Buy', true], ['cancel', 'Cancel', false]]];
  if (stage === 'done') return ['Purchase complete', r.kind === 'Bulk' ? 'They are yours in this place.' : 'It is yours in this place.', ok];
  return ['Already yours', `You already own this ${r.kind === 'GamePass' ? 'pass' : r.kind === 'Bundle' ? 'bundle' : 'item'}.`, ok];
}
const TAG = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M3.5 12.2V4.6c0-.6.5-1.1 1.1-1.1h7.6l8.3 8.3-8.7 8.7z"/><circle cx="8.2" cy="8.2" r="1.6" fill="#fff" stroke="none"/></svg>`;
const BELL = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5h-14z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/></svg>`;
const CAMERA = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M3.5 8.5h3.6l1.6-2.5h6.6l1.6 2.5h3.6v10.5h-17z"/><circle cx="12" cy="13.2" r="3.4"/></svg>`;
const TICK = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`;
const COIN = `<span style="display:inline-block;width:15px;height:15px;border-radius:50%;background:${UI.teal};box-shadow:inset 0 0 0 3px rgba(255,255,255,0.55);vertical-align:-2px;margin-right:6px"></span>`;

export class Purchases {
  constructor(dm, root) {
    Object.assign(this, { dm, req: null, stage: null });
    injectKit();
    this.el = document.createElement('div');
    Object.assign(this.el.style, { position: 'absolute', inset: '0', display: 'none', alignItems: 'center', justifyContent: 'center', background: 'rgba(20, 14, 8, 0.38)', zIndex: '1100', pointerEvents: 'auto' });
    for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel', 'touchstart']) this.el.addEventListener(ev, e => e.stopPropagation());
    root.appendChild(this.el);
    addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (this.req) { e.preventDefault(); this.press(this.stage === 'ask' ? 'cancel' : 'ok'); } else if (this.shop) { e.preventDefault(); this.closeShop(); } });
    dm.hooks.purchase = req => this.show(req);
    dm.hooks.shop = (items, choose) => this.openShop(items, choose);
  }
  show(req) { this.shop = null; this.req = req; this.stage = req.unavailable ? 'unavailable' : req.owned ? 'owned' : 'ask'; this.render(); this.el.style.display = 'flex'; }
  title() { const r = this.req; return r.name || `${KIND[r.kind] || 'Item'} ${r.id}`; }
  render() {
    const r = this.req, ask = this.stage === 'ask', done = this.stage === 'done';
    const icon = ask && r.icon && /^(https?:|data:|blob:|\.{0,2}\/)/.test(r.icon) ? `<img src="${esc(r.icon)}" style="width:100%;height:100%;object-fit:cover" onerror="this.remove()">` : done ? TICK : r.kind === 'NotifyOptIn' ? BELL : r.kind === 'SaveCaptures' || r.kind === 'ShareCapture' ? CAMERA : TAG;
    const btn = (k, text, primary) => `<button data-p="${k}" class="cs-ui-pill" style="flex:1;height:42px;font-size:15px;${primary ? `background:${UI.accent};color:#fff` : `background:transparent;color:${UI.ink};box-shadow:inset 0 0 0 1.5px ${UI.line}`}">${esc(text)}</button>`;
    const [head, note, buttons] = words(r, this.stage);
    const list = r.kind === 'Bulk' && ask ? `<div data-p="items" style="display:flex;flex-direction:column;gap:4px;font-size:14px">${r.items.map(it => `<div>${esc(it.kind === 'Bundle' ? 'Bundle' : 'Avatar item')} ${esc(String(it.id))}</div>`).join('')}</div>` : '';
    this.el.innerHTML = `<div data-p="card" class="cs-ui cs-ui-card" style="width:min(340px, calc(100vw - 32px));padding:20px 20px 18px;display:flex;flex-direction:column;gap:14px">`
      + `<div style="display:flex;gap:14px;align-items:center"><div class="cs-ui-badge" style="flex:none;width:56px;height:56px;border-radius:${UI.radius}px;overflow:hidden;background:${done ? UI.teal : UI.accent}">${icon}</div>`
      + `<div style="min-width:0"><div data-p="head" style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${done ? UI.teal : UI.accentDark}">${head}</div>`
      + `<div data-p="name" style="font-size:18px;font-weight:600;line-height:1.25;overflow-wrap:anywhere">${esc(this.title())}</div>`
      + (r.price != null ? `<div data-p="price" style="font-size:15px;font-weight:500;margin-top:3px">${COIN}${r.price}${r.kind === 'Subscription' ? ' / month' : ''}</div>` : '') + `</div></div>`
      + list + `<div data-p="note" style="font-size:13px;line-height:1.4;color:${UI.muted}">${esc(note)}</div>`
      + `<div style="display:flex;gap:10px">${buttons.map(([k, text, primary]) => btn(k, text, primary)).join('')}</div></div>`;
    for (const b of this.el.querySelectorAll('button[data-p]')) b.addEventListener('click', () => this.press(b.dataset.p));
  }
  press(which) {
    if (!this.req) return;
    if (which === 'buy') { if (buyPrompted(this.dm)) { this.stage = 'done'; this.render(); } return; }
    this.req = null; this.stage = null;
    this.el.style.display = 'none'; this.el.innerHTML = '';
    closePrompted(this.dm);
  }
  // ---- OpenShop: the place's passes and products in one card; Buy closes it and prompts that item.
  openShop(items, choose) {
    if (this.req) return;
    this.shop = { items, choose };
    const row = (it, i) => `<div style="display:flex;gap:12px;align-items:center"><div class="cs-ui-badge" style="flex:none;width:40px;height:40px;background:${it.kind === 'GamePass' ? UI.teal : UI.accent}">${TAG.replace(/width="30" height="30"/, 'width="22" height="22"')}</div>`
      + `<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;overflow-wrap:anywhere">${esc(it.name || `${KIND[it.kind]} ${it.id}`)}</div><div style="font-size:13px;color:${UI.muted}">${esc(KIND[it.kind])} · ${COIN}${it.price}</div></div>`
      + (it.owned ? `<div style="font-size:13px;font-weight:600;color:${UI.teal}">Owned</div>` : `<button data-i="${i}" class="cs-ui-pill" style="height:34px;padding:0 16px;font-size:14px;background:${UI.accent};color:#fff">Buy</button>`) + `</div>`;
    this.el.innerHTML = `<div data-p="shop" class="cs-ui cs-ui-card" style="width:min(380px, calc(100vw - 32px));max-height:calc(100vh - 48px);padding:18px 20px;display:flex;flex-direction:column;gap:14px">`
      + `<div style="display:flex;align-items:center"><div style="flex:1;font-size:18px;font-weight:600">Shop</div><button data-p="close" class="cs-ui-pill" style="height:32px;padding:0 14px;font-size:14px;background:transparent;color:${UI.ink};box-shadow:inset 0 0 0 1.5px ${UI.line}">Close</button></div>`
      + `<div style="display:flex;flex-direction:column;gap:12px;overflow-y:auto">${items.length ? items.map(row).join('') : `<div style="font-size:14px;color:${UI.muted}">This place sells nothing yet.</div>`}</div>`
      + `<div style="font-size:12px;color:${UI.muted}">Purchases here are tests: nothing is charged.</div></div>`;
    this.el.querySelector('[data-p=close]').addEventListener('click', () => this.closeShop());
    for (const b of this.el.querySelectorAll('button[data-i]')) b.addEventListener('click', () => { const it = items[+b.dataset.i]; this.closeShop(); choose(it); });
    this.el.style.display = 'flex';
  }
  closeShop() { if (!this.shop) return; this.shop = null; this.el.style.display = 'none'; this.el.innerHTML = ''; }
  /** What's shown (tests): the item, its price, the stage and the buttons, and the card's place on the page. */
  state() {
    if (this.shop && !this.req) { const c = this.el.querySelector('[data-p=shop]').getBoundingClientRect(); return { shop: this.shop.items.map(i => i.name), buttons: [...this.el.querySelectorAll('button')].map(b => b.textContent), x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) }; }
    if (!this.req) return null;
    const c = this.el.querySelector('[data-p=card]').getBoundingClientRect();
    return { kind: this.req.kind, id: this.req.id, title: this.title(), price: this.req.price, stage: this.stage, head: this.el.querySelector('[data-p=head]').textContent, buttons: [...this.el.querySelectorAll('button[data-p]')].map(b => b.textContent), x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) };
  }
}
