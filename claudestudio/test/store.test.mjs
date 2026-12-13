// The editor's Store panel (web/editor/store.js): adding, editing and removing the place's products, passes, badges and
// subscriptions (string ids),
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
// Subscriptions: string ids ("EXP-1"), a price; an id must be a name not already used; the place file keeps them, and
// MarketplaceService finds them by that id.
const s1 = store.add('subscriptions'), s2 = store.add('subscriptions');
check(s1 === 'EXP-1' && s2 === 'EXP-2' && dm.store.subscriptions[0].price === 10, `Add subscription: EXP-1, EXP-2, with a price (${s1}, ${s2})`);
store.tab = 'subscriptions';
store.edit('EXP-1', 'id', ' EXP-777 ', 'subscriptions'); store.edit('EXP-777', 'name', 'VIP "Club"', 'subscriptions');
check(dm.store.subscriptions[0].id === 'EXP-777' && !store.edit('EXP-2', 'id', 'EXP-777', 'subscriptions') && !store.edit('EXP-2', 'id', '  ', 'subscriptions'), `a subscription id: trimmed; a used or empty one refused (${dm.store.subscriptions.map(x => x.id)})`);
store.render();
check(/data-st-tab="subscriptions" class="on"/.test(panel.innerHTML) && /value="EXP-777" type="text"|type="text" value="EXP-777"/.test(panel.innerHTML) && /VIP &quot;Club&quot;/.test(panel.innerHTML), 'the subscriptions tab shows text ids and escapes names');
store.remove(store.idFrom('EXP-2'));
check(dm.store.subscriptions.length === 1, 'Remove a subscription by its string id');
const back2 = new DataModel(); loadPlace(back2, JSON.parse(JSON.stringify(savePlace(dm))));
check(back2.store.subscriptions[0].id === 'EXP-777' && back2.store.subscriptions[0].name === 'VIP "Club"', 'subscriptions saved in the place file and loaded back');
// Configs: keys ("Key1"), values typed as JSON or text; the place file keeps them.
const k1 = store.add('configs');
store.tab = 'configs';
store.edit(k1, 'id', 'MaxPlayers', 'configs'); store.edit('MaxPlayers', 'value', '12', 'configs');
const k2 = store.add('configs'); store.edit(k2, 'value', 'hello there', 'configs');
const k3 = store.add('configs'); store.edit(k3, 'value', '{"speed": 2, "on": true}', 'configs');
const cv = Object.fromEntries(dm.store.configs.map(c => [c.id, c.value]));
check(cv.MaxPlayers === 12 && cv[k2] === 'hello there' && cv[k3].speed === 2 && cv[k3].on === true && k2 === 'Key1', `Configs: keys, and values as numbers, text and JSON (${JSON.stringify(cv)})`);
store.render();
check(/value="MaxPlayers"/.test(panel.innerHTML) && /value="12"/.test(panel.innerHTML) && /value="hello there"/.test(panel.innerHTML) && !/data-st-field="price"/.test(panel.innerHTML), 'the configs tab shows keys and values, no prices');
const back3 = new DataModel(); loadPlace(back3, JSON.parse(JSON.stringify(savePlace(dm))));
check(JSON.stringify(back3.store.configs.map(c => [c.id, c.value])) === JSON.stringify(dm.store.configs.map(c => [c.id, c.value])), 'configs saved in the place file and loaded back');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
