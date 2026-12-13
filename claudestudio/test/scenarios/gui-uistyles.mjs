// UI styling drawn (web/uistyles.js, runtime/gui.js; places/uistyles-lab.luau), desktop and phone:
// - a card takes its colour (a sheet token), size and rounded corners (a phantom UICorner) from the sheet; the layout
//   uses the styled size; its script still reads the defaults, GetStyled the styles;
// - a label's text takes the accent token; one whose script set its colour keeps it;
// - desktop: hovering the button turns it to the accent over half a second (linear), and back when the mouse leaves.
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, box, luau, logs } = helpers(t);
  await t.waitLog('styles lab ready');
  await t.sim(30);
  await t.eval(() => window.studio.gui.fontsReady());
  await t.sim(2);
  const el = (name, part) => t.eval(([n, part]) => {
    const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui');
    const find = i => { for (const c of i.children) { if (c.props.Name === n) return c; const r = find(c); if (r) return r; } return null; };
    const inst = find(pg), e = inst && S.gui.els.get(inst);
    if (!e) return null;
    const node = part === 'text' ? (e.el.querySelector('span') || e.el) : e.el, cs = getComputedStyle(node);
    return { bg: cs.backgroundColor, color: cs.color, radius: cs.borderRadius };
  }, [name, part]);
  const rgb = s => (/rgba?\(([^)]+)\)/.exec(s || '') || [, ''])[1].split(',').slice(0, 3).map(Number);
  const near = (a, b, tol = 3) => a.length === 3 && a.every((v, i) => Math.abs(v - b[i]) <= tol);

  const card = await el('Card'), cb = await box('Card');
  check(card && near(rgb(card.bg), [246, 241, 232]) && card.radius === '18px', `the card: the sheet's paper colour (a token) and an 18 px phantom UICorner (${card && card.bg}, ${card && card.radius})`);
  check(cb && cb.w === 220 && cb.h === 90, `the layout uses the styled size (${cb && cb.w}x${cb && cb.h})`);
  await luau(`local c = game.Players.LocalPlayer.PlayerGui.Styled.Card
    print("card", c.Size == Instance.new("Frame").Size, "|", c:GetStyled("Size"), "|", c.BackgroundColor3 == Instance.new("Frame").BackgroundColor3, #c:GetChildren())`);
  const cl = logs().find(l => l.startsWith('card'));
  check(cl === 'card true | {0, 220}, {0, 90} | true 0', `its script reads the defaults and no UICorner child; GetStyled the styles (${cl})`);
  const note = await el('Note', 'text'), own = await el('Own', 'text');
  check(near(rgb(note.color), [240, 96, 72]) && near(rgb(own.color), [20, 120, 220]), `a label in the accent; one whose script set its colour keeps it (${note.color}, ${own.color})`);

  const idle = [60, 60, 70], accent = [240, 96, 72];
  const go = await el('Go');
  check(near(rgb(go.bg), idle), `the button at rest (${go.bg})`);
  if (!t.variant.includes('phone')) {
    const b = await box('Go');
    await t.page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
    await t.sim(2); // (the hover is seen at a layout; the styles follow on the next frame)
    await t.sim(15); // a quarter of a second into the transition
    const mid = rgb((await el('Go')).bg), want = idle.map((v, i) => v + (accent[i] - v) * (15 / 30));
    check(near(mid, want, 12), `hovered: halfway to the accent a quarter of a second in (${mid}; about ${want.map(Math.round)})`);
    await t.sim(30);
    check(near(rgb((await el('Go')).bg), accent), `then the accent (${(await el('Go')).bg})`);
    await t.page.mouse.move(5, 5);
    await t.sim(40);
    check(near(rgb((await el('Go')).bg), idle), `the mouse gone: back at rest (${(await el('Go')).bg})`);
  }
  done();
}
