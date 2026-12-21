// StarterPlayer.StarterCharacter (runtime/players.js; places/startercharacter-lab.luau, a robot of parts):
// - the character is a copy of it, named for the player, drawn as its own parts (the generated body hidden, no parts made
//   for it), its Humanoid taking StarterPlayer's settings (WalkSpeed 20 over its own 5);
// - it stands on its legs on the spawn, and walking carries it, its parts keeping their places on the root, its R6 limbs
//   swinging (no Animate script of its own);
// - dying breaks its joints (BreakJointsOnDeath), and it respawns as a fresh copy.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('sc', s), src); if (n) await t.sim(n); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`local c = game.Players.LocalPlayer.Character local h = c:FindFirstChildOfClass("Humanoid")
    local n = 0 for _, p in c:GetChildren() do if p:IsA("BasePart") then n += 1 end end
    local low = math.huge for _, p in c:GetChildren() do if p:IsA("BasePart") and p.Name ~= "HumanoidRootPart" then low = math.min(low, p.Position.Y - p.Size.Y / 2) end end
    print("spawned", c.Name, c.Torso.Color:ToHex(), n, h.WalkSpeed, string.format("%.2f", low), c.Parent == workspace)
    _G.rel0 = c.HumanoidRootPart.CFrame:ToObjectSpace(c.Head.CFrame) _G.p0 = c.HumanoidRootPart.Position
    _G.rest = {} for _, n in { "Right Arm", "Left Leg" } do _G.rest[n] = c.Torso.CFrame:ToObjectSpace(c[n].CFrame).Position end`);
  const st = await t.eval(() => { const P = window.studio.players; return { hidden: P.char.meshes.every(m => !m.isVisible), custom: P.custom, body: !!P.body, made: P.model.children.filter(c => c.isCharacter && c.props.Name !== 'HumanoidRootPart').length }; });
  check(said('spawned') === 'Player1 2e8b87 8 20 1.00 true', `the character is a copy of the StarterCharacter (its teal torso, 8 parts), WalkSpeed from StarterPlayer, standing on the spawn (${said('spawned')})`);
  check(st.hidden && st.custom && !st.body && st.made === 0, `drawn as its own parts: the generated body hidden, no parts made for it (${JSON.stringify(st)})`);
  await t.sim(30, { move: [0, 1] });
  await run(`local c = game.Players.LocalPlayer.Character local t = c.Torso
    local function off(name) return (t.CFrame:ToObjectSpace(c[name].CFrame).Position - _G.rest[name]).Magnitude end
    print("swing", string.format("%.2f %.2f %.2f", math.abs(t["Right Shoulder"].CurrentAngle), off("Right Arm"), off("Left Leg")))`, 0);
  await t.sim(30, { move: [0, 1] });
  await run(`local c = game.Players.LocalPlayer.Character local r = c.HumanoidRootPart
    local d = r.CFrame:ToObjectSpace(c.Head.CFrame) local off = (d.Position - _G.rel0.Position).Magnitude
    print("walked", string.format("%.1f %.3f", (r.Position - _G.p0).Magnitude, off))`);
  const w = said('walked').split(' ').map(Number);
  const sw = said('swing').split(' ').map(Number);
  check(sw[0] > 0.2 && sw[1] > 0.2 && sw[2] > 0.2, `walking, its R6 joints swing its arms and legs (shoulder ${sw[0]} rad; the arm ${sw[1]} and leg ${sw[2]} studs off their rest)`);
  check(w[0] > 10 && w[1] < 0.01, `walking carries it (${w[0]} studs at WalkSpeed 20); its head stays where it was on the root (${w[1]})`);
  await t.frames(2);
  const camD = await t.eval(() => { const S = window.studio, c = S.dm.workspace.props.CurrentCamera.props.CFrame, r = S.players.root.props.CFrame; return Math.hypot(c.x - r.x, c.y - r.y, c.z - r.z); });
  check(camD > 6, `the camera stays back: its own parts don't push it in (${camD.toFixed(1)} studs from the root)`);
  await t.golden('startercharacter');
  await run(`local c = game.Players.LocalPlayer.Character _G.dead = c c.Humanoid.Health = 0`, 30);
  await run(`local n = 0 for _, j in _G.dead:GetDescendants() do if j:IsA("JointInstance") then n += 1 end end print("died", n)`);
  check(said('died') === '0', `dying breaks its joints (${said('died')} left)`);
  await t.sim(90);
  await run(`local c = game.Players.LocalPlayer.Character local n = 0 for _, j in c:GetDescendants() do if j:IsA("JointInstance") then n += 1 end end print("again", c ~= _G.dead, n, c.Torso.Color:ToHex())`);
  check(said('again') === 'true 7 2e8b87', `it respawns as a fresh copy, its joints whole (${said('again')})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
