// The editor's Store panel (web/editor/store.js): adding, editing and removing the place's products, passes and badges,
// each one undo step; ids checked; forgetting Play's test purchases; and what it writes is what the place file saves.
import { DataModel } from '../web/datamodel.js';
import { History } from '../web/editor/history.js';
import { StorePanel } from '../web/editor/store.js';
import { savePlace, loadPlace } from '../web/placefile.js';

let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const dm = new DataModel(), history = new History(dm);
const panel = { hidden: true, innerHTML: '' };
// A localStorage stand-in: its keys are its own properties (Object.keys lists them), removeItem on its prototype.
const fakeLS = Object.assign(Object.create({ removeItem(k) { delete this[k]; } }), { 'cs-ds:session:cs-market|GamePass|1|2001': '1', 'cs-ds:session:cs-badge|1|3001': '1', 'cs-ds:session:cs-datastore|x': '1', other: '1' });
const ls = { has: k => k in fakeLS };
const store = new StorePanel({ panel, dm, history, storage: fakeLS });

const a = store.add('products'), b = store.add('products'), p = store.add('passes'), g = store.add('badges');
check(a === 1001 && b === 1002 && p === 2001 && g === 3001 && dm.store.products.length === 2, `Add: the next free id of each kind (${[a, b, p, g]})`);
check(dm.store.products[0].price === 10 && dm.store.badges[0].enabled === true && !('price' in dm.store.badges[0]), 'new products and passes have a price; badges are enabled and have none');
store.edit(a, 'name', 'Bag of Gems', 'products'); store.edit(a, 'price', '25.6', 'products'); store.edit(a, 'id', '123456789', 'products');
const gems = dm.store.products.find(x => x.name === 'Bag of Gems');
check(gems && gems.id === 123456789 && gems.price === 26, `editing: a name, a price (rounded), an id (${JSON.stringify(gems)})`);
check(!store.edit(b, 'id', '123456789', 'products') && !store.edit(b, 'id', '-4', 'products') && /used once/.test(store.note), `an id already used, or not above 0, is refused (${store.note})`);
store.edit(g, 'enabled', false, 'badges');
check(dm.store.badges[0].enabled === false, 'a badge can be disabled');
const steps = history.past.length;
history.undo();
check(dm.store.badges[0].enabled === true, 'undo puts the badge back to enabled');
history.redo();
check(dm.store.badges[0].enabled === false && history.past.length === steps, 'redo disables it again');
store.remove(b, 'products');
check(dm.store.products.length === 1, 'Remove');
history.undo();
check(dm.store.products.length === 2 && dm.store.products.some(x => x.id === b), 'undo brings the removed product back');
// Every change was one step: 4 adds, 3 edits of the first product, the badge, the removal (undone: in the redo list).
check(history.past.length === 8, `one undo step per change (${history.past.length})`);
// The place file keeps what the panel wrote.
const back = new DataModel(); loadPlace(back, JSON.parse(JSON.stringify(savePlace(dm))));
check(back.store.products.find(x => x.id === 123456789).name === 'Bag of Gems' && back.store.badges[0].enabled === false && back.store.passes[0].id === 2001, 'saved in the place file and loaded back');
// Forgetting Play's test purchases and badges, nothing else.
const n = store.forgetTests();
check(n === 2 && ls.has('cs-ds:session:cs-datastore|x') && ls.has('other') && !ls.has('cs-ds:session:cs-badge|1|3001'), `Forget test purchases: Play's purchases and badges go, data stores stay (${n})`);
store.open();
check(!panel.hidden && /data-st-tab="products" class="on"/.test(panel.innerHTML) && /Add product/.test(panel.innerHTML), 'open renders the panel on the Products tab');
store.tab = 'products'; store.render();
check(/value="Bag of Gems"/.test(panel.innerHTML) && /value="123456789"/.test(panel.innerHTML), 'the products tab shows each product\'s fields');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
