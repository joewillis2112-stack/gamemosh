// A 2D side view as physics/2d-physics.md builds one: a PlaneNormal attachment on the ground (Orientation 0, -90, 0: its
// Axis 0, 0, 1), a crate held on the plane by a PlaneConstraint and kept upright in it by an AlignOrientation
// (OneAttachment, PrimaryAxisParallel, RigidityEnabled), and the avatar constrained at runtime by the guide's script:
// - the crate, pushed diagonally, moves only along the plane and stays turned with it;
// - the avatar, put off the plane, is back on it; walking diagonally, it moves along the plane only
//   (runtime/charforces.js keepOnPlane, runtime/character.js: before, PlaneConstraints on characters were dropped).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('p2', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`
    local level = Instance.new("Model") level.Name = "Level" level.Parent = workspace
    local ground = Instance.new("Part") ground.Name = "Ground" ground.Anchored = true ground.Size = Vector3.new(120, 1, 30) ground.CFrame = CFrame.new(0, 0.5, 0) ground.Color = Color3.fromRGB(46, 139, 135) ground.Parent = level
    local planeNormal = Instance.new("Attachment") planeNormal.Name = "PlaneNormal" planeNormal.Orientation = Vector3.new(0, -90, 0) planeNormal.Position = Vector3.new(0, 0, 0) planeNormal.Parent = ground
    local crate = Instance.new("Part") crate.Name = "Crate" crate.Size = Vector3.new(3, 3, 3) crate.CFrame = CFrame.new(12, 3, 0) crate.Color = Color3.fromRGB(227, 107, 69) crate.Parent = workspace
    local ca = Instance.new("Attachment") ca.Orientation = Vector3.new(0, -90, 0) ca.Parent = crate
    local plane = Instance.new("PlaneConstraint") plane.Attachment0 = planeNormal plane.Attachment1 = ca plane.Parent = crate
    local align = Instance.new("AlignOrientation") align.Mode = Enum.OrientationAlignmentMode.OneAttachment align.Attachment0 = ca
    align.AlignType = Enum.AlignType.PrimaryAxisParallel align.PrimaryAxis = Vector3.new(0, 0, 1) align.RigidityEnabled = true align.Parent = crate
    -- The guide's ConstrainAvatarsToPlane.
    local Players = game:GetService("Players")
    local function constrainToPlane(character)
      local root = character:WaitForChild("HumanoidRootPart")
      local attachment = Instance.new("Attachment")
      attachment.Parent = root
      local p = Instance.new("PlaneConstraint")
      p.Attachment0 = planeNormal
      p.Attachment1 = attachment
      p.Parent = root
    end
    local function onPlayerAdded(player)
      player.CharacterAdded:Connect(constrainToPlane)
      if player.Character then task.spawn(constrainToPlane, player.Character) end
    end
    Players.PlayerAdded:Connect(onPlayerAdded)
    for _, player in Players:GetPlayers() do onPlayerAdded(player) end
    local root = Players.LocalPlayer.Character.HumanoidRootPart
    root.CFrame = CFrame.new(-6, 4, 5) -- (off the plane)
    _G.crate, _G.root = crate, root`, 30);
  await run(`local r = _G.root print("snapped", string.format("%.2f", r.Position.Z))`, 1);
  await run(`local c = _G.crate c:ApplyImpulse(Vector3.new(40, 0, 40) * c.AssemblyMass) _G.c0 = c.Position`, 60);
  await run(`local c = _G.crate local axis = c.CFrame:VectorToWorldSpace(Vector3.new(0, 0, 1))
    print("crate", string.format("%.2f %.2f %.2f", c.Position.X - _G.c0.X, math.abs(c.Position.Z), math.abs(axis.Z)))`, 1);
  await run(`_G.r0 = _G.root.Position`, 1);
  await t.sim(60, { move: [1, 1] });
  await run(`local r = _G.root print("walked", string.format("%.2f %.2f", math.abs(r.Position.X - _G.r0.X) + math.abs(r.Position.Z - _G.r0.Z), math.abs(r.Position.Z)))`, 1);
  await t.sim(20, { move: [0, 1], jump: true });
  await run(`local r = _G.root print("jumped", string.format("%.2f", math.abs(r.Position.Z)))`, 1);
  await t.sim(40);
  await t.frames(2);
  await t.golden('plane2d');
  const s = said('snapped');
  check(Math.abs(+s) < 0.05, `the avatar put off the plane is back on it (z ${s})`);
  const c = (said('crate') || '').split(' ').map(Number);
  check(c[0] > 2 && c[1] < 0.05 && c[2] > 0.99, `the crate pushed diagonally moves only along the plane, turned with it (${said('crate')})`);
  const w = (said('walked') || '').split(' ').map(Number);
  check(w[0] > 3 && w[1] < 0.05, `walking diagonally, the avatar moves along the plane only (${said('walked')})`);
  check(Math.abs(+said('jumped')) < 0.05, `jumping toward the screen, it stays on the plane (${said('jumped')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
