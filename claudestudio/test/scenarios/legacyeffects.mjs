// Fire, Smoke and Sparkles (runtime/legacyeffects.js): each draws through particle emitters of the runtime's own: Fire
// two (outer flames in Color, an additive inner core in SecondaryColor), rising with positive Heat and falling with
// negative; Smoke rises at RiseVelocity in its Color; Sparkles.Color sets SparkleColor; under an Attachment they come
// from its place; Enabled false lets the last particles finish; removing the effect clears them at once; no
// ParticleEmitter shows up among the part's children. A visible ForceField in a Model glows around its Torso. The
// character spawned on the SpawnLocation holds a ForceField for its Duration.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('fx', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await run(`local ch = game.Players.LocalPlayer.Character local ff = ch and ch:FindFirstChildOfClass("ForceField") print("spawnff", ff ~= nil, ff and ff.Visible, workspace:FindFirstChildOfClass("SpawnLocation").Duration)`);
  const spawnFF = said('spawnff');
  await run(`local function part(name, x) local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(x, 6, -20) p.Parent = workspace return p end
    Instance.new("Fire").Parent = part("Up", -12)
    local f = Instance.new("Fire") f.Heat = -9 f.Parent = part("Down", -6)
    local s = Instance.new("Smoke") s.Color = Color3.new(0.2, 0.2, 0.2) s.RiseVelocity = 4 s.Opacity = 0.8 s.Parent = part("Chimney", 0)
    local sp = Instance.new("Sparkles") sp.Color = Color3.new(0, 1, 0) sp.Parent = part("Glitter", 6)
    local a = Instance.new("Attachment") a.Position = Vector3.new(0, 5, 0) a.Parent = part("Raised", 12) Instance.new("Fire").Parent = a
    local m = Instance.new("Model") m.Name = "Shield" m.Parent = workspace Instance.new("Humanoid").Parent = m
    local torso = part("Torso", 18) torso.Parent = m Instance.new("ForceField").Parent = m
    local hidden = Instance.new("ForceField") hidden.Visible = false hidden.Parent = part("Plain", 24)
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 9, 4), Vector3.new(0, 7, -20))`);
  await t.sim(90);
  // Per effect (by its part's name): its emitters' live particles and their mean height, the first one's colour.
  const state = () => t.eval(() => {
    const S = window.studio, out = {};
    for (const [inst, it] of S.legacyEffects.items) {
      let n = 0, y = 0; const per = [];
      for (const pe of it.list) { const e = S.particles.emitters.get(pe), ps = e ? e.ps : []; per.push(ps.length); n += ps.length; for (const p of ps) { const F = e.hostF; y += p.local && F ? F.o[1] + F.ax[0][1] * p.x + F.ax[1][1] * p.y + F.ax[2][1] * p.z : p.y; } } // (locked particles are in their host's space)
      const host = inst.parent.ClassName === 'Attachment' ? inst.parent.parent : inst.parent;
      out[host.props.Name] = { cls: inst.ClassName, n, per, y: n ? +(y / n).toFixed(2) : null, colour: it.list[0].props.Color.k[0][1], le: it.list.map(pe => pe.props.LightEmission) };
    }
    return out;
  });
  const s1 = await state();
  const up = s1.Up || {}, down = s1.Down || {}, smoke = s1.Chimney || {}, glit = s1.Glitter || {}, raised = s1.Raised || {};
  check(up.per && up.per.length === 2 && up.per.every(n => n > 5) && up.le[1] === 1, `Fire: two emitters, both live, the inner one additive (${JSON.stringify(up.per)}, ${up.le})`);
  check(up.y > 7 && down.y < 5, `Heat 9 rises above the part, Heat -9 falls below (${up.y}, ${down.y})`);
  check(Math.abs(up.colour.r - 0.92549) < 1e-3 && Math.abs(up.colour.g - 0.545098) < 1e-3, `the flames in Fire's Color (${JSON.stringify(up.colour)})`);
  check(smoke.n > 3 && smoke.y > 6.5 && Math.abs(smoke.colour.r - 0.2) < 1e-3, `Smoke rises in its Color (${smoke.n} puffs at ${smoke.y})`);
  check(glit.n > 3 && glit.colour.g === 1 && glit.colour.r === 0, `Sparkles.Color sets SparkleColor (${JSON.stringify(glit.colour)})`);
  check(raised.n > 3 && raised.y > 11, `under an Attachment 5 studs up, the fire is there (${raised.y})`);
  const ff = s1.Shield || {};
  check(ff.cls === 'ForceField' && ff.n > 20 && Math.abs(ff.y - 6) < 1.5, `a ForceField in a Model glows around its Torso (${ff.n} at ${ff.y})`);
  check(!s1.Plain, 'Visible false: no effect');
  await run(`print("kids", #workspace.Up:GetChildren(), workspace.Up:FindFirstChildOfClass("ParticleEmitter") == nil)`);
  check(said('kids') === '1 true', `no ParticleEmitter among the part's children (${said('kids')})`);
  if (t.shot) { await t.frames(2); await t.shot('legacyeffects'); }
  await run(`workspace.Up.Fire.Enabled = false workspace.Down.Fire:Destroy()`);
  const s2 = await state();
  check(s2.Up && s2.Up.n > 0 && !s2.Down, `Enabled false: the flames still there for now; destroyed: gone at once (${s2.Up && s2.Up.n}, ${JSON.stringify(s2.Down)})`);
  await t.sim(120);
  const s3 = await state();
  check(s3.Up && s3.Up.n === 0, `two seconds later the disabled fire's last flames have finished (${s3.Up && s3.Up.n})`);
  // The spawn's ForceField: there at first, gone after the SpawnLocation's Duration (10 s).
  await t.sim(420);
  await run(`print("spawnff2", game.Players.LocalPlayer.Character:FindFirstChildOfClass("ForceField") == nil)`);
  check(spawnFF === 'true true 10' && said('spawnff2') === 'true', `spawned on a SpawnLocation: a visible ForceField, gone after its Duration of 10 s (${spawnFF}; ${said('spawnff2')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
