// The Long Dusk. The day's rules are in day(), the pictures' in the painters, the words in words.js.
import { NAMES, STOPS, ILLS, EVENTS, EPITAPHS, RUMOURS, KEEPERS, MAP, PLACES, WAITING, MOURN } from './words.js'; import { face } from '../../faces.js';

export const GOODS = [['oil', 'Lamp oil', 10, 5, 140], ['food', 'Food', 25, 4, 500], ['parts', 'Spare wheel', 1, 8, 5], ['meds', 'Medicine', 1, 7, 6], ['mules', 'A third mule', 1, 22, 3]];
const PACE = ['Easy', 'Steady', 'Hard'], RATION = ['Thin', 'Plain', 'Full'], LIGHT = ['Low', 'Bright'];

export default async function game(P, data, rand = Math.random) {
  const rnd = (a, b) => a + rand() * (b - a), int = (a, b) => Math.floor(rnd(a, b + 1)), any = l => l[Math.floor(rand() * l.length)];
  let S, scene = null, words = [], typed = 0, moving = false, weather = 'clear', scroll = 0;
  Object.assign(P.sounds, {
    step: [['noise', 200, 0, .04, .05]], bad: [['half', 'e3', 0, .14, .2], ['half', 'eb3', .13, .14, .2], ['half', 'd3', .26, .34, .2]], good: [['pulse', 'g4', 0, .08, .16], ['pulse', 'b4', .08, .08, .16], ['pulse', 'e5', .16, .2, .16]],
    moth: [['thin', 'b5', 0, .05, .16, 500], ['thin', 'f#6', .05, .09, .12, 300]], miss: [['noise', 700, 0, .05, .06]], splash: [['noise', 900, 0, .5, .2, -800]], coin: [['thin', 'b5', 0, .05, .16], ['thin', 'e6', .05, .2, .16]],
    toll: [['tri', 'a2', 0, 1.6, .5], ['tri', 'e3', 0, 1.2, .2], ['thin', 'a4', 0, .8, .05]], light: [['noise', 300, 0, 1.4, .16, 1500], ['tri', 'a3', .2, 1, .3], ['tri', 'c#4', .4, 1, .3], ['tri', 'e4', .6, 1.4, .3], ['pulse', 'a4', .8, 1.6, .12]],
  });
  const TUNES = {
    title: { bpm: 84, tracks: [['pulse', .07, 'a4 - c5 - e5 - d5 c5 b4 - g4 - - - . . a4 - c5 - f5 - e5 d5 e5 - - - - - . .'], ['thin', .035, 'a3 e4 a4 e4 a3 e4 a4 e4 g3 d4 g4 d4 g3 d4 g4 d4 f3 c4 f4 c4 f3 c4 f4 c4 e3 b3 e4 b3 e3 b3 g#3 b3'], ['tri', .26, 'a2 - - - - - . . g2 - - - - - . . f2 - - - - - . . e2 - - - - - . .']] },
    road: { bpm: 104, tracks: [['pulse', .06, 'e4 . g4 a4 - . g4 e4 d4 - . . e4 . . . e4 . g4 a4 - . c5 b4 a4 - - . . . . .'], ['tri', .24, 'a2 . e2 . a2 . e2 . g2 . d2 . g2 . d2 . f2 . c3 . f2 . c3 . e2 . b2 . e2 . b2 .'], ['noise', .03, '. . x . . . x . . . x . . . x x']] },
    grave: { bpm: 60, tracks: [['pulse', .06, 'a4 - - g4 e4 - - - f4 - - e4 d4 - - -'], ['tri', .24, 'a2 - - - c3 - - - d3 - - - e2 - - -']] },
    dawn: { bpm: 96, tracks: [['pulse', .08, 'a4 - c#5 - e5 - a5 - g#5 - e5 - f#5 - - - d5 - f#5 - a5 - b5 a5 e5 - - - - - . .'], ['thin', .04, 'a3 c#4 e4 a4 a3 c#4 e4 a4 e3 g#3 b3 e4 f#3 a3 c#4 f#4 d3 f#3 a3 d4 d3 f#3 a3 d4 a3 c#4 e4 a4 e3 g#3 b3 e4'], ['tri', .26, 'a2 - - - a2 - - - e2 - - - f#2 - - - d2 - - - d2 - - - a2 - - - e2 - - -']] },
  };

  // ---- the state
  const alive = () => S.crew.filter(c => c.hp > 0), here = () => STOPS[S.stop], region = () => (STOPS[S.stop].pal === 'late' || STOPS[S.stop].pal === 'dusk') ? null : STOPS[S.stop].pal;
  const darkness = () => Math.min(1, S.day / 80), sky = () => region() || (S.day > 62 ? 'night' : S.day > 34 ? 'late' : 'dusk');
  const add = (k, v) => { S[k] = Math.max(0, Math.min((GOODS.find(g => g[0] === k) || [])[4] || 999, S[k] + v)); };
  const fill = (s, a, b) => s.replace(/\{a\}self/g, 'their way').replace(/\{a\}/g, a?.name).replace(/\{b\}/g, b?.name);
  const hurt = (c, n, why) => { c.hp = Math.max(0, Math.min(100, c.hp - n)); if (!c.hp && !c.why) c.why = why; };

  // ---- painters
  const hillsAt = [[.021, 26, 60, 9], [.05, 8, 83, 4]].map(([f, a, y, s]) => x => y + a * .5 * (Math.sin(x * f + s) + .5 * Math.sin(x * f * 2.3 + s * 2) + .3 * Math.sin(x * f * 5.1 + s)));
  // A mule: a drawn body over four worked-out legs. A walk is four beats, each leg a quarter behind the last; a foot is on the
  // ground for most of its turn, sliding back as the road does, then lifts and swings through. Far legs are a shade lighter.
  const MULE = ['.......................0...0......', '.......................00.00......', '.......................00.00......', '......................222220......', '.....................20000002.....', '....................2000000002....', '...................200000030002...', '..................2000000000000...', '.................20000000.00000...', '...2222222222222200000000...000...', '..2000000110000000000000..........', '.20000000110000000000000..........', '0.000000011000000000000...........', '0.00000001100000000000............', '0.00000001100000000000............', '0..000000110000000000.............', '0...0000011000000000..............', '.....0000.......0000..............'];
  function leg(x, top, ground, u, fore, c) {
    u -= Math.floor(u); const down = u < .64, s = down ? 1 - 2 * u / .64 : -1 + 2 * (u - .64) / .36, fx = x + s * 5, fy = ground - (down ? 0 : Math.sin((u - .64) / .36 * Math.PI) * 3.2), h = ground - top, mx = (x + fx) / 2, bend = down ? .7 : 2.6, kx = Math.round(mx + (fore ? bend : -bend)), ky = Math.round(top + h * .52 - (down ? 0 : 1));
    for (const o of [0, 1]) P.line(x + o, top, kx + o, ky, c); if (c === 0) P.line(x + 2, top, kx + 1, ky - 1, c); P.line(kx, ky, Math.round(fx), Math.round(fy) - 1, c); if (c === 0) P.line(kx + 1, ky, Math.round(fx) + 1, Math.round(fy) - 1, c); P.rect(Math.round(fx), Math.round(fy) - 1, 3, 2, c);
  }
  function mule(x, y, t, go) {
    const u = go ? t / 6.283 : 0, still = [.30, .38, .27, .35], ph = go ? [u, u + .5, u + .25, u + .75] : still, bob = go ? Math.round(Math.abs(Math.sin(t)) * .8) : 0, top = y + 6 - bob, g = y + 20;
    leg(x + 6, top, g, ph[1], false, 1); leg(x + 18, top, g, ph[3], true, 1); P.spr(MULE, x - 1, y - 11 - bob); leg(x + 4, top, g, ph[0], false, 0); leg(x + 16, top, g, ph[2], true, 0);
    if (go && Math.sin(t * .23 + x) > .93) P.px(x + 25, y - 10 - bob, 2); // an ear turns
  }
  function wheel(cx, cy, r, a) { for (const k of [r, r - 1]) P.ring(cx, cy, k, k === r ? 0 : 1); for (let i = 0; i < 8; i++) P.line(cx, cy, cx + Math.cos(a + i * .785) * (r - 1), cy + Math.sin(a + i * .785) * (r - 1), i % 2 ? 1 : 0); P.disc(cx, cy, 1, 2); }
  function road(t) {
    const d = darkness(), hz = 76, sx = 146, sy = 46 + d * 34, glow = region() === 'woods' ? -.5 : 0;
    P.dither(0, 0, 192, hz + 16, (x, y) => { const r = Math.hypot((x - sx) * .8, y - sy); return glow + 3.1 - d * .8 - r / 46 - Math.max(0, (hz - y) / 90); });
    P.disc(sx, Math.round(sy), 11, 3);
    hillsAt.forEach((f, i) => { const s = scroll * (.12 + i * .22); for (let x = 0; x < 192; x++) { const y = f(x + s) | 0; for (let j = y; j < 96; j++) P.shade(x, j, (i ? .62 : 1.05) + (j === y ? .8 - i * .3 : 0)); } });
    if (region() === 'woods') for (let i = 0; i < 9; i++) { const x = ((i * 53 - scroll * .6) % 240 + 240) % 240 - 24; for (let k = 0; k < 34; k++) { const w = (k % 9) * .9 + k * .18; P.rect(x - w, 36 + k * 1.6, w * 2 + 1, 2, 0); } }
    P.dither(0, 88, 192, 24, (x, y) => (region() === 'snow' || region() === 'salt' ? 2.3 : 1.42) - (y - 88) * .035 + (((x + (scroll | 0)) * 7 + y * 13) % 31 === 0 ? 1 : 0) + Math.max(0, 1.3 - Math.hypot(x - 74, (y - 96) * 2) / 34) * (S.light + .6));
    if (region() === 'marsh') for (let y = 98; y < 112; y += 3) for (let x = 0; x < 192; x++) if (Math.sin((x + scroll) * .13 + y) > .5) P.px(x, y, 2);
    for (let i = 0; i < 13; i++) { const x = ((i * 47 + (i * i * 13) % 29 - scroll) % 224 + 224) % 224 - 16, y = 98 + (i * 5) % 12; for (const o of [-2, 0, 2]) P.line(x, y, x + o, y - 3 - (i % 3), region() === 'snow' ? 1 : 0); }
    if (weather === 'fog') P.dither(0, 52, 192, 48, (x, y) => { const v = P.get(x, y), a = .5 + .5 * Math.sin(x * .04 + t * .5 + y * .2); return v + (1.9 - v) * a * .75 * Math.min(1, (y - 52) / 14); }); // behind the wagon, never over it
    const bob = moving ? Math.round(Math.sin(t * 9) * .5) : 0, wx = 28, wy = 52 + bob;
    for (let i = Math.min(3, S.mules) - 1; i >= 0; i--) mule(104 + i * 25 + (i === 2 ? -10 : 0), 84 - (i === 2 ? 3 : 0), (moving ? t * 8 : 0) + i * 1.7, moving);
    P.line(wx + 58, 90, 108, 88, 0);
    P.img('wagon', wx, wy); P.rect(wx + 7, wy + 24, 51, 11, 0); P.rect(wx + 7, wy + 24, 51, 1, 2); for (const k of [28, 31]) P.rect(wx + 8, wy + k, 49, 1, 1); for (const k of [7, 24, 41, 57]) P.rect(wx + k, wy + 24, 1, 11, 0); P.rect(wx + 9, wy + 36, 46, 1, 0); wheel(wx + 15, 93, 11, scroll / 11); wheel(wx + 49, 95, 9, scroll / 9);
    const f = S.light ? 5 : 3; P.disc(wx + 64, wy + 15, f + Math.round(Math.sin(t * 13) * .6), 2.5); P.disc(wx + 64, wy + 15, 2, 3);
    if (weather === 'rain') for (let i = 0; i < 50; i++) { const x = (i * 37 + t * 60) % 200, y = (i * 61 + t * 240) % 112; P.line(x, y, x - 2, y + 5, 2); }
    if (weather === 'snow') for (let i = 0; i < 60; i++) P.px((i * 37 + t * 30 + Math.sin(t + i) * 6) % 192, (i * 61 + t * 34) % 112, 3);
    if (weather === 'fog') P.dither(0, 100, 192, 12, (x, y) => { const v = P.get(x, y); return v + (2 - v) * .55 * Math.max(0, Math.sin(x * .05 + t * .7 + y * .3)); }); // a wisp in front
  }
  const ICONS = { oil: ['..3..', '.33..', '.323.', '32223', '32123', '.333.'], food: ['.22..', '2332.', '23332', '23332', '.222.', '.....'], parts: ['.222.', '2.2.2', '22322', '2.2.2', '.222.', '.....'], coin: ['.33..', '3223.', '3233.', '3223.', '.33..', '.....'], meds: ['.33..', '.22..', '3223.', '3113.', '3113.', '.33..'] };
  function strip() {
    P.rect(0, 112, 192, 13, 1); P.rect(0, 112, 192, 1, 0);
    let x = 5; for (const k of ['oil', 'food', 'parts', 'meds', 'coin']) { P.spr(ICONS[k], x, 116); x = P.text(Math.floor(S[k]), x + 7, 112, { c: k === 'oil' && S.oil < 16 && P.frame % 40 < 20 ? 2 : 3 }) + 5; }
    P.text(`Day ${S.day}`, 188, 112, { align: 'right' });
  }
  // The crew, as they are: well, worried, ill, or a stone. What ails them is written under the row.
  const mood = c => c.hp <= 0 ? 'gone' : c.ill ? 'ill' : c.hp < 45 ? 'poor' : c.hp > 88 ? 'glad' : 'well';
  function crewRow(y, o = {}) {
    const t = P.t / 1000, F = S.crew.map(c => P.width(c.name) > 50 ? 'small' : 'body'), W = S.crew.map((c, i) => P.width(c.name, F[i])), X = S.crew.map((c, i) => 22 + i * 37);
    for (let n = 0; n < 12; n++) X.forEach((x, i) => { X[i] = Math.max(W[i] / 2 + 1, Math.min(191 - W[i] / 2, x)); if (i) { const over = X[i - 1] + W[i - 1] / 2 + 5 - (X[i] - W[i] / 2); if (over > 0) { X[i - 1] -= over / 2; X[i] += over / 2; } } }); // long names lean on short ones
    S.crew.forEach((c, i) => {
      const x = 4 + i * 37, up = o.pick === i ? Math.round(Math.abs(Math.sin(t * 6)) * 2) : 0; P.dither(x + 2, y, 32, 25, (a, b) => .15 + (b - y) / 25 * .75 + (o.pick === i ? .5 : 0)); face(P, c.name, x + 7, y + 1 - up, { mood: o.mood && c.hp > 0 ? o.mood : mood(c), t: t + i * 1.7 }); P.rect(x + 2, y + 25, 32, 1, c.hp > 0 ? 2 : 1);
      P.text(c.name, Math.round(X[i]), y + 26 + (F[i] === 'small' ? 3 : 0), { font: F[i], align: 'center', c: c.hp > 0 ? 3 : 1 }); if (!o.bare && c.hp > 0) { P.rect(x + 4, y + 40, 28, 2, 1); P.rect(x + 4, y + 40, Math.max(1, Math.round(28 * c.hp / 100)), 2, c.hp < 35 ? 2 : 3); }
    });
    if (!o.bare) { const ill = alive().filter(c => c.ill); if (ill.length) { const c = ill[Math.floor(t / 2.2) % ill.length]; P.text(`${c.name}: ${c.ill[0]}`, 96, y + 43, { align: 'center', c: 2 }); } }
  }
  const crewList = y => crewRow(y);
  // The whole way, on a creased bit of paper: where you've been in ink, where you haven't in dots.
  function map(y) {
    const t = P.t / 1000; for (let j = 0; j < 63; j++) { const l = 6 + Math.round(Math.sin(j * .9) * .8 + Math.sin(j * .31)), w = 180 + Math.round(Math.sin(j * .7 + 2)) ; P.rect(l, y + j, w - (l - 6) * 2, 1, 3); } P.dither(8, y + 1, 176, 61, (x, yy) => 3 - (x === 66 || x === 126 ? .7 : 0) - (yy === y + 31 ? .5 : 0) - (Math.abs(Math.hypot(x - 96, (yy - y - 56) * 1.05) - 11) < 1.1 ? .75 : 0)); for (let i = 0; i < 40; i++) P.px(6 + (i * 53) % 180, y + (i % 2 ? 0 : 62), 0);
    const seg = STOPS.findIndex(q => q.at > S.mile) - 1, at = i => MAP[i], pos = (i, u) => { const [ax, ay] = at(i), [bx, by] = at(i + 1), k = Math.sin(u * Math.PI) * (i % 2 ? 6 : -6); return [ax + (bx - ax) * u, ay + (by - ay) * u + k]; };
    for (let i = 0; i < MAP.length - 1; i++) { const done = seg < 0 ? 1 : i < seg ? 1 : i > seg ? 0 : (S.mile - STOPS[i].at) / (STOPS[i + 1].at - STOPS[i].at); for (let k = 0; k <= 26; k++) { const u = k / 26, [x, yy] = pos(i, u); if (u <= done) { P.px(Math.round(x), y + Math.round(yy), 0); P.px(Math.round(x), y + Math.round(yy) + 1, 1); } else if (k % 3 === 0) P.px(Math.round(x), y + Math.round(yy), 1); } }
    let wild = 0; STOPS.forEach((q, i) => { const g = PLACES[q.kind === 'wild' ? 'wild' + wild++ : q.kind], [x, yy] = at(i); P.rect(x - 5, y + yy - g.length - 1, 11, g.length + 1, 3); P.spr(g, x - 4, y + yy - g.length); });
    const i = seg < 0 ? MAP.length - 2 : seg, [wx, wy] = pos(i, seg < 0 ? 1 : Math.min(1, (S.mile - STOPS[i].at) / (STOPS[i + 1].at - STOPS[i].at))), hop = Math.floor(t * 4) % 2, X = Math.round(wx), Y = y + Math.round(wy) - 1 - hop; P.rect(X - 4, Y - 6, 9, 7, 3); P.rect(X - 3, Y - 5, 7, 3, 2); P.rect(X - 4, Y - 6, 1, 2, 2); P.rect(X + 4, Y - 6, 1, 2, 2); P.rect(X - 3, Y - 2, 7, 1, 0); P.px(X - 2, Y - 1, 0); P.px(X + 2, Y - 1, 0);
  }
  // Choices are boards on a post: the one you're on is a signpost, and it points.
  P.menuRow = (o, x, y, w, h, on, n) => {
    if (o.who) { const c = on ? 2 : 3, up = on ? 2 : 0, L = x + 2, T = y + 2 - up; P.rect(L + 2, T + 3 + up, w - 4, h - 4, 1); P.rect(L, T, w - 4, h - 4, c); P.rect(L + 3, T + 3, w - 10, h - 21, 0); P.dither(L + 3, T + 3, w - 10, h - 21, (a, b) => 1.25 - Math.hypot(a - x - w / 2, b - y - 20) / 26); face(P, o.who, x + ((w - 44) >> 1), T + 3 + h - 21 - 44, { s: 2, t: P.t / 1000 + n * 1.7, mood: on ? 'glad' : 'well', clip: 44 }); P.rect(L, T + h - 18, w - 4, 14, c); P.text(o.who, x + (w >> 1), T + h - 18, { align: 'center', c: 0, font: P.width(o.who) > w - 6 ? 'small' : 'body' }); return; } // a picture card
    const c = o.off ? 1 : on ? 0 : 3, ty = y + ((h - 14) >> 1); if (on) { const k = Math.round(Math.sin(P.t / 260) * .8), H = h - 1, L = x + k, W = w - 8, from = L + 14 + P.width(o.label), to = L + W - (o.note ? P.width(o.note) + 12 : 0); P.rect(L, y - 1, W, H, 2); for (let j = 0; j < H; j++) P.rect(L + W, y - 1 + j, Math.round((1 - Math.abs(j - (H - 1) / 2) / (H / 2)) * 8), 1, 2);
      for (let j = 0; j < 4; j++) for (let i = from; i < to; i++) if (Math.sin(i * .09 + j * 2 + y) + Math.sin(i * .031 + j) > .75) P.px(i, y + 1 + j * 4, 1); P.rect(L, y - 2 + H, W, 1, 1); P.px(L + 2, y + 1, 0); P.px(L + 2, y + H - 4, 0); P.px(L + W - 1, y + 1, 0); P.px(L + W - 1, y + H - 4, 0); x += k; }
    P.text(o.label, x + 7, ty, { c }); if (o.note) P.text(o.note, x + w - (on ? 11 : 6), ty, { c, align: 'right' });
  };
  let buried = false, speaker = null, sayMood = null; // whose line this is: their face goes beside it
  const frameText = (max = 1e9) => { if (speaker) { P.dither(5, 128, 28, 27, (a, b) => .2 + (b - 128) / 27); face(P, speaker.name, 8, 130, { mood: sayMood || mood(speaker), t: P.t / 1000, talk: max < words.join('').length }); P.rect(5, 154, 28, 1, 2); } P.lines(words, speaker ? 38 : 8, 129, 13, { max }); };

  // ---- telling and asking
  const show = (pic, extra) => { scene = t => { typeof pic === 'function' ? pic(t) : P.pic(pic); strip(); typed += 1.4; extra ? extra(t) : frameText(typed); }; };
  const tell = (s, who = null, m = null) => { speaker = who; sayMood = m; words = P.wrap(s, who ? 149 : 178); typed = P.headless ? 1e9 : 0; };
  async function ask(text, options, pic = moving || !pic_ ? road : pic_, who = null, m = null, pick = 0) { show(pic); tell(text, who, m); const step = 18; if (129 + words.length * 13 > 256 - options.length * step) P.flag(`${options.length} choices: ${text}`); options.forEach(o => { if (o.note && P.width(o.label) + P.width(o.note) > 160) P.flag('choice: ' + o.label + ' ' + o.note); else if (P.width(o.label ?? o) > 170) P.flag('choice: ' + (o.label ?? o)); }); return P.menu(options, { y: 255 - options.length * step, step, x: 4, w: 184, pick }); }
  let pic_ = null;
  const note = (text, pic, who, m) => ask(text, ['Go on'], pic, who, m);
  P.draw = t => { P.cls(0); if (scene) scene(t); };

  // ---- trouble
  // The stone, with what you had put on it.
  const stone = (c, words, mile) => () => {
    P.pic('grave', 0, 0, .55); const L = 40, w = 112, T = 10; for (let j = 0; j < 102; j++) { const k = j < 26 ? Math.round(26 - Math.sqrt(26 * 26 - (26 - j) ** 2)) : 0; P.rect(L + k, T + j, w - k * 2, 1, 2); P.rect(L + k, T + j, 4, 1, 1); P.rect(L + w - k - 2, T + j, 2, 1, 3); }
    P.dither(L + 5, T + 14, w - 8, 88, (x, y) => 2 + (Math.sin(x * .7 + y * 1.9) * Math.sin(x * .13 - y * .31) > .82 ? -.8 : 0) + (x - L - 60) / 300); P.text(c.name, 97, T + 14, { font: P.width(c.name, 'head') > 96 ? 'body' : 'head', align: 'center', c: 0 }); P.rect(72, T + 35, 50, 1, 1); P.lines(P.wrap(words, 96), 97, T + 40, 13, { align: 'center', c: 0 }); P.text(`MILE ${mile}`, 97, T + 82, { font: 'small', align: 'center', c: 0 });
    for (let i = 0; i < 46; i++) { const x = 28 + i * 3, h = 2 + (i * 7) % 5; P.rect(x, 112 - h, 1, h, i % 3 ? 0 : 1); }
  };
  async function deaths() {
    for (const c of S.crew.filter(c => !c.hp && !c.buried)) {
      c.buried = true; P.music(TUNES.grave); P.sfx('toll');
      const lines = [...EPITAPHS].sort(() => rand() - .5).slice(0, 3);
      const i = await ask(`${c.name} is gone. ${c.why[0].toUpperCase() + c.why.slice(1)}, ${Math.round(S.mile)} miles out. What should the stone say?`, lines, 'grave', c);
      const graves = P.load('graves', []); graves.push([c.name, Math.round(S.mile), lines[i]]); P.save('graves', graves.slice(-12)); buried = true;
      if (alive().length) { const m = any(alive()); P.sfx('step'); await note(any(MOURN).replace('{m}', m.name).replace('{c}', c.name), stone(c, lines[i], Math.round(S.mile)), m, 'poor'); }
      P.music(TUNES.road);
    }
    return alive().length;
  }
  async function apply(e) {
    const a = any(alive()), b = any(alive().filter(c => c !== a)) || a, [, , text, what] = e, who = /\{a\}/.test(text) ? a : null;
    const run = async (w, a) => {
      for (const k of ['oil', 'food', 'parts', 'coin', 'meds']) if (w[k]) add(k, w[k]);
      if (w.miles) S.mile = Math.max(STOPS[S.stop].at, S.mile + w.miles);
      if (w.hurt) hurt(a, w.hurt, 'hurt on the road'); if (w.heal) hurt(a, -w.heal);
      if (w.hurtAll) alive().forEach(c => hurt(c, w.hurtAll, 'worn out')); if (w.healAll) alive().forEach(c => hurt(c, -w.healAll));
      if (w.ill !== undefined && !a.ill) a.ill = [...ILLS[w.ill]];
      if (w.day) for (let i = 0; i < w.day; i++) day(false);
      if (w.wheel) { if (S.parts > 0) { add('parts', -1); return 'You fit a spare.'; } for (let i = 0; i < 3; i++) day(false); return 'You have no spare. It takes three days to make a bad one.'; }
    };
    const cost = w => [w.oil && `${w.oil > 0 ? '+' : ''}${w.oil} oil`, w.food && `${w.food > 0 ? '+' : ''}${w.food} food`, w.day && `${w.day} day${w.day > 1 ? 's' : ''} lost`, w.coin && `${w.coin} coins`].filter(Boolean).join(', ');
    const bad = w => (w.oil || 0) < 0 || (w.food || 0) < 0 || w.hurt || w.day || w.wheel || w.ill !== undefined || w.hurtAll;
    if (Array.isArray(what)) {
      P.sfx('bad'); const i = await ask(fill(text, a, b), what.map(o => o[0]), undefined, who); const [, p, good, gw, ill, iw] = what[i], ok = rand() < p, w = ok ? gw : iw;
      const extra = await run(w, a); P.sfx(ok ? 'good' : 'bad'); const said = ok ? good : ill; await note([fill(said, a, b), extra, cost(w) && `(${cost(w)})`].filter(Boolean).join(' '), undefined, /\{a\}/.test(said) ? a : null, w.hurt ? 'poor' : null);
    } else { P.sfx(bad(what) ? 'bad' : 'good'); const extra = await run(what, a); await note([fill(text, a, b), extra, cost(what) && `(${cost(what)})`].filter(Boolean).join(' '), undefined, who, what.heal || what.healAll ? 'glad' : null); }
  }

  // ---- one day
  function day(travel) {
    S.day++;
    const snow = region() === 'snow'; weather = rand() < .62 ? 'clear' : snow ? 'snow' : any(['rain', 'fog', 'rain']);
    const w = { clear: 1, rain: .85, fog: .7, snow: .65 }[weather], sick = alive().filter(c => c.ill).length;
    const go = travel ? [12, 17, 23][S.pace] * [0, .6, 1, 1.22][S.mules] * w * (sick > 1 ? .88 : 1) * rnd(.9, 1.1) : 0; S.mile += go;
    add('oil', -(S.light ? 1.55 : .9) * (1 + darkness() * .35)); if (S.food <= 0) S.hungry++; else S.hungry = 0;
    add('food', -alive().length * [.9, 1.5, 2.4][S.ration]);
    for (const c of alive()) {
      let d = [-3.4, 0, 2.2][S.ration] + (travel ? [1.2, -.9, -3.6][S.pace] : 8) + (S.light ? 1.1 : -1.6 - darkness() * 1.2) + (weather === 'clear' ? .4 : snow ? -2.6 : -1);
      if (S.hungry) d -= 7; if (c.ill) { d -= c.ill[1]; if (--c.ill[2] <= 0) c.ill = null; }
      hurt(c, -d, c.ill ? c.ill[0] : S.hungry ? 'hunger' : S.pace === 2 ? 'exhaustion' : 'the cold');
    }
    if (S.oil <= 0) S.dying = (S.dying || 0) + 1; else S.dying = 0;
    return go;
  }
  async function event() {
    const r = region(), pool = EVENTS.filter(([, where]) => !where || where === r || (where === 'dark' && (rand() < (S.light ? .3 : .9) * (.5 + darkness())))), sum = pool.reduce((n, e) => n + e[0], 0);
    let k = rand() * sum; const e = pool.find(e => (k -= e[0]) < 0); if (e === S.last) return; S.last = e; await apply(e);
  }

  // ---- places
  async function shop(town) {
    const dear = 1 + S.stop * .07, K = KEEPERS[S.stop] || KEEPERS[0], list = GOODS.filter(g => g[0] !== 'mules' || S.mules < 3); let line, words, spoke, sales = 0, last = 0; const speak = s => { words = s; line = P.wrap(s, 104); spoke = P.t; return P.say(s); }; speak(K.hello);
    const counter = t => { P.pic(town, 0, 0, 1.1); P.dither(0, 0, 192, 112, (x, y) => P.get(x, y) * .55 + Math.max(0, 1.1 - Math.hypot(x - 50, y - 40) / 70)); for (let i = 0; i < 9; i++) { P.rect(4 + i * 22, 16 + (i * 7) % 5, 8, 9, 0); P.rect(5 + i * 22, 14 + (i * 7) % 5, 6, 2, 1); } P.rect(0, 25, 192, 3, 0); P.rect(0, 25, 192, 1, 1);
      const v = P.speech(words), all = line.join('').length, said = v ? Math.ceil(v.part * 1.08 * all) : Math.floor((P.t - spoke) / 26); face(P, K.face, 14, 26, { s: 3, t, talk: v ? v.mouth : said < all }); P.rect(0, 94, 192, 18, 0); P.rect(0, 94, 192, 2, 2); for (let i = 0; i < 192; i += 1) if (Math.sin(i * .11) + Math.sin(i * .037) > 1.1) P.px(i, 102, 1);
      const h = line.length * 13 + 9; P.panel(78, 5, 111, h, 3, 0); P.rect(84, 4 + h, 14, 2, 3); for (let i = 0; i < 8; i++) P.rect(84 - i, 5 + h + i, 12 - i - (i >> 1), 1, 3); P.lines(line, 84, 9, 13, { c: 0, max: said }); P.text(K.name, 8, 97, { font: 'head', c: 3 });
      const g = list[P.at()], ic = g && ICONS[g[0]]; if (ic) { const b = Math.round(Math.abs(Math.sin(t * 3)) * 2); for (let j = 0; j < ic.length; j++) for (let i = 0; i < ic[j].length; i++) { const c = ic[j].charCodeAt(i) - 48; if (c >= 0) P.rect(136 + i * 3, 94 - ic.length * 3 + j * 3 - b, 3, 3, c); } P.text(`${Math.floor(S[g[0]])} aboard`, 184, 97, { c: 2, align: 'right' }); } else if (g) { mule(140, 93, 0, false); P.text(`${S.mules} aboard, in a sense`, 184, 97, { c: 2, align: 'right' }); } };
    for (;;) {
      const price = g => Math.round(g[3] * dear), i = await ask(`You have ${S.coin} coins.`, [...list.map(g => ({ label: g[1] + (g[2] > 1 ? ' x' + g[2] : ''), note: price(g) + 'c', off: S.coin < price(g) || S[g[0]] >= g[4] || (g[0] === 'mules' && S.mules > 2) })), 'Done'], counter, null, null, last);
      if (i >= list.length) { const d = speak(K.bye); if (!P.headless) { show(counter); tell(''); await P.wait(Math.max(1500, d * 1000 + 300)); } return; } const g = list[i]; last = i; S.coin -= price(g); add(g[0], g[2]); P.sfx('coin'); speak(list.every(q => S.coin < price(q)) ? K.poor : K.sold[sales++ % K.sold.length]);
    }
  }
  async function river(st) {
    let depth = int(2, 6);
    for (;;) {
      const i = await ask(`${st.say.split('.')[0]}. It looks ${['', '', 'knee', 'waist', 'chest', 'neck', 'mule'][depth]}-deep today.`, ['Wade across', 'Float the wagon', { label: 'Pay the ferry', note: '14c', off: S.coin < 14 }, 'Wait a day'], st.pic);
      if (i === 3) { day(false); depth = Math.max(2, Math.min(6, depth + int(-2, 1))); if (!await deaths()) return; continue; }
      P.sfx('splash'); if (i === 2) { S.coin -= 14; return note('The ferryman says nothing the whole way. On the far bank he says, "Shallow, really."', st.pic); }
      const risk = i ? .24 : (depth - 1.6) * .16;
      if (rand() > risk) return note(i ? 'The wagon floats like it was waiting to be asked. You are across.' : 'Cold, slow, and across. The mules are not grateful.', st.pic);
      const c = any(alive()); add('food', -int(25, 60)); add('oil', -int(8, 18)); hurt(c, int(15, 45), 'the river'); return note(`Halfway over, the river changes its mind. Food and oil go downstream. ${c.name} goes too, and comes back.`, st.pic, c, 'poor');
    }
  }
  const MOTH = [['33.....33', '3233.3323', '323303323', '.3330333.', '..23032..', '..3.0.3..', '....2....'], ['.........', '..3...3..', '..33.33..', '..33033..', '..32023..', '...303...', '....2....']];
  async function moths() { // glow-moths: tap them; each is a little oil
    if (P.headless) { const n = int(5, 13); add('oil', n); return n; }
    const T = 14, born = P.t, fly = Array.from({ length: 9 }, () => ({ x: rnd(10, 180), y: rnd(20, 200), p: rnd(0, 9), s: rnd(.7, 1.4), big: rand() < .15 ? 3 : 1 })); let got = 0; const pops = [];
    await new Promise(done => {
      scene = t => {
        const left = T - (P.t - born) / 1000, px = P.pointer.x, py = P.pointer.y, touch = P.pointer.x > 0;
        P.dither(0, 0, 192, 236, (x, y) => (touch ? Math.max(0, 1.7 - Math.hypot(x - px, y - py) / 26) : 0) + Math.max(0, .9 - Math.hypot(x - 96, y - 236) / 80) + (y > 214 ? .5 : 0));
        for (let i = 0; i < 26; i++) { const x = i * 7.7; P.line(x, 236, x + Math.sin(i + t) * 3, 222 - (i * 5) % 11, 0); }
        for (const m of fly) {
          m.p += P.dt * m.s; m.x += Math.sin(m.p * 3.1) * 46 * P.dt * m.s + Math.cos(m.p * 1.3) * 22 * P.dt; m.y += Math.cos(m.p * 2.3) * 40 * P.dt * m.s; m.x = (m.x + 192) % 192; m.y = Math.max(14, Math.min(214, m.y));
          const f = Math.floor(t * 14 * m.s + m.p) % 2, x = m.x | 0, y = m.y | 0, k = m.big > 1 ? 2 : 1; P.disc(x, y, 5 * k, .8); const w = MOTH[f]; for (let j = 0; j < 7 * k; j++) for (let i = 0; i < 9 * k; i++) { const c = w[(j / k) | 0][(i / k) | 0]; if (c !== '.') P.px(x - 4 * k + i, y - 3 * k + j, +c); }
          if (P.pointer.hit && Math.hypot(px - m.x, py - m.y) < 11 + k * 3) { P.pointer.hit = false; P.sfx('moth'); if (--m.big <= 0) { const n = k > 1 ? 4 : 1; got += n; pops.push([m.x, m.y, P.t, '+' + n]); m.x = rand() < .5 ? 0 : 191; m.y = rnd(20, 200); m.big = rand() < .15 ? 3 : 1; } }
        }
        if (P.pointer.hit) P.sfx('miss');
        for (const [x, y, at, s] of pops) if (P.t - at < 600) P.text(s, x, y - (P.t - at) / 40, { align: 'center' });
        P.rect(0, 236, 192, 20, 1); P.text(`Oil from moths: ${got}`, 8, 239); P.rect(0, 234, Math.max(0, 192 * left / T), 2, 3); if (left <= 0) done();
      };
    });
    add('oil', got); return got;
  }
  async function forage() {
    if (data.moths || rand() < .45) { await note('Still air, and a hundred small lights in the grass. Glow-moths. Their wings are half oil. Tap them, quick.'); const n = await moths(); day(false); return note(n > 8 ? `${n} oil. Your sleeves will glow for a week.` : `${n} oil. The rest will tell their children about you.`); }
    const c = any(alive()), n = Math.round(rnd(14, 62) * (region() === 'salt' ? .4 : region() === 'snow' ? .5 : 1)); add('food', n); day(false);
    return note(n > 40 ? `${c.name} comes back with ${n} food and will not discuss how.` : n > 22 ? `${c.name} finds ${n} food: roots, a hare, and something calling itself a turnip.` : `A whole day, and ${n} food. ${c.name} calls it "seasoning".`, undefined, c, n > 22 ? 'glad' : 'poor');
  }
  async function settings() {
    for (;;) {
      pic_ = null; const i = await ask(`${Math.max(1, Math.round(STOPS[S.stop + 1].at - S.mile))} miles to ${STOPS[S.stop + 1].name}. The axle complains.`, [{ label: 'Pace', note: PACE[S.pace] }, { label: 'Rations', note: RATION[S.ration] }, { label: 'Lantern', note: LIGHT[S.light] }, { label: 'Give medicine', note: String(S.meds), off: !S.meds || !alive().some(c => c.ill || c.hp < 70) }, 'Back']);
      if (i === 0) S.pace = (S.pace + 1) % 3; else if (i === 1) S.ration = (S.ration + 1) % 3; else if (i === 2) S.light ^= 1;
      else if (i === 3) { const c = alive().sort((a, b) => (b.ill ? 1 : 0) - (a.ill ? 1 : 0) || a.hp - b.hp)[0]; S.meds--; c.ill = null; hurt(c, -35); P.sfx('good'); await note(`${c.name} takes it, makes a face, and is better by morning.`, undefined, c, 'glad'); } else return;
    }
  }

  // ---- the road between two places
  async function travel() {
    const next = STOPS[S.stop + 1]; speaker = null; P.pal(sky(), 900); P.music(TUNES.road); let stopNow = false, quiet = 0;
    while (S.mile < next.at) {
      pic_ = null; moving = false; P.save('run', S); show(road, () => { crewList(127); });
      const i = await P.menu(['Travel on', 'Rest a day', 'Forage', 'The wagon'], { y: 187, step: 17, x: 4, w: 184 });
      if (i === 1) { day(false); if (!await deaths()) return; continue; } if (i === 2) { await forage(); if (!await deaths()) return; continue; } if (i === 3) { await settings(); continue; }
      moving = true; stopNow = false; if (!P.headless) P.tap().then(() => { stopNow = true; });
      show(road, () => { crewList(127); map(180); P.text(`${Math.max(0, Math.round(next.at - S.mile))} miles to ${next.name}`, 96, 243, { c: 3, align: 'center' }); P.text('tap to stop', 14, 233, { font: 'small', c: 1 }); });
      while (!stopNow && S.mile < next.at) {
        const go = day(true), n = 22; for (let k = 0; k < n && !P.headless; k++) { scroll += go * .16; if (k % 7 === 0) P.sfx('step'); await P.wait(42); }
        P.pal(sky(), 900);
        if (!await deaths()) return; if (S.dying > 1 && rand() < .4) { S.out = true; return; } if (buried) { buried = false; break; } // you stop for the day
        const g = P.load('graves', []).find(g => g[1] > S.mile - 18 && g[1] <= S.mile && !S.seen.includes(g[1] + g[0]));
        if (g && S.first !== g[0]) { S.seen.push(g[1] + g[0]); if (!S.crew.some(c => c.name === g[0] && c.buried)) { moving = false; await note('A stone by the road. You do not remember stopping here. The flame does.', stone({ name: g[0] }, g[2], g[1])); break; } }
        if (S.dying === 1) { moving = false; P.sfx('bad'); await note('The oil is gone. The flame is living on the wick. Find oil today or lose it.'); break; }
        if (rand() < .1 + quiet * .06) { quiet = 0; moving = false; await event(); if (!await deaths()) return; break; } quiet++;
      }
      moving = false;
    }
    S.mile = next.at; S.stop++;
  }

  // ---- the whole journey
  for (;;) {
    const best = P.load('best', 0); S = { day: 1, mile: 0, stop: 0, oil: 55, food: 150, parts: 1, meds: 1, coin: 120, mules: 2, pace: 1, ration: 1, light: 1, crew: [], seen: [], hungry: 0, dying: 0, ...(data.start || {}) };
    P.pal('dusk', 600); P.music(TUNES.title); weather = 'clear'; moving = false;
    scene = t => { P.pic('camp', 0, 74); P.dither(0, 40, 192, 34, (x, y) => (y - 40) / 34 * 1.5); P.dither(0, 186, 192, 24, (x, y) => (208 - y) / 24 - .4); for (let i = 0; i < 14; i++) { const u = (t * .22 + i * .37) % 1; P.px(133 + Math.sin(i * 9 + t * 2) * 6 * u + i % 5, 160 - u * 90, u < .5 ? 3 : 2); } P.text('The', 30, 6, { font: 'head', c: 2 }); P.text('Long Dusk', 96, 18, { font: 'title', align: 'center', shadow: 1 }); if (best) P.text(`Farthest: ${best} miles`, 96, 54, { align: 'center', c: 2 }); };
    const run = P.load('run'); let resume = false; // a journey under way, kept at every stop on the road
    for (;;) {
      const o = [...(run ? [`Carry on, day ${run.day}`] : []), run ? 'Start again' : 'Set out', P.isMuted() ? 'Sound: off' : 'Sound: on'], i = await P.menu(o, { y: 254 - o.length * 18, x: 32, w: 128 });
      if (i === o.length - 1) { P.mute(!P.isMuted()); continue; } if (run && i === 0) { S = run; resume = true; } break;
    }
    // Who comes along: tap a name to swap it for another, or type your own.
    const pool = [...NAMES].sort(() => rand() - .5); if (!resume) S.crew = pool.splice(0, 5).map(name => ({ name, hp: 100, ill: null }));
    while (!resume) {
      scene = t => { P.pic('camp', 0, 0, .7); P.text('Who goes?', 96, 4, { font: 'title', align: 'center', shadow: 0 }); P.lines(P.wrap('Tap a picture to change who it is. Friends work well. You will regret that.', 180), 96, 38, 13, { align: 'center' }); };
      const i = await P.menu([...S.crew.map(c => ({ label: c.name, who: c.name })), 'Set out'], { pick: 5, cells: [[2, 80, 62, 72], [65, 80, 62, 72], [128, 80, 62, 72], [33, 154, 62, 72], [97, 154, 62, 72], [34, 234, 124, 18]] }); if (i === 5) break;
      const n = await P.word('A name for the road'); S.crew[i].name = n || (pool.push(S.crew[i].name), pool.shift());
    }
    S.first = S.crew[0].name; let first = !resume;
    // Place by place.
    while (S.stop < STOPS.length - 1 && !S.out && alive().length) {
      const st = here(); moving = false; pic_ = st.pic; P.pal(st.pal === 'dusk' || st.pal === 'late' ? sky() : st.pal, 900);
      if (!first && !resume) { P.sfx('good'); add('coin', 12); }
      if (resume) { resume = false; await travel(); P.save('best', Math.max(P.load('best', 0), Math.round(S.mile))); continue; }
      let hd = P.t; const title = () => { if (P.t - hd < 2600) { P.panel(20, 40, 152, 26, 0, 2); P.text(st.name, 96, 45, { font: 'head', align: 'center' }); } };
      const withTitle = t => { P.pic(st.pic); title(); };
      if (st.kind === 'river') { await note(st.say, withTitle); await river(st); if (!await deaths()) break; }
      else if (st.kind === 'town') {
        await note(st.say, withTitle); let talked = false, looks = 0;
        for (;;) { const homesick = any(alive()), n = looks++, idle = WAITING[(S.stop + n) % WAITING.length], i = await ask(n ? idle.replace('{a}', homesick.name) : first ? 'It is 1,200 miles to the lighthouse. Oil keeps the flame. The flame keeps you.' : `Lamps in the windows. ${homesick.name} asks if you could just live here.`, ['The shop', 'Ask around', { label: 'Rest three days', off: first }, 'The road'], st.pic, (n ? !idle.includes('{a}') : first) ? null : homesick, null, n ? 3 : 0); if (i === 0) await shop(st.pic); else if (i === 1) { await note(talked ? 'They have run out of things to say. They say so at length.' : any(RUMOURS), st.pic); talked = true; } else if (i === 2) { for (let k = 0; k < 3; k++) day(false); alive().forEach(c => hurt(c, -8)); P.sfx('good'); if (!await deaths()) break; } else break; }
      } else await note(st.say, withTitle);
      first = false; pic_ = null; if (alive().length) await travel(); P.save('best', Math.max(P.load('best', 0), Math.round(S.mile)));
    }
    P.save('run', null); const won = S.stop === STOPS.length - 1 && alive().length && !S.out; let score = 0;
    if (won) {
      P.pal('late', 900); P.music(null); await note(STOPS.at(-1).say, 'lighthouse'); await note(`Two hundred and eleven steps. ${alive()[0].name} carries the lantern. Nobody talks about the goat.`, 'lighthouse');
      P.sfx('light'); P.pal('dawn', 3200); show('dawn'); tell(''); await P.wait(3400); P.music(TUNES.dawn);
      score = alive().length * 200 + Math.round(S.oil) * 5 + S.coin * 2 + Math.max(0, 90 - S.day) * 6;
      await note(`The light goes out over the water, and a while later, slowly, embarrassed, the sun comes up. Day ${S.day}. ${alive().length} of 5 see it.`, 'dawn');
      await ask(`${['', 'One of you made it', 'Two of you made it', 'Three of you made it', 'Four of you made it', 'All five, somehow'][alive().length]}. ${Math.round(S.oil)} oil to spare. Score ${score}${score > P.load('score', 0) ? ', your best yet' : ''}.`, ['Again'], t => { P.pic('dawn'); crewRow(186, { mood: 'glad', bare: 1 }); }); P.save('score', Math.max(score, P.load('score', 0)));
    } else {
      P.music(TUNES.grave); P.pal('night', 1500);
      await ask(S.out ? `The flame goes out at mile ${Math.round(S.mile)}. It makes no sound. You sit with the lantern a while anyway.` : `Nobody is left to carry it. The lantern burns on by the road, ${Math.round(S.mile)} miles out, for whoever comes next.`, ['Begin again'], 'grave');
    }
    if (P.headless) return { won, day: S.day, mile: S.mile, alive: alive().length, oil: S.oil, out: !!S.out, score, coin: S.coin };
  }
}
