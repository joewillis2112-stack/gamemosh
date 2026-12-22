// Looks at a pixel game without a person: node pixel/look.mjs long_dusk script.mjs|- [out.png] [--phone]
// The script gets { page, go(ms), pick(i), shot(name) }; shots land in one contact sheet. '-' takes the opening screens.
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import path from 'node:path';
const [name, script, out = 'build/pixel/look.png'] = process.argv.slice(2).filter(a => !a.startsWith('--')), phone = process.argv.includes('--phone');
const opt = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').slice(k.length + 3); // --start='{"start":{...}}' starts a game partway
const here = path.dirname(new URL(import.meta.url).pathname), b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
const page = await b.newPage(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 700, height: 800 } });
const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => m.type() === 'error' && errs.push(m.text()));
await page.goto('file://' + path.join(here, 'games', name, name + '.html') + '#test' + (opt('start') ? '=' + encodeURIComponent(opt('start')) : '')); const shots = [];
const go = async ms => { for (let t = 0; t < ms; t += 400) await page.evaluate(n => new Promise(r => { let i = 0; const f = () => { P.step(40); ++i < n ? (i % 2 ? Promise.resolve().then(f) : setTimeout(f)) : r(); }; f(); }), Math.min(10, Math.ceil((ms - t) / 40))); };
const api = { page, go, pick: async i => { await page.keyboard.press(String(i + 1)); await go(200); }, tap: async () => { await page.keyboard.press('Enter'); await go(100); }, shot: async () => shots.push(await page.evaluate(() => document.querySelector('canvas').toDataURL())) };
if (script === '-') { await go(1500); await api.shot(); } else await (await import(path.resolve(script))).default(api);
const sheet = await b.newPage({ viewport: { width: Math.min(shots.length, 5) * 292 + 4, height: Math.ceil(shots.length / 5) * 388 + 4 } });
await sheet.setContent(`<body style="margin:4px;background:#777;display:flex;flex-wrap:wrap;gap:4px">${shots.map(s => `<img src="${s}" style="width:288px;height:384px;image-rendering:pixelated">`).join('')}`);
await sheet.screenshot({ path: out }); if (phone) await page.screenshot({ path: out.replace('.png', '-phone.png') }); await b.close();
console.log(shots.length, 'shots', out, errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); process.exit(errs.length ? 1 : 0);
