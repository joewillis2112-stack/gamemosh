// Seats (runtime/players.js seats): walking into a Seat sits the character: a SeatWeld (seat to HumanoidRootPart)
// in the seat, Occupant, Humanoid.Sit and SeatPart, Seated(true, seat), the Seated state, the root 2 studs above the
// seat's centre, facing its front; a moving seat carries it; a jump gets it up (all undone, Seated(false, nil)) and
// the seat won't take it again for 3 s; destroying the SeatWeld gets it up; a Disabled seat doesn't seat it; Seat:Sit
// does. A VehicleSeat driven with W: Throttle 1, its four motor hinges counted (AreHingesDetected) and turning, the
// car rolling forward along the seat's front; let go, Throttle 0. HeadsUpDisplay (runtime/vehiclehud.js): its speed bar
// shows while seated (the seat's speed, gear D), not with HeadsUpDisplay false, and not once out of the seat.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('seat', s), src); await t.sim(1); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  await t.sim(30);
  await run(`_G.ev = {}
    local hum = game.Players.LocalPlayer.Character.Humanoid
    hum.Seated:Connect(function(active, seat) table.insert(_G.ev, "seated:" .. tostring(active) .. ":" .. (seat and seat.Name or "nil")) end)
    local s = Instance.new("Seat") s.Name = "Chair" s.Anchored = true s.Size = Vector3.new(2, 1, 2) s.CFrame = CFrame.new(0, 0.5, -14) * CFrame.Angles(0, math.rad(90), 0) s.Parent = workspace
    hum:MoveTo(s.Position)`);
  const state = () => t.eval(() => {
    const S = window.studio, ws = S.dm.workspace, lp = S.dm.services.Players.props.LocalPlayer, ch = lp.props.Character, hum = ch.children.find(c => c.ClassName === 'Humanoid');
    const chair = ws.children.find(c => c.props.Name === 'Chair'), weld = chair && chair.children.find(c => c.props.Name === 'SeatWeld'), root = ch.props.PrimaryPart.props.CFrame;
    return { weld: !!weld && weld.ClassName === 'Weld' && weld.props.Part0 === chair && weld.props.Part1 === ch.props.PrimaryPart, occupant: chair && chair.props.Occupant === hum, sit: hum.props.Sit, seatPart: hum.props.SeatPart ? hum.props.SeatPart.props.Name : null,
      root: [root.x, root.y, root.z].map(v => +v.toFixed(2)), look: [-root.m[5], -root.m[11]].map(v => +v.toFixed(2)), chair: chair ? [chair.props.CFrame.x, chair.props.CFrame.y, chair.props.CFrame.z].map(v => +v.toFixed(2)) : null };
  });
  for (let i = 0; i < 40 && !(await state()).sit; i++) await t.sim(10);
  await run(`print("st", game.Players.LocalPlayer.Character.Humanoid:GetState().Name)`);
  const s1 = await state();
  check(s1.weld && s1.occupant && s1.sit && s1.seatPart === 'Chair', `walking into the seat sits it: SeatWeld (seat to root), Occupant, Sit, SeatPart (${JSON.stringify(s1)})`);
  check(Math.abs(s1.root[1] - (s1.chair[1] + 2)) < 0.01 && Math.abs(s1.root[0] - s1.chair[0]) < 0.01 && said('st') === 'Seated', `its root 2 studs above the seat's centre; the Seated state (${s1.root} / ${s1.chair}, ${said('st')})`);
  // The chair turned 90° about Y faces -X: so does the sitter.
  check(Math.abs(s1.look[0] + 1) < 0.02 && Math.abs(s1.look[1]) < 0.02, `facing the seat's front (${s1.look})`);
  if (t.shot) { await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(-6, 4, -8), Vector3.new(0, 2, -14))`); await t.frames(2); await t.shot('seated'); await run(`workspace.CurrentCamera.CameraType = Enum.CameraType.Custom`); }
  await run(`workspace.Chair.CFrame = workspace.Chair.CFrame + Vector3.new(0, 3, 0)`); await t.sim(2);
  const s2 = await state();
  check(Math.abs(s2.root[1] - (s2.chair[1] + 2)) < 0.01, `the seat moved up 3: the sitter with it (${s2.root[1]} / ${s2.chair[1]})`);
  await run(`workspace.Chair.CFrame = workspace.Chair.CFrame - Vector3.new(0, 3, 0)`); await t.sim(2);
  await run(`game.Players.LocalPlayer.Character.Humanoid.Jump = true`); await t.sim(20);
  const s3 = await state();
  await run(`print("ev", table.concat(_G.ev, " ")) _G.ev = {}`);
  check(!s3.weld && !s3.occupant && !s3.sit && s3.seatPart === null && said('ev') === 'seated:true:Chair seated:false:nil', `a jump gets it up: SeatWeld gone, no Occupant, Sit false, SeatPart nil; Seated true then false (${JSON.stringify(s3)}; ${said('ev')})`);
  // Landing back on it within 3 s: no sitting. After, walking into it again: sits.
  await run(`local hum = game.Players.LocalPlayer.Character.Humanoid hum:MoveTo(workspace.Chair.Position)`); await t.sim(60);
  const s4 = await state();
  check(!s4.sit, `within 3 s of getting up it doesn't sit again (${s4.sit})`);
  for (let i = 0; i < 30 && !(await state()).sit; i++) { await run(`game.Players.LocalPlayer.Character.Humanoid:MoveTo(workspace.Chair.Position)`); await t.sim(10); }
  check((await state()).sit, 'after 3 s it sits again');
  await run(`workspace.Chair.SeatWeld:Destroy()`); await t.sim(3);
  check(!(await state()).sit, 'the SeatWeld destroyed: it gets up');
  await run(`workspace.Chair.Disabled = true local s = Instance.new("Seat") s.Name = "Bench" s.Anchored = true s.Size = Vector3.new(2, 1, 2) s.CFrame = CFrame.new(8, 0.5, -14) s.Parent = workspace
    s:Sit(game.Players.LocalPlayer.Character.Humanoid)`); await t.sim(3);
  await run(`print("sitfn", workspace.Bench.Occupant ~= nil, game.Players.LocalPlayer.Character.Humanoid.SeatPart == workspace.Bench)`);
  check(said('sitfn') === 'true true', `Seat:Sit seats it (${said('sitfn')})`);
  await run(`game.Players.LocalPlayer.Character.Humanoid.Sit = false`); await t.sim(20);
  // A car: a VehicleSeat chassis and four wheels on motor hinges.
  await run(`local car = Instance.new("Model") car.Name = "Car" car.Parent = workspace
    local seat = Instance.new("VehicleSeat") seat.Name = "Drive" seat.Size = Vector3.new(4, 1, 6) seat.CFrame = CFrame.new(30, 2, -20) seat.Parent = car
    for _, p in ipairs({ { -2.6, -2 }, { 2.6, -2 }, { -2.6, 2 }, { 2.6, 2 } }) do
      local w = Instance.new("Part") w.Shape = Enum.PartType.Cylinder w.Size = Vector3.new(1, 2, 2) w.CFrame = CFrame.new(30 + p[1], 1, -20 + p[2]) w.Parent = car
      local a0 = Instance.new("Attachment") a0.Position = Vector3.new(p[1], -1, p[2]) a0.Parent = seat
      local a1 = Instance.new("Attachment") a1.Parent = w
      local h = Instance.new("HingeConstraint") h.ActuatorType = Enum.ActuatorType.Motor h.Attachment0 = a0 h.Attachment1 = a1 h.Parent = seat
    end`);
  await t.sim(60);
  await run(`workspace.Car.Drive:Sit(game.Players.LocalPlayer.Character.Humanoid)`); await t.sim(5);
  const car0 = await t.eval(() => { const s = window.studio.dm.workspace.children.find(c => c.props.Name === 'Car').children.find(c => c.ClassName === 'VehicleSeat'); return [s.props.CFrame.x, s.props.CFrame.z]; });
  const hud = () => t.eval(() => { const e = document.getElementById('cs-vehicle-hud'); return e ? { on: e.style.display !== 'none', speed: e.querySelector('[data-k=speed]').textContent, gear: e.querySelector('[data-k=gear]').textContent } : null; });
  await t.page.keyboard.down('KeyW'); await t.sim(90, 'live');
  const h1 = await hud(); // (while W is held: other frames the harness holds the controls still)
  await run(`local s = workspace.Car.Drive print("car", s.Throttle, s.ThrottleFloat, s.AreHingesDetected, string.format("%.1f", s.AssemblyLinearVelocity.Magnitude))`);
  const [thr, thrF, hinges, speed] = said('car').split(' ');
  await run(`workspace.Car.Drive.HeadsUpDisplay = false`); await t.sim(2, 'live'); const h2 = await hud();
  await run(`workspace.Car.Drive.HeadsUpDisplay = true`); await t.sim(2, 'live'); const h3 = await hud();
  await t.page.keyboard.up('KeyW'); await t.sim(5, 'live');
  const car1 = await t.eval(() => { const s = window.studio.dm.workspace.children.find(c => c.props.Name === 'Car').children.find(c => c.ClassName === 'VehicleSeat'); return [s.props.CFrame.x, s.props.CFrame.z, s.props.Throttle]; });
  check(+thr === 1 && +thrF === 1 && +hinges === 4, `W in the VehicleSeat: Throttle 1, ThrottleFloat 1; 4 hinges detected (${said('car')})`);
  check(car1[1] - car0[1] < -5 && Math.abs(car1[0] - car0[0]) < 2 && +speed > 5, `the car rolls forward along the seat's front (-Z): ${(car1[1] - car0[1]).toFixed(1)} studs, ${speed} studs/s`);
  check(car1[2] === 0, 'let go: Throttle 0');
  check(h1 && h1.on && Math.abs(+h1.speed - +speed) <= 1 && h1.gear === 'D' && !h2.on && h3.on, `HeadsUpDisplay: the speed bar while driving (${h1 && h1.speed} studs/s, gear ${h1 && h1.gear}); off with HeadsUpDisplay false (${h2.on}), back with true (${h3.on})`);
  await run(`game.Players.LocalPlayer.Character.Humanoid.Sit = false`); await t.sim(10, 'live');
  const h4 = await hud();
  check(!h4.on, `out of the seat: no speed bar (${h4.on})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
