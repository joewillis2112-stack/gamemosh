// Drive the play page headless: load a place, run a scenario, take shots.
// node tools/play.mjs [--page play|editor] [--place places/x.luau] [--character x.glb] [--phone] [--scenario test/scenarios/x.mjs] [--out build/play] [--timeout seconds (900)]
// --page editor drives web/editor.html instead (its handle is window.editor; sim() is play-only).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '../../node_modules/playwright-core/index.mjs';
import { GL_ENV } from './glenv.mjs';
import { serve } from './serve.mjs';
import { checkGolden } from './golden.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const phone = args.includes('--phone');
const noShots = args.includes('--noshots'); // measurements only
const outDir = opt('out', 'build/play');
const pageName = opt('page', 'play'), G = pageName === 'editor' ? 'editor' : 'studio'; // the page's window handle
fs.mkdirSync(outDir, { recursive: true });
const srv = serve();
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--js-flags=--expose-gc', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] /* (the fake microphone: test/scenarios/micinput.mjs) */, env: GL_ENV });
const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
// The Toolbox's CDNs, offline and fixed: Poly Haven's and Kenney's files from test/fixtures/library
// (any resolution asked for is served by the 1k files, so a tier's request is still seen); anything
// not in the fixtures is a 404 (and fails the run).
const FIX = new URL('../test/fixtures/library/', import.meta.url).pathname;
const fixture = (route, file) => file && fs.existsSync(file) ? route.fulfill({ path: file, headers: { 'access-control-allow-origin': '*' } }) : route.fulfill({ status: 404, body: 'not a fixture' });
await ctx.route('https://dl.polyhaven.org/**', route => {
  const m = /\/Models\/gltf\/\d+k\/([^/]+)\/(.+)$/.exec(decodeURIComponent(new URL(route.request().url()).pathname));
  return fixture(route, m && path.join(FIX, 'polyhaven', m[1], m[2].replace(/_\d+k(\.\w+)$/, '_1k$1')));
});
await ctx.route('https://cdn.jsdelivr.net/**', route => {
  const m = /\/gh\/KenneyNL\/Starter-Kit-([^@/]+)@[0-9a-f]{40}\/(.+)$/.exec(decodeURIComponent(new URL(route.request().url()).pathname));
  return fixture(route, m && path.join(FIX, 'kenney', m[1].toLowerCase(), /\/Textures\//.test(m[2]) ? 'Textures' : '', path.basename(m[2]))); // a kit's models, and their shared Textures/
});
const logs = [];
page.on('console', m => logs.push(m.type() + ' ' + m.text()));
page.on('pageerror', e => logs.push('pageerror ' + e.message));
page.on('response', r => { if (r.status() >= 400) logs.push('error ' + r.status() + ' ' + r.url()); });
const quality = opt('quality', phone ? 'phone' : 'high'); // a fidelity tier (web/runtime/quality.js)
const variant = (phone ? '-phone' : '') + (opt('quality') ? '-' + quality : ''); // goldens/play/<name><variant>.png
// --quality auto: no tier given, so the page picks it (the player's setting or Automatic).
// --spawnff: keep the ForceField a SpawnLocation gives (off by default here: its sparkles move from frame to frame, and
// most scenes and goldens are shot at the spawn in its first 10 s).
const q = new URLSearchParams({ test: '1', ...(quality === 'auto' ? {} : { quality }), ...(args.includes('--spawnff') ? {} : { spawnff: '0' }) });
if (opt('place')) q.set('place', '../' + opt('place'));
if (opt('skin')) q.set('skin', '../' + opt('skin'));
if (opt('character')) q.set('character', '../' + opt('character'));
if (opt('body')) q.set('body', opt('body')); // a generated R15 body: a preset name or JSON (runtime/bodygen.js)
async function load(extra = {}) {
  const p = new URLSearchParams(q);
  for (const [k, v] of Object.entries(extra)) p.set(k, v);
  await page.goto(`http://127.0.0.1:${srv.port}/web/${pageName}.html?${p}`);
  try { await page.waitForFunction(g => window[g] && (window[g].ready || window[g].error), G, { timeout: 120000 }); }
  catch (e) { console.log('TIMEOUT\n' + logs.join('\n')); process.exit(1); }
  const err = await page.evaluate(g => window[g].error, G);
  if (err) { console.log('ERROR', err, '\n' + logs.join('\n')); process.exit(1); }
}
await load();

// The test clock: render frames at a fixed 1/60 s so runs are repeatable.
const api = {
  page, outDir, logs, // logs: console lines from the page (Luau prints arrive as '[luau] ...')
  // Shots, diffs and goldens of a phone or quality run carry its suffix (one run doesn't overwrite another's).
  get variant() { return variant; },
  async frames(n, input = null) { if (noShots) return; await page.evaluate(([n, input, g]) => window[g].frames(n, input), [n, input, G]); },
  async sim(n, input = null) { await page.evaluate(([n, input]) => window.studio.sim(n, input), [n, input]); },
  async shot(name) { if (noShots) return null; const f = path.join(outDir, name + variant + '.png'); await page.screenshot({ path: f, timeout: 300000 }); console.log('shot', f); return f; },
  // Screenshot compared with goldens/play/<name>.png (saved if missing or with --update).
  // { text: true } for GUI shots: text antialiasing at edges doesn't count (golden.mjs).
  async golden(name, opts = {}) {
    if (noShots) return;
    // Terrain's maps load asynchronously (runtime/terrain.js): wait for them and its shader before a shot of terrain,
    // stepping frames only if it wasn't ready yet.
    const terrainReady = () => page.evaluate(g => { const v = window[g] && window[g].world && window[g].world.terrain; return !v || [...v.chunks.values()].every(e => !e.solid || e.solid.isReady(true)); }, G);
    if (await page.evaluate(g => { const v = window[g] && window[g].world && window[g].world.terrain; return v && v.chunks.size ? v.ready.then(() => true) : false; }, G) && !(await terrainReady())) {
      for (let i = 0; i < 60 && !(await terrainReady()); i++) await api.frames(1);
      await api.frames(1);
    }
    // A shader that failed to compile draws a fallback: never compare or save a golden of that.
    if (logs.some(l => SHADER_ERROR.test(l))) { console.log(`golden ${name}: not compared or saved, a shader failed to compile`); mismatches.push(name); return; }
    const buf = await page.screenshot({ timeout: 300000 });
    const accept = process.env.GOLDEN_ACCEPT_REGION ? process.env.GOLDEN_ACCEPT_REGION.split(',').map(n => +n * (phone ? 2 : 1)) : null; // (CSS px)
    const r = checkGolden(path.join('goldens/play', name + variant + '.png'), buf, { update: args.includes('--update'), diffBase: path.join(outDir, name + variant), text: !!opts.text, region: accept });
    if (r.region) console.log(`golden ${name} re-saved: ${(r.frac * 100).toFixed(3)}% pixels differ, all but ${(r.outside * 100).toFixed(3)}% inside GOLDEN_ACCEPT_REGION`);
    else if (r.saved) console.log('golden saved', name);
    else { console.log(`golden ${name}: ${(r.frac * 100).toFixed(3)}% pixels differ, mean ${r.mean.toFixed(3)}/255`); if (!r.ok) mismatches.push(name); }
  },
  async eval(fn, arg) { return page.evaluate(fn, arg); },
  // Step until a page log line includes `text` (a place script saying it's loaded; at most 60 x 10 frames), then restart
  // the player's animations: loading takes a varying number of frames, which would leave the idle sway anywhere.
  async waitLog(text) {
    for (let i = 0; i < 60 && !logs.some(l => l.includes(text)); i++) { await api.sim(10); await page.waitForTimeout(100); }
    await page.evaluate(() => window.studio.restartAnimations && window.studio.restartAnimations());
  },
  // Load the page again with extra query parameters (e.g. { character: '../x.glb' }).
  reload: load,
};
const mismatches = [];
const SHADER_ERROR = /Error compiling effect|SHADER ERROR/;
const scenario = opt('scenario');
// A scenario that never finishes (a shader that fails to compile leaves whenReadyAsync waiting forever)
// says what the page said and fails, rather than hanging the suite.
const limit = Number(opt('timeout', '900')) * 1000;
const watchdog = setTimeout(() => {
  const said = logs.filter(l => /^(error|warning|pageerror)/.test(l));
  console.log(`TIMEOUT after ${limit / 1000} s` + (said.length ? '; page said:\n' + said.join('\n') : ''));
  process.exit(3);
}, limit);
try {
  if (scenario) { const mod = await import(path.resolve(scenario)); await mod.default(api); }
  else { await api.frames(30); await api.shot(path.basename(opt('place', 'baseplate'), '.luau')); }
} catch (e) {
  // A failing scenario: the page's errors and warnings first (they usually name the cause).
  const said = logs.filter(l => /^(error|warning|pageerror)/.test(l));
  if (said.length) console.log('page said:\n' + said.join('\n'));
  throw e;
}
clearTimeout(watchdog);
const errs = logs.filter(l => /^error|pageerror/.test(l));
if (errs.length) console.log(errs.join('\n'));
await browser.close();
srv.close();
if (mismatches.length) { console.log('GOLDEN MISMATCH', mismatches.join(' ')); process.exit(2); }
if (logs.some(l => SHADER_ERROR.test(l))) { console.log('SHADER COMPILE ERROR (see the page errors above)'); process.exit(4); }
