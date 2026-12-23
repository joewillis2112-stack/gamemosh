// Before a world game goes out: node world/check.mjs NAME. Plays the built page and makes it slow, so the picture shrinks step by
// step; no frame may come out black, and no broken numbers (they'd spread through the glow and black out a phone).
import path from 'node:path'; import { chromium } from '../../node_modules/playwright-core/index.mjs';
const name = process.argv[2], here = path.dirname(new URL(import.meta.url).pathname), b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 200, height: 360 } }), errs = [];
p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text().slice(0, 300))); await p.goto('file://' + path.join(here, 'games', name, name + '.html') + '#tier=low'); await p.waitForFunction(() => window.game, null, { timeout: 60000 });
const r = await p.evaluate(async () => {
  const W = game.W, gl = W.gl, pace = W.pace, cv = document.querySelector('body>canvas'), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }), black = [], scales = new Set(); c.width = c.height = 8; let main = null, bad = 0, n = 0;
  const set = gl.setRenderTarget.bind(gl); gl.setRenderTarget = t => { if (t && t.depthBuffer) main = t; set(t); }; W.pace = () => pace(50); game.begin?.(); await new Promise(r => setTimeout(r, 1500));
  await new Promise(done => { const f = () => { x.fillStyle = '#000'; x.fillRect(0, 0, 8, 8); x.drawImage(cv, 0, 0, 8, 8); let s = 0; const d = x.getImageData(0, 0, 8, 8).data; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; if (s < 300) black.push(n); scales.add(W.scale.toFixed(1)); if (n % 12 === 0) { const px = new Uint16Array(main.width * main.height * 4); gl.readRenderTargetPixels(main, 0, 0, main.width, main.height, px); for (const v of px) if ((v >> 10 & 31) === 31) bad++; } if (++n > 110) return done(); requestAnimationFrame(f); }; requestAnimationFrame(f); });
  return { frames: n, black, bad, scales: [...scales] };
}); await b.close();
if (r.scales.length < 3) errs.push('the picture never shrank: W.pace did nothing'); const ok = !r.black.length && !r.bad && !errs.length;
console.log(`${ok ? 'ok' : 'FAILED'}: ${r.frames} frames, picture ${r.scales.join(' ')}, black frames ${r.black.length ? r.black.join(' ') : 'none'}, broken numbers ${r.bad || 'none'}`, errs.join(' | ')); process.exit(ok ? 0 : 1);
