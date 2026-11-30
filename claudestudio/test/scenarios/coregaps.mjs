// The runtime side of the core API gaps (tools/api-gaps.mjs):
// - CastShadow false takes a part out of the sun's shadow casters; true puts it back;
// - collision groups (PhysicsService): a part in a group set not to collide with the floor's falls through it, one that
//   collides rests on it; the player's capsule takes its HumanoidRootPart's group, so a wall in a group set not to
//   collide with it lets the player walk through, and stops it once they collide again;
// - Humanoid.AutoRotate false: walking sideways doesn't turn the character;
// - StarterPlayer.CharacterWalkSpeed reaches a new character's Humanoid; Player.CameraMaxZoomDistance caps the zoom;
//   CameraMode LockFirstPerson holds the camera in first person; Humanoid.CameraOffset moves the camera's focus;
// - CustomPhysicalProperties reach the physics (elasticity).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('cg', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  // CastShadow.
  await run(`local p = Instance.new("Part") p.Name = "Caster" p.Anchored = true p.Size = Vector3.new(4, 1, 4) p.CFrame = CFrame.new(40, 6, -40) p.Parent = workspace`);
  const casts = () => t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'Caster'), m = S.world.parts.get(p).mesh; return S.world.shadows.getShadowMap().renderList.includes(m); });
  const c0 = await casts();
  await run(`workspace.Caster.CastShadow = false`); const c1 = await casts();
  await run(`workspace.Caster.CastShadow = true`); const c2 = await casts();
  check(c0 && !c1 && c2, `CastShadow: a caster; false, not; true again (${c0}, ${c1}, ${c2})`);
  // Collision groups: two crates over a floor, one in a group that doesn't collide with the floor's.
  await run(`local PS = game:GetService("PhysicsService") PS:RegisterCollisionGroup("Floors") PS:RegisterCollisionGroup("Ghosts")
    PS:CollisionGroupSetCollidable("Floors", "Ghosts", false)
    local f = Instance.new("Part") f.Name = "Slab" f.Anchored = true f.Size = Vector3.new(20, 1, 20) f.CFrame = CFrame.new(60, 20, -60) f.CollisionGroup = "Floors" f.Parent = workspace
    local a = Instance.new("Part") a.Name = "Solid" a.Size = Vector3.new(2, 2, 2) a.CFrame = CFrame.new(57, 25, -60) a.Parent = workspace
    local b = Instance.new("Part") b.Name = "Ghost" b.Size = Vector3.new(2, 2, 2) b.CFrame = CFrame.new(63, 25, -60) b.CollisionGroup = "Ghosts" b.Parent = workspace`);
  await t.sim(90);
  await run(`print("fall", string.format("%.1f %.1f", workspace.Solid.Position.Y, workspace.Ghost.Position.Y))`);
  const [ys, yg] = said('fall').split(' ').map(Number);
  check(Math.abs(ys - 21.5) < 0.3 && yg < 15, `a crate rests on the slab; one in a group set not to collide with the slab's falls through (${ys}, ${yg})`);
  // The player and a wall across its path (W walks toward +z from the spawn's camera): Players and Doors set not to collide.
  await run(`local PS = game:GetService("PhysicsService") PS:RegisterCollisionGroup("Players") PS:RegisterCollisionGroup("Doors")
    PS:CollisionGroupSetCollidable("Players", "Doors", false)
    local ch = game.Players.LocalPlayer.Character
    ch.HumanoidRootPart.CollisionGroup = "Players"
    local w = Instance.new("Part") w.Name = "Door" w.Anchored = true w.Size = Vector3.new(12, 10, 1) w.CFrame = CFrame.new(0, 5, 8) w.CollisionGroup = "Doors" w.Parent = workspace
    ch:PivotTo(CFrame.new(0, 3, 0))`);
  await t.sim(10);
  const z = () => t.eval(() => window.studio.player.holder.position.z);
  await t.page.keyboard.down('KeyW'); await t.sim(90, 'live'); await t.page.keyboard.up('KeyW'); await t.sim(5, 'live');
  const zThrough = await z();
  await run(`game:GetService("PhysicsService"):CollisionGroupSetCollidable("Players", "Doors", true) game.Players.LocalPlayer.Character:PivotTo(CFrame.new(0, 3, 0))`);
  await t.sim(10);
  await t.page.keyboard.down('KeyW'); await t.sim(90, 'live'); await t.page.keyboard.up('KeyW'); await t.sim(5, 'live');
  const zBlocked = await z();
  check(zThrough > 12 && zBlocked < 8, `the player walks through a wall whose group doesn't collide with its root's; once they collide, the wall stops it (${zThrough.toFixed(1)}, ${zBlocked.toFixed(1)})`);
  await run(`workspace.Door:Destroy() game.Players.LocalPlayer.Character:PivotTo(CFrame.new(0, 3, 0))`); await t.sim(10);
  // AutoRotate.
  const yaw = () => t.eval(() => window.studio.player.yaw);
  await run(`game.Players.LocalPlayer.Character.Humanoid.AutoRotate = false`);
  const y0 = await yaw();
  await t.page.keyboard.down('KeyD'); await t.sim(40, 'live'); await t.page.keyboard.up('KeyD'); await t.sim(5, 'live');
  const y1 = await yaw();
  await run(`game.Players.LocalPlayer.Character.Humanoid.AutoRotate = true`);
  await t.page.keyboard.down('KeyD'); await t.sim(40, 'live'); await t.page.keyboard.up('KeyD'); await t.sim(5, 'live');
  const y2 = await yaw();
  check(Math.abs(y1 - y0) < 1e-6 && Math.abs(y2 - y1) > 0.5, `AutoRotate false: walking sideways doesn't turn it; true: it turns (${y0.toFixed(2)} ${y1.toFixed(2)} ${y2.toFixed(2)})`);
  // StarterPlayer reaches a new character.
  await run(`game:GetService("StarterPlayer").CharacterWalkSpeed = 30 game.Players.LocalPlayer:LoadCharacter()`); await t.sim(10);
  await run(`print("ws", game.Players.LocalPlayer.Character.Humanoid.WalkSpeed)`);
  check(said('ws') === '30', `StarterPlayer.CharacterWalkSpeed 30: the new character's WalkSpeed (${said('ws')})`);
  // The camera: zoom limit, first person, CameraOffset.
  const cam = () => t.eval(() => { const f = window.studio.camera; return { zoom: f.zoom, focus: f.focusPoint().y }; });
  await run(`game.Players.LocalPlayer.CameraMaxZoomDistance = 6`); await t.sim(2);
  await t.eval(() => { const f = window.studio.camera; for (let i = 0; i < 10; i++) f.zoomStep(5); });
  const zc = await cam();
  await run(`game.Players.LocalPlayer.CameraMode = Enum.CameraMode.LockFirstPerson`); await t.sim(2);
  await t.eval(() => window.studio.camera.zoomStep(5));
  const zf = await cam();
  await run(`game.Players.LocalPlayer.CameraMode = Enum.CameraMode.Classic`); await t.sim(2);
  const f0 = (await cam()).focus;
  await run(`game.Players.LocalPlayer.Character.Humanoid.CameraOffset = Vector3.new(0, 5, 0)`); await t.sim(2);
  const f1 = (await cam()).focus;
  check(Math.abs(zc.zoom - 6) < 1e-6 && Math.abs(zf.zoom - 0.5) < 1e-6, `CameraMaxZoomDistance 6 caps the zoom; LockFirstPerson holds it at 0.5 (${zc.zoom}, ${zf.zoom})`);
  check(Math.abs(f1 - f0 - 5) < 0.05, `Humanoid.CameraOffset (0, 5, 0) lifts the camera's focus 5 studs (${(f1 - f0).toFixed(2)})`);
  // Camera:SetRoll: a Scriptable camera is drawn turned about its view (the drawn camera's up), and back when CameraType
  // leaves Scriptable.
  await run(`local c = workspace.CurrentCamera c.CameraType = Enum.CameraType.Scriptable c.CFrame = CFrame.new(0, 10, 30) c:SetRoll(math.pi / 2)`); await t.sim(2);
  const up1 = await t.eval(() => { const u = window.studio.camera.cam.upVector; return [u.x, u.y, u.z].map(v => +v.toFixed(2)); });
  await run(`workspace.CurrentCamera.CameraType = Enum.CameraType.Custom`); await t.sim(2);
  const up2 = await t.eval(() => { const u = window.studio.camera.cam.upVector; return [u.x, u.y, u.z].map(v => +v.toFixed(2)); });
  check(up1[0] === -1 && Math.abs(up1[1]) < 0.01 && up2[1] === 1, `SetRoll(pi/2) on a Scriptable camera turns the drawn view; Custom again, upright (${up1}; ${up2})`);
  // CustomPhysicalProperties reach the physics: two balls dropped on the baseplate, one with elasticity 1, bounce to
  // different heights (Havok averages the two surfaces' elasticity: 0.75 against Plastic's 0.5).
  await run(`for i, e in ipairs({0.5, 1}) do local b = Instance.new("Part") b.Name = "Bounce" .. i b.Shape = Enum.PartType.Ball b.Size = Vector3.new(2, 2, 2)
      b.CFrame = CFrame.new(-60 + i * 8, 21, 60) b.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.3, e) b.Parent = workspace end`);
  const peaks = [0, 0], low = [false, false];
  for (let f = 0; f < 240; f++) {
    await t.sim(1);
    const ys = await t.eval(() => [1, 2].map(i => window.studio.dm.workspace.children.find(c => c.props.Name === 'Bounce' + i).props.CFrame.y));
    ys.forEach((y, i) => { if (y < 1.6) low[i] = true; else if (low[i]) peaks[i] = Math.max(peaks[i], y); });
  }
  check(peaks[1] > peaks[0] + 2, `CustomPhysicalProperties elasticity 1 bounces higher than 0.5 (peaks ${peaks.map(v => v.toFixed(1)).join(', ')})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
