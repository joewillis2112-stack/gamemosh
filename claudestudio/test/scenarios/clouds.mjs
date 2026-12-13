// Clouds (runtime/clouds.js; classes/Clouds.yaml; create.roblox.com/docs/environment/clouds), looking up at the sky,
// each view compared with the same view with no clouds:
// - none drawn with no Clouds, with one outside the Terrain, or with Enabled false;
// - the defaults (Cover 0.5, Density 0.7) cover part of the sky; Cover 1 nearly all of it; Cover 0 none;
// - a low Density draws lighter, more see-through clouds than a high one; Color tints them;
// - GlobalWind carries the pattern along; night darkens the clouds.
// Golden: the default clouds at midday.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const settle = () => t.eval(() => window.studio.lighting.settled());
  const run = async src => { await t.eval(s => window.studio.vm.run('clouds', s), src); await t.sim(1); await settle(); await t.sim(1); };
  await t.sim(5);
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable
    cam.CFrame = CFrame.new(0, 5, 0) * CFrame.Angles(math.rad(55), 0, 0)
    game.Lighting.ClockTime = 13
    _G.c = Instance.new("Clouds")`);
  const grab = name => t.eval(async name => {
    const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(2);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, px = new Uint8Array(c.width * c.height * 4);
    g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, px);
    (window.shots_ = window.shots_ || {})[name] = px;
  }, name);
  // How much of the view differs from another (more than 12/255 in any channel), the mean difference, and the mean colour.
  const vs = (a, b) => t.eval(([a, b]) => {
    const A = window.shots_[a], B = window.shots_[b];
    let n = 0, diff = 0, sum = 0, col = [0, 0, 0];
    for (let i = 0; i < A.length; i += 4) {
      const d = Math.max(Math.abs(A[i] - B[i]), Math.abs(A[i + 1] - B[i + 1]), Math.abs(A[i + 2] - B[i + 2]));
      n++; sum += d; if (d > 12) diff++; col[0] += A[i]; col[1] += A[i + 1]; col[2] += A[i + 2];
    }
    return { frac: diff / n, mean: sum / n, col: col.map(v => v / n) };
  }, [a, b]);
  const pct = s => (s.frac * 100).toFixed(1) + '%';
  await grab('clear');
  await run('_G.c.Parent = workspace'); await grab('outside');
  check((await vs('outside', 'clear')).frac < 0.001, `a Clouds outside the Terrain draws nothing (${pct(await vs('outside', 'clear'))} differs)`);
  await run('_G.c.Parent = workspace.Terrain'); await grab('default');
  const def = await vs('default', 'clear');
  check(def.frac > 0.1 && def.frac < 0.9, `under the Terrain, the defaults (Cover ${0.5}, Density ${0.7}) cover part of the sky (${pct(def)})`);
  if (t.shot) await t.golden('clouds');
  await run('_G.c.Enabled = false'); await grab('off');
  check((await vs('off', 'clear')).frac < 0.001, 'Enabled false: none');
  await run('_G.c.Enabled = true _G.c.Cover = 1 _G.c.Density = 1'); await grab('full');
  const full = await vs('full', 'clear');
  check(full.frac > 0.9, `Cover 1 covers nearly all of it (${pct(full)})`);
  await run('_G.c.Cover = 0'); await grab('zero');
  check((await vs('zero', 'clear')).frac < 0.001, `Cover 0: none (${pct(await vs('zero', 'clear'))})`);
  await run('_G.c.Cover = 1 _G.c.Density = 0.1'); await grab('thin');
  const thin = await vs('thin', 'clear');
  check(thin.mean < full.mean * 0.6, `a low Density is lighter and more see-through: the sky shows through (mean change ${thin.mean.toFixed(1)} against ${full.mean.toFixed(1)})`);
  await run('_G.c.Density = 1 _G.c.Color = Color3.new(1, 0.15, 0.15)'); await grab('red');
  const red = await vs('red', 'clear');
  check(red.col[0] > red.col[1] * 1.5 && red.col[0] > red.col[2] * 1.5, `Color tints them (mean colour ${red.col.map(v => v.toFixed(0)).join(', ')})`);
  await run('_G.c.Color = Color3.new(1, 1, 1) _G.c.Cover = 0.5 _G.c.Density = 0.7'); await grab('still0'); await t.sim(60); await grab('still1');
  await run('workspace.GlobalWind = Vector3.new(60, 0, 0)'); await grab('wind0'); await t.sim(60); await grab('wind1');
  const still = await vs('still1', 'still0'), windy = await vs('wind1', 'wind0');
  check(windy.frac > still.frac * 3 && windy.frac > 0.05, `GlobalWind carries the pattern along (a second: ${pct(windy)} of the view changes; with no wind ${pct(still)})`);
  await run('workspace.GlobalWind = Vector3.new(0, 0, 0) _G.c.Cover = 1 _G.c.Density = 1'); await grab('noon');
  await run('game.Lighting.ClockTime = 0 _G.c.Enabled = false'); await grab('nightClear');
  const lum = c => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  const noon = (await vs('noon', 'clear')).col; await run('_G.c.Enabled = true'); await grab('night');
  const night = (await vs('night', 'nightClear')).col;
  check(lum(night) < lum(noon) * 0.4, `night darkens the clouds (mean brightness ${lum(night).toFixed(0)} against ${lum(noon).toFixed(0)} at midday)`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
