// Plays a pixel game by itself, many times: node pixel/bots.mjs long_dusk [games]. Prints how each kind of player does.
import fs from 'node:fs';
import { createConsole } from './pixel.js';
const name = process.argv[2], N = +process.argv[3] || 200, dir = new URL(`./games/${name}/`, import.meta.url);
const game = (await import(dir + 'game.js')).default, { PLAYERS } = await import(dir + 'bots.js');
const fonts = JSON.parse(fs.readFileSync(new URL('fonts.json', dir))), meta = JSON.parse(fs.readFileSync(new URL('game.json', dir)));
const rng = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const flags = new Map();
for (const [who, make] of Object.entries(PLAYERS)) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const P = createConsole({ headless: true, fonts, palettes: meta.palettes, w: meta.w, h: meta.h }), store = {}, r = rng(i * 7919 + 1);
    P.save = (k, v) => { store[k] = v; }; P.load = (k, d = null) => store[k] ?? d; P.flag = s => { const k = s.replace(/\d+/g, '#'); flags.set(k, (flags.get(k) || 0) + 1); }; let n = 0;
    const bot = make(r); P.bot = o => { if (++n > 5000) throw new Error('stuck on: ' + o.map(x => x.label).join(' | ')); const k = bot(o.map(x => x.label), o); if (!o[k] || o[k].off) throw new Error('bot picked nothing: ' + o.map(x => x.label)); return k; };
    out.push(await game(P, meta, r));
  }
  const pc = f => (100 * out.filter(f).length / N).toFixed(0) + '%', av = f => (out.reduce((s, x) => s + f(x), 0) / N).toFixed(0);
  console.log(who.padEnd(10), 'wins', pc(x => x.won), ' flame lost', pc(x => x.out), ' crew lost', pc(x => !x.alive), ' days', av(x => x.day), ' miles', av(x => x.mile), ' alive at the end', (out.filter(x => x.won).reduce((s, x) => s + x.alive, 0) / Math.max(1, out.filter(x => x.won).length)).toFixed(1), ' oil left', av(x => x.oil));
}
if (flags.size) { console.log(`DOESN'T FIT (${flags.size}):`); for (const [k, n] of [...flags].sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log(String(n).padStart(5), k); }
