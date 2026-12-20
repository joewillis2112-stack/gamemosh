// GeometryService in play (web/modeling/geometry.js; create.roblox.com/docs/parts/solid-modeling): its results sit at
// the main part's CFrame with their geometry where it was, and are drawn, hit and simulated there:
// - a slab cut in two by SubtractAsync (SplitApart): two UnionOperations at the slab's CFrame; each one's ExtentsCFrame is
//   its body's centre; a ray down through one body hits it; a ball dropped into the gap between them falls to the floor;
// - the guide's pattern (`newPart.CFrame = mainPart.CFrame`) leaves them where they were;
// - a wall broken by FragmentAsync about a point (GenerateFragmentSites with Origin and Radius): the rest stays (Index 1,
//   anchored), the pieces near the point, let go and thrown out, fall to the floor;
// - SweepPartAsync: a ball swept along a line, a MeshPart as long as the line plus the ball;
// - rays and GetPartsInPart meet a union by its triangles: an L's empty corner is missed.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const E = (fn, arg) => t.eval(fn, arg);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  const line = p => out().filter(l => l.startsWith(p + ' ')).pop() || '';
  await t.sim(5);
  await E(() => window.studio.vm.run('geometry', `
    local GS = game:GetService("GeometryService")
    local function block(name, size, cf, color)
      local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = cf p.Anchored = true p.Color = color p.Parent = workspace
      return p
    end
    -- A slab, turned a quarter, cut across its middle: two bodies.
    local slab = block("Slab", Vector3.new(16, 2, 6), CFrame.new(0, 6, -30) * CFrame.Angles(0, math.pi / 2, 0), Color3.fromRGB(90, 160, 220))
    local gap = block("Gap", Vector3.new(4, 6, 10), slab.CFrame, Color3.new(1, 0, 0))
    local ok, parts = pcall(function() return GS:SubtractAsync(slab, { gap }, { CollisionFidelity = Enum.CollisionFidelity.Default, SplitApart = true }) end)
    print("cut", ok, #parts, parts[1].ClassName, parts[1].Parent == nil, parts[1].CFrame == slab.CFrame, parts[2].CFrame == slab.CFrame)
    for i, p in parts do p.Name = "Half" .. i p.Parent = workspace p.CFrame = slab.CFrame p.Anchored = slab.Anchored end
    local e1, e2 = parts[1].ExtentsCFrame.Position, parts[2].ExtentsCFrame.Position
    print("extents", math.round(e1.X * 100) / 100, math.round(e1.Z * 100) / 100, math.round(e2.X * 100) / 100, math.round(e2.Z * 100) / 100, parts[1].Size.X, parts[1].Size.Z)
    slab:Destroy() gap:Destroy()
    -- A wall, broken about a point.
    local wall = block("Wall", Vector3.new(12, 8, 1), CFrame.new(120, 4, -30), Color3.fromRGB(230, 120, 60)) -- (far off: its pieces are random, kept out of the picture)
    local sites = GS:GenerateFragmentSites(wall, { Origin = Vector3.new(120, 4, -30), Radius = 2 })
    print("sites", typeof(sites[1]), #sites[1] > 0, #sites > 1)
    local frags = GS:FragmentAsync(wall, sites)
    local rest, loose = 0, 0
    for _, f in frags do
      f.Instance.Parent = workspace
      if f.Index == 1 then rest += 1 f.Instance.Name = "WallRest" else loose += 1 f.Instance.Name = "Piece" f.Instance.Anchored = false f.Instance.AssemblyLinearVelocity = Vector3.new(0, 4, 40) end
    end
    print("frags", rest, loose > 3, frags[1].Instance.ClassName)
    wall:Destroy()
    -- A union with a hole, and what fitted it exactly: a MeshPart cut out of the same wall (IntersectAsync) and a plain
    -- Part. Let go and thrown, both leave the hole (they start touching its sides, not squeezed by them). (Far off.)
    local w2 = block("Wall2", Vector3.new(12, 8, 1), CFrame.new(160, 4, -60), Color3.new(1, 1, 1))
    local h2 = block("Hole2", Vector3.new(4, 2, 3), CFrame.new(160, 4, -60), Color3.new(1, 1, 1))
    local rest2 = GS:SubtractAsync(w2, { h2 })[1] rest2.Name = "Rest2" rest2.Anchored = true rest2.Parent = workspace
    local c2 = block("C2", Vector3.new(2, 2, 3), CFrame.new(159, 4, -60), Color3.new(1, 1, 1))
    local cut = GS:IntersectAsync(w2, { c2 })[1] cut.Name = "Cut" cut.Parent = workspace c2:Destroy()
    local plug = block("Plug", Vector3.new(2, 2, 1), CFrame.new(161, 4, -60), Color3.new(1, 1, 1))
    h2:Destroy() w2:Destroy()
    for _, p in { cut, plug } do p.Anchored = false p.AssemblyLinearVelocity = Vector3.new(0, 4, 40) end
    -- A ball swept along X.
    local ball = Instance.new("Part") ball.Shape = Enum.PartType.Ball ball.Size = Vector3.new(2, 2, 2) ball.CFrame = CFrame.new(-30, 2, -30)
    local swept = GS:SweepPartAsync(ball, { CFrame.new(-30, 2, -30), CFrame.new(-22, 2, -30) })
    swept.Name = "Swept" swept.Anchored = true swept.Parent = workspace
    print("swept", swept.ClassName, math.round(swept.Size.X * 10) / 10, math.round(swept.ExtentsCFrame.Position.X * 10) / 10)
    local hit = workspace:Raycast(Vector3.new(0, 20, -24), Vector3.new(0, -30, 0))
    print("ray", hit and hit.Instance.Name or "none", hit and math.round(hit.Position.Y * 100) / 100, hit and hit.Normal.Y)
    local miss = workspace:Raycast(Vector3.new(0, 20, -30), Vector3.new(0, -30, 0))
    print("gapray", miss and miss.Instance.Name or "none")
    -- An L-shaped union (far off, out of the picture): a ray down its empty corner misses it, one down its arm hits it.
    local la = block("LA", Vector3.new(8, 2, 2), CFrame.new(200, 1, -30), Color3.new(1, 1, 1))
    local lb = block("LB", Vector3.new(2, 2, 8), CFrame.new(197, 1, -27), Color3.new(1, 1, 1))
    local L = GS:UnionAsync(la, { lb })[1] L.Name = "L" L.Anchored = true L.Parent = workspace la:Destroy() lb:Destroy()
    local corner = workspace:Raycast(Vector3.new(203, 10, -27), Vector3.new(0, -20, 0))
    local arm = workspace:Raycast(Vector3.new(197, 10, -25), Vector3.new(0, -20, 0))
    print("lray", corner and corner.Instance.Name or "none", arm and arm.Instance.Name or "none", arm and arm.Position.Y)
    local function inL(pos)
      local hb = Instance.new("Part") hb.Size = Vector3.new(1, 1, 1) hb.CFrame = CFrame.new(pos) hb.Anchored = true hb.CanCollide = false hb.Transparency = 1 hb.Parent = workspace
      local found = false for _, q in workspace:GetPartsInPart(hb) do if q == L then found = true end end
      hb:Destroy() return found
    end
    print("lquery", inL(Vector3.new(203, 1, -27)), inL(Vector3.new(197, 1, -25)))
    L.Touched:Connect(function(p) print("ltouch", p.Name) end)
    for _, b in { { "BallCorner", Vector3.new(203, 6, -27) }, { "BallArm", Vector3.new(197, 6, -25) } } do
      local ball = Instance.new("Part") ball.Name = b[1] ball.Shape = Enum.PartType.Ball ball.Size = Vector3.new(1.5, 1.5, 1.5) ball.Position = b[2] ball.Parent = workspace
    end
    print("lmass", math.round(L.Mass * 100) / 100, math.round(L.AssemblyCenterOfMass.X * 100) / 100, math.round(L.AssemblyCenterOfMass.Y * 100) / 100, math.round(L.AssemblyCenterOfMass.Z * 100) / 100)
    local b = Instance.new("Part") b.Name = "Drop" b.Shape = Enum.PartType.Ball b.Size = Vector3.new(1.5, 1.5, 1.5) b.Position = Vector3.new(0, 14, -30) b.Parent = workspace
    print("done", true)
  `));
  for (let i = 0; i < 60 && !line('done'); i++) { await t.sim(2); await t.page.waitForTimeout(20); }
  await t.sim(240);
  check(line('cut') === 'cut true 2 UnionOperation true true true', `SubtractAsync: two bodies, UnionOperations, no Parent, at the slab's CFrame (${line('cut')})`);
  // The slab's long side runs along world Z after the quarter turn: the gap takes its middle 4 of 16, so its halves are
  // 6 long, their centres at z = -30 -/+ 5, x = 0.
  const ex = line('extents').split(' ').slice(1).map(Number);
  check(ex.length === 6 && ex[0] === 0 && ex[2] === 0 && Math.abs(Math.abs(ex[1] + 30) - 5) < 1e-6 && Math.abs(ex[3] + 30 + (ex[1] + 30)) < 1e-6 && ex[4] === 6 && ex[5] === 6, `each half's ExtentsCFrame is its body's centre; Size 6 x 6 (${line('extents')})`);
  check(line('ray') === 'ray Half1 7 1' || line('ray') === 'ray Half2 7 1', `a ray down through one half hits its top, facing up (${line('ray')})`);
  check(line('gapray').startsWith('gapray') && !/Half/.test(line('gapray')), `a ray down the gap misses both halves (${line('gapray')})`);
  check(line('lquery') === 'lquery false true', `GetPartsInPart: a box in the L's empty corner doesn't find it, one in its arm does (${line('lquery')})`);
  // The L: two 8 x 2 x 2 arms sharing a 2 x 2 x 2 corner, 56 cubic studs of Plastic (0.7), centred at (198.71, 1, -28.29).
  check(line('lmass') === 'lmass 39.2 198.71 1 -28.29', `the L's Mass and AssemblyCenterOfMass are its own solid's, not its box's (${line('lmass')})`);
  const lt = out().filter(l => l.startsWith('ltouch '));
  check(lt.includes('ltouch BallArm') && !lt.includes('ltouch BallCorner'), `Touched: a ball landing on the L's arm touches it, one falling into its empty corner doesn't (${[...new Set(lt)].join(', ') || 'none'})`);
  check(line('lray') === 'lray Baseplate L 2', `a ray down an L-shaped union's empty corner misses it, one down its arm hits its top (${line('lray')})`);
  check(line('sites') === 'sites table true true', `GenerateFragmentSites with Origin and Radius: a first list of the rest's sites, then the near ones (${line('sites')})`);
  check(line('frags') === 'frags 1 true MeshPart', `FragmentAsync: one rest piece (Index 1), several near pieces, MeshParts (${line('frags')})`);
  check(line('swept') === 'swept MeshPart 10 -26', `SweepPartAsync: a MeshPart 10 long, centred halfway along (${line('swept')})`);
  const st = await E(() => {
    const s = window.studio, w = s.dm.workspace, all = w.children;
    const pieces = all.filter(c => c.props.Name === 'Piece'), drop = all.find(c => c.props.Name === 'Drop'), rest = all.find(c => c.props.Name === 'WallRest');
    const drawn = [...all.filter(c => /^Half|WallRest|Piece|Swept/.test(c.props.Name))].every(c => { const e = s.world.parts.get(c); return e && e.meshPart && e.meshPart.render.length === 1; });
    // A piece's lowest point in the world: its mesh's vertices through its render node's world matrix (not the bounding
    // box's minimumWorld: that's the turned box's corners, below a tipped piece's lowest vertex).
    const low = c => {
      const e = s.world.parts.get(c), r = e.meshPart ? e.meshPart.render[0] : e.mesh, P = r.getVerticesData('position'), W = r.computeWorldMatrix(true).m;
      let lo = Infinity; for (let i = 0; i < P.length; i += 3) lo = Math.min(lo, P[i] * W[1] + P[i + 1] * W[5] + P[i + 2] * W[9] + W[13]);
      return lo;
    };
    const cut = all.find(c => c.props.Name === 'Cut'), plug = all.find(c => c.props.Name === 'Plug');
    const thrown = [cut, plug].map(c => c ? [+c.props.CFrame.z.toFixed(2), +low(c).toFixed(2)] : null);
    return { drawn, drop: drop.props.CFrame.y, lows: pieces.map(low), restY: rest.props.CFrame.y, restLow: low(rest), thrown };
  });
  check(st.drawn, 'every result is drawn as its mesh');
  check(st.drop < 1.5, `a ball dropped into the gap falls through to the floor (y ${st.drop.toFixed(2)})`);
  const sorted = [...st.lows].sort((a, b) => a - b), median = sorted[sorted.length >> 1];
  check(st.lows.length > 3 && st.lows.every(y => y > -0.2) && median < 0.5, `the loose pieces, thrown out of the wall, fell to the floor and none through it (lowest points: least ${sorted[0].toFixed(2)}, median ${median.toFixed(2)}, most ${sorted[sorted.length - 1].toFixed(2)})`);
  check(st.thrown.every(p => p && p[0] > -58 && Math.abs(p[1]) < 0.1), `a MeshPart cut out of a wall and a Part fitting its hole exactly, thrown, both leave the hole and land (z, lowest point: ${JSON.stringify(st.thrown)})`);
  check(Math.abs(st.restY - 4) < 1e-6 && Math.abs(st.restLow) < 0.05, `the rest of the wall stays: at the wall's CFrame, its base on the floor (${st.restY}, ${st.restLow.toFixed(3)})`);
  // The player's character, put in the L's empty corner, doesn't touch it; stood on its arm, it does (humevents).
  await E(() => window.studio.vm.run('charL', 'local c = game.Players.LocalPlayer.Character if c then c:PivotTo(CFrame.new(203, 3.2, -25.5)) end print("charL", c ~= nil)'));
  await t.sim(30);
  const before = out().filter(l => l.startsWith('ltouch ') && !/^ltouch Ball/.test(l)).length;
  await E(() => window.studio.vm.run('charL2', 'local c = game.Players.LocalPlayer.Character if c then c:PivotTo(CFrame.new(197, 5.2, -27.5)) end'));
  await t.sim(30);
  const onArm = out().filter(l => l.startsWith('ltouch ') && !/^ltouch Ball/.test(l));
  if (line('charL') === 'charL true') check(before === 0 && onArm.length > 0, `a character in the L's empty corner doesn't touch it; on its arm it does (${before} touches, then ${onArm.slice(0, 2).join(', ')})`);
  else console.log('skip the character touches: no character');
  await E(() => window.studio.vm.run('cam', 'local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.lookAt(Vector3.new(0, 26, 8), Vector3.new(0, 2, -30))'));
  if (t.shot) { await t.frames(3); await t.golden('geometry'); }
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
