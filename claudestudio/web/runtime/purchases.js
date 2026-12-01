// MarketplaceService's purchase prompt (PromptProductPurchase, PromptGamePassPurchase, PromptPurchase) in Claude Studio's
// own look (runtime/uikit.js; not Roblox's prompt): a paper card over a dimmed screen, with:
// - our own tag glyph, or the item's icon when it is an image the page can load;
// - "Test purchase", the item's name (or its kind and id when the place doesn't list it), its price beside our own
//   coin mark (not Roblox's currency icon), and a note that nothing is charged;
// - Buy (coral) and Cancel.
// After Buy it says "Purchase complete" with OK; a pass already owned says so with OK. Escape cancels. The engine side is
// web/datamodel.js (buyPrompted, closePrompted; mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md): Buy makes the
// purchase, and closing fires the prompt's Finished event.
import { UI, injectKit, esc } from './uikit.js';
import { buyPrompted, closePrompted } from '../datamodel.js';

const KIND = { Product: 'Developer product', GamePass: 'Pass', Asset: 'Item' };
const TAG = `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="#fff" stroke-width="2" stroke-linejoin="round"><path d="M3.5 12.2V4.6c0-.6.5-1.1 1.1-1.1h7.6l8.3 8.3-8.7 8.7z"/><circle cx="8.2" cy="8.2" r="1.6" fill="#fff" stroke="none"/></svg>`;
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
    addEventListener('keydown', e => { if (this.req && e.key === 'Escape') { e.preventDefault(); this.press(this.stage === 'ask' ? 'cancel' : 'ok'); } });
    dm.hooks.purchase = req => this.show(req);
  }
  show(req) { this.req = req; this.stage = req.owned ? 'owned' : 'ask'; this.render(); this.el.style.display = 'flex'; }
  title() { const r = this.req; return r.name || `${KIND[r.kind]} ${r.id}`; }
  render() {
    const r = this.req, ask = this.stage === 'ask', done = this.stage === 'done';
    const icon = ask && r.icon && /^(https?:|data:|\.{0,2}\/)/.test(r.icon) ? `<img src="${esc(r.icon)}" style="width:100%;height:100%;object-fit:cover" onerror="this.remove()">` : done ? TICK : TAG;
    const btn = (k, text, primary) => `<button data-p="${k}" class="cs-ui-pill" style="flex:1;height:42px;font-size:15px;${primary ? `background:${UI.accent};color:#fff` : `background:transparent;color:${UI.ink};box-shadow:inset 0 0 0 1.5px ${UI.line}`}">${esc(text)}</button>`;
    const head = ask ? 'Test purchase' : done ? 'Purchase complete' : 'Already yours';
    const note = ask ? 'This is a test: nothing is charged.' : done ? 'It is yours in this place.' : `You already own this ${r.kind === 'GamePass' ? 'pass' : 'item'}.`;
    this.el.innerHTML = `<div data-p="card" class="cs-ui cs-ui-card" style="width:min(340px, calc(100vw - 32px));padding:20px 20px 18px;display:flex;flex-direction:column;gap:14px">`
      + `<div style="display:flex;gap:14px;align-items:center"><div class="cs-ui-badge" style="flex:none;width:56px;height:56px;border-radius:${UI.radius}px;overflow:hidden;background:${done ? UI.teal : UI.accent}">${icon}</div>`
      + `<div style="min-width:0"><div data-p="head" style="font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${done ? UI.teal : UI.accentDark}">${head}</div>`
      + `<div data-p="name" style="font-size:18px;font-weight:600;line-height:1.25;overflow-wrap:anywhere">${esc(this.title())}</div>`
      + (r.price != null ? `<div data-p="price" style="font-size:15px;font-weight:500;margin-top:3px">${COIN}${r.price}</div>` : '') + `</div></div>`
      + `<div data-p="note" style="font-size:13px;line-height:1.4;color:${UI.muted}">${esc(note)}</div>`
      + `<div style="display:flex;gap:10px">${ask ? btn('buy', 'Buy', true) + btn('cancel', 'Cancel', false) : btn('ok', 'OK', true)}</div></div>`;
    for (const b of this.el.querySelectorAll('button[data-p]')) b.addEventListener('click', () => this.press(b.dataset.p));
  }
  press(which) {
    if (!this.req) return;
    if (which === 'buy') { if (buyPrompted(this.dm)) { this.stage = 'done'; this.render(); } return; }
    this.req = null; this.stage = null;
    this.el.style.display = 'none'; this.el.innerHTML = '';
    closePrompted(this.dm);
  }
  /** What's shown (tests): the item, its price, the stage and the buttons, and the card's place on the page. */
  state() {
    if (!this.req) return null;
    const c = this.el.querySelector('[data-p=card]').getBoundingClientRect();
    return { kind: this.req.kind, id: this.req.id, title: this.title(), price: this.req.price, stage: this.stage, head: this.el.querySelector('[data-p=head]').textContent, buttons: [...this.el.querySelectorAll('button[data-p]')].map(b => b.textContent), x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) };
  }
}
