// Whole nights with no screen: node world/games/long_dusk/bots.mjs [nights]
import { newNight, CARRY, END } from './rules.js';
const N = +process.argv[2] || 300, rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
// Each kind: how many sticks before heading back, at what fuel it panics, whether it runs, how quickly it notices eyes, how often it dawdles.
const KINDS = { steady: { take: 3, panic: 26, run: 14, notice: .8, dawdle: .1 }, new: { take: 2, panic: 14, run: 6, notice: .3, dawdle: .3 }, shaky: { take: 2, panic: 18, run: 6, notice: .3, dawdle: .3, turn: .045, wobble: .20 }, dizzy: { take: 3, panic: 26, run: 14, notice: .8, dawdle: .1, spin: 7 }, greedy: { take: 4, panic: 8, run: 99, notice: 0, dawdle: .12 }, idle: { take: 1, panic: 0, run: 0, notice: 0, dawdle: .8 } };
for (const [who, K] of Object.entries(KINDS)) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const r = rng(i * 7919 + 5), S = newNight({ fire: [2.35, -1.55], wagon: [-1, 1.2, 28], rand: r }); S.p.turn += Math.PI * 2 * (K.spin || 0); /* (dizzy has turned round seven times already) */ let idle = 0, watch = null, side = 1, stuck = 0, lx = 0, ly = 0, roam = null;
    for (let k = 0; S.phase === 'play' && k < 20000; k++) {
      const p = S.p; let go = null; const df = Math.hypot(p.x - S.fire[0], p.y - S.fire[1]);
      if (k % 10 === 0 && r() < K.dawdle * .05) idle = .8 + r() * 2; if (idle > 0) idle -= 1 / 30;
      const w = S.near(); if (w === 'feed' && k % 14 === 0 && S.fuel < 80) S.act(); if (w === 'light') S.act();
      if (p.carry.length >= K.take || (p.carry.length && S.fuel < K.panic + df * .8) || (p.carry.length && df < 4 && S.fuel < 70)) go = S.fire;
      else { let b = 1e9; for (const s of S.sticks) { const dd = Math.hypot(s.x - p.x, s.y - p.y); if (S.dark > .4 && dd > 5.5 * p.lamp && Math.hypot(s.x - S.fire[0], s.y - S.fire[1]) > 1 + 6 * S.level) continue; const d = dd + .5 * Math.hypot(s.x - S.fire[0], s.y - S.fire[1]); if (d < b) { b = d; go = [s.x, s.y]; } } if (!go) { if (!roam || Math.hypot(roam[0] - p.x, roam[1] - p.y) < 1.5 || r() < .002) { const an = r() * 6.283, q = 6 + r() * 7; roam = [S.fire[0] + Math.cos(an) * q, S.fire[1] + Math.sin(an) * q]; } go = roam; } else roam = null; }
      if (k % 15 === 0) { watch = null; for (const e of S.eyes) if (e.flee <= 0 && e.d < 5.5 && r() < K.notice) watch = e; }
      const t = watch || (go && { x: go[0], y: go[1] }); if (t) { const want = Math.atan2(t.x - p.x, t.y - p.y), d = Math.atan2(Math.sin(want - p.turn), Math.cos(want - p.turn)); const q = K.turn || .16; p.turn += Math.max(-q, Math.min(q, d + (watch ? Math.sin(k * .11 + i) * (K.wobble || 0) : 0))); }
      let mx = 0, my = 0; if (go && idle <= 0) { const a = Math.atan2(go[0] - p.x, go[1] - p.y) - p.turn; mx = Math.sin(a); my = Math.cos(a); if (k % 24 === 0 && stuck <= 0) { if (Math.hypot(p.x - lx, p.y - ly) < .8 && (go !== S.fire || df > 2.35)) { stuck = 20 + r() * 40; side = r() < .5 ? -1 : 1; } lx = p.x; ly = p.y; } if (stuck > 0) { stuck--; const h = a + side * 1.75; mx = Math.sin(h); my = Math.cos(h); if (stuck <= 0) { lx = 99; } } if (go === S.fire && df < 2.1) mx = my = 0; }
      S.step(1 / 30, { x: mx, y: my, run: S.fuel < K.run });
    } out.push(S);
  }
  const pc = f => (100 * out.filter(f).length / N).toFixed(0) + '%', av = f => (out.reduce((s, x) => s + f(x), 0) / N).toFixed(1);
  console.log(who.padEnd(7), 'wins', pc(s => s.phase === 'won').padEnd(5), 'lasted', av(s => Math.min(END, s.t)), 's  burnt', av(s => s.burnt), ' touched', av(s => s.touched), ' stared down', av(s => s.stared));
}
