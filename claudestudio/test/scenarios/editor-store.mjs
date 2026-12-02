// The editor's Store panel (web/editor/store.js), with real clicks, taps and typing: the Toolbox's Store button opens
// it in the Toolbox's place (the Toolbox button stays lit; the toolbar keeps its width); Add product makes one; its name and price typed in change the place's store, each an undo step; the Badges
// tab adds a badge; Remove and undo; a golden of the panel (the place file's side: test/store.test.mjs).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const E = (fn, arg) => t.eval(fn, arg);
  const phone = await E(() => matchMedia('(max-width:760px)').matches);
  const btn = async sel => { if (phone) await t.page.tap(sel); else await t.page.click(sel); await E(() => window.editor.frames(1)); };
  const type = async (sel, text) => { await btn(sel); await t.page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A'); await t.page.keyboard.type(text); await t.page.keyboard.press('Tab'); await E(() => window.editor.frames(1)); };
  const st = () => E(() => { const ed = window.editor, s = ed.dm.store; return { open: !document.getElementById('store').hidden, toolbox: !document.getElementById('toolbox').hidden, products: s.products.map(p => [p.id, p.name, p.price]), badges: s.badges.map(b => [b.id, b.name, b.enabled]), steps: ed.commands.history.past.length, on: document.querySelector('[data-act=toolbox]').classList.contains('on') }; });
  await btn('[data-act=toolbox]');
  await btn('[data-tb-store]');
  let s = await st();
  check(s.open && !s.toolbox && s.on && !s.products.length, `the Toolbox's Store button opens the Store in its place, the Toolbox button lit, no products yet (${JSON.stringify(s)})`);
  await btn('[data-st-add]');
  s = await st();
  check(s.products.length === 1 && s.products[0][0] === 1001, `Add product: product 1001 (${JSON.stringify(s.products)})`);
  const steps0 = s.steps;
  await type('[data-st-field=name]', 'Bag of Gems');
  await type('[data-st-field=price]', '25');
  s = await st();
  check(s.products[0][1] === 'Bag of Gems' && s.products[0][2] === 25 && s.steps === steps0 + 2, `typing a name and a price: two undo steps (${JSON.stringify(s.products)}, ${s.steps - steps0})`);
  if (t.shot) await t.golden('editor-store');
  await btn('[data-st-tab=badges]');
  await btn('[data-st-add]');
  await btn('[data-st-field=enabled]');
  s = await st();
  check(s.badges.length === 1 && s.badges[0][2] === false, `the Badges tab: a badge added and disabled (${JSON.stringify(s.badges)})`);
  await btn('[data-st-remove]');
  const removed = (await st()).badges.length;
  await btn('[data-act=undo]');
  s = await st();
  check(removed === 0 && s.badges.length === 1, `Remove, then Undo brings it back (${removed} -> ${s.badges.length})`);
  await btn('[data-st-back]');
  s = await st();
  check(!s.open && s.toolbox && s.on, `‹ goes back to the Toolbox (${JSON.stringify({ open: s.open, toolbox: s.toolbox })})`);
  await btn('[data-tb-store]');
  await btn('[data-st-close]');
  s = await st();
  check(!s.open && !s.toolbox && !s.on, 'the close button closes it, and the Toolbox button goes dark');
  if (fail.length) throw new Error(fail.length + ' failed');
}
