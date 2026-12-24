// The Long Dusk: First Watch. The night's rules, with nothing drawn: game.js shows it, bots.mjs plays it.
// You keep a fire while a Dark passes over. Sticks lie in the grass, away from the light. What waits in the dark keeps out
// of light, comes closer as the night goes on, and hates being looked at. Running blows your lantern low.
export const DUSK = 78, FALL = 44, LIFT = 330, END = 348, NIGHT = DUSK + FALL; // seconds: an evening to find your feet in; then the Dark starts, takes this long to come, lifts, is gone
export const STARE = .55; // seconds of holding one in the middle of your view before it goes
export const CARRY = 4, FUEL_MAX = 100, REACH = { stick: 1.05, fire: 2.3, wagon: 1.7, grave: 2.2 };
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), smooth = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); }, turnTo = (a, b) => { const T = Math.PI * 2, d = (b - a) % T; return d > Math.PI ? d - T : d < -Math.PI ? d + T : d; } /* (however many times you've turned round: user, 2026-12-24) */;

export function newNight({ fire, wagon, rand = Math.random }) {
  const rnd = (a, b) => a + rand() * (b - a), a = wagon[2] * Math.PI / 180, wx = (l, m) => [wagon[0] + l * Math.cos(a) - m * Math.sin(a), wagon[1] + l * Math.sin(a) + m * Math.cos(a)];
  // What you can't walk through: [x, y, radius].
  const solids = [[...fire, .95], ...[-1.5, -.75, 0, .75, 1.5].map(l => [...wx(l, 0), .98]), [...wx(2.5, 0), .35], [...wx(3.3, 0), .4], [3.55, -.75, .5], [3.35, -2.35, .62], [1.12, -.75, .4], [5.35, -4.0, .5], [5.45, -3.1, .5], [5.55, -2.2, .5], [5.65, -1.5, .5], [8.6, -6.4, 1.5], [-8.2, -7.6, 1.6], [11.5, 5.5, 1.9], [-12.5, 4, 1.7], [-5.4, -4.6, .4], [7.2, 8.6, .45], [-7.6, 6.4, .8], [-3.1, -2.3, .6]];
  const lampAt = wx(1.9, -.9), graveAt = [-7.6, 6.2];
  const S = { t: 0, phase: 'play', fuel: 50, level: 1, dark: 0, wagLit: true, wagOutAt: NIGHT + 68 + rnd(-8, 12), burnt: 0, touched: 0, stared: 0, embers: 0, sticks: [], eyes: [], events: [], p: { x: .9, y: -5.4, turn: .1, tilt: -.05, vx: 0, vy: 0, carry: [], lamp: 1, out: 0, run: false }, fire, wagon, lampAt, graveAt, solids };
  const say = (name, o = {}) => S.events.push({ name, ...o }), far = (x, y, u, v) => Math.hypot(x - u, y - v);
  const clear = (x, y, r = .4) => solids.every(s => far(x, y, s[0], s[1]) > s[2] + r);
  function drop(near, wide) { for (let k = 0; k < 60; k++) { const an = rnd(0, 6.283), r = rnd(near, wide), x = fire[0] - .8 + Math.cos(an) * r, y = fire[1] + .6 + Math.sin(an) * r; if (clear(x, y) && far(x, y, S.p.x, S.p.y) > 6 && S.sticks.every(s => far(x, y, s.x, s.y) > 2.2)) { S.sticks.push({ x, y, kind: Math.floor(rnd(0, 3)), turn: rnd(0, 6.283), id: rand() }); return; } } }
  for (let i = 0; i < 9; i++) drop(4.5, 11);
  let respawn = [];
  // How far each light holds them off.
  S.radii = () => [[fire[0], fire[1], 1.2 + 6.6 * S.level], [S.p.x, S.p.y, S.p.lamp * 4.4], ...(S.wagLit ? [[lampAt[0], lampAt[1], 3.6]] : [])];
  const nerve = () => .06 + .30 * smooth(NIGHT, LIFT, S.t);
  S.near = () => { // what the hand can do now
    const p = S.p; if (p.carry.length && far(p.x, p.y, ...fire) < REACH.fire) return 'feed'; if (!S.wagLit && p.lamp > .4 && far(p.x, p.y, ...lampAt) < REACH.wagon) return 'light'; if (far(p.x, p.y, ...graveAt) < REACH.grave) return 'read'; return null; };
  S.act = () => { const w = S.near(), p = S.p; if (S.phase !== 'play') return null;
    if (w === 'feed') { const s = p.carry.pop(); S.fuel = Math.min(FUEL_MAX, S.fuel + [18, 22, 27][s.kind]); S.burnt++; S.embers = 0; say('feed', { kind: s.kind }); respawn.push(S.t + rnd(5, 11)); }
    if (w === 'light') { S.wagLit = true; S.wagOutAt = S.t + rnd(75, 100); say('wagon lit'); } if (w === 'read') say('read'); return w; };

  // input: { x, y: walk, -1..1 against the way you face; run }
  S.step = (dt, input) => {
    if (S.phase !== 'play') { S.dark = Math.max(0, S.dark - dt / 9 * (S.phase === 'won')); return; }
    const p = S.p, was = S.t; S.t += dt; const past = at => was < at && S.t >= at;
    S.dark = smooth(DUSK, DUSK + FALL, S.t) * (1 - smooth(LIFT, END, S.t)); if (past(DUSK - 6)) say('coming'); if (past(DUSK + FALL * .8)) say('here'); if (past(LIFT)) say('lifting');
    // you
    const m = Math.hypot(input.x, input.y), k = m > 1 ? 1 / m : 1, run = input.run && m > .5, v = run ? 4.3 : 2.7, sx = (Math.cos(p.turn) * input.x + Math.sin(p.turn) * input.y) * k * v, sy = (-Math.sin(p.turn) * input.x + Math.cos(p.turn) * input.y) * k * v, q = Math.min(1, dt * 9);
    p.run = run; p.vx += (sx - p.vx) * q; p.vy += (sy - p.vy) * q; p.x += p.vx * dt; p.y += p.vy * dt;
    for (const [x, y, r] of solids) { const d = far(p.x, p.y, x, y), R = r + .28; if (d < R && d > 1e-4) { p.x = x + (p.x - x) / d * R; p.y = y + (p.y - y) / d * R; } }
    const out = Math.hypot(p.x, p.y); if (out > 21) { p.x *= 21 / out; p.y *= 21 / out; if (!S.edge) { S.edge = 1; say('edge'); } } else if (out < 17) S.edge = 0;
    if (p.out > 0) p.out -= dt; const want = p.out > 0 ? .04 : run ? .42 : 1; p.lamp += (want - p.lamp) * Math.min(1, dt * (want < p.lamp ? 3.2 : 1.1));
    for (let i = S.sticks.length; i--;) if (p.carry.length < CARRY && far(p.x, p.y, S.sticks[i].x, S.sticks[i].y) < REACH.stick) { p.carry.push(S.sticks.splice(i, 1)[0]); say('stick', { n: p.carry.length }); }
    if (respawn.length && S.t > respawn[0]) { respawn.shift(); if (S.sticks.length < 10) { const w = smooth(DUSK, NIGHT + 160, S.t); drop(5 + 3 * w, 11.5 + 5 * w); } }
    // the fire
    S.fuel = Math.max(0, S.fuel - dt * (.6 + .95 * S.dark)); S.level += (clamp(S.fuel / 62) ** .75 * (1 - clamp(S.embers / 12) * .5) - S.level) * Math.min(1, dt * 2);
    if (S.fuel <= 0) { if (!S.embers) say('embers'); S.embers += dt; if (S.embers > 12) { S.phase = 'lost'; say('lost'); return; } } else if (S.fuel < 14 && !S.low) { S.low = 1; say('low'); } else if (S.fuel > 24) S.low = 0;
    if (S.wagLit && S.dark > .5 && S.t > S.wagOutAt && S.t < LIFT - 25) { S.wagLit = false; say('wagon out'); }
    // them
    const n = S.dark < .55 ? 0 : S.t < NIGHT + 55 ? 2 : S.t < NIGHT + 110 ? 4 : S.t < NIGHT + 165 ? 6 : 8;
    while (S.eyes.length < n) { const an = rnd(0, 6.283); S.eyes.push({ x: fire[0] + Math.cos(an) * 17, y: fire[1] + Math.sin(an) * 17, an, side: rand() < .5 ? -1 : 1, seed: rand() * 10, size: rnd(.85, 1.15), at: rand() < .62 ? 'you' : 'fire', flee: 0, stare: 0, blink: rnd(1, 5), speed: rnd(1.5, 2.2), mood: rnd(0, 6) }); if (S.eyes.length === 1) say('eyes'); }
    const L = S.radii(), bold = nerve(); S.aim = null;
    for (let i = S.eyes.length; i--;) {
      const e = S.eyes[i]; if (S.dark < .3) { S.eyes.splice(i, 1); continue; } e.blink -= dt; if (e.blink < -.13) e.blink = rnd(1.2, 6); e.mood -= dt; if (e.mood < 0) { e.mood = rnd(4, 9); e.side = rand() < .5 ? -1 : 1; if (rand() < .35) e.at = rand() < .62 ? 'you' : 'fire'; }
      const dx = e.x - p.x, dy = e.y - p.y, d = Math.hypot(dx, dy), off = Math.abs(turnTo(p.turn, Math.atan2(dx, dy))), cone = .20 + .55 / Math.max(2, d), looked = off < cone && d < 16 && p.lamp > .25; e.looked = looked;
      if (e.flee <= 0 && d < 16 && off < cone + .3 && (!S.aim || off < S.aim.off)) S.aim = { off, on: looked, k: Math.min(1, e.stare / STARE) }; // what the mark in the middle shows
      if (looked) { e.stare += dt; if (e.stare > STARE && e.flee <= 0) { e.flee = rnd(5, 9); S.stared++; say('fled', { x: e.x, y: e.y }); } } else e.stare = Math.max(0, e.stare - dt * .35);
      const g = e.at === 'fire' ? { x: fire[0], y: fire[1] } : p; let gx = g.x - e.x, gy = g.y - e.y; const gd = Math.hypot(gx, gy) || 1; gx /= gd; gy /= gd; let mx, my, sp = e.speed;
      if (e.flee > 0) { e.flee -= dt; mx = dx / (d || 1); my = dy / (d || 1); sp = 4.6; if (Math.hypot(e.x, e.y) > 19) mx = my = 0; }
      else { const circle = gd < 9 ? .75 : .2; mx = gx + -gy * e.side * circle; my = gy + gx * e.side * circle; if (looked) sp *= .15; const mm = Math.hypot(mx, my); mx /= mm; my /= mm; }
      e.x += mx * sp * dt; e.y += my * sp * dt;
      if (e.flee <= 0) for (const [x, y, r0] of L) { const r = r0 * (1 - bold), w = far(e.x, e.y, x, y); if (w < r && w > .01) { const push = Math.min(r - w, 5 * dt); e.x += (e.x - x) / w * push; e.y += (e.y - y) / w * push; } }
      for (const o of S.eyes) if (o !== e) { const w = far(e.x, e.y, o.x, o.y); if (w < 2 && w > .01) { e.x += (e.x - o.x) / w * dt; e.y += (e.y - o.y) / w * dt; } }
      e.d = far(e.x, e.y, p.x, p.y);
      if (e.d < 1.35 && e.flee <= 0) { // it takes your light, and you let go of what you held
        e.flee = 7; p.out = 4.2; S.touched++; say('touch', { x: e.x, y: e.y }); for (const s of p.carry.splice(0)) { const an = rnd(0, 6.283); s.x = p.x + Math.cos(an) * rnd(1.4, 2.2); s.y = p.y + Math.sin(an) * rnd(1.4, 2.2); S.sticks.push(s); } }
      if (e.flee <= 0 && far(e.x, e.y, ...fire) < 2.4 && S.level < .27) { S.fuel = Math.max(0, S.fuel - dt * 2.5); if (!e.smothering) { e.smothering = 1; say('smother'); } } else e.smothering = 0;
    }
    if (S.t >= END) { S.phase = 'won'; say('won'); }
  };
  return S;
}
