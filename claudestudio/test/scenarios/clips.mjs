// The R15 clips (assets/characters/r15/anims, tools/kaykitanims.mjs) on the default character, held at chosen
// times (the character's own state machine paused), from the side:
// - every clip the character plays is ours or CC0 (its file names its source; none is Roblox's);
// - each one's poses are shot at four times through it (build/play/clip-<name>-<k>.png, for looking at), and one
//   pose of each is a golden (clip-<name>);
// - a looping clip's last key matches its first (no pop at the loop);
// - in the walk a foot is near the ground at every time (the body is carried, not floating); the run comes down each
//   stride with a short flight between; no part goes far below the ground.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const E = (fn, arg) => t.eval(fn, arg);
  await t.sim(30);
  const names = ['idle', 'walk', 'run', 'jump', 'fall', 'sit', 'climb', 'swim', 'swimidle'];
  const files = await E(async names => {
    const out = {};
    for (const n of names) { const r = await fetch(`../assets/characters/r15/anims/${n}.json`); out[n] = r.ok ? await r.json() : null; }
    return Object.fromEntries(Object.entries(out).map(([n, j]) => [n, j && { source: j.source || '', loop: j.loop, length: j.length,
      pop: j.loop ? Math.max(...j.keyframes[0].poses.map((p, i) => Math.max(...p[1].map((v, c) => Math.abs(v - j.keyframes.at(-1).poses[i][1][c]))))) : 0 }]));
  }, names);
  const bad = names.filter(n => !files[n] || !/KayKit|Claude Studio/.test(files[n].source) || /roblox/i.test(files[n].source));
  check(!bad.length, `every clip is ours or KayKit's (CC0), none Roblox's (${names.map(n => n + ': ' + (files[n] ? files[n].source : 'missing')).join('; ')})`);
  const pops = names.filter(n => files[n] && files[n].loop && files[n].pop > 0.02);
  check(!pops.length, `looping clips end where they start (largest difference, last key to first: ${names.filter(n => files[n] && files[n].loop).map(n => n + ' ' + files[n].pop.toFixed(3)).join(', ')})`);

  // Hold the character in a clip at a time: its state machine's play() and the clock paused.
  await E(() => {
    const a = window.studio.player.anim;
    a._play = a.play; a._update = a.update;
    a.play = () => {}; a.update = function () { return a._update.call(a, 0); };
  });
  const STATE = { run: 'sprint' }; // (the character's state for a clip file, where they differ: runtime/r15clips.js)
  const hold = (file, u) => E(([clip, u]) => {
    const P = window.studio.player, a = P.anim, c = a.clips[clip], len = (c.to - c.from) / c.fps;
    a.layers = [{ clip, time: u * len, weight: 1, target: 1, speed: 0 }]; a._update.call(a, 0);
    // The lowest and highest point of the drawn body, in studs over the feet's ground.
    let lo = Infinity, hi = -Infinity;
    for (const b of P.parts) for (const c of b.corners()) { lo = Math.min(lo, c.y); hi = Math.max(hi, c.y); }
    return { lo: lo - P.footPosition.y, hi: hi - P.footPosition.y };
  }, [STATE[file] || file, u]);
  const view = (yawDeg, pitchDeg, zoom) => E(([y, p, z]) => { const c = window.studio.camera; c.yaw = y * Math.PI / 180; c.pitch = p * Math.PI / 180; c.zoom = z; c.dist = z; }, [yawDeg, pitchDeg, zoom]);
  const face = await E(() => window.studio.player.yaw * 180 / Math.PI);
  await view(face + 90 - 25, 8, 10); // the side, a little to the front (the cape hides the legs from behind)
  const ground = {};
  for (const n of names) {
    ground[n] = [];
    for (let k = 0; k < 4; k++) {
      ground[n].push(await hold(n, k / 4));
      await t.frames(2);
      await t.shot(`clip-${n}-${k}`);
      if (k === 1) await t.golden(`clip-${n}`);
    }
  }
  const lows = n => ground[n].map(s => s.lo.toFixed(2)).join(', ');
  check(ground.walk.every(s => s.lo < 0.35 && s.lo > -0.25), `walk: the lowest point stays at the ground through the cycle (${lows('walk')} studs)`);
  // A run leaves the ground between strides (a long-legged body tucks its feet higher): down at some time, never far up.
  check(ground.run.some(s => s.lo < 0.15) && ground.run.every(s => s.lo < 0.5 && s.lo > -0.25), `run: a foot comes down each stride, and the flight between is short (${lows('run')} studs)`);
  console.log('heights', JSON.stringify(Object.fromEntries(Object.entries(ground).map(([n, g]) => [n, g.map(s => [+s.lo.toFixed(2), +s.hi.toFixed(2)])]))));
  await E(() => { const a = window.studio.player.anim; a.play = a._play; a.update = a._update; });
  if (fail.length) throw new Error(fail.length + ' check(s) failed');
}
