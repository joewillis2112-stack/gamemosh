// A character held by constraints to something else (runtime/constraints.js characterLink, runtime/charforces.js,
// runtime/character.js); before, a rope, rod or spring to a character was dropped (Havok joints need a body):
// - a RopeConstraint from the root to an anchor above: falling, the character swings in on it (the Humanoid's air
//   control damps the swing), never farther than Length;
//   the winch pulls it up to WinchTarget;
// - a RodConstraint holds it at Length as it walks;
// - a SpringConstraint pulls it toward its anchor, within MaxLength when LimitsEnabled;
// - with PlatformStand (no air control) it swings on a rope as a pendulum, past the anchor and back;
// - CurrentDistance and CurrentLength read out.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('cl', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`
    local function anchor(name, pos)
      local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = Vector3.new(1, 1, 1) p.CFrame = CFrame.new(pos) p.Color = Color3.fromRGB(227, 107, 69) p.Parent = workspace
      local a = Instance.new("Attachment") a.Parent = p
      return a
    end
    local root = game.Players.LocalPlayer.Character.HumanoidRootPart
    local mine = Instance.new("Attachment") mine.Name = "Link" mine.Parent = root
    _G.root, _G.mine, _G.anchor = root, mine, anchor
    local top = anchor("RopeTop", Vector3.new(30, 34, 30))
    local rope = Instance.new("RopeConstraint") rope.Attachment0 = top rope.Attachment1 = mine rope.Length = 12 rope.Visible = true rope.Parent = workspace
    _G.rope, _G.top = rope, top
    root.CFrame = CFrame.new(20, 30, 30) -- (11.2 studs from the anchor, in the air: it falls and the rope catches it)
    _G.far, _G.minX, _G.maxX = 0, math.huge, -math.huge
    _G.watch = game:GetService("RunService").Heartbeat:Connect(function()
      local d = (root.Position - top.WorldPosition).Magnitude
      _G.far = math.max(_G.far, d) _G.minX = math.min(_G.minX, root.Position.X) _G.maxX = math.max(_G.maxX, root.Position.X)
    end)`, 2);
  await t.sim(180);
  await run(`print("swing", string.format("%.2f %.1f %.1f %.2f", _G.far, _G.minX, _G.maxX, _G.rope.CurrentDistance))`, 1);
  await t.frames(2);
  await t.golden('charlinks', {});
  await run(`_G.rope.WinchEnabled = true _G.rope.WinchTarget = 4 _G.rope.WinchSpeed = 10`, 150);
  await run(`print("winch", string.format("%.2f", (_G.root.Position - _G.top.WorldPosition).Magnitude))`, 1);
  await run(`_G.watch:Disconnect() _G.rope:Destroy()
    _G.root.CFrame = CFrame.new(-20, 4, 40)`, 30);
  await run(`local a = _G.anchor("RodEnd", _G.root.Position + Vector3.new(0, 0, -6))
    local rod = Instance.new("RodConstraint") rod.Attachment0 = a rod.Attachment1 = _G.mine rod.Length = 6 rod.Parent = workspace
    _G.rod, _G.rodEnd = rod, a
    _G.lo, _G.hi = math.huge, 0
    _G.watch = game:GetService("RunService").Heartbeat:Connect(function()
      local d = (_G.root.Position - a.WorldPosition).Magnitude _G.lo = math.min(_G.lo, d) _G.hi = math.max(_G.hi, d)
    end)`, 10);
  await t.sim(90, { move: [1, 0.3] });
  await run(`print("rod", string.format("%.2f %.2f %.2f", _G.lo, _G.hi, _G.rod.CurrentDistance), (_G.root.Position - _G.rodEnd.WorldPosition).Magnitude > 0)`, 1);
  await run(`_G.watch:Disconnect() _G.rod:Destroy()
    _G.root.CFrame = CFrame.new(-40, 4, 60)`, 30);
  await run(`local a = _G.anchor("SpringEnd", Vector3.new(-40, 3, 40))
    local s = Instance.new("SpringConstraint") s.Attachment0 = a s.Attachment1 = _G.mine s.Stiffness = 3000 s.Damping = 50 s.FreeLength = 2 s.Parent = workspace
    _G.spring, _G.springEnd, _G.d0 = s, a, (_G.root.Position - a.WorldPosition).Magnitude`, 90);
  await run(`print("spring", string.format("%.1f %.1f %.1f", _G.d0, (_G.root.Position - _G.springEnd.WorldPosition).Magnitude, _G.spring.CurrentLength))`, 1);
  // PlatformStand (as a grappling hook sets it): no air control, so it swings on the rope as a pendulum, past the anchor.
  await run(`_G.spring:Destroy()
    local top = _G.anchor("SwingTop", Vector3.new(60, 34, -30))
    local rope = Instance.new("RopeConstraint") rope.Attachment0 = top rope.Attachment1 = _G.mine rope.Length = 12 rope.Parent = workspace
    game.Players.LocalPlayer.Character.Humanoid.PlatformStand = true
    _G.root.CFrame = CFrame.new(50, 30, -30)
    _G.n, _G.lo, _G.hi, _G.far = 0, math.huge, -math.huge, 0
    game:GetService("RunService").Heartbeat:Connect(function()
      _G.n += 1 local x = _G.root.Position.X
      if _G.n > 60 then _G.lo = math.min(_G.lo, x) _G.hi = math.max(_G.hi, x) end
      _G.far = math.max(_G.far, (_G.root.Position - top.WorldPosition).Magnitude)
    end)`, 240);
  await run(`print("pendulum", string.format("%.1f %.1f %.2f", _G.lo, _G.hi, _G.far))`, 1);
  const sw = (said('swing') || '').split(' ').map(Number);
  check(sw[0] <= 12.1 && sw[2] - sw[1] > 8 && Math.abs(sw[3] - 12) < 0.3, `the rope catches it and it swings in under the anchor (its air control damping the swing), never farther than Length; CurrentDistance (${said('swing')})`);
  check(+said('winch') < 4.6, `the winch pulls it up to WinchTarget (${said('winch')})`);
  const r = (said('rod') || '').split(' ').map(Number);
  check(r[0] > 5.85 && r[1] < 6.15 && Math.abs(r[2] - 6) < 0.15, `a RodConstraint holds it at Length while it walks (${said('rod')})`);
  const s = (said('spring') || '').split(' ').map(Number);
  check(s[1] < s[0] - 5 && Math.abs(s[1] - s[2]) < 0.5, `a SpringConstraint pulls it toward its anchor; CurrentLength (${said('spring')})`);
  const pd = (said('pendulum') || '').split(' ').map(Number);
  check(pd[0] < 55 && pd[1] > 65 && pd[2] <= 12.1, `with PlatformStand it swings past the anchor both ways, the rope holding at Length (${said('pendulum')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
