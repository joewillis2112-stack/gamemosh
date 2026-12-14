// AnimationConstraint in play, physically (runtime/constraints.js animDrive; classes/AnimationConstraint.yaml;
// devforum.roblox.com/t/4298561), each against what the docs say:
// - not kinematic, it holds an arm out at its Transform (90° about Z) from an anchored shoulder, against gravity;
// - MaxTorque below what holding it takes: the arm sags; the joint itself stays together (MaxForce is plenty);
// - "Kinematic vs Physical": a heavy anchor (Density 100) hung kinematically stays exactly at the joint; hung
//   physically, MaxForce (10000) can't hold its weight and it falls;
// - Strength is a natural frequency, f = Strength * 60 Hz: a block hung on LinearStrength 0.05 (3 Hz) settles g / w^2
//   below the joint (w = 2 pi f), oscillates about there at about 3 Hz with LinearDamping 0.1, and with Damping 1
//   ("critical damping") doesn't overshoot;
// - an AnimationController's Animator drives a non-kinematic joint's Transform: the arm follows the pose;
// - Active while it acts; Enabled false lets go.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('animc', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  const nums = p => line(p).split(' ').slice(1).map(Number);
  await t.sim(5);
  await lua(`
    local function part(name, size, pos, anchored)
      local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = CFrame.new(pos) p.Anchored = anchored p.Parent = workspace
      return p
    end
    local function att(p, pos) local a = Instance.new("Attachment") a.Position = pos a.Parent = p return a end
    -- An anchored shoulder and a hanging arm (1 x 4 x 1), joined at the arm's top, driven to stick out along +X.
    function _G.arm(name, x, props)
      local s = part(name .. "Shoulder", Vector3.new(2, 2, 2), Vector3.new(x, 12, 0), true)
      local a = part(name, Vector3.new(1, 4, 1), Vector3.new(x + 1.5, 10, 0), false)
      local c = Instance.new("AnimationConstraint") c.Attachment0 = att(s, Vector3.new(1.5, 0, 0)) c.Attachment1 = att(a, Vector3.new(0, 2, 0))
      c.Transform = CFrame.Angles(0, 0, math.rad(90))
      for k, v in props or {} do c[k] = v end
      c.Parent = a
      return a, c
    end
    -- A block (2 x 2 x 2) hung by its centre 4 below an anchored hook.
    function _G.hang(name, x, props, density)
      local h = part(name .. "Hook", Vector3.new(1, 1, 1), Vector3.new(x, 14, 0), true)
      local b = part(name, Vector3.new(2, 2, 2), Vector3.new(x, 10, 0), false)
      if density then b.CustomPhysicalProperties = PhysicalProperties.new(density, 0.3, 0.5) end
      local c = Instance.new("AnimationConstraint") c.Attachment0 = att(h, Vector3.new(0, -4, 0)) c.Attachment1 = att(b, Vector3.new(0, 0, 0))
      for k, v in props or {} do c[k] = v end
      c.Parent = b
      return b, c
    end
    _G.held, _G.heldC = _G.arm("Held", 80)
    _G.weak = _G.arm("Weak", 90, { MaxTorque = 300 })
    _G.kin = _G.hang("Kin", 100, { IsKinematic = true }, 100)
    _G.heavy = _G.hang("Heavy", 106, nil, 100)
    _G.spring = _G.hang("Spring", 112, { LinearStrength = 0.05, LinearDamping = 0.1 })
    _G.crit = _G.hang("Crit", 118, { LinearStrength = 0.05, LinearDamping = 1 })
    -- The two 3 Hz blocks' heights every frame for 1.5 s.
    _G.ys, _G.cs = {}, {}
    local RS = game:GetService("RunService")
    local n = 0
    _G.conn = RS.Heartbeat:Connect(function()
      n += 1
      if n <= 90 then table.insert(_G.ys, _G.spring.Position.Y) table.insert(_G.cs, _G.crit.Position.Y) end
    end)
    print("made", _G.heldC.Active)
  `);
  await t.sim(90);
  await lua(`
    local function joint(a) return a.CFrame * Vector3.new(0, 2, 0) end
    local h, w = _G.held, _G.weak
    local j, ang = joint(h), math.deg(math.acos(math.clamp(-h.CFrame.UpVector.X, -1, 1)))
    print("held", h.Position.X - 80, h.Position.Y, h.Position.Z, ang, j.X - 81.5, j.Y - 12, _G.heldC.Active)
    local wj = joint(w)
    print("weak", math.deg(math.asin(math.clamp(-w.CFrame.UpVector.Y, -1, 1))), (wj - Vector3.new(91.5, 12, 0)).Magnitude)
    print("kin", _G.kin.Position.Y, _G.heavy.Position.Y, _G.heavy.AssemblyMass)
    local s = 0 for i = 61, 90 do s += _G.cs[i] end
    print("crit", 10 - s / 30, math.min(table.unpack(_G.cs)))
    print("ys", table.concat(_G.ys, ","))
  `);
  const [hx, hy, hz, hang, jx, jy, hActive] = line('held').split(' ').slice(1);
  check(Math.abs(+hx - 3.5) < 0.1 && Math.abs(+hy - 12) < 0.1 && Math.abs(+hz) < 0.05 && Math.abs(+hang) < 3 && Math.abs(+jx) < 0.05 && Math.abs(+jy) < 0.05 && hActive === 'true',
    `not kinematic: the arm is driven out to its Transform and held there against gravity; Active (${line('held')})`);
  const [wtilt, wgap] = nums('weak');
  check(wtilt < -45 && wgap < 0.1, `MaxTorque 300, less than holding it out takes (about 1100): it sags well below level; the joint holds (${line('weak')})`);
  const [ky, hvy, hmass] = nums('kin');
  check(Math.abs(ky - 10) < 1e-3 && hvy < 4 && hmass > 700, `a heavy anchor (${hmass && hmass.toFixed(0)}): kinematic, it stays at the joint; physical, MaxForce can't hold it and it falls (${line('kin')})`);
  // The 3 Hz block: g / w^2 below the joint at rest; about 3 swings a second about there.
  const g = 196.2, w = 2 * Math.PI * 3, sag = g / (w * w), ys = line('ys').split(' ')[1].split(',').map(Number), eq = 10 - sag;
  const tail = ys.slice(60), mean = tail.reduce((a, b) => a + b, 0) / tail.length;
  let cross = 0; for (let i = 1; i < 60; i++) if ((ys[i - 1] - eq) * (ys[i] - eq) < 0) cross++;
  const [csag, cmin] = nums('crit');
  check(Math.abs(csag - sag) < 0.15 * sag, `Strength as a frequency: LinearStrength 0.05 (3 Hz) settles g/w^2 = ${sag.toFixed(3)} below the joint (${csag.toFixed(3)})`);
  check(cross >= 5 && cross <= 7 && Math.max(...ys.slice(0, 30)) - Math.min(...ys.slice(0, 30)) > 0.6 * sag, `LinearDamping 0.1: it swings about there, about 3 times a second (${cross} crossings of the rest height in 1 s; mean ${(10 - mean).toFixed(3)} below)`);
  check(cmin > eq - 0.05 * sag, `LinearDamping 1, critical: it doesn't overshoot (lowest ${(10 - cmin).toFixed(3)} below the joint)`);
  // An Animator drives a non-kinematic joint: a pose turns the arm 90° about Z.
  await lua(`
    local m = Instance.new("Model") m.Name = "Puppet"
    local s = Instance.new("Part") s.Name = "Base" s.Anchored = true s.Size = Vector3.new(2, 2, 2) s.CFrame = CFrame.new(130, 12, 0) s.Parent = m
    local a = Instance.new("Part") a.Name = "Limb" a.Size = Vector3.new(1, 4, 1) a.CFrame = CFrame.new(131.5, 10, 0) a.Parent = m
    local a0 = Instance.new("Attachment") a0.Position = Vector3.new(1.5, 0, 0) a0.Parent = s
    local a1 = Instance.new("Attachment") a1.Position = Vector3.new(0, 2, 0) a1.Parent = a
    local c = Instance.new("AnimationConstraint") c.Attachment0 = a0 c.Attachment1 = a1 c.Parent = a
    local ac = Instance.new("AnimationController") ac.Parent = m
    local animator = Instance.new("Animator") animator.Parent = ac
    m.Parent = workspace
    local ks = Instance.new("KeyframeSequence") ks.Name = "Raise" ks.Loop = true ks.Parent = game:GetService("ReplicatedStorage")
    for _, time in { 0, 1 } do
      local k = Instance.new("Keyframe") k.Time = time
      local root = Instance.new("Pose") root.Name = "Base" root.Weight = 0 root.Parent = k
      local p = Instance.new("Pose") p.Name = "Limb" p.CFrame = CFrame.Angles(0, 0, math.rad(90)) p.Parent = root
      k.Parent = ks
    end
    local anim = Instance.new("Animation") anim.AnimationId = "studio://ReplicatedStorage.Raise"
    animator:LoadAnimation(anim):Play(0)
    _G.limb, _G.limbC = a, c
  `);
  await t.sim(60);
  await lua(`print("puppet", _G.limb.Position.X - 130, _G.limb.Position.Y, _G.limbC.IsKinematic)
    _G.heldC.Enabled = false`);
  const [px, py, pk] = line('puppet').split(' ').slice(1);
  check(Math.abs(+px - 3.5) < 0.1 && Math.abs(+py - 12) < 0.1 && pk === 'false', `an Animator's pose drives a non-kinematic joint: the limb follows it out (${line('puppet')})`);
  await t.sim(40);
  await lua(`print("off", _G.heldC.Active, _G.held.Position.Y)`);
  check(/^off false /.test(line('off')) && nums('off')[1] < 8, `Enabled false: not Active, and the arm drops (${line('off')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
