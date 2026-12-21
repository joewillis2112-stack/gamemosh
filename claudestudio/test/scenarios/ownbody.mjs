// Rigs with a body of their own in the page (web/datamodel.js ownBody, poseModel; runtime/rigs.js, runtime/npcs.js,
// runtime/accessories.js):
// - a statue (anchored root) built of parts as an R6 dummy is drawn as its parts, not as the blocky body, and its
//   Humanoid's Animator raises its arm through the Motor6D;
// - a walker (unanchored root) built of parts as a crab is carried by its capsule (MoveTo), the generated body hidden; its
//   parts keep their places on the root and its legs stand on the floor;
// - a rig of only a Humanoid and a root is still drawn as the blocky body.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('ob', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(20);
  await run(`local TEAL, CORAL, INK, PAPER = Color3.fromRGB(46, 139, 135), Color3.fromRGB(227, 107, 69), Color3.fromRGB(42, 36, 32), Color3.fromRGB(251, 246, 236)
    local function part(m, name, size, cf, color) local p = Instance.new("Part") p.Name = name p.Size = size p.CFrame = cf p.Color = color or PAPER p.TopSurface = Enum.SurfaceType.Smooth p.Parent = m return p end
    local function motor(name, p0, p1, c0, c1) local j = Instance.new("Motor6D") j.Name = name j.Part0 = p0 j.Part1 = p1 j.C0 = c0 j.C1 = c1 or CFrame.new() j.Parent = p0 return j end
    -- The statue: an R6 dummy of parts at (-6, 0, 10), facing the camera.
    local d = Instance.new("Model") d.Name = "Dummy"
    local at = CFrame.new(-6, 3, 10) * CFrame.Angles(0, math.pi, 0)
    local root = part(d, "HumanoidRootPart", Vector3.new(2, 2, 1), at) root.Transparency = 1 root.Anchored = true root.CanCollide = false
    local torso = part(d, "Torso", Vector3.new(2, 2, 1), at, TEAL)
    local head = part(d, "Head", Vector3.new(2, 1, 1), at * CFrame.new(0, 1.5, 0), CORAL)
    local ra = part(d, "Right Arm", Vector3.new(1, 2, 1), at * CFrame.new(1.5, 0, 0), CORAL)
    local la = part(d, "Left Arm", Vector3.new(1, 2, 1), at * CFrame.new(-1.5, 0, 0), CORAL)
    local rl = part(d, "Right Leg", Vector3.new(1, 2, 1), at * CFrame.new(0.5, -2, 0), INK)
    local ll = part(d, "Left Leg", Vector3.new(1, 2, 1), at * CFrame.new(-0.5, -2, 0), INK)
    motor("RootJoint", root, torso, CFrame.new())
    motor("Neck", torso, head, CFrame.new(0, 1, 0), CFrame.new(0, -0.5, 0))
    motor("Right Shoulder", torso, ra, CFrame.new(1, 0.5, 0), CFrame.new(-0.5, 0.5, 0))
    motor("Left Shoulder", torso, la, CFrame.new(-1, 0.5, 0), CFrame.new(0.5, 0.5, 0))
    motor("Right Hip", torso, rl, CFrame.new(0.5, -1, 0), CFrame.new(0, 1, 0))
    motor("Left Hip", torso, ll, CFrame.new(-0.5, -1, 0), CFrame.new(0, 1, 0))
    local hum = Instance.new("Humanoid") hum.Parent = d
    local animator = Instance.new("Animator") animator.Parent = hum
    d.Parent = workspace
    local ks = Instance.new("KeyframeSequence") ks.Name = "Wave" ks.Loop = true ks.Parent = game:GetService("ReplicatedStorage")
    for _, time in { 0, 1 } do
      local k = Instance.new("Keyframe") k.Time = time
      local r = Instance.new("Pose") r.Name = "HumanoidRootPart" r.Weight = 0 r.Parent = k
      local tp = Instance.new("Pose") tp.Name = "Torso" tp.Weight = 0 tp.Parent = r
      local p = Instance.new("Pose") p.Name = "Right Arm" p.CFrame = CFrame.Angles(0, 0, math.rad(150)) p.Parent = tp
      k.Parent = ks
    end
    local anim = Instance.new("Animation") anim.AnimationId = "studio://ReplicatedStorage.Wave"
    animator:LoadAnimation(anim):Play(0)
    -- The walker: a crab of parts at (6, 0, 12), walking to (6, 0, 24).
    local c = Instance.new("Model") c.Name = "Crab"
    local cr = part(c, "HumanoidRootPart", Vector3.new(2, 1, 2), CFrame.new(6, 1.6, 12)) cr.Transparency = 1 cr.CanCollide = false
    local shell = part(c, "Shell", Vector3.new(3, 1, 2), CFrame.new(6, 1.6, 12), CORAL)
    motor("Body", cr, shell, CFrame.new())
    for i, x in { -1.2, -0.4, 0.4, 1.2 } do
      for _, side in { -1, 1 } do
        local leg = part(c, "Leg", Vector3.new(0.3, 1.1, 0.3), CFrame.new(6 + x, 0.55, 12 + side * 1.1), INK)
        local w = Instance.new("Weld") w.Part0 = shell w.Part1 = leg w.C0 = CFrame.new(x, -1.05, side * 1.1) w.Parent = shell
      end
    end
    local ch = Instance.new("Humanoid") ch.WalkSpeed = 8 ch.Parent = c
    c.PrimaryPart = cr
    c.Parent = workspace
    _G.crab = c
    -- A bare rig: a Humanoid and a root only.
    local b = Instance.new("Model") b.Name = "Bare"
    local br = part(b, "HumanoidRootPart", Vector3.new(2, 2, 1), CFrame.new(0, 3, 16)) br.Transparency = 1 br.Anchored = true br.CanCollide = false
    Instance.new("Humanoid").Parent = b
    b.Parent = workspace`, 2);
  // Wait for the NPC's capsule to load.
  for (let i = 0; i < 60; i++) { await t.sim(2); await t.page.waitForTimeout(50); if (await t.eval(() => { const S = window.studio; return [...S.npcs.npcs.values()].some(e => e.char); })) break; }
  await run(`local c = _G.crab c.Humanoid:MoveTo(Vector3.new(6, 0, 24)) _G.start = c.HumanoidRootPart.Position print("start", tostring(_G.start))`, 1);
  const st0 = await t.eval(() => {
    const S = window.studio, ws = S.dm.workspace, by = n => ws.children.find(c => c.props.Name === n);
    const views = [...S.rigs.views.keys()].map(m => m.props.Name), npc = [...S.npcs.npcs.values()].find(e => e.model.props.Name === 'Crab');
    return { views, own: npc && npc.own, hidden: npc && npc.char && !npc.char.holder.isEnabled(), body: !!(npc && npc.body) };
  });
  check(st0.views.includes('Bare') && !st0.views.includes('Dummy') && !st0.views.includes('Crab'), `the bare rig is drawn as the blocky body; the dummy and the crab aren't (${JSON.stringify(st0.views)})`);
  check(st0.own === true && st0.hidden === true && st0.body === false, `the crab walks as itself: its capsule's generated body hidden, no parts made for it (${JSON.stringify(st0)})`);
  await t.sim(90);
  await run(`local c = _G.crab local r = c.HumanoidRootPart
    local rel = r.CFrame:ToObjectSpace(c.Shell.CFrame)
    local low = math.huge for _, p in c:GetChildren() do if p.Name == "Leg" then low = math.min(low, p.Position.Y - p.Size.Y / 2) end end
    print("walked", string.format("%.1f %.2f %.2f", (r.Position - _G.start).Magnitude, rel.Position.Magnitude, low))
    local a = workspace.Dummy["Right Arm"] print("arm", string.format("%.2f", a.CFrame.UpVector.Y))`, 1);
  const w = said('walked').split(' ').map(Number);
  check(w[0] > 5 && w[1] < 0.01 && Math.abs(w[2]) < 0.35, `MoveTo carries the crab (${w[0]} studs); its shell stays on its root (${w[1]}); its legs on the floor (${w[2]})`);
  check(+said('arm') < -0.5, `the dummy's Animator raises its own arm (up vector y ${said('arm')})`);
  await t.frames(2);
  await t.golden('ownbody');
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
