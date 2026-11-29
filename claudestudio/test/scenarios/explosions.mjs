// Explosions seen (runtime/explosions.js; the rules are test/explosion.test.mjs): a Visible Explosion bursts into
// fire, smoke and sparks (the particle runtime's own emitters) with a white-hot flash and a light; the screen there
// turns bright and warm; a loose part beside it is thrown away; within 3 s everything it drew is gone (meshes,
// light, emitters released, the screen as before). Visible false draws nothing; TimeScale 0.5 runs it at half speed.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('boom', s), src); await t.sim(1); };
  await t.sim(10);
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 9, 2), Vector3.new(0, 6, -30))
    local p = Instance.new("Part") p.Name = "Crate" p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(4, 1, -30) p.Parent = workspace`);
  await t.sim(30);
  const grab = name => t.eval(async name => {
    const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(1);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, px = new Uint8Array(c.width * c.height * 4);
    g.readPixels(0, 0, c.width, c.height, g.RGBA, g.UNSIGNED_BYTE, px);
    (window.shots_ = window.shots_ || {})[name] = { w: c.width, h: c.height, px };
  }, name);
  // A world point's mean colour over a 9 x 9 block in a grab.
  const colour = (name, pt) => t.eval(([n, pt]) => {
    const S = window.studio, c = document.getElementById('c'), cam = S.cam, V = cam.position.constructor, M = S.scene.getTransformMatrix();
    const p = V.Project(new V(...pt), M.constructor.Identity(), M, cam.viewport.toGlobal(c.width, c.height));
    const x = Math.round(p.x), y = Math.round(c.height - 1 - p.y), s = window.shots_[n];
    let r = 0, g = 0, b = 0, k = 0;
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const i = ((y + dy) * s.w + x + dx) * 4; r += s.px[i]; g += s.px[i + 1]; b += s.px[i + 2]; k++; }
    return [r / k, g / k, b / k].map(Math.round);
  }, [name, pt]);
  const state = () => t.eval(() => {
    const S = window.studio, X = S.explosions, sets = [...X.sets.values()];
    return {
      live: X.live.length, sets: sets.length,
      alive: sets.length ? Object.fromEntries(Object.entries(sets[0].emitters).map(([k, pe]) => [k, S.particles.alive(pe)])) : {},
      meshes: S.scene.meshes.filter(m => m.name === 'Explosion').length, lights: S.scene.lights.filter(l => l.name === 'Explosion').length,
      emitters: S.particles.emitters.size, crate: S.dm.workspace.children.find(c => c.props.Name === 'Crate').props.AssemblyLinearVelocity.x,
    };
  });
  const sum = c => c[0] + c[1] + c[2];
  await grab('before');
  const before = await colour('before', [0, 6, -30]), emitters0 = (await state()).emitters;
  await run(`local e = Instance.new("Explosion") e.Position = Vector3.new(0, 6, -30) e.BlastRadius = 8 e.Parent = workspace`);
  await t.sim(5);
  const s1 = await state();
  check(s1.live === 1 && s1.alive.flash === 1 && s1.lights === 1, `the flash and its light are there (${JSON.stringify(s1)})`);
  check(s1.alive.fire > 40 && s1.alive.smoke > 25 && s1.alive.sparks > 20, `fire, smoke and sparks burst (${JSON.stringify(s1.alive)})`);
  check(s1.crate > 5, `the crate beside it is thrown away from it (+X at ${s1.crate.toFixed(1)} studs/s)`);
  await grab('during');
  const during = await colour('during', [0, 6, -30]);
  check(sum(during) > sum(before) + 120 && during[0] > 200 && during[0] >= during[1] && during[1] >= during[2], `the screen there turns bright and warm (${before} -> ${during})`);
  if (t.shot) await t.shot('explosion');
  await t.sim(20);
  if (t.shot) { await t.frames(1); await t.shot('explosion-2'); }
  const s2 = await state();
  check(s2.alive.flash === 0 && s2.alive.smoke > 10, `the flash is gone by 0.4 s; the smoke stays (${JSON.stringify(s2)})`);
  await t.sim(40);
  if (t.shot) { await t.frames(1); await t.shot('explosion-3'); }
  await t.sim(130);
  const s3 = await state();
  await grab('after');
  const after = await colour('after', [0, 6, -30]);
  check(s3.live === 0 && s3.sets === 0 && s3.meshes === 0 && s3.lights === 0 && s3.emitters === emitters0, `3 s on, everything it drew is gone and its emitters released (${JSON.stringify(s3)})`);
  check(Math.abs(sum(after) - sum(before)) < 30, `the screen there is as before (${before} / ${after})`);
  // Visible false: nothing drawn (it still goes off).
  await run(`_G.hit = 0 local e = Instance.new("Explosion") e.Visible = false e.BlastRadius = 8 e.Position = Vector3.new(0, 6, -30) e.Hit:Connect(function() _G.hit += 1 end) e.Parent = workspace`);
  await t.sim(3);
  const s4 = await state();
  await run(`print("hidden", _G.hit)`);
  const hits = +(t.logs.filter(l => l.includes('[luau] hidden ')).pop() || '').split(' ').pop();
  check(s4.live === 0 && s4.sets === 0 && hits > 0, `Visible false: nothing drawn, Hit still fires (${JSON.stringify(s4)}, ${hits} hits)`);
  // TimeScale 0.5: the core still there at 0.4 s (it goes at 0.3 s at full speed).
  await run(`local e = Instance.new("Explosion") e.TimeScale = 0.5 e.Position = Vector3.new(0, 6, -30) e.Parent = workspace`);
  await t.sim(22);
  const s5 = await state();
  check(s5.alive.flash === 1, `TimeScale 0.5: the flash outlasts 0.3 s (${JSON.stringify(s5)})`);
  await t.sim(400);
  const s6 = await state();
  check(s6.live === 0 && s6.sets === 0, `and it too goes (${JSON.stringify(s6)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
