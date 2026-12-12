// Touched and TouchEnded between parts (runtime/touches.js; classes/BasePart.yaml Touched, CanTouch), on
// places/npc-lab.luau:
// - a block dropped on an anchored pad (elasticity 0: a bouncing part touches again at each bounce): the pad's Touched
//   fires once with it and its with the pad; lifted away by script, each gets TouchEnded;
// - two anchored parts set overlapping don't touch (no physical movement); a ball with CanTouch false doesn't either;
// - two parts welded together don't touch each other;
// - a part thrown at a wall touches it;
// - a held tool's Handle in an NPC's body: its Touched names the NPC's part; never its own character's;
// - the player walking onto a pad: one Touched (its HumanoidRootPart, humevents'), not one per limb.
// - Terrain: a rock dropped on filled terrain touches it (both ways) and ends when lifted; an anchored post set into it
//   doesn't; the player landing on it: Humanoid.Touched(Terrain, root) once.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('tch', s), src); if (n) await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(/^.*\[luau\] [^ ]+ /, ''));
  for (let i = 0; i < 60; i++) { if (await t.eval(() => { const s = window.studio, m = s.dm.workspace.children.find(c => c.props.Name === 'Walker'), e = m && s.npcs.npcs.get(m); return !!(e && e.char); })) break; await t.sim(5); }
  await t.sim(20);
  await run(`local function part(name, pos, size, anchored) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = CFrame.new(pos) p.Anchored = anchored p.Parent = workspace return p end
    local function listen(p, tag) p.Touched:Connect(function(o) print(tag, "touched", o.Name) end) p.TouchEnded:Connect(function(o) print(tag, "ended", o.Name) end) end
    local pad = part("Pad1", Vector3.new(80, 0.5, 80), Vector3.new(8, 1, 8), true) pad.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.3, 0, 1, 100) listen(pad, "pad")
    local ball = part("Ball", Vector3.new(80, 8, 80), Vector3.new(2, 2, 2), false) ball.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.3, 0, 1, 100) listen(ball, "ball")
    local a = part("StillA", Vector3.new(100, 2, 80), Vector3.new(4, 4, 4), true) listen(a, "still") part("StillB", Vector3.new(101, 2, 80), Vector3.new(4, 4, 4), true)
    local pad2 = part("Pad2", Vector3.new(120, 0.5, 80), Vector3.new(8, 1, 8), true) listen(pad2, "pad2")
    local ghost = part("Ghost", Vector3.new(120, 8, 80), Vector3.new(2, 2, 2), false) ghost.CanTouch = false
    local w1 = part("WeldA", Vector3.new(140, 10, 80), Vector3.new(2, 2, 2), false) local w2 = part("WeldB", Vector3.new(141.9, 10, 80), Vector3.new(2, 2, 2), false)
    local wc = Instance.new("WeldConstraint") wc.Part0 = w1 wc.Part1 = w2 wc.Parent = w1 listen(w1, "weld")
    local wall = part("Wall2", Vector3.new(160, 6, 100), Vector3.new(12, 12, 1), true)
    local shot = part("Shot", Vector3.new(160, 6, 80), Vector3.new(1, 1, 1), false) listen(shot, "shot") shot.AssemblyLinearVelocity = Vector3.new(0, 40, 120)`, 90);
  const pad = said('pad'), ball = said('ball');
  check(pad.length === 1 && pad[0] === 'touched Ball' && ball.length === 1 && ball[0] === 'touched Pad1', `a block lands on a pad: each touched once (pad ${pad}; ball ${ball})`);
  await run(`workspace.Ball.Anchored = true workspace.Ball.CFrame = CFrame.new(80, 30, 80)`, 3);
  check(said('pad').slice(1).join() === 'ended Ball' && said('ball').slice(1).join() === 'ended Pad1', `lifted away: TouchEnded on both (${said('pad').slice(1)}; ${said('ball').slice(1)})`);
  check(!said('still').length && !said('pad2').length && !said('weld').some(s => /WeldB/.test(s)), `anchored parts overlapping, a CanTouch false ball, and welded parts: no touches (${said('still')}; ${said('pad2')}; ${said('weld')})`);
  check(said('shot').includes('touched Wall2'), `a part thrown at a wall touches it (${said('shot')})`);
  // A held sword's Handle in the NPC's body.
  await run(`local pl = game.Players.LocalPlayer local c = pl.Character
    local tool = Instance.new("Tool") tool.Name = "Sword" local h = Instance.new("Part") h.Name = "Handle" h.Size = Vector3.new(1, 1, 5) h.Parent = tool
    tool.Grip = CFrame.new(0, 0, -1.5) h.Touched:Connect(function(o) print("sword", o.Name, o.Parent.Name) end)
    c.HumanoidRootPart.CFrame = CFrame.new(0, c.HumanoidRootPart.Position.Y, 40) workspace.Walker:PivotTo(CFrame.new(30, workspace.Walker.HumanoidRootPart.Position.Y, 40))
    tool.Parent = c`, 30);
  // The NPC brought to the blade: its root where the Handle's far end is.
  await run(`local h = game.Players.LocalPlayer.Character.Sword.Handle local tip = h.CFrame * CFrame.new(0, 0, -2)
    local w = workspace.Walker w:PivotTo(CFrame.new(tip.Position.X, w.HumanoidRootPart.Position.Y, tip.Position.Z) * CFrame.new(0, 0, -0.5))`, 10);
  const sw = said('sword');
  check(sw.length > 0 && sw.every(s => / Walker$/.test(s)), `a held sword's Handle in the NPC touches the NPC's parts, never its own character's (${sw})`);
  // The player onto a listening pad: one Touched, its root.
  await run(`local pad = Instance.new("Part") pad.Name = "Pad3" pad.Anchored = true pad.Size = Vector3.new(10, 1, 10) pad.CFrame = CFrame.new(-80, 0.5, -80) pad.Parent = workspace
    pad.Touched:Connect(function(o) print("pad3", o.Name) end)
    local c = game.Players.LocalPlayer.Character c.HumanoidRootPart.CFrame = CFrame.new(-80, 8, -80)`, 60);
  const p3 = said('pad3');
  check(p3.length === 1 && p3[0] === 'HumanoidRootPart', `the player onto a pad: one Touched, from its root (${p3})`);
  // Terrain: a rock dropped on a filled block of grass, Terrain listening; an anchored post set into it; the player onto it.
  await run(`local T = workspace.Terrain T:FillBlock(CFrame.new(-140, 4, -140), Vector3.new(24, 8, 24), Enum.Material.Grass)
    T.Touched:Connect(function(o) print("terr", "touched", o.Name) end) T.TouchEnded:Connect(function(o) print("terr", "ended", o.Name) end)
    local rock = Instance.new("Part") rock.Name = "Rock" rock.Size = Vector3.new(2, 2, 2) rock.CFrame = CFrame.new(-140, 16, -140)
    rock.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.3, 0, 1, 100) rock.Parent = workspace
    rock.Touched:Connect(function(o) print("rock", "touched", o.Name) end) rock.TouchEnded:Connect(function(o) print("rock", "ended", o.Name) end)
    local post = Instance.new("Part") post.Name = "Post" post.Anchored = true post.Size = Vector3.new(1, 6, 1) post.CFrame = CFrame.new(-132, 7, -132) post.Parent = workspace
    post.Touched:Connect(function(o) print("post", o.Name) end)`, 90);
  const rk = said('rock'), tr = said('terr');
  check(rk.join() === 'touched Terrain' && tr.join() === 'touched Rock', `a rock lands on Terrain: Touched(Terrain) once on it, Touched(Rock) on Terrain (${rk}; ${tr})`);
  check(!said('post').length, `an anchored post set into Terrain doesn't touch it (${said('post')})`);
  await run(`workspace.Rock.Anchored = true workspace.Rock.CFrame = CFrame.new(-140, 40, -140)`, 3);
  check(said('rock').slice(1).join() === 'ended Terrain' && said('terr').slice(1).join() === 'ended Rock', `lifted away: TouchEnded on both (${said('rock').slice(1)}; ${said('terr').slice(1)})`);
  await run(`local c = game.Players.LocalPlayer.Character c.Humanoid.Touched:Connect(function(o, limb) if o:IsA("Terrain") then print("hum", o.Name, limb.Name) end end)
    c.HumanoidRootPart.CFrame = CFrame.new(-136, 16, -136)`, 60);
  check(said('hum').join() === 'Terrain HumanoidRootPart' && said('terr').slice(2).join() === 'touched HumanoidRootPart', `the player onto Terrain: Humanoid.Touched(Terrain, its root) once; Terrain's Touched names the root (${said('hum')}; ${said('terr').slice(2)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
