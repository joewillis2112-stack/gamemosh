// The Long Dusk: First Watch. Shows the night that rules.js works out.
import { createWorld } from '../../world.js'; import { createControls } from '../../controls.js'; import { createSound } from '../../sound.js'; import { newNight, CARRY } from './rules.js';

const LINES = {
  start: ['The others went to find water. You drew the short stick.', 'There are more sticks in the grass. Keep the fire fed.'], coming: ['There is a Dark coming over the hills. They pass, if you let them.'], here: ['Well. There it is.'], eyes: ['Something is out there. Hold it in the middle of your view. It hates that.'], low: ['The fire is getting ideas about quitting.', 'Low. Feed it or explain it to the others.'], embers: ['Only embers. Now, now, now.'],
  touch: ['It took your light. It will come back. The light, that is. Both, actually.', 'Cold hands. No hands, actually. You dropped everything.', 'You did not see that one. That is how it works.'], smother: ['They are at the fire.'], 'wagon out': ['The wagon lamp just went out. On its own. You could go and light it.'], 'wagon lit': ['The wagon glows again. It looks almost brave.'],
  edge: ['Past here it is only grass, and whatever is standing in it.'], read: ['"Here lies someone who went to see about a noise."', '"Here lies someone who went to see about a noise." You decide not to.'], lifting: ['The sky is remembering itself.'], first: ['That is one. Four is all you can carry.'], full: ['Arms full. Back to the fire.'],
};
const ACTION = { feed: 'Feed the fire', light: 'Light the lamp', read: 'Read it' };

