// Batch 31's classic-place classes in the page (web/datamodel.js; runtime/backpackgui.js, runtime/players.js,
// runtime/touches.js, runtime/adornments.js):
// - a HopperBin takes a hotbar slot; chosen there it is Active (the slot held) and fires Selected; chosen again, Deselected;
// - capture the flag: the player (blue) walking onto the red Flag's Handle takes it into the hand; carrying it, the hotbar
//   won't change tools; walking onto the blue FlagStand fires FlagCaptured(player) and the flag goes back where it was;
// - a SpawnLocation with AllowTeamChangeOnTouch changes the toucher's team though no script listens to it (it didn't
//   before: touches only reached parts a script had connected to);
// - a Motor with MaxVelocity turns its Part1 toward DesiredAngle; the player's own shoulder swings the drawn arm;
// - a SelectionPartLasso draws a cord from the character's torso to its part, a FloorWire a wire between its parts with
//   beads flowing along it.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('classic', s), src); if (n) await t.sim(n); };
  const said = tag => { const l = t.logs.filter(x => x.includes(`[luau] ${tag} `)).pop(); return l === undefined ? undefined : l.replace(/^.*\[luau\] [^ ]+ /, ''); };
  await t.sim(30);
  // HopperBin on the hotbar.
  await run(`local pack = game.Players.LocalPlayer.Backpack
    local b = Instance.new("HopperBin") b.Name = "Builder" b.Parent = pack
    b.Selected:Connect(function(m) print("bin", "selected", m.ClassName) end) b.Deselected:Connect(function() print("bin", "deselected") end)`, 3);
  const slot = () => t.eval(() => { const h = window.studio.gui.hotbar, i = h.slots.findIndex(s => s && s.props.Name === 'Builder'), el = h.el.querySelector(`[data-slot="${i}"]`); return { i, shown: !!el, held: !!(el && el.dataset.held) }; });
  const s0 = await slot();
  await t.eval(i => window.studio.gui.hotbar.select(i), s0.i); await t.sim(2); await t.frames(1);
  const s1 = await slot(), sel = said('bin');
  await t.eval(i => window.studio.gui.hotbar.select(i), s0.i); await t.sim(2); await t.frames(1);
  const s2 = await slot();
  check(s0.shown && !s0.held && s1.held && sel === 'selected PlayerMouse' && !s2.held && said('bin') === 'deselected', `a HopperBin's hotbar slot: chosen, held and Selected(Mouse); chosen again, Deselected (${JSON.stringify([s0, s1, s2])} ${sel})`);
  await run(`game.Players.LocalPlayer.Backpack.Builder:Destroy()`, 2);

  // Capture the flag, and a SpawnLocation that changes teams.
  await run(`local Teams = game:GetService("Teams")
    for _, c in { "Bright red", "Bright blue", "Lime green" } do local tm = Instance.new("Team") tm.Name = c tm.TeamColor = BrickColor.new(c) tm.AutoAssignable = false tm.Parent = Teams end
    local me = game.Players.LocalPlayer me.Neutral = false me.TeamColor = BrickColor.new("Bright blue")
    local flag = Instance.new("Flag") flag.Name = "RedFlag" flag.TeamColor = BrickColor.new("Bright red")
    local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(1, 4, 1) h.Color = Color3.fromRGB(227, 107, 69) h.CFrame = CFrame.new(40, 2, 40) h.Parent = flag flag.Parent = workspace
    local stand = Instance.new("FlagStand") stand.Name = "BlueStand" stand.Anchored = true stand.Size = Vector3.new(6, 1, 6) stand.CFrame = CFrame.new(40, 0.5, 70) stand.TeamColor = BrickColor.new("Bright blue") stand.Parent = workspace
    stand.FlagCaptured:Connect(function(p) print("captured", p.Name, p == me) end)
    local sp = Instance.new("SpawnLocation") sp.Name = "GreenPad" sp.Anchored = true sp.Size = Vector3.new(6, 1, 6) sp.CFrame = CFrame.new(70, 0.5, 40) sp.TeamColor = BrickColor.new("Lime green") sp.Neutral = false sp.AllowTeamChangeOnTouch = true sp.Parent = workspace
    local sword = Instance.new("Tool") sword.Name = "Sword" sword.RequiresHandle = false sword.Parent = me.Backpack`, 20);
  const to = async (x, y, z, n = 30) => run(`game.Players.LocalPlayer.Character.HumanoidRootPart.CFrame = CFrame.new(${x}, ${y}, ${z})`, n);
  await to(40, 3, 40);
  await run(`local me = game.Players.LocalPlayer print("flag", workspace:FindFirstChild("RedFlag") == nil, me.Character:FindFirstChild("RedFlag") ~= nil)`, 2);
  check(said('flag') === 'true true', `walking onto another team's flag takes it into the hand (${said('flag')})`);
  const sw = await t.eval(() => window.studio.gui.hotbar.slots.findIndex(s => s && s.props.Name === 'Sword'));
  await t.eval(i => window.studio.gui.hotbar.select(i), sw); await t.sim(2);
  await run(`local me = game.Players.LocalPlayer print("carry", me.Character:FindFirstChild("RedFlag") ~= nil, me.Backpack:FindFirstChild("Sword") ~= nil)`, 2);
  check(said('carry') === 'true true', `carrying it, the hotbar won't take up another tool (${said('carry')})`);
  await to(40, 3, 70);
  await run(`local f = workspace:FindFirstChild("RedFlag") print("home", f ~= nil, f and string.format("%.0f,%.0f", f.Handle.Position.X, f.Handle.Position.Z))`, 2);
  check(said('captured') === 'Player1 true' && said('home') === 'true 40,40', `onto the blue stand: FlagCaptured(player), and the flag is back where it was (${said('captured')}; ${said('home')})`);
  await to(70, 3, 40);
  await run(`print("team", game.Players.LocalPlayer.TeamColor.Name)`, 2);
  check(said('team') === 'Lime green', `a SpawnLocation with AllowTeamChangeOnTouch changes the toucher's team, no script listening (${said('team')})`);
  await to(0, 4, 0, 20);

  // A Motor turning its part; a lasso and a FloorWire.
  await run(`local a = Instance.new("Part") a.Name = "MotorBase" a.Anchored = true a.Size = Vector3.new(1, 1, 1) a.CFrame = CFrame.new(-9, 4, 6) a.Parent = workspace
    local b = Instance.new("Part") b.Name = "Arm" b.Size = Vector3.new(4, 0.6, 0.6) b.Color = Color3.fromRGB(46, 139, 135) b.CFrame = CFrame.new(-11, 4, 6) b.Parent = workspace
    local m = Instance.new("Motor") m.Part0 = a m.Part1 = b m.C0 = CFrame.new() m.C1 = CFrame.new(2, 0, 0) m.MaxVelocity = 0.05 m.Parent = a
    m.DesiredAngle = math.pi / 2
    local target = Instance.new("Part") target.Name = "LassoTarget" target.Anchored = true target.Size = Vector3.new(1, 1, 1) target.CFrame = CFrame.new(6, 3, 8) target.Parent = workspace
    local lasso = Instance.new("SelectionPartLasso") lasso.Name = "Lasso" lasso.Humanoid = game.Players.LocalPlayer.Character.Humanoid lasso.Part = target lasso.Color3 = Color3.fromRGB(227, 107, 69) lasso.Parent = workspace
    local p1 = Instance.new("Part") p1.Name = "WireA" p1.Anchored = true p1.Size = Vector3.new(1, 1, 1) p1.CFrame = CFrame.new(-6, 0.5, 14) p1.Parent = workspace
    local p2 = Instance.new("Part") p2.Name = "WireB" p2.Anchored = true p2.Size = Vector3.new(1, 1, 1) p2.CFrame = CFrame.new(10, 0.5, 14) p2.Parent = workspace
    local fw = Instance.new("FloorWire") fw.Name = "Wire" fw.From = p1 fw.To = p2 fw.Color3 = Color3.fromRGB(46, 139, 135) fw.WireRadius = 0.15 fw.Parent = workspace`, 40);
  await run(`local b = workspace.Arm print("arm", string.format("%.2f %.2f", b.Position.Y - 4, math.abs(b.CFrame.RightVector.Y)))`, 1);
  check(said('arm') === '-2.00 1.00', `a Motor with MaxVelocity turned its arm to DesiredAngle (pi/2 about Z: now hanging along Y) (${said('arm')})`);
  // The player's own shoulder (the classic Animate script's way): the drawn arm swings to it.
  await run(`local c = game.Players.LocalPlayer.Character local j = c:FindFirstChild("RightShoulder", true) or c:FindFirstChild("Right Shoulder", true)
    local arm = j.Part1 _G.up0 = arm.CFrame.UpVector j.MaxVelocity = 0.1 j.DesiredAngle = math.pi / 2`, 30);
  await run(`local c = game.Players.LocalPlayer.Character local j = c:FindFirstChild("RightShoulder", true) or c:FindFirstChild("Right Shoulder", true)
    print("shoulder", string.format("%.2f %.2f", j.CurrentAngle, j.Part1.CFrame.UpVector:Dot(_G.up0)))
    j.DesiredAngle = 0`, 1);
  const sh = (said('shoulder') || '').split(' ').map(Number);
  check(Math.abs(sh[0] - Math.PI / 2) < 0.01 && sh[1] < 0.3, `the player's shoulder Motor turned to DesiredAngle and the drawn arm swung about 90 degrees (${said('shoulder')})`);
  await t.frames(2);
  const lines = async () => t.eval(() => {
    const s = window.studio, A = s.adornments, get = n => [...A.items].find(([ad]) => ad.props.Name === n);
    const [, la] = get('Lasso') || [], [, fw] = get('Wire') || [];
    const v = m => [m.position.x, m.position.y, m.position.z].map(x => +x.toFixed(2));
    const torso = s.dm.workspace.children.find(c => c.ClassName === 'Model' && c.children.some(x => x.ClassName === 'Humanoid' && x === s.players.humanoid));
    const tp = torso && ['Torso', 'UpperTorso', 'HumanoidRootPart'].map(n => torso.children.find(x => x.props.Name === n)).find(Boolean);
    return { clock: s.dm.clock, lasso: la && la.root.isEnabled() && v(la.parts.cord), loop: la && v(la.parts.loop), torso: tp && [tp.props.CFrame.x, tp.props.CFrame.y, tp.props.CFrame.z].map(x => +x.toFixed(2)),
      wire: fw && fw.root.isEnabled() && v(fw.parts.cord), len: fw && +fw.parts.cord.scaling.y.toFixed(2), beads: fw && fw.parts.beads.filter(b => b.isEnabled()).map(b => +b.position.x.toFixed(2)) };
  });
  const L1 = await lines();
  const mid = L1.torso && [0, 1, 2].map(k => +((L1.torso[k] + [6, 3, 8][k]) / 2).toFixed(2));
  check(L1.lasso && mid && L1.lasso.every((v, k) => Math.abs(v - mid[k]) < 0.05) && JSON.stringify(L1.loop) === '[6,3,8]', `the lasso's cord runs from the torso to its part, the loop at the part (${JSON.stringify(L1)})`);
  const gaps = L1.beads ? L1.beads.slice(1).map((x, i) => +(x - L1.beads[i]).toFixed(2)) : [];
  check(JSON.stringify(L1.wire) === '[2,0.5,14]' && L1.len === 16 && L1.beads.length >= 4 && gaps.every(g => g === 4), `the FloorWire spans its parts, beads 4 studs apart (${JSON.stringify([L1.wire, L1.len, L1.beads])})`);
  await t.golden('classic');
  await t.sim(20); await t.frames(1); // (drawing doesn't step the game clock frame for frame: measured against it)
  const L2 = await lines(), mod4 = x => +(((x % 4) + 4) % 4).toFixed(2); // (the first bead may have wrapped round a gap)
  const moved = L1.beads && L2.beads && mod4(L2.beads[0] - L1.beads[0]), want = mod4((L2.clock - L1.clock) * 2);
  check(L2.clock - L1.clock >= 0.25 && Math.abs(moved - want) <= 0.02, `the beads flow along at Velocity (2 studs a second of the game's clock) (${JSON.stringify([L1.beads, L2.beads, +(L2.clock - L1.clock).toFixed(3)])})`);
  // A SkateboardPlatform: stepped onto, ridden faster than walking, turned, jumped off.
  await run(`local b = Instance.new("SkateboardPlatform") b.Name = "Board" b.Size = Vector3.new(2, 0.4, 5) b.CFrame = CFrame.new(-20, 0.3, 30) b.Color = Color3.fromRGB(227, 107, 69) b.Parent = workspace
    b.Equipped:Connect(function(h, c) print("ride", h == game.Players.LocalPlayer.Character.Humanoid, c.ClassName, b.ControllingHumanoid == h) end)
    b.Unequipped:Connect(function(h) print("off", b.ControllingHumanoid) end)
    local states = {} b.MoveStateChanged:Connect(function(n) table.insert(states, n.Name) end) _G.states = states
    game.Players.LocalPlayer.Character.HumanoidRootPart.CFrame = CFrame.new(-20, 4, 30)`, 20);
  await run(`_G.b0 = workspace.Board.Position`, 1);
  await t.sim(60, { move: [0, 1] });
  await run(`local b = workspace.Board local v = b.AssemblyLinearVelocity print("rode", string.format("%.1f %d", Vector3.new(v.X, 0, v.Z).Magnitude, b.Throttle), b.Controller and b.Controller.Throttle, string.format("%.1f", (b.Position - _G.b0).Magnitude))`, 1);
  await t.sim(30, { move: [1, 0] });
  await run(`print("turned", string.format("%.2f", math.abs(workspace.Board.CFrame.LookVector:Dot(Vector3.new(0, 0, -1)))))`, 1);
  await t.sim(2, { move: [0, 0], jump: true }); await t.sim(10);
  await run(`print("states", table.concat(_G.states, ","))`, 1);
  check(said('ride') === 'true SkateboardController true', `stepping onto a SkateboardPlatform: Equipped(humanoid, its controller), ControllingHumanoid set (${said('ride')})`);
  const rode = (said('rode') || '').split(' ');
  // (1.5 x WalkSpeed, reached at 30 studs/s/s: 24 studs/s after 0.8 s.)
  check(+rode[0] > 20 && rode[1] === '1' && rode[2] === '1' && +rode[3] > 10, `held forward it rolls, after a second faster than walking (${rode[0]} studs/s, ${rode[3]} studs; Throttle ${rode[1]}, controller ${rode[2]})`);
  check(+said('turned') < 0.95, `Steer turns it (${said('turned')})`);
  check(said('off') === 'nil' && /^Pushing/.test(said('states') || ''), `jumping gets off: Unequipped, no rider; MoveStateChanged as it went (${said('off')}; ${said('states')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
