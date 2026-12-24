// Claude Studio, pixel: a tiny console for 2-bit games. Four shades, bit fonts, dithered pictures, chip sound, touch.
// A game is `export default async (P, data) => {...}`: it sets P.draw (called every frame) and awaits P.menu, P.say,
// P.wait. See pixel/README.md. Nothing here needs a library; pixel/build.mjs makes one HTML file.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => (v + .5) / 16);

export function createConsole({ canvas, w = 192, h = 256, fonts = {}, pics = {}, palettes, voices, headless = false }) {
  const buf = new Uint8Array(w * h);
  const P = { w, h, buf, t: 0, frame: 0, draw: () => {}, headless, pointer: { x: -99, y: -99, down: false } };
  const unpacked = {};

  // ---- drawing: c is a shade 0 (dark) to 3 (light)
  P.cls = (c = 0) => buf.fill(c);
  P.px = (x, y, c) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < w && y < h) buf[y * w + x] = c; };
  P.get = (x, y) => x >= 0 && y >= 0 && x < w && y < h ? buf[y * w + x] : 0;
  P.rect = (x, y, rw, rh, c) => { for (let j = Math.max(0, y | 0); j < Math.min(h, (y + rh) | 0); j++) buf.fill(c, j * w + Math.max(0, Math.min(w, x | 0)), j * w + Math.max(0, Math.min(w, (x + rw) | 0))); };
  // A fractional shade, dithered: 1.5 is half ones, half twos.
  P.shade = (x, y, v) => { x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < w && y < h) buf[y * w + x] = Math.max(0, Math.min(3, Math.floor(v + BAYER[(y & 3) * 4 + (x & 3)]))); };
  P.dither = (x, y, rw, rh, v) => { for (let j = y | 0; j < y + rh; j++) for (let i = x | 0; i < x + rw; i++) P.shade(i, j, typeof v === 'function' ? v(i, j) : v); };
  P.line = (x0, y0, x1, y1, c) => { const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)))); for (let i = 0; i <= n; i++) P.px(Math.round(x0 + (x1 - x0) * i / n), Math.round(y0 + (y1 - y0) * i / n), c); };
  P.disc = (cx, cy, r, c) => { for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) if (x * x + y * y <= r * r + r * .6) (typeof c === 'number' && c % 1 === 0 ? P.px : P.shade)(cx + x, cy + y, c); };
  P.ring = (cx, cy, r, c) => { for (let a = 0, n = Math.ceil(r * 7); a < n; a++) P.px(Math.round(cx + Math.cos(a / n * 6.2832) * r), Math.round(cy + Math.sin(a / n * 6.2832) * r), c); };
  // A panel with clipped corners.
  P.panel = (x, y, pw, ph, fill = 0, edge = 2) => { P.rect(x + 1, y, pw - 2, ph, edge); P.rect(x, y + 1, pw, ph - 2, edge); P.rect(x + 1, y + 1, pw - 2, ph - 2, fill); };
  P.pic = (name, x = 0, y = 0, fade = 0) => {
    const [pw, ph, b64] = pics[name] || [0, 0, '']; if (!pw) return;
    const d = unpacked[name] || (unpacked[name] = Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
    for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) { const k = j * pw + i, v = d[k >> 2] >> (6 - (k & 3) * 2) & 3; fade ? P.shade(x + i, y + j, v - fade) : P.px(x + i, y + j, v); }
  };
  // A sprite: rows of characters, 0-3 a shade, anything else clear.
  P.spr = (rows, x, y, flip = false) => { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = rows[j].charCodeAt(flip ? rows[j].length - 1 - i : i) - 48; if (c >= 0 && c < 4) P.px(x + i, y + j, c); } };
  // A picture with a clear shade (-1 there): from pixel/bake.py --sprite, [w, h, base64 of shade+1 one byte each].
  P.img = (name, x, y) => { const [pw, ph, b64] = pics[name]; const d = unpacked[name] || (unpacked[name] = Uint8Array.from(atob(b64), c => c.charCodeAt(0))); for (let j = 0; j < ph; j++) for (let i = 0; i < pw; i++) { const v = d[j * pw + i]; if (v) P.px(x + i, y + j, v - 1); } };

  // ---- text. opts: font, c (shade), align 'left'|'center'|'right', max (letters shown), shadow (a shade)
  P.width = (s, font = 'body') => { const g = fonts[font].g; let x = 0; for (const c of s) x += (g[c] || g['?'])[0]; return x; };
  P.wrap = (s, width, font = 'body') => s.split('\n').flatMap(par => { const out = []; let line = ''; for (const word of par.split(' ')) { const t = line ? line + ' ' + word : word; if (line && P.width(t, font) > width) { out.push(line); line = word; } else line = t; } out.push(line); return out; });
  P.text = (s, x, y, { font = 'body', c = 3, align = 'left', max = 1e9, shadow = -1 } = {}) => {
    const f = fonts[font]; s = String(s);
    if (align !== 'left') x -= align === 'center' ? P.width(s, font) >> 1 : P.width(s, font);
    if (shadow >= 0) P.text(s, x + 1, y + 1, { font, c: shadow, max });
    x |= 0; y |= 0; let n = 0;
    for (const ch of s) {
      if (n++ >= max) break;
      const g = f.g[ch] || f.g['?'];
      for (let r = 3; r < g.length; r++) for (let i = 0, b = g[r]; b && i < g[2]; i++) if (b >> (g[2] - 1 - i) & 1) P.px(x + g[1] + i, y + r - 3, c);
      x += g[0];
    }
    return x;
  };
  P.lines = (rows, x, y, step, o = {}) => { let left = o.max ?? 1e9; rows.forEach((r, i) => { if (left > 0) P.text(r, x, y + i * step, { ...o, max: left }); left -= r.length; }); };

  // ---- colour: a palette of four; changing it fades.
  let pal = null, from = null, to = null, fadeAt = 0, fadeFor = 0;
  const rgb = p => p.map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)));
  P.pal = (name, ms = 0) => { const next = rgb(palettes[name] || name); from = pal || next; to = next; fadeAt = P.t; fadeFor = ms; if (!ms) pal = next; };

  // ---- waiting and choosing
  const later = []; // [time, resolve]
  P.flag = () => {}; // a game says when something won't fit; the bots collect it
  P.wait = ms => headless ? Promise.resolve() : new Promise(r => later.push([P.t + ms, r]));
  let menu = null, tapWaits = [];
  // The options are drawn where the game says ({x, y, w, step}); resolves to the index picked. An option is a string or
  // { label, note (at the right), off (can't be picked) }.
  P.menu = (options, { x = 8, y = 160, w: mw = w - 16, step = 18, pick = 0, cells = null } = {}) => new Promise(res => {
    options = options.map(o => typeof o === 'string' ? { label: o } : o);
    if (headless) return res(P.bot(options));
    tapWaits = []; // (a tap someone was waiting for no longer counts: this menu gets it)
    menu = { options, x, y, w: mw, step, cells, at: Math.max(0, options.findIndex((o, i) => i >= pick && !o.off)), born: P.t, res };
  });
  const choose = i => { const m = menu; if (!m || m.options[i]?.off) return P.sfx('no'); if (!m.options[i]) return; menu = null; P.sfx('ok'); m.res(i); };
  P.at = () => menu ? menu.at : -1; // the option under the finger; P.menuRow = (option, x, y, w, h, on, i) => {} draws rows a game's own way
  // Waits for a tap or a key.
  P.tap = () => headless ? Promise.resolve() : new Promise(r => tapWaits.push(r));
  function drawMenu() {
    if (!menu) return;
    const m = menu;
    m.options.forEach((o, i) => {
      const k = m.cells?.[i], y = k ? k[1] : m.y + i * m.step, on = i === m.at; if (P.menuRow) return P.menuRow(o, k ? k[0] : m.x, y, k ? k[2] : m.w, k ? k[3] : m.step, on, i);
      if (on) { P.rect(m.x, y, m.w, m.step - 2, 2); P.rect(m.x + 1, y - 1, m.w - 2, m.step, 2); }
      const c = o.off ? 1 : on ? 0 : 3, ty = y + ((m.step - 14) >> 1);
      P.text(o.label, m.x + 6, ty, { c }); if (o.note) P.text(o.note, m.x + m.w - 6, ty, { c, align: 'right' });
    });
  }

  // Asks for a word: a real text box over the screen, so phones raise their keyboard. Resolves to it, or '' if left.
  P.word = (label, max = 9) => headless ? Promise.resolve('') : new Promise(res => {
    const [dark, , warm, light] = pal.map(c => `rgb(${c.map(v => v | 0)})`), f = document.createElement('form');
    f.innerHTML = `<label>${label}<input maxlength="${max}" autocomplete="off" autocapitalize="words" enterkeyhint="done"></label><button>OK</button>`;
    f.style.cssText = `position:fixed;left:50%;top:18%;transform:translateX(-50%);display:flex;gap:10px;align-items:end;padding:14px;background:${dark};border:3px solid ${warm};color:${light};font:16px ui-monospace,Menlo,Consolas,monospace;z-index:9`;
    const i = f.querySelector('input'), b = f.querySelector('button'); i.style.cssText = `display:block;margin-top:8px;width:150px;padding:8px;font:inherit;background:${light};color:${dark};border:0;border-radius:0;outline:3px solid transparent`; b.style.cssText = `padding:9px 14px;font:inherit;background:${warm};color:${dark};border:0`;
    let over = false; const end = v => { if (over) return; over = true; f.remove(); res(v.trim()); };
    f.onsubmit = e => { e.preventDefault(); end(i.value); }; f.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') end(''); }; for (const n of ['pointerdown', 'pointerup']) f.addEventListener(n, e => e.stopPropagation());
    i.onblur = () => setTimeout(() => { if (!f.contains(document.activeElement)) end(i.value); }, 150); document.body.append(f); i.focus();
  });

  // ---- sound: two pulses, a triangle and noise, played from strings of notes
  let ac = null, master = null, bed = null, tune = null, muted = false;
  const NOTE = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const freq = n => { const m = /^([a-g])(#|b)?(\d)$/.exec(n); return 440 * 2 ** ((NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (m[3] - 4) * 12 - 9) / 12); };
  const waves = {}; let noiseBuf = null;
  function voice(kind, f, at, dur, vol, slide = 0, to = master) {
    const g = ac.createGain(); g.connect(to);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(vol, at + .008); g.gain.setTargetAtTime(vol * .5, at + .03, .08); g.gain.setTargetAtTime(0, at + dur * .8, .03 + dur * .06);
    let s;
    if (kind === 'noise') {
      if (!noiseBuf) { noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noiseBuf.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { if (i % 5 === 0) v = Math.random() * 2 - 1; d[i] = v; } }
      s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true; s.playbackRate.value = f / 440;
      if (slide) s.playbackRate.linearRampToValueAtTime(Math.max(.05, (f + slide) / 440), at + dur);
    } else {
      s = ac.createOscillator();
      if (kind === 'tri') s.type = 'triangle';
      else { const duty = kind === 'thin' ? .125 : kind === 'pulse' ? .25 : .5; s.setPeriodicWave(waves[kind] ||= (() => { const n = 24, re = new Float32Array(n), im = new Float32Array(n); for (let k = 1; k < n; k++) re[k] = 2 / (k * Math.PI) * Math.sin(k * Math.PI * duty); return ac.createPeriodicWave(re, im); })()); }
      s.frequency.setValueAtTime(f, at); if (slide) s.frequency.linearRampToValueAtTime(Math.max(20, f + slide), at + dur);
    }
    s.connect(g); s.start(at); s.stop(at + dur + .4);
  }
  P.wake = () => { if (ac || headless) return ac && ac.resume(); try { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.gain.value = muted ? 0 : .5; master.connect(ac.destination); bed = ac.createGain(); bed.connect(master); } catch { ac = null; } };
  // Effects: lists of [voice, note or Hz, start, length, volume, slide in Hz]. P.sounds adds a game's own.
  P.sounds = { ok: [['pulse', 'e5', 0, .05, .16], ['pulse', 'b5', .05, .08, .16]], move: [['pulse', 'e5', 0, .03, .07]], no: [['half', 'c3', 0, .12, .16]] };
  P.sfx = name => { const s = P.sounds[name]; if (ac && s) for (const [k, n, at, d, v, sl] of s) voice(k, typeof n === 'number' ? n : freq(n), ac.currentTime + at, d, v, sl); };
  // A tune: { bpm, tracks: [[voice, volume, 'c4 . e4 - g4:2 …']] }, a step an eighth: '.' rests, '-' holds, 'x' hits the noise.
  P.music = t => { if (tune && t && tune.src === t) return; tune = t && { src: t, step: 60 / t.bpm / 2, tracks: t.tracks.map(([k, v, s]) => [k, v, s.trim().split(/\s+/)]), i: 0, at: ac ? ac.currentTime + .1 : 0 }; };
  function pump() {
    if (!ac || !tune) return;
    if (!tune.at || tune.at < ac.currentTime - .5) tune.at = ac.currentTime + .06;
    while (tune.at < ac.currentTime + .25) {
      for (const [k, v, n] of tune.tracks) {
        const s = n[tune.i % n.length]; if (s === '.' || s === '-') continue;
        let len = 1; while (n[(tune.i + len) % n.length] === '-' && len < 16) len++;
        s === 'x' ? voice('noise', 900, tune.at, .03, v, 0, bed) : voice(k, freq(s), tune.at, len * tune.step * .95, v, 0, bed);
      }
      tune.at += tune.step; tune.i++;
    }
  }
  // Speech, from speak.py: P.say(words) speaks a line that has a voice, and the tune drops under it. P.speech(words): the mouth now (0 to 4) and how far through it is, or null.
  let saying = null; const heard = new Map();
  P.say = words => {
    if (saying && saying.src) try { saying.src.stop(); } catch { /* it had finished */ }
    const v = voices && voices[words]; saying = v ? { words, v, at: P.t, src: null } : null; if (bed) bed.gain.setTargetAtTime(1, ac.currentTime, .2); if (!v || !ac || muted) return v ? v.d : 0; const mine = saying;
    const play = b => { if (saying !== mine || P.t - mine.at > 700) return; const s = mine.src = ac.createBufferSource(), g = ac.createGain(), now = ac.currentTime; s.buffer = b; g.gain.value = .75; s.connect(g); g.connect(master); s.start(); mine.at = P.t; bed.gain.setTargetAtTime(.35, now, .05); bed.gain.setTargetAtTime(1, now + v.d, .3); };
    if (heard.has(words)) play(heard.get(words)); else ac.decodeAudioData(Uint8Array.from(atob(v.a), c => c.charCodeAt(0)).buffer, b => { const x = b.getChannelData(0), n = Math.round(b.sampleRate / 12000); for (let i = 0; i < x.length; i++) x[i] = i % n ? x[i - 1] : Math.round(Math.tanh(x[i] * 2.4) * 7) / 7; heard.set(words, b); play(b); }, () => {}); // 4 bits, 12 kHz: a voice that belongs with the chip music
    return v.d;
  };
  P.speech = words => { if (!saying || saying.words !== words) return null; const k = (P.t - saying.at) / 1000 / saying.v.d; return k < 1 ? { mouth: +(saying.v.m[Math.floor(k * saying.v.m.length)] || 0), part: Math.max(0, k) } : { mouth: 0, part: 1 }; };
  P.mute = on => { muted = on; P.save('muted', on); if (master) master.gain.value = on ? 0 : .5; };
  P.isMuted = () => muted;

  // ---- keeping things (this browser only)
  const key = k => 'pixel:' + (P.name || 'game') + ':' + k;
  P.save = (k, v) => { try { localStorage.setItem(key(k), JSON.stringify(v)); } catch { /* (no storage) */ } };
  P.load = (k, d = null) => { try { return JSON.parse(localStorage.getItem(key(k))) ?? d; } catch { return d; } };

  // ---- the machine
  if (!headless) {
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'), img = ctx.createImageData(w, h), px = new Uint32Array(img.data.buffer);
    const fit = () => { const r = devicePixelRatio || 1, box = canvas.parentElement.getBoundingClientRect(); const s = Math.min(box.width * r / w, box.height * r / h), k = s >= 2 ? Math.floor(s) : s; canvas.style.width = w * k / r + 'px'; canvas.style.height = h * k / r + 'px'; };
    addEventListener('resize', fit); fit();
    const where = e => { const b = canvas.getBoundingClientRect(); P.pointer.x = (e.clientX - b.left) / b.width * w; P.pointer.y = (e.clientY - b.top) / b.height * h; };
    const row = () => !menu ? -1 : menu.cells ? menu.cells.findIndex(c => P.pointer.x >= c[0] && P.pointer.x < c[0] + c[2] && P.pointer.y >= c[1] && P.pointer.y < c[1] + c[3]) : Math.floor((P.pointer.y - menu.y + 1) / menu.step);
    canvas.addEventListener('pointerdown', e => { e.preventDefault(); P.wake(); where(e); P.pointer.down = true; P.pointer.hit = true; if (menu) { const i = row(); if (i >= 0 && i < menu.options.length) menu.at = menu.options[i].off ? menu.at : i; } });
    canvas.addEventListener('pointermove', e => { where(e); if (menu && (P.pointer.down || e.pointerType === 'mouse')) { const i = row(); if (i >= 0 && i < menu.options.length && i !== menu.at && !menu.options[i].off) { menu.at = i; P.sfx('move'); } } });
    addEventListener('pointerup', e => { if (!P.pointer.down) return; where(e); P.pointer.down = false; const wait = tapWaits; tapWaits = []; if (wait.length) return wait.forEach(r => r()); if (menu && P.t - menu.born > 120) { const i = row(); if (i >= 0 && i < menu.options.length) choose(i); } });
    addEventListener('keydown', e => {
      P.wake(); const k = e.key;
      if (tapWaits.length && (k === 'Enter' || k === ' ')) { e.preventDefault(); const t = tapWaits; tapWaits = []; return t.forEach(r => r()); }
      if (!menu) return;
      const side = menu.cells ? 1 : 0, d = k === 'ArrowDown' || (side && k === 'ArrowRight') ? 1 : k === 'ArrowUp' || (side && k === 'ArrowLeft') ? -1 : 0, n = menu.options.length;
      if (d) { e.preventDefault(); let i = menu.at; do i = (i + d + n) % n; while (menu.options[i].off && i !== menu.at); menu.at = i; P.sfx('move'); }
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); choose(menu.at); } else if (k >= '1' && k <= '9') choose(k - 1);
    });
    muted = P.load('muted', false);
    let last = 0;
    P.step = dt => { // one frame (tests call it themselves)
      P.t += dt; P.dt = dt / 1000; P.frame++;
      for (let i = later.length; i--;) if (later[i][0] <= P.t) later.splice(i, 1)[0][1]();
      if (to) { const u = fadeFor ? Math.min(1, (P.t - fadeAt) / fadeFor) : 1, s = Math.round(u * 8) / 8; pal = from.map((c, i) => c.map((v, j) => v + (to[i][j] - v) * s)); }
      P.draw(P.t / 1000); drawMenu(); pump(); P.pointer.hit = false;
      const lut = pal.map(c => 0xff000000 | c[2] << 16 | c[1] << 8 | c[0]);
      for (let i = 0; i < buf.length; i++) px[i] = lut[buf[i]];
      ctx.putImageData(img, 0, 0);
    };
    P.run = () => { const go = now => { P.step(Math.min(50, now - last || 16)); last = now; requestAnimationFrame(go); }; requestAnimationFrame(go); };
  }
  return P;
}