export default async function game({ canvas, load, tier, test = false }) {
  const ui = document.createElement('div'); ui.className = 'ui'; ui.innerHTML = `<div class="load"><b>The Long Dusk</b><i></i></div>`; document.body.append(ui); const $ = q => ui.querySelector(q);
  const W = await createWorld({ canvas, load: async n => load(n), tier, test }), U = W.U, T = W.T, P = W.A.place, snd = createSound();
  ui.innerHTML = `<div class="title"><h1>The Long Dusk</h1><h2>First Watch</h2><p>A Dark is coming over the hills.<br>Keep the fire going until it passes.</p><button class="go">Keep watch</button><small></small></div><div class="say" aria-live="polite"></div><svg class="aim" viewBox="-30 -30 60 60" hidden><circle r="1.8" class="dot"/><circle r="17" class="far"/><circle r="17" class="fill" pathLength="100"/></svg><div class="arms" hidden></div><button class="act" hidden></button><button class="mute" aria-label="Sound">Sound on</button><div class="end" hidden><h1></h1><p></p><button class="go2">Another night</button><small></small></div>`;
  let S, mode = 'title', shown = [], sway = [0, 0, 0, 0], bob = 0, steps = 0, clock = 0, hurt = 0, black = 1, wag = 1.5, count = {}, sayT = 0, queue = [], breath = 5, endAt = 0, last = 0; let popped = -9; const pace = { n: 0, ms: 0 };
  const act = () => { if (mode !== 'play') return; const w = S.act(); if (w === 'feed') { U.uFeed.value = U.uTime.value; } handle(); };
  const C = createControls(ui, { act }); $('.act').onclick = act; $('.title small').textContent = C.touch ? 'Left thumb walks, right thumb looks. Headphones help.' : 'WASD to walk, mouse to look, E to act, Shift to run. Headphones help.';
  const say = (key, i) => { const l = LINES[key]; if (!l) return; count[key] = (count[key] || 0) + 1; const s = l[Math.min(l.length - 1, i ?? (key === 'touch' ? (count[key] - 1) % l.length : count[key] - 1))]; queue.push(s); if (queue.length > 2) queue.splice(0, queue.length - 2); };
  function begin() { S = newNight({ fire: P.fire, wagon: P.wagon, rand: Math.random }); shown.forEach(s => W.scene.remove(s.m)); shown = []; count = {}; queue = []; sayT = .8; $('.say').classList.remove('on'); mode = 'play'; C.on = true; snd.start(); $('.title').hidden = $('.end').hidden = true; $('.arms').hidden = false; say('start', 0); say('start', 1); U.uFeed.value = -99; black = Math.max(black, .6); C.turn = C.tilt = 0; }
  $('.go').onclick = () => { snd.start(); begin(); }; $('.go2').onclick = begin; $('.mute').onclick = () => { const m = $('.mute').textContent === 'Sound on'; $('.mute').textContent = m ? 'Sound off' : 'Sound on'; snd.mute(m); try { localStorage.setItem('firstwatch:mute', m ? 1 : ''); } catch { /* (kept only for now) */ } }; try { if (localStorage.getItem('firstwatch:mute')) $('.mute').click(); } catch { /* */ }
  S = newNight({ fire: P.fire, wagon: P.wagon });

  function handle() { for (const e of S.events.splice(0)) {
    const n = e.name; if (n === 'stick') { snd.fx('stick'); if (e.n === 1 && !count.first) say('first'); if (e.n === CARRY && !count.full) say('full'); } if (n === 'feed') snd.fx('feed'); if (n === 'coming') { say(n); snd.fx('dark'); } if (n === 'here' || n === 'eyes' || n === 'low' || n === 'embers' || n === 'smother' || n === 'edge' || n === 'read') { if (!(n === 'smother' && count[n]) && !(n === 'low' && count[n] > 2)) say(n); }
    if (n === 'fled') { snd.fx('fled', e); popped = clock; } if (n === 'touch') { snd.fx('touch'); hurt = 1; say(n); } if (n === 'wagon out') { say(n); snd.fx('out', { x: S.lampAt[0], y: S.lampAt[1] }); } if (n === 'wagon lit') { say(n); snd.fx('light'); } if (n === 'lifting') { say(n); snd.fx('lift'); }
    if (n === 'won' || n === 'lost') { mode = 'end'; endAt = clock + (n === 'won' ? 3.5 : 3); C.on = false; C.release(); if (n === 'lost') snd.fx('lost'); let best = 0; try { best = +localStorage.getItem('firstwatch:nights') || 0; if (n === 'won') localStorage.setItem('firstwatch:nights', ++best); } catch { /* */ }
      $('.end h1').textContent = n === 'won' ? 'It passed' : 'The fire is out'; $('.end p').textContent = n === 'won' ? `Hoofbeats, and voices arguing about whose idea this was. You burned ${S.burnt} stick${S.burnt === 1 ? "" : "s"}, stared down ${S.stared}, and were touched ${S.touched === 0 ? 'by nothing at all' : S.touched === 1 ? 'once' : S.touched + ' times'}. "Quiet night?" they ask.${best > 1 ? ` Nights kept: ${best}.` : ''}` : `You kept it for ${Math.floor(S.t / 60)} minutes and ${Math.floor(S.t % 60)} seconds. In the morning, if there is one, someone will put up a stone. "Let the fire go out," it will say.`; }
  } }
  const flick = (t, s) => 1 + .10 * Math.sin(t * 9.1 + s) + .07 * Math.sin(t * 17.3 + s * 2) + .05 * Math.sin(t * 31.7 + s * 3), lerp = (a, b, k) => a + (b - a) * k, v3 = new T.Vector3(), m4 = new T.Matrix4(), m5 = new T.Matrix4();

  function frame(dt, input) {
    clock += dt; const p = S.p, D = S.dark, t = U.uTime.value; let walk = 0;
    if (mode === 'play') { const i = input || C.read(dt); p.turn += i.turn || 0; p.tilt = Math.max(-1.2, Math.min(1.1, p.tilt + (i.tilt || 0))); const vx = p.vx, vy = p.vy; S.step(dt, i); handle(); walk = Math.hypot(p.vx, p.vy);
      const ax = (p.vx - vx) / Math.max(dt, .004), ay = (p.vy - vy) / Math.max(dt, .004); for (const [k, a] of [[0, ax], [1, ay]]) { sway[k + 2] += (-sway[k] * 38 - sway[k + 2] * 2.2 - a * .9) * dt; sway[k] = Math.max(-.7, Math.min(.7, sway[k] + sway[k + 2] * dt)); }
      if (walk > .4) { const was = Math.floor(bob / Math.PI); bob += dt * (p.run ? 11 : 7.4); if (Math.floor(bob / Math.PI) !== was) snd.fx('step', { run: p.run }); }
      breath -= dt; const near = S.eyes.filter(e => e.flee <= 0 && e.d < 7).sort((a, b) => a.d - b.d)[0]; if (breath < 0) { breath = 2.6 + Math.random() * 3; if (near) snd.fx('breath', near); }
    } else if (mode === 'end') { S.step(dt, { x: 0, y: 0 }); if (clock > endAt && $('.end').hidden) { $('.end').hidden = false; queue = []; $('.say').classList.remove('on'); sayT = 1e9; if (pace.n > 60) $('.end small').textContent = `Ran at ${Math.round(1000 * pace.n / pace.ms)} frames a second, picture at ${Math.round(W.scale * 100)}%.`; $('.arms').hidden = true; $('.act').hidden = true; } }
    black += ((mode === 'end' && S.phase === 'lost' ? .72 : 0) - black) * Math.min(1, dt * 1.4); hurt = Math.max(0, hurt - dt * .7);

    // where you stand, or the slow turn round the camp behind the title
    if (mode === 'title') { const wide = W.camera.aspect > 1.2, a = 3.7 + Math.sin(clock * .05) * (wide ? .55 : .3), r = wide ? 7.6 : 9.2, x = 1 + Math.sin(a) * r, y = -.6 + Math.cos(a) * r; W.look(x, y, W.height(x, y) + 1.45, Math.atan2(.6 - x, .2 - y) - (wide ? .27 : -.03), wide ? .02 : -.30); U.uLan.value.w = 0; W.lantern.visible = W.staff.visible = false; }
    else {
      const up = 1.62 + Math.abs(Math.sin(bob)) * .035 * Math.min(1, walk / 2), z = W.height(p.x, p.y) + up; W.look(p.x, p.y, z, p.turn, p.tilt, Math.sin(bob) * .004 * walk); W.lantern.visible = W.staff.visible = true;
      // the staff leans in from the right, the lantern hangs from its hook and swings as you walk
      const fw = .66, half = Math.tan(W.camera.fov * Math.PI / 360) * W.camera.aspect, rt = Math.min(.46, fw * half * (W.camera.aspect < 1 ? .92 : .80)), c = Math.cos(p.turn), s = Math.sin(p.turn), k = p.tilt * .55, hx = p.x + s * fw + c * rt, hy = p.y + c * fw - s * rt, hz = z - (W.camera.aspect < 1 ? .30 : .20) + k * .5 + Math.sin(bob * 2) * .008 * Math.min(1, walk / 2);
      m4.makeRotationZ(-p.turn).multiply(m5.makeRotationY(.10)).multiply(m5.makeRotationX(-.16)).setPosition(hx, hy, hz); W.staff.at.copy(m4); v3.set(-.115, 0, .172).applyMatrix4(m4); const l = p.lamp * flick(t, 5) * (hurt > .8 ? .2 : 1);
      W.lantern.at.makeRotationFromEuler(new T.Euler(sway[1] * 1 + Math.sin(t * 1.3) * .015, -sway[0] + Math.sin(t * 1.7) * .012, -p.turn + .5)).multiply(m5.makeTranslation(0, 0, -.335)).setPosition(v3.x + sway[0] * .33, v3.y + sway[1] * .33, v3.z - .335 * Math.cos(sway[0]) * Math.cos(sway[1]));
      const e = W.lantern.at.elements; W.flameAt.set(e[12] + e[8] * .088, e[13] + e[9] * .088, e[14] + e[10] * .088); U.uLan.value.set(W.flameAt.x, W.flameAt.y, W.flameAt.z, l * (7 + 25 * D)); const g = W.lightAt(p.x, p.y); W.lantern.light.set(...g); W.staff.light.set(...g);
    }
    // the night
    const fire = S.level * flick(t, 0) * (S.embers ? .12 : 1) + (S.embers && S.phase === 'play' ? .05 : 0); U.uLevel.value = S.level; U.uFire.value = fire * 1.25; U.uMix.value = D; U.uSky.value = lerp(1, .045, D); U.uFog.value = lerp(.004, .030 + .012 * Math.sin(clock * .21), D); W.last.ex.value = 2 ** P.EXPOSURE * lerp(1, 1.75, D); W.last.black.value = black; W.last.hurt.value = hurt;
    wag = lerp(wag, S.wagLit ? lerp(2.8, 1.7, D) : 0, Math.min(1, dt * (S.wagLit ? 1.5 : 6))); U.uWag.value = wag * flick(t * .6, 9);
    W.eyes.length = 0; for (const e of S.eyes) { const gone = e.flee > 0 ? Math.max(0, e.flee - 4) * .5 : 1; W.eyes.push({ p: [e.x, e.y, W.height(e.x, e.y) + .52 * e.size + .04 * Math.sin(t * 1.1 + e.seed)], open: e.blink < 0 ? .03 : Math.min(1.1, .72 + e.stare * .5), shine: (e.flee > 0 ? 0 : 1) * Math.min(1, .16 + 5 * p.lamp / (1 + e.d * e.d * .05) * .2 + (e.looked ? .25 : 0)), seen: Math.min(1, gone) * Math.min(1, D * 1.4), size: e.size, seed: e.seed }); }
    // sticks on the ground
    for (let i = shown.length; i--;) if (!S.sticks.includes(shown[i].s)) { W.scene.remove(shown[i].m); shown[i].m.material.dispose(); shown.splice(i, 1); } for (const s of S.sticks) if (!shown.some(o => o.s === s)) { const m = W.stick(s.kind, s.x, s.y); m.place(s.x, s.y, W.height(s.x, s.y) + .10, s.turn, .1, 1.05); shown.push({ s, m }); } for (const o of shown) o.m.mark.value = (.55 + .45 * Math.sin(clock * 2.4 + o.s.id * 9)) * Math.max(0, 1 - Math.hypot(o.s.x - p.x, o.s.y - p.y) / 9) * lerp(1, .8, D);
    snd.set(mode === 'title' ? { x: 0, y: -4, turn: 0 } : p, { fire: Math.min(1, fire), dark: D, fx: S.fire[0], fy: S.fire[1], quiet: S.eyes.length ? 1 : 0 });
    // the mark in the middle: a dot; a ring when something is near it; it fills while you hold, and jumps when that works
    const aim = mode === 'play' && S.aim, am = $('.aim'), pop = clock - popped < .35; am.toggleAttribute('hidden', mode !== 'play'); am.classList.toggle('near', !!aim || pop); am.classList.toggle('pop', pop); $(".fill").style.strokeDasharray = `${pop ? 100 : Math.round(100 * (aim ? aim.k : 0))} 200`; C.sense = aim ? (aim.on ? .5 : .75) : 1; // and your aim steadies near one
    // words
    if (mode !== 'title') { sayT -= dt; if (sayT <= 0) { const s = queue.shift(); $('.say').textContent = s || ''; $('.say').classList.toggle('on', !!s); sayT = s ? 2.2 + s.length * .055 : .2; } const near = mode === 'play' ? S.near() : null, b = $('.act'); b.hidden = !near; if (near) { const l = (C.touch ? '' : 'E  ') + ACTION[near]; if (b.textContent !== l) b.textContent = l; } const n = p.carry.length; if ($('.arms').dataset.n !== '' + n) { $('.arms').dataset.n = n; $('.arms').innerHTML = Array.from({ length: CARRY }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join(''); } }
    W.render(dt);
  }
  const G = { W, frame, begin, C, snd, get S() { return S; }, get mode() { return mode; } };
  if (!test) { const loop = now => { const ms = now - last; last = now; if (document.visibilityState === 'visible') { frame(Math.min(.05, ms / 1000 || .016)); W.pace(ms); if (ms < 500 && mode === 'play') { pace.n++; pace.ms += ms; } } requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
  return G;
}
