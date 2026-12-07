// A broken neck kills (Humanoid.RequiresNeck; runtime/players.js checkNeck; classes/Humanoid.yaml) and the kill plane can
// be turned off (Workspace.FallHeightEnabled, set in Studio as FallenPartsDestroyHeight is; classes/Workspace.yaml):
// - Head:Destroy() kills the character (Died, Health 0);
// - with RequiresNeck false the Neck can go and it lives;
// - the Neck's Part1 set to nil kills it;
// - StarterPlayer.ClassicDeath false: the next character spawns with BreakJointsOnDeath false (classes/StarterPlayer.yaml);
// - with FallHeightEnabled false a part falls past FallenPartsDestroyHeight and stays.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('neck', s), src); await t.sim(n); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag}`)).map(l => l.replace(/^.*\[luau\] /, ''));
  // Each new character reports its death; respawns come quickly.
  await t.sim(30);
  await run(`game.Players.RespawnTime = 0.5
    local function watch(c) local h = c:WaitForChild("Humanoid") h.Died:Connect(function() print("died", h.Health) end) end
    game.Players.LocalPlayer.CharacterAdded:Connect(watch) watch(game.Players.LocalPlayer.Character)`);
  const neck = `(function() local c = game.Players.LocalPlayer.Character for _, d in c:GetDescendants() do if d:IsA("Motor6D") and d.Name == "Neck" then return d end end end)()`;
  await run(`print("has neck", ${neck} ~= nil) game.Players.LocalPlayer.Character.Head:Destroy()`, 3);
  check(said('has neck')[0] === 'has neck true' && said('died').length === 1 && said('died')[0] === 'died 0', `Head:Destroy() kills the character (${said('has neck')}; ${said('died')})`);
  await t.sim(60); // (respawned)
  await run(`local h = game.Players.LocalPlayer.Character.Humanoid h.RequiresNeck = false ${neck}:Destroy()`, 10);
  await run(`print("alive", game.Players.LocalPlayer.Character.Humanoid.Health)`);
  check(said('died').length === 1 && said('alive')[0] === 'alive 100', `RequiresNeck false: the Neck goes and it lives (${said('died').length} deaths; ${said('alive')})`);
  await run(`game.Players.LocalPlayer.Character.Humanoid.Health = 0`, 2); // (a fresh character, RequiresNeck true again)
  await t.sim(60);
  const before = said('died').length;
  await run(`${neck}.Part1 = nil`, 3);
  check(said('died').length === before + 1, `the Neck's Part1 set to nil kills it (${said('died').length - before} more deaths)`);
  await run(`print("classic", game.Players.LocalPlayer.Character.Humanoid.BreakJointsOnDeath) game.StarterPlayer.ClassicDeath = false game.Players.LocalPlayer.Character.Humanoid.Health = 0`, 2);
  await t.sim(60);
  await run(`print("classic", game.Players.LocalPlayer.Character.Humanoid.BreakJointsOnDeath) game.StarterPlayer.ClassicDeath = true`);
  check(said('classic').join() === 'classic true,classic false', `ClassicDeath false: the next character spawns with BreakJointsOnDeath false (${said('classic')})`);
  // The kill plane off: a part falls past it and stays (both set as Studio's Properties would).
  await t.eval(() => { const S = window.studio; S.dm.set(S.dm.workspace, 'FallenPartsDestroyHeight', -20); S.dm.set(S.dm.workspace, 'FallHeightEnabled', false); });
  await run(`local p = Instance.new("Part") p.Name = "Faller" p.Size = Vector3.new(2, 2, 2) p.CFrame = CFrame.new(60, 5, 60) p.CanCollide = false p.Parent = workspace`, 60);
  await run(`local p = workspace:FindFirstChild("Faller") print("faller", p ~= nil, p and p.Position.Y < -20)`);
  check(said('faller')[0] === 'faller true true', `FallHeightEnabled false: a part below FallenPartsDestroyHeight stays (${said('faller')})`);
  await t.eval(() => { const S = window.studio; S.dm.set(S.dm.workspace, 'FallHeightEnabled', true); });
  await t.sim(3);
  await run(`print("gone", workspace:FindFirstChild("Faller") == nil)`);
  check(said('gone')[0] === 'gone true', `turned back on: it's removed (${said('gone')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
