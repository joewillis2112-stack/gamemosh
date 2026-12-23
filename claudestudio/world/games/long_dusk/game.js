// The Long Dusk: First Watch. Shows the night that rules.js works out. What's on screen is the watch's own log, chalk marks in
// the air, or really there: the title is painted on the wagon, the sticks you carry are the sticks you picked up.
import { createWorld } from '../../world.js'; import { createControls } from '../../controls.js'; import { createSound } from '../../sound.js'; import { newNight, CARRY, DUSK, FALL, LIFT, END } from './rules.js'; import { mark, onPaper, write, snug, INK_CSS } from '../../../ui/ink.js';

// The 2-bit game's own tune, on a music box somebody left wound up in the wagon.
const BOX = { bpm: 62, tracks: [[.050, 'a4 - c5 - e5 - d5 c5 b4 - g4 - - - . . a4 - c5 - f5 - e5 d5 e5 - - - - - . .'], [.020, 'a3 e4 a4 e4 a3 e4 a4 e4 g3 d4 g4 d4 g3 d4 g4 d4 f3 c4 f4 c4 f3 c4 f4 c4 e3 b3 e4 b3 e3 b3 g#3 b3']] };

// The log. ~~crossed out~~, __underlined__. Several for one thing: the first time, the second, and so on.
const LOG = { // (short: two lines on a phone, and a joke only now and then)
  start: ['The others went for water. Keep the fire going.', 'There are sticks in the grass. Bring some back.'], first: ['One stick. I can carry four.'], full: ['Arms full. Back to the fire.'], fed: ['Good. It will want more after dark.'],
  coming: ['The sky has gone wrong over the hills.'], here: ['That is not just night.'], eyes: ['Something out there. Stare at it. It hates that.'],
  low: ['The fire is low.', 'The fire is low again.', 'The fire and I need to talk.'], embers: ['Embers! Wood, now!'], smother: ['They are at the fire!'],
  touch: ['It took my light. Give it a moment.', 'Touched again. Rude.', 'Did not see that one.', 'I would like to stop being touched.'], 'wagon out': ['The wagon lamp went out. I should relight it.'], 'wagon lit': ['Lit. It looks almost brave.', 'Lit again. We are a team now.'],
  edge: ['Far enough.'], read: ['The stone says: went to check a noise.', 'Not checking any noises tonight.'], lifting: ['It is lifting. ~~I knew it would.~~'],
};
const ACT = { feed: ['feed', 'Feed it'], light: ['lamp', 'Light it'], read: ['stone', 'Read it'] }, CHALK = '#f4e7cd';
const REMARKS = S => S.phase === 'lost' ? (S.t < 90 ? 'Let it go out before the Dark even got going. ~~Not my best.~~ My worst.' : S.touched > 6 ? 'Hard to hold a stick when everything keeps touching you.' : S.t > 240 ? 'So close. The Dark was nearly over. ~~So was I.~~' : 'Let it go out. In my defence it was __dark__.')
  : S.touched === 0 ? 'They came back at first light. Asked was it a quiet night. ~~No.~~ Yes.' : S.touched > 8 ? `Was touched ${S.touched} times and want it in writing that I did not enjoy it.` : S.burnt > 26 ? `Burnt ${S.burnt} sticks. We will be needing a new plain.` : 'Kept it. They came back arguing about whose idea this was. ~~Mine.~~ Not mine.';

