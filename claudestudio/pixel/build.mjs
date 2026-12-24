// Builds a pixel game into one HTML file: node pixel/build.mjs long_dusk  ->  pixel/games/long_dusk/long_dusk.html
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), name = process.argv[2], dir = path.join(here, 'games', name);
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'game.json'), 'utf8'));
const read = f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
const data = { ...meta, fonts: read('fonts.json'), pics: read('pics.json'), ...(fs.existsSync(path.join(dir, 'voices.json')) && { voices: read('voices.json') }) };
const entry = `import { createConsole } from './pixel.js'; import game from './games/${name}/game.js';
const data = JSON.parse(document.getElementById('data').textContent);
const P = window.P = createConsole({ canvas: document.querySelector('canvas'), w: data.w, h: data.h, fonts: data.fonts, pics: data.pics, palettes: data.palettes, voices: data.voices });
if (location.hash.startsWith('#test=')) Object.assign(data, JSON.parse(decodeURIComponent(location.hash.slice(6)))); // (look.mjs: start partway)
P.name = ${JSON.stringify(name)}; P.pal(Object.keys(data.palettes)[0]); if (!location.hash.includes('test')) P.run(); game(P, data);`;
const out = await build({ stdin: { contents: entry, resolveDir: here, loader: 'js' }, bundle: true, write: false, minify: true, format: 'iife', target: 'es2021', logLevel: 'warning' });
const style = `<style>html,body{margin:0;height:100%;background:${meta.back};color-scheme:dark;overflow:hidden;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
main{position:fixed;inset:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);display:grid;place-items:center}canvas{image-rendering:pixelated;display:block;outline:none}</style>`;
const body = `<main><canvas tabindex="0" aria-label="${meta.title}, a 2-bit game"></canvas></main><script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script>${out.outputFiles[0].text.replace(/<\/script/g, '<\\/script')}</script>`;
const about = `<title>${meta.title}</title><meta name="claude:search" content="${meta.about}">`;
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">${about}${style}</head><body>${body}</body></html>`;
fs.writeFileSync(path.join(dir, name + '.html'), html);
// The same page for publishing as an artifact.
fs.mkdirSync(path.join(here, '../build/pixel'), { recursive: true });
fs.writeFileSync(path.join(here, '../build/pixel', name + '.page.html'), html.replace(about, () => `${about}<meta name="claude:viewport-fit-sides" content="cover">`));
console.log(`${name}.html ${(html.length / 1024).toFixed(0)} KB (code ${(out.outputFiles[0].text.length / 1024).toFixed(0)} KB)`);
