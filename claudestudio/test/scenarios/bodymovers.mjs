// Legacy body movers (runtime/constraints.js legacy) on loose parts high above the baseplate: BodyVelocity holds its
// Velocity against gravity within MaxForce (and can't hold a part too heavy for its default MaxForce); MaxForce on Y
// only floats a part; BodyPosition brings a part to Position and fires ReachedTarget once; BodyGyro turns a part to its
// CFrame (about Z: its default MaxTorque has none about Y); BodyAngularVelocity spins a part; BodyForce of the part's
// weight floats it; BodyThrust off the centre spins it; RocketPropulsion flies to its Target, facing it, no faster than
// MaxSpeed, and fires ReachedTarget; the lower-case names are aliases; removing a mover lets the part fall.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('bm', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(10);
  await run(`local function part(name, pos, size) local p = Instance.new("Part") p.Name = name p.Size = size or Vector3.new(1, 1, 1) p.CFrame = CFrame.new(pos) p.Parent = workspace return p end
    local function add(cls, p, props) local m = Instance.new(cls) for k, v in pairs(props) do m[k] = v end m.Parent = p return m end
    local big = Vector3.new(1e7, 1e7, 1e7)
    add("BodyVelocity", part("Fly", Vector3.new(0, 80, 40)), { Velocity = Vector3.new(10, 0, 0), MaxForce = big })
    add("BodyVelocity", part("Heavy", Vector3.new(30, 80, 40), Vector3.new(4, 4, 4)), { Velocity = Vector3.new(0, 0, 0) })
    local f = add("BodyVelocity", part("Float", Vector3.new(60, 80, 40)), { Velocity = Vector3.new(0, 0, 0) }) f.maxForce = Vector3.new(0, 1e7, 0)
    _G.reached = 0
    local bp = add("BodyPosition", part("Seek", Vector3.new(0, 60, 80)), { Position = Vector3.new(0, 70, 80) }) bp.ReachedTarget:Connect(function() _G.reached += 1 end)
    local g = part("Gyro", Vector3.new(30, 60, 80)) add("BodyPosition", g, { Position = Vector3.new(30, 60, 80) }) add("BodyGyro", g, { CFrame = CFrame.Angles(0, 0, math.rad(45)) })
    local s = part("Spin", Vector3.new(60, 60, 80)) add("BodyPosition", s, { Position = Vector3.new(60, 60, 80) }) add("BodyAngularVelocity", s, { AngularVelocity = Vector3.new(0, 2, 0) })
    local w = part("Weightless", Vector3.new(90, 80, 40)) add("BodyForce", w, { Force = Vector3.new(0, w:GetMass() * workspace.Gravity, 0) })
    local th = part("Thrust", Vector3.new(120, 80, 40), Vector3.new(2, 1, 1)) add("BodyThrust", th, { Force = Vector3.new(0, th:GetMass() * workspace.Gravity, 0), Location = Vector3.new(0.5, 0, 0) })
    local target = part("Target", Vector3.new(0, 60, 0)) target.Anchored = true
    local rocket = part("Rocket", Vector3.new(0, 60, -80), Vector3.new(1, 1, 3)) _G.rocketHit = 0
    local rp = add("RocketPropulsion", rocket, { Target = target, MaxSpeed = 30, TargetRadius = 4 }) rp.ReachedTarget:Connect(function() _G.rocketHit += 1 end) rp:Fire()
    _G.top = 0 game:GetService("RunService").Heartbeat:Connect(function() _G.top = math.max(_G.top, rocket.AssemblyLinearVelocity.Magnitude) end)`);
  await t.sim(60);
  await run(`local function v(p) local x = p.AssemblyLinearVelocity return string.format("%.2f,%.2f,%.2f", x.X, x.Y, x.Z) end
    print("one", v(workspace.Fly), string.format("%.1f", workspace.Fly.Position.Y), string.format("%.1f", workspace.Heavy.Position.Y), string.format("%.1f", workspace.Float.Position.Y), v(workspace.Weightless), string.format("%.2f", workspace.Thrust.AssemblyAngularVelocity.Magnitude))`);
  const [fly, flyY, heavyY, floatY, weightless, thrustW] = said('one').split(' ');
  const fv = fly.split(',').map(Number);
  check(Math.abs(fv[0] - 10) < 0.2 && Math.abs(fv[1]) < 0.2 && Math.abs(+flyY - 80) < 0.5, `BodyVelocity (10, 0, 0), big MaxForce: flies level at 10 studs/s (${fly}, y ${flyY})`);
  check(+heavyY < 75, `a 4-stud cube is too heavy for the default MaxForce 4000: it falls (y ${heavyY})`);
  check(Math.abs(+floatY - 80) < 0.5, `MaxForce on Y only (set as maxForce): floats (y ${floatY})`);
  check(weightless.split(',').every(x => Math.abs(+x) < 0.2), `BodyForce of its weight: it floats (${weightless})`);
  check(+thrustW > 0.5, `BodyThrust off the centre: it turns (${thrustW} rad/s)`);
  await t.sim(180);
  await run(`local g = workspace.Gyro.CFrame local _, _, z = g:ToEulerAnglesXYZ()
    print("three", string.format("%.2f", (workspace.Seek.Position - Vector3.new(0, 70, 80)).Magnitude), _G.reached, string.format("%.1f", math.deg(z)), string.format("%.2f", workspace.Spin.AssemblyAngularVelocity.Y),
      _G.rocketHit, string.format("%.1f", (workspace.Rocket.Position - workspace.Target.Position).Magnitude), string.format("%.1f", _G.top),
      string.format("%.2f", workspace.Rocket.CFrame.LookVector:Dot((workspace.Target.Position - workspace.Rocket.Position).Unit)))`);
  const [seek, reached, gyroZ, spinY, rocketHit, rocketD, top, facing] = said('three').split(' ');
  check(+seek < 0.2 && +reached === 1, `BodyPosition: at Position, ReachedTarget once (${seek} off, ${reached})`);
  check(Math.abs(+gyroZ - 45) < 3, `BodyGyro: turned to 45° about Z (${gyroZ}°)`);
  check(Math.abs(+spinY - 2) < 0.15, `BodyAngularVelocity (0, 2, 0): spins at 2 rad/s about Y (${spinY})`);
  check(+rocketHit === 1 && +rocketD < 6 && +top < 31.5, `RocketPropulsion: reaches its Target, ReachedTarget once, no faster than MaxSpeed 30 (${rocketHit}, ${rocketD} studs away, top ${top})`);
  check(+facing > 0.9 || +rocketD < 2, `and it faces the target (${facing})`);
  await run(`workspace.Float.BodyVelocity:Destroy()`);
  await t.sim(30);
  await run(`print("fell", string.format("%.1f", workspace.Float.Position.Y), workspace.Fly.BodyVelocity.velocity.X, workspace.Fly.BodyVelocity.MaxForce.X)`);
  const [fell, alias, mf] = said('fell').split(' ');
  check(+fell < 79, `the mover gone, it falls (${fell})`);
  check(+alias === 10 && +mf === 1e7, `lower-case aliases read the same values (${alias}, ${mf})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