export default async function game({ canvas, load, tier, test = false }) {
  const css = document.createElement('style'); css.textContent = INK_CSS; document.head.append(css); const el = (t, c, ...kids) => { const e = document.createElement(t); if (c) e.className = c; e.append(...kids); return e; };
  const ui = el('div', 'ui'), wait = mark('match', { size: 190, color: CHALK, weight: 5, lit: 1, left: 1, live: 1 }); document.body.append(ui); ui.append(el('div', 'load', wait, el('div', 'hand', 'finding a match')));
  let got = 0; const W = await createWorld({ canvas, load: async n => { const r = await load(n); wait.set({ left: Math.max(.05, 1 - ++got / 15) }); return r; }, tier, test }), U = W.U, T = W.T, P = W.A.place, snd = createSound({ box: BOX }); ui.textContent = '';

  // the title, in paint, on the side of the wagon
  try { await Promise.all([document.fonts.load('700 200px "Grenze Gotisch"'), document.fonts.load('60px "La Belle Aurore"')]); } catch { /* (its fallback, then) */ }
  { const c = document.createElement('canvas'); c.width = 2048; c.height = 700; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 700); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = '700 372px "Grenze Gotisch", serif'; x.fillText('The Long Dusk', 1024, 372, 1900); x.fillRect(150, 480, 430, 10); x.fillRect(1468, 480, 430, 10); x.font = '600 168px "Grenze Gotisch", serif'; x.fillText('Land’s End', 1024, 532, 820); x.font = '122px "La Belle Aurore", cursive'; x.save(); x.translate(1240, 660); x.rotate(-.035); x.fillText('or thereabouts', 0, 0); x.restore();
    x.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 2600; i++) { x.globalAlpha = Math.random() * .5; const w = Math.random() * 26; x.fillRect(Math.random() * 2048, Math.random() * 700, w, 1 + Math.random() * 2.4); } x.globalAlpha = 1; x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#000'; x.fillRect(0, 0, 2048, 700); W.paint(c, { at: P.wagon, turn: P.wagon[2], half: 1.46, lo: 1.50, hi: 2.50 }); }

  // paper, chalk and buttons
  const cricket = el('button', 'cricket'), chirp = mark('cricket', { size: 44, color: CHALK, on: 1 }); cricket.append(chirp); cricket.setAttribute('aria-label', 'Sound');
  const strike = el('button', 'strike'), match = mark('match', { size: 92, h: 58, color: '#3a2615', weight: 7, live: 1 }); strike.append(match, el('span', 'hand', 'strike a match'));
  const byLine = el('span', 'hand'), note = el('p', 'print note'), how = el('p', 'print how'), nights = el('span', 'nights'), slip = el('div', 'slip paper', el('div', 'print head', 'First Watch'), el('div', 'print', 'Kept by ', byLine), note, strike, how, nights);
  const said = el('div', 'said print'), say = el('div', 'say paper', said); say.setAttribute('aria-live', 'polite'); const candle = mark('candle', { size: 56, color: CHALK, weight: 5 }), night = el('div', 'night', candle), eye = mark('eye', { size: 74, color: CHALK, weight: 4.4 }), aim = el('div', 'aim', eye);
  const actMark = mark('feed', { size: 64, color: CHALK, weight: 5 }), actRing = mark('ring', { size: 100, color: '#ffb25e', weight: 4.2, seed: 4 }), actWord = el('span', 'print'), act = el('button', 'act', actRing, actMark, actWord), page = el('div', 'page paper');
  ui.append(slip, night, aim, act, cricket, say, page); for (const e of [night, aim, act, page, say]) e.hidden = true; onPaper(slip, { seed: 5, rough: 6 });

  let S, mode = 'title', shown = [], sway = [0, 0, 0, 0], bob = 0, clock = 0, hurt = 0, black = 1, wag = 1.5, count = {}, sayT = 0, queue = [], breath = 5, endAt = 0, last = 0, popped = -9, wide = 0, turnPage = null; const pace = { n: 0, ms: 0 };
  const doIt = () => { if (mode !== 'play') return; if (S.act() === 'feed') U.uFeed.value = U.uTime.value; handle(); };
  const C = createControls(ui, { act: doIt }); act.onclick = doIt; ui.querySelector('.ring').append(mark('ring', { size: 118, color: CHALK, weight: 4, seed: 9 })); ui.querySelector('.ring i').append(mark('boot', { size: 60, color: CHALK, weight: 6 }));
  const best = v => { try { if (v !== undefined) localStorage.setItem('firstwatch:nights', v); return +localStorage.getItem('firstwatch:nights') || 0; } catch { return 0; } }, tallies = (n, o = {}) => { const f = document.createDocumentFragment(); let five; for (let i = 0; i < n; i++) { if (i % 5 === 0) f.append(five = el('span', 'five')); const g = i % 5 === 4, m = mark(g ? 'gate' : 'tally', { w: g ? 44 : 9, h: 30, color: '#241a12', weight: g ? 5 : 10, seed: i + 3, boil: false, pad: 0, ...o }); if (g) m.style.margin = '0 0 0 -42px'; five.append(m); } return f; };
  write(byLine, '~~Pell~~ you', { delay: 900 }); write(note, 'You drew the short stick. Keep the fire lit until the Dark has gone over. Back by morning.', { delay: 1300, pace: 12 });
  how.textContent = C.touch ? 'Left thumb walks, right thumb looks. Push hard to run; the lantern hates it.' : 'W A S D to walk, mouse to look, E to do things. Shift runs; the lantern hates it.'; if (best()) nights.append(tallies(Math.min(20, best())));
  cricket.onclick = () => { const on = !chirp.o.on; chirp.set({ on: on ? 1 : 0 }); snd.mute(!on); try { localStorage.setItem('firstwatch:mute', on ? '' : 1); } catch { /* (for now, then) */ } }; try { if (localStorage.getItem('firstwatch:mute')) cricket.click(); } catch { /* */ }
  const log = key => { const l = LOG[key]; if (!l) return; const n = count[key] = (count[key] || 0) + 1; queue.push(l[key === 'touch' ? (n - 1) % l.length : Math.min(l.length, n) - 1]); if (queue.length > 2) queue.splice(0, queue.length - 2); };
  function begin() { S = newNight({ fire: P.fire, wagon: P.wagon, rand: Math.random }); shown.forEach(s => W.scene.remove(s.m)); shown = []; count = {}; queue = []; sayT = .9; say.hidden = true; mode = 'play'; C.on = true; snd.start(); slip.hidden = page.hidden = true; night.hidden = aim.hidden = false; log('start'); log('start'); U.uFeed.value = -99; black = Math.max(black, .85); C.turn = C.tilt = 0; pace.n = pace.ms = 0; }
  strike.onclick = () => { snd.start(); if (strike.off) return; strike.off = 1; match.set({ lit: 1, left: .9, color: '#3a2615' }); snd.fx('light'); let k = 0; const burn = setInterval(() => { match.set({ left: .9 - ++k * .06 }); if (k > 5) { clearInterval(burn); begin(); strike.off = 0; } }, test ? 1 : 110); }; S = newNight({ fire: P.fire, wagon: P.wagon });

  // the page you fill in afterwards
  function report() {
    const won = S.phase === 'won', line = (name, ...v) => el('div', 'line', el('span', 'print', name), el('span', 'fill', ...v)), circled = (word, on) => { const w = el('span', 'print pick', word); if (on) w.append(mark('ring', { w: word.length * 13 + 34, h: 44, color: '#8f2b16', weight: 6, seed: 6, pad: 0 })); return w; }, many = (n, make, most) => { const f = document.createDocumentFragment(); for (let i = 0; i < Math.min(n, most); i++) f.append(make(i)); if (n > most) f.append(el('span', 'hand', ` and ${n - most} more`)); if (!n) f.append(el('span', 'hand', 'none')); return f; };
    const words = el('div', 'hand remarks'), next = el('button', 'next'), n = won ? best(best() + 1) : best(); next.append(el('span', 'hand', won ? 'another night' : 'try that again'), mark('arrow', { size: 54, color: '#241a12', weight: 7 })); next.onclick = begin; page.textContent = '';
    page.append(el('div', 'print head', 'Report of the Watch'), el('div', 'print tiny', 'to be filled in by whoever is left'), line('The fire was', circled('kept', won), ' ', circled('not kept', !won)), line('Hours', el('span', 'hand', won ? 'all of them' : `${Math.floor(S.t / 60)} min ${Math.floor(S.t % 60)} sec`)), line('Sticks burnt', S.burnt ? tallies(Math.min(40, S.burnt)) : el('span', 'hand', 'none. I know.')),
      line('Stared down', many(S.stared, i => mark('eyes', { w: 34, h: 26, color: '#241a12', weight: 6, seed: i + 2, boil: false, pad: 0 }), C.touch ? 14 : 18)), line('Touched by it', many(S.touched, i => { const m = mark('hand', { size: 34, color: '#241a12bb', weight: 5, seed: i + 5, boil: false, pad: 0 }); m.style.transform = `rotate(${(i * 47) % 70 - 35}deg)`; return m; }, 9)), el('div', 'print', 'Remarks'), words);
    if (n > 1) page.append(line('Nights kept', tallies(Math.min(25, n)))); if (pace.n > 60) page.append(el('div', 'hand small', `ran at ${Math.round(1000 * pace.n / pace.ms)} frames a second, picture ${Math.round(W.scale * 100)}%. someone will ask.`)); page.append(next); page.hidden = false; page.sized = ''; onPaper(page, { seed: won ? 12 : 7, burnt: won ? 0 : .55, rough: 7 }); page.scrollTop = 0; write(words, REMARKS(S), { delay: 900 });
  }

  function handle() { for (const e of S.events.splice(0)) {
    const n = e.name; if (n === 'stick') { snd.fx('stick'); if (e.n === 1 && !count.first) log('first'); if (e.n === CARRY && !count.full) log('full'); } if (n === 'feed') { snd.fx('feed'); if (!count.fed && S.dark < .3) log('fed'); } if (n === 'coming') { log(n); snd.fx('dark'); } if (['here', 'eyes', 'low', 'embers', 'smother', 'edge', 'read'].includes(n) && !(n === 'smother' && count[n]) && !(n === 'low' && count[n] > 2)) log(n);
    if (n === 'fled') { snd.fx('fled', e); popped = clock; } if (n === 'touch') { snd.fx('touch'); hurt = 1; log(n); } if (n === 'wagon out') { log(n); snd.fx('out', { x: S.lampAt[0], y: S.lampAt[1] }); } if (n === 'wagon lit') { log(n); snd.fx('light'); } if (n === 'lifting') { log(n); snd.fx('lift'); }
    if (n === 'won' || n === 'lost') { mode = 'end'; endAt = clock + (n === 'won' ? 3.2 : 2.6); C.on = false; C.release(); if (n === 'lost') snd.fx('lost'); }
  } }
  const flick = (t, s) => 1 + .10 * Math.sin(t * 9.1 + s) + .07 * Math.sin(t * 17.3 + s * 2) + .05 * Math.sin(t * 31.7 + s * 3), lerp = (a, b, k) => a + (b - a) * k, v3 = new T.Vector3(), m4 = new T.Matrix4(), m5 = new T.Matrix4(), hold = [];
  // the sticks in the crook of your arm, low on the left: [across and up the view, 0 the middle to 1 the edge; turn, tilt]
  const ARM = [[-.66, -.92, 1.02, .10], [-.60, -.80, 1.25, -.06], [-.74, -.72, .92, .16], [-.56, -.66, 1.12, .04]];

  function frame(dt, input) {
    clock += dt; const p = S.p, D = S.dark, t = U.uTime.value; let walk = 0;
    if (mode === 'play') { const i = input || C.read(dt); p.turn += i.turn || 0; p.tilt = Math.max(-1.2, Math.min(1.1, p.tilt + (i.tilt || 0))); const vx = p.vx, vy = p.vy; S.step(dt, i); handle(); walk = Math.hypot(p.vx, p.vy);
      const ax = (p.vx - vx) / Math.max(dt, .004), ay = (p.vy - vy) / Math.max(dt, .004); for (const [k, a] of [[0, ax], [1, ay]]) { sway[k + 2] += (-sway[k] * 38 - sway[k + 2] * 2.2 - a * .9) * dt; sway[k] = Math.max(-.7, Math.min(.7, sway[k] + sway[k + 2] * dt)); }
      if (walk > .4) { const was = Math.floor(bob / Math.PI); bob += dt * (p.run ? 11 : 7.4); if (Math.floor(bob / Math.PI) !== was) snd.fx('step', { run: p.run }); }
      breath -= dt; const near = S.eyes.filter(e => e.flee <= 0 && e.d < 7).sort((a, b) => a.d - b.d)[0]; if (breath < 0) { breath = 2.6 + Math.random() * 3; if (near) snd.fx('breath', near); }
    } else if (mode === 'end') { S.step(dt, { x: 0, y: 0 }); if (clock > endAt && page.hidden) { queue = []; say.hidden = night.hidden = aim.hidden = act.hidden = true; report(); } }
    black += ((mode === 'end' && S.phase === 'lost' ? .72 : 0) - black) * Math.min(1, dt * 1.4); hurt = Math.max(0, hurt - dt * .7);

    // where you stand; or, before that, in front of the wagon with its name on it
    const tall = W.camera.aspect < 1;
    if (mode === 'title') { const s = Math.sin(clock * .09), x = tall ? 1.95 + s * .25 : 1.9 + s * .5, y = tall ? -6.6 : -6.6 + s * .12; W.look(x, y, W.height(x, y) + 1.6, Math.atan2((tall ? -1.0 : -2.55) - x, 1.2 - y), tall ? -.17 : .03); U.uLan.value.w = 0; W.lantern.visible = W.staff.visible = false; }
    else {
      const up = 1.62 + Math.abs(Math.sin(bob)) * .035 * Math.min(1, walk / 2), z = W.height(p.x, p.y) + up; W.look(p.x, p.y, z, p.turn, p.tilt, Math.sin(bob) * .004 * walk); W.lantern.visible = W.staff.visible = true;
      // the staff leans in from the right, the lantern hangs from its hook and swings as you walk
      const fw = .66, half = Math.tan(W.camera.fov * Math.PI / 360) * W.camera.aspect, rt = Math.min(.46, fw * half * (tall ? .92 : .80)), c = Math.cos(p.turn), s = Math.sin(p.turn), k = p.tilt * .55, hx = p.x + s * fw + c * rt, hy = p.y + c * fw - s * rt, hz = z - (tall ? .30 : .20) + k * .5 + Math.sin(bob * 2) * .008 * Math.min(1, walk / 2);
      m4.makeRotationZ(-p.turn).multiply(m5.makeRotationY(.10)).multiply(m5.makeRotationX(-.16)).setPosition(hx, hy, hz); W.staff.at.copy(m4); v3.set(-.115, 0, .172).applyMatrix4(m4); const l = p.lamp * flick(t, 5) * (hurt > .8 ? .2 : 1);
      W.lantern.at.makeRotationFromEuler(new T.Euler(sway[1] * 1 + Math.sin(t * 1.3) * .015, -sway[0] + Math.sin(t * 1.7) * .012, -p.turn + .5)).multiply(m5.makeTranslation(0, 0, -.335)).setPosition(v3.x + sway[0] * .33, v3.y + sway[1] * .33, v3.z - .335 * Math.cos(sway[0]) * Math.cos(sway[1]));
      const e = W.lantern.at.elements; W.flameAt.set(e[12] + e[8] * .088, e[13] + e[9] * .088, e[14] + e[10] * .088); U.uLan.value.set(W.flameAt.x, W.flameAt.y, W.flameAt.z, l * (7 + 25 * D)); const g = W.lightAt(p.x, p.y); W.lantern.light.set(...g); W.staff.light.set(...g);
      // what's under your arm
      if (!hold.length) for (let i = 0; i < CARRY; i++) { const m = W.stick(i, 0, 0); m.up = 0; hold.push(m); }
      hold.forEach((m, i) => { const on = i < p.carry.length; m.up += ((on ? 1 : 0) - m.up) * Math.min(1, dt * 7); m.visible = m.up > .03; if (!m.visible) return; const [r, d, tn, tl] = ARM[i], a = .78, tv = Math.tan(W.camera.fov * Math.PI / 360), sz = tall ? .30 : .44, rr = r * a * half, dn = a * (d * tv + Math.tan(p.tilt) * .9) - (1 - m.up) * .4 + Math.sin(bob * 2 + i) * .007 * Math.min(1, walk / 2); m.at.makeRotationZ(-p.turn - tn).multiply(m5.makeRotationX(tl)).scale(v3.set(sz, sz, sz)).setPosition(p.x + s * a + c * rr, p.y + c * a - s * rr, z + dn); m.light.set(...g); m.mark.value = 0; });
    }
    if (mode !== 'play') hold.forEach(m => { m.visible = false; });
    // the night
    const fire = S.level * flick(t, 0) * (S.embers ? .12 : 1) + (S.embers && S.phase === 'play' ? .05 : 0); U.uLevel.value = S.level; U.uFire.value = fire * 1.25; U.uMix.value = D; U.uSky.value = lerp(1, .060, D); { const g = mode === 'title' ? .8 : Math.max(0, 1 - S.t / (DUSK + FALL * .4)); U.uDay.value.set(lerp(1, 1.75, g), lerp(1, 1.16, g), lerp(1, .70, g)); U.uSky.value *= lerp(1, 1.5, g); } U.uFog.value = lerp(.004, .030 + .012 * Math.sin(clock * .21), D); W.last.ex.value = 2 ** P.EXPOSURE * lerp(1, 1.75, D); W.last.black.value = black; W.last.hurt.value = hurt;
    wag = lerp(wag, S.wagLit ? lerp(mode === 'title' ? 4 : 2.8, 2.3, D) : 0, Math.min(1, dt * (S.wagLit ? 1.5 : 6))); U.uWag.value = wag * flick(t * .6, 9);
    W.eyes.length = 0; for (const e of S.eyes) { const gone = e.flee > 0 ? Math.max(0, e.flee - 4) * .5 : 1; W.eyes.push({ p: [e.x, e.y, W.height(e.x, e.y) + .52 * e.size + .04 * Math.sin(t * 1.1 + e.seed)], open: e.blink < 0 ? .03 : Math.min(1.1, .72 + e.stare * .5), shine: (e.flee > 0 ? 0 : 1) * Math.min(1, .16 + 5 * p.lamp / (1 + e.d * e.d * .05) * .2 + (e.looked ? .25 : 0)), seen: Math.min(1, gone) * Math.min(1, D * 1.4), size: e.size, seed: e.seed }); }
    // sticks on the ground
    for (let i = shown.length; i--;) if (!S.sticks.includes(shown[i].s)) { W.scene.remove(shown[i].m); shown[i].m.material.dispose(); shown.splice(i, 1); } for (const s of S.sticks) if (!shown.some(o => o.s === s)) { const m = W.stick(s.kind, s.x, s.y); m.place(s.x, s.y, W.height(s.x, s.y) + .10, s.turn, .1, 1.05); shown.push({ s, m }); } for (const o of shown) o.m.mark.value = (.55 + .45 * Math.sin(clock * 2.4 + o.s.id * 9)) * Math.max(0, 1 - Math.hypot(o.s.x - p.x, o.s.y - p.y) / 9) * lerp(1, .8, D);
    snd.set(mode === 'title' ? { x: 0, y: -4, turn: 0 } : p, { fire: Math.min(1, fire), dark: D, fx: S.fire[0], fy: S.fire[1], quiet: S.eyes.length ? 1 : 0, box: mode === 'title' ? 0 : S.phase === 'won' ? 1 : S.phase === 'lost' ? 0 : D < .97 ? 1 - D * .55 : 0, slow: S.phase === 'won' ? 0 : D, bx: S.lampAt[0], by: S.lampAt[1] });
    // chalk and paper
    if (mode === 'play') {
      const a = S.aim, pop = clock - popped < .5; wide += ((pop ? 1.25 : a ? (a.on ? 1 : .55) : 0) - wide) * Math.min(1, dt * 12); eye.set({ open: Math.round(wide * 10) / 10, fill: pop ? 1 : a && a.on ? Math.round(a.k * 12) / 12 : 0 }); aim.classList.toggle('idle', !a && !pop); aim.classList.toggle('pop', pop); C.sense = a ? (a.on ? .5 : .75) : 1; // (and your aim steadies near one)
      candle.set({ left: Math.max(.04, Math.round((1 - S.t / END) * 60) / 60), lit: S.p.out > 0 ? 0 : 1 }); const near = S.near(); act.hidden = !near; if (near && act.dataset.on !== near) { act.dataset.on = near; actMark.set({ shape: ACT[near][0] }); actWord.textContent = ACT[near][1]; act.setAttribute('aria-label', ACT[near][1]); act.dataset.key = C.touch ? '' : 'E'; }
      sayT -= dt; if (sayT <= 0) { const s = queue.shift(); if (s) { say.hidden = false; say.classList.remove('off'); say.style.setProperty('--tilt', '0deg'); const ms = write(said, s, { pace: 12, even: 1 }); snug(say, said); say.style.setProperty('--tilt', (Math.random() * 1.4 - .7).toFixed(1) + 'deg'); say.sized = ''; onPaper(say, { seed: 3 + s.length % 5, rough: 2.6, mug: 0 }); sayT = ms / 1000 + 1.7 + s.length * .02; } else { say.classList.add('off'); sayT = .25; } } ui.style.setProperty('--lum', lerp(1, .74, D).toFixed(2));
    }
    W.render(dt);
  }
  const G = { W, frame, begin, report, C, snd, get S() { return S; }, get mode() { return mode; }, set mode(m) { mode = m; } };
  if (!test) { const loop = now => { const ms = now - last; last = now; if (document.visibilityState === 'visible') { frame(Math.min(.05, ms / 1000 || .016)); W.pace(ms); if (ms < 500 && mode === 'play') { pace.n++; pace.ms += ms; } } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  return G;
}
