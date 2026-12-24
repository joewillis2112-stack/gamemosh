#!/usr/bin/env node
// Claude Studio's front door. Prints little on purpose: every line it prints is a line some Claude has to read.
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname), py = path.join(here, '../.cache/film/venv/bin/python'), build = path.join(here, 'build');
const [cmd, name, ...rest] = process.argv.slice(2), has = k => rest.includes('--' + k), opt = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; };
const HELP = `node claudestudio/studio.mjs ...
  setup                              Blender (pip, free) into .cache/film; about 20 s, once
  find WORDS [--kind models|hdris|textures]   Poly Haven's CC0 library: ids and a contact sheet to look at
  film NAME --still 40[,80] [--size 60] [--samples 10]     look before you render
  film NAME --render [--frames 1-120]                      in the background; carries on where it stopped
  film NAME --status
  film NAME --cut [--sound "wind=.4 fire=.8 crickets=.3"] [--frames 1-120]    frames to build/film/NAME.mp4
  pixel NAME build | bots [games] | look SCRIPT.js [out.png]     2-bit games (claudestudio/pixel/README.md)
  say "WORDS" [--voice am_michael] [--speed .92] [--out x.wav] | voices      free speech, with the time of every sound (claudestudio/voice/voice.py)
  world NAME bake [--draft] [--only set,light,...] | pack | build | check | bots [nights] | look SHOTS.mjs [out.png] [--phone]     3D games (claudestudio/world/README.md)`;
const run = (bin, args, keep) => { const r = spawnSync(bin, args, { cwd: here, encoding: 'utf8', maxBuffer: 1e9 }); const all = (r.stdout + r.stderr).split('\n'); const out = keep ? all.filter(l => keep.test(l)) : all; if (r.status) { console.log(all.filter(l => !/^\d\d:\d\d|Fra:|CUEW/.test(l)).slice(-12).join('\n')); process.exit(1); } if (out.length) console.log(out.join('\n').trim()); };
const needBlender = () => { if (!fs.existsSync(py)) run('bash', ['film/setup.sh'], /ready/); };

if (cmd === 'setup') run('bash', ['film/setup.sh'], /ready/);
else if (cmd === 'find') { needBlender(); run(py, ['film/find.py', name, opt('kind', 'models')]); }
else if (cmd === 'say' && name) { needBlender(); run(py, ['voice/voice.py', 'say', name, ...rest]); }
else if (cmd === 'voices') { needBlender(); run(py, ['voice/voice.py', 'voices']); }
else if (cmd === 'film' && name) {
  needBlender(); const film = `film/films/${name}.py`, dir = path.join(build, 'film', name), frames = () => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /^frame_\d+\.png$/.test(f)) : [];
  const pass = ['size', 'samples', 'frames'].flatMap(k => opt(k) ? ['--' + k, opt(k)] : []);
  if (opt('still')) run(py, ['film/render.py', film, '--still', opt('still'), ...pass], /^(still|built)/);
  else if (has('render')) { fs.mkdirSync(dir, { recursive: true }); const log = fs.openSync(path.join(dir, 'log.txt'), 'w'); spawn('nice', ['-n', '10', py, 'film/render.py', film, ...pass], { cwd: here, detached: true, stdio: ['ignore', log, log] }).unref(); console.log(`rendering in the background: studio.mjs film ${name} --status`); }
  else if (has('status')) { const f = frames(), t = f.map(x => fs.statSync(path.join(dir, x)).mtimeMs).sort((a, b) => a - b), n = Math.min(10, t.length - 1); console.log(`${f.length} frames` + (n > 0 ? `, ${((t.at(-1) - t.at(-1 - n)) / n / 1000).toFixed(0)} s each lately` : '')); }
  else if (has('cut')) {
    const fps = +opt('fps', 24), [lo, hi] = (opt('frames') || `1-${frames().length}`).split('-').map(Number), secs = (hi - lo + 1) / fps, wav = path.join(build, 'film', name + '.wav'), out = path.join(build, 'film', name + '.mp4');
    if (opt('sound') === 'film') run(py, ['film/foley.py', film, wav]); else if (opt('sound')) run(py, ['film/sound.py', wav, String(secs), ...opt('sound').split(' ')]);  // 'film': its own cues
    // A little of the lens and the film: glow round the lights, a soft vignette, grain, and fades.
    const look = `split[a][b];[b]gblur=sigma=14,curves=all='0/0 0.6/0 1/0.55'[g];[a][g]blend=all_mode=screen,vignette=angle=0.26,noise=alls=3:allf=t,fade=t=in:d=0.5,fade=t=out:st=${secs - .5}:d=0.5,scale=1920:-2:flags=lanczos,format=yuv420p`;
    run('ffmpeg', ['-y', '-v', 'error', '-framerate', String(fps), '-start_number', String(lo), '-i', path.join(dir, 'frame_%04d.png'), ...(opt('sound') ? ['-i', wav, '-c:a', 'aac', '-b:a', '160k'] : []), '-frames:v', String(hi - lo + 1), '-filter_complex', `[0:v]format=gbrp,${look}[v]`, '-map', '[v]', ...(opt('sound') ? ['-map', '1:a'] : []), '-c:v', 'libx264', '-crf', '20', '-preset', 'slow', '-movflags', '+faststart', out]);
    console.log(`${out}  ${secs.toFixed(1)} s, ${(fs.statSync(out).size / 1e6).toFixed(1)} MB`);
  } else console.log(HELP);
} else if (cmd === 'pixel' && name) {
  const [what, ...more] = rest;
  if (what === 'build') run('node', ['pixel/build.mjs', name]); else if (what === 'bots') run('node', ['pixel/bots.mjs', name, ...more]); else if (what === 'look') run('node', ['pixel/look.mjs', name, ...more]); else console.log(HELP);
} else if (cmd === 'world' && name) {
  const [what, ...more] = rest;
  if (what === 'bake') { needBlender(); run(py, ['world/bake.py', name, ...more], /^\[ *\d+s\]/); } else if (what === 'pack') run(py, ['world/pack.py', name]); else if (what === 'build') run('node', ['world/build.mjs', name]); else if (what === 'bots') run('node', [`world/games/${name}/bots.mjs`, ...more]); else if (what === 'look') run('node', ['world/look.mjs', name, ...more]); else if (what === 'check') run('node', ['world/check.mjs', name]); else console.log(HELP);
} else console.log(HELP);
