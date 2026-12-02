// A Humanoid's name and health over its Head (runtime/overhead.js), in Claude Studio's own look:
// - a Model with a Humanoid and a part named Head shows its Name; Humanoid.DisplayName overrides it; the local player's
//   own character shows none;
// - health: none at full (DisplayWhenDamaged), a bar at the damaged fraction (coral when low), AlwaysOff / AlwaysOn;
// - distance: Viewer uses the local character's NameDisplayDistance, Subject its own, None hides, 0 hides; fades near
//   the limit;
// - NameOcclusion: a wall hides it (OccludeAll, EnemyOcclusion for an NPC), not with NoOcclusion; a camera cut asks
//   again at once;
// - without a Head, or out of the Workspace: gone. A golden of a damaged NPC's tag.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('overhead', s), src); await t.sim(20); };
  const tags = () => t.eval(() => window.studio.overhead.state());
  await t.sim(30);
  await t.eval(() => window.studio.gui.fontsReady && window.studio.gui.fontsReady());
  const me = await t.eval(() => window.studio.dm.services.Players.props.LocalPlayer.props.Name);
  let s = await tags();
  check(!s.some(x => x.name === me), `the local player's own character shows no name (${JSON.stringify(s)})`);
  await run(`local m = Instance.new("Model") m.Name = "Guard"
    local head = Instance.new("Part") head.Name = "Head" head.Anchored = true head.Size = Vector3.new(2, 1, 1) head.CFrame = CFrame.new(0, 5, -20) head.Parent = m
    Instance.new("Humanoid").Parent = m
    m.Parent = workspace
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 6, 0), Vector3.new(0, 5, -20))`);
  s = await tags();
  const g = s.find(x => x.name === 'Guard');
  check(s.length === 1 && g && g.nameShown && g.health === null && g.opacity === 1, `a Model with a Humanoid and a Head: its Name, no bar at full health (${JSON.stringify(s)})`);
  const mid = await t.eval(() => ({ x: innerWidth / 2 }));
  check(g && Math.abs(g.x - mid.x) < 4, `over its head: centred on the screen as the head is (${g && g.x} vs ${mid.x})`);
  await run(`workspace.Guard.Humanoid.DisplayName = "Captain"`);
  s = await tags();
  check(s.length === 1 && s[0].name === 'Captain', `DisplayName overrides the Model's name (${JSON.stringify(s)})`);
  await run(`workspace.Guard.Humanoid.Health = 60`);
  s = await tags();
  check(s[0] && Math.abs(s[0].health - 0.6) < 1e-6 && /43, 140, 130/.test(s[0].fill), `damaged: a teal bar at 60% (${JSON.stringify(s)})`);
  if (t.shot) { await run(`workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(3, 5.5, -11), Vector3.new(0, 5, -20))`); await t.frames(3); await t.shot('overhead'); await t.golden('overhead-tag'); await run(`workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(0, 6, 0), Vector3.new(0, 5, -20))`); }
  await run(`workspace.Guard.Humanoid.Health = 20`);
  s = await tags();
  check(s[0] && /227, 107, 69/.test(s[0].fill), `under a third: the bar turns coral (${s[0] && s[0].fill})`);
  await run(`workspace.Guard.Humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff`);
  const off = (await tags())[0];
  await run(`workspace.Guard.Humanoid.Health = 100 workspace.Guard.Humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOn`);
  const on = (await tags())[0];
  check(off && off.health === null && on && on.health === 1, `AlwaysOff: no bar when damaged; AlwaysOn: a full bar (${JSON.stringify([off, on])})`);
  await run(`workspace.Guard.Humanoid.HealthDisplayType = Enum.HumanoidHealthDisplayType.DisplayWhenDamaged`);
  // Distance (from the camera; the Guard's head is ~20 studs away).
  await run(`game.Players.LocalPlayer.Character.Humanoid.NameDisplayDistance = 10`);
  const near = await tags();
  await run(`workspace.Guard.Humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.Subject`);
  const subj = await tags();
  await run(`workspace.Guard.Humanoid.NameDisplayDistance = 0`);
  const zero = await tags();
  await run(`workspace.Guard.Humanoid.NameDisplayDistance = 21.5`);
  const edge = await tags();
  await run(`workspace.Guard.Humanoid.NameDisplayDistance = 100 workspace.Guard.Humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None`);
  const none = await tags();
  await run(`workspace.Guard.Humanoid.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.Viewer game.Players.LocalPlayer.Character.Humanoid.NameDisplayDistance = 100`);
  const back = await tags();
  check(near.length === 0 && subj.length === 1 && zero.length === 0 && none.length === 0 && back.length === 1,
    `Viewer: hidden past the local character's NameDisplayDistance (10); Subject: its own (100) shows it, 0 hides; None hides; back to Viewer at 100 it shows (${[near, subj, zero, none, back].map(x => x.length)})`);
  check(edge[0] && edge[0].opacity > 0 && edge[0].opacity < 1, `near its distance it fades (${edge[0] && edge[0].opacity})`);
  // Occlusion: a wall between the camera and the head.
  await run(`local w = Instance.new("Part") w.Name = "Wall" w.Anchored = true w.Size = Vector3.new(12, 12, 1) w.CFrame = CFrame.new(0, 5, -10) w.Parent = workspace`);
  const all = await tags();
  // A cut (the camera jumps) asks again at once, not up to 0.1 s later: past the wall's end, shown the next tick; back
  // behind it, hidden the next tick.
  const cutTo = async at => { await t.eval(s => window.studio.vm.run('overhead', s), `workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(${at}), Vector3.new(0, 5, -20))`); await t.sim(1); return (await tags()).length; };
  const cut = [await cutTo('20, 6, -20'), await cutTo('0, 6, 0')];
  await run(`workspace.Guard.Humanoid.NameOcclusion = Enum.NameOcclusion.NoOcclusion`);
  const no = await tags();
  await run(`workspace.Guard.Humanoid.NameOcclusion = Enum.NameOcclusion.EnemyOcclusion`);
  const enemy = await tags();
  await run(`workspace.Wall:Destroy() workspace.Guard.Humanoid.NameOcclusion = Enum.NameOcclusion.OccludeAll`);
  const clear = await tags();
  check(all.length === 0 && no.length === 1 && enemy.length === 0 && clear.length === 1, `behind a wall: OccludeAll hides it, NoOcclusion doesn't, EnemyOcclusion hides an NPC's; wall gone, shown (${[all, no, enemy, clear].map(x => x.length)})`);
  check(cut[0] === 1 && cut[1] === 0, `a camera cut: past the wall shown, back behind it hidden, each the next tick (${cut})`);
  // Its own parts don't hide it: a part of the Guard's in front of the head.
  await run(`local p = Instance.new("Part") p.Name = "Shield" p.Anchored = true p.Size = Vector3.new(4, 4, 0.5) p.CFrame = CFrame.new(0, 5, -17) p.Parent = workspace.Guard`);
  check((await tags()).length === 1, `the Model's own parts don't occlude its name`);
  await run(`workspace.Guard.Head.Name = "Noggin"`);
  const headless = await tags();
  await run(`workspace.Guard.Noggin.Name = "Head" workspace.Guard.Parent = nil`);
  const gone = await t.eval(() => ({ s: window.studio.overhead.state(), n: window.studio.overhead.tags.size }));
  check(headless.length === 0 && gone.s.length === 0 && gone.n === 0, `no part named Head: none; out of the Workspace: its tag removed (${headless.length}, ${gone.n})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
