// The place's store: its developer products, passes, badges and subscriptions, which MarketplaceService and BadgeService read (web/datamodel.js
// dm.store; saved in the place file as `store`). Roblox keeps these on its site; here the place holds them (OURS;
// mashup-research/ROBLOX_PLATFORM_SERVICES_2026-12-01.md).
// A side panel in the editor's own look, in the Toolbox's place: the Toolbox's Store button opens it, ‹ goes back. It has
// (the tabs on a row of their own under its title, wrapping when the panel is narrow):
// - five tabs: Products, Passes, Badges, Subscriptions, Configs (ConfigService's: a key and a value each);
// - a card per item: its id (the number a script passes, as in PromptProductPurchase(player, id); a subscription's is a
//   string, "EXP-…", as in PromptSubscriptionPurchase(player, id)), name, price (products, passes and subscriptions)
//   or enabled (badges), description and icon;
// - Add, Remove, and a button that forgets this browser's test purchases and awarded badges.
// Each change is one undo step.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const KINDS = {
  products: { label: 'Products', one: 'product', price: true, first: 1001 },
  passes: { label: 'Passes', one: 'pass', price: true, first: 2001 },
  badges: { label: 'Badges', one: 'badge', enabled: true, first: 3001 },
  subscriptions: { label: 'Subscriptions', one: 'subscription', price: true, stringId: true, prefix: 'EXP-', first: 1 },
  configs: { label: 'Configs', one: 'config', stringId: true, prefix: 'Key', value: true, first: 1 },
};
const idOf = (k, n) => k.stringId ? `${k.prefix}${n}` : n;
// A config's value as typed: JSON (a number, true or false, a quoted string, an object or array), else the text itself.
const parseValue = t => { const s = String(t).trim(); try { return JSON.parse(s); } catch { return String(t); } };
const showValue = v => typeof v === 'string' ? (/^\s*(-?\d|true\b|false\b|null\b|[\[{"])/.test(v) ? JSON.stringify(v) : v) : JSON.stringify(v ?? null);
// What Play keeps for this place (web/play.js: localStorage, one namespace per place; the editor's Play is 'session').
const PLAY_NS = 'cs-ds:session:';

export class StorePanel {
  constructor({ panel, dm, history, storage = globalThis.localStorage }) {
    Object.assign(this, { panel, dm, history, storage });
    this.tab = 'products';
    this.onState = null; // (open) => void: the toolbar button's state
    this.onBack = null; // () => void: back to the Toolbox (web/editor.js)
    this.note = '';
  }
  open() { this.panel.hidden = false; this.render(); this.onState && this.onState(true); }
  close() { this.panel.hidden = true; this.onState && this.onState(false); }
  toggle() { if (this.panel.hidden) this.open(); else this.close(); }
  list(kind = this.tab) { const s = this.dm.store || (this.dm.store = { products: [], passes: [], badges: [], subscriptions: [], configs: [] }); return s[kind] || (s[kind] = []); }

  /** One undo step around a change to the store. */
  change(label, fn, rerender = true) {
    const before = JSON.stringify(this.dm.store);
    fn(this.dm.store);
    const after = JSON.stringify(this.dm.store);
    if (before === after) return false;
    const set = json => { this.dm.store = JSON.parse(json); if (!this.panel.hidden) this.render(); };
    this.history.run(label, tx => tx.custom(() => set(before), () => set(after)));
    if (rerender && !this.panel.hidden) this.render(); // (a field's own edit shows already: re-rendering would lose the focus)
    return true;
  }
  /** A new item with the next free id, on the open tab (or `kind`). Returns its id. */
  add(kind = this.tab) {
    const k = KINDS[kind], ids = new Set(this.list(kind).map(x => x.id));
    let n = k.first; while (ids.has(idOf(k, n))) n++;
    const id = idOf(k, n);
    const item = k.value ? { id, value: '' } : { id, name: `New ${k.one}`, description: '', icon: '' };
    if (k.price) item.price = 10;
    if (k.enabled) item.enabled = true;
    item.created = Date.now();
    this.change(`add ${k.one}`, () => this.list(kind).push(item));
    return id;
  }
  remove(id, kind = this.tab) { return this.change(`remove ${KINDS[kind].one}`, () => { const l = this.list(kind), i = l.findIndex(x => x.id === id); if (i >= 0) l.splice(i, 1); }); }
  /** Set one field of an item. An id must be a whole number above 0 (a subscription's, a string that isn't empty) that no
   *  other item of its kind has; a price, 0 or more. */
  edit(id, field, value, kind = this.tab) {
    const l = this.list(kind), item = l.find(x => x.id === id);
    if (!item) return false;
    let v = value;
    if (field === 'id' && KINDS[kind].stringId) { v = String(value).trim(); if (!v || l.some(x => x !== item && x.id === v)) { this.note = `${KINDS[kind].one} ${KINDS[kind].value ? 'keys' : 'ids'} are names that aren't empty, each used once`; this.render(); return false; } }
    else if (field === 'id') { v = Math.floor(+value); if (!(v > 0) || l.some(x => x !== item && x.id === v)) { this.note = `${KINDS[kind].one} ids are whole numbers above 0, each used once`; this.render(); return false; } }
    else if (field === 'price') v = Math.max(0, Math.round(+value || 0));
    else if (field === 'enabled') v = !!value;
    else if (field === 'value') v = parseValue(value);
    else v = String(value);
    const hadNote = !!this.note; this.note = '';
    return this.change(`edit ${KINDS[kind].one}`, () => { item[field] = v; }, hadNote || field === 'id' || field === 'price' || field === 'value'); // (an id, a price or a value may have been tidied)
  }
  /** Forget this browser's test purchases and awarded badges (Play's). Returns how many records went. */
  forgetTests() {
    let n = 0;
    try { for (const k of Object.keys(this.storage)) if (k.startsWith(PLAY_NS + 'cs-market|') || k.startsWith(PLAY_NS + 'cs-badge|')) { this.storage.removeItem(k); n++; } } catch { /* (no storage) */ }
    this.note = n ? `Forgot ${n} test purchase${n === 1 ? '' : 's'} and badge${n === 1 ? '' : 's'}` : 'No test purchases or badges to forget';
    this.render();
    return n;
  }
  render() {
    const k = KINDS[this.tab], items = this.list();
    const field = (it, f, label, type = 'text') => `<label class="st-f"><span>${label}</span><input data-st-id="${esc(it.id)}" data-st-field="${f}" type="${type}" value="${esc(it[f] ?? '')}"${type === 'number' ? ' min="0" step="1"' : ''}></label>`;
    this.panel.innerHTML = `<div class="tb-head st-head"><button data-st-back title="Back to the Toolbox">‹</button><span class="st-title">Store</span><button data-st-close title="Close">×</button></div>`
      + `<div class="st-tabs">${Object.entries(KINDS).map(([key, v]) => `<button data-st-tab="${key}" class="${key === this.tab ? 'on' : ''}">${v.label}</button>`).join('')}</div>`
      + `<div class="st-list">${items.length ? items.map(it => `<div class="st-item" data-st-item="${esc(it.id)}">`
        + (k.value ? `<div class="st-row">${field(it, 'id', 'Key')}<button data-st-remove="${esc(it.id)}" title="Remove">Remove</button></div>` + field({ ...it, value: showValue(it.value) }, 'value', 'Value (a number, true or false, text, or JSON)') + '</div>'
          : `<div class="st-row">${field(it, 'id', 'Id', k.stringId ? 'text' : 'number')}${k.price ? field(it, 'price', 'Price', 'number') : `<label class="st-f st-check"><input type="checkbox" data-st-id="${esc(it.id)}" data-st-field="enabled"${it.enabled !== false ? ' checked' : ''}><span>Enabled</span></label>`}<button data-st-remove="${esc(it.id)}" title="Remove">Remove</button></div>`
        + field(it, 'name', 'Name') + field(it, 'description', 'Description') + field(it, 'icon', 'Icon (an image URL or rbxassetid://)') + '</div>')).join('')
        : `<div class="tb-none">No ${k.label.toLowerCase()} yet.</div>`}</div>`
      + `<div class="st-actions"><button data-st-add>Add ${k.one}</button><button data-st-forget title="Play keeps test purchases and badges in this browser">Forget test purchases</button></div>`
      + `<div class="tb-foot">${this.note ? `<b>${esc(this.note)}</b><br>` : ''}Scripts use these ids: PromptProductPurchase, PromptGamePassPurchase, UserOwnsGamePassAsync, AwardBadgeAsync, PromptSubscriptionPurchase; configs by key: ConfigService:GetConfigAsync():GetValue(key). Purchases in Play are tests: nothing is charged.</div>`;
    this.wire();
  }
  // An item's id from its card (a number, or a subscription's string).
  idFrom(s) { return KINDS[this.tab].stringId ? s : +s; }
  wire() {
    const P = this.panel;
    P.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.stTab) { this.tab = b.dataset.stTab; this.note = ''; this.render(); }
      else if ('stClose' in b.dataset) this.close();
      else if ('stBack' in b.dataset) { this.close(); if (this.onBack) this.onBack(); }
      else if ('stAdd' in b.dataset) this.add();
      else if ('stForget' in b.dataset) this.forgetTests();
      else if (b.dataset.stRemove) this.remove(this.idFrom(b.dataset.stRemove));
    };
    P.onchange = e => {
      const i = e.target; if (!i.dataset || !i.dataset.stField) return;
      this.edit(this.idFrom(i.dataset.stId), i.dataset.stField, i.type === 'checkbox' ? i.checked : i.value);
    };
    P.onkeydown = e => { if (e.key === 'Escape') { e.target.blur && e.target.blur(); this.close(); } e.stopPropagation(); }; // (typing here isn't the editor's shortcuts)
  }
}
