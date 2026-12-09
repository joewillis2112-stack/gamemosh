// Doppler (runtime/soundplayer.js doppler; classes/SoundService.yaml DopplerScale, DistanceFactor), read off the playing
// sound's rate with Gravity 0, the camera still at (0, 300, 0):
// - a sound on a part coming at 283.05 studs/s (85 m/s at 3.33 studs a metre): 340 / (340 - 85) = 1.333;
// - going away at that speed: 340 / 425 = 0.8;
// - DistanceFactor 6.66: half the metres a second, 340 / 297.5 = 1.143;
// - DopplerScale 0: no shift, PlaybackSpeed 2 plays at 2;
// - the listener (the camera) coming at a still part at 283.05: (340 + 85) / 340 = 1.25.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('dop', s), src); if (n) await t.sim(n); };
  const rate = () => t.eval(() => { for (const [s, e] of window.studio.soundPlayer.live) if (s.props.Name === 'Horn') return e.rate; return null; });
  await t.sim(30);
  for (let i = 0; i < 60 && !(await t.eval(() => !!window.studio.dm.service('Players').props.LocalPlayer.props.Character)); i++) await t.sim(5); // (its spawn sets the camera back to Custom)
  await t.sim(10);
  await run(`workspace.Gravity = 0 local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.new(0, 300, 0)
    local p = Instance.new("Part") p.Name = "Car" p.Size = Vector3.new(2, 2, 2) p.CanCollide = false p.CFrame = CFrame.new(0, 300, -600) p.Parent = workspace
    local s = Instance.new("Sound") s.Name = "Horn" s.SoundId = "../assets/sounds/checkpoint.mp3" s.Looped = true s.Parent = p s:Play()`, 5);
  for (let i = 0; i < 100 && (await rate()) === null; i++) await t.sim(5); // (loaded and playing)
  const go = async v => { await run(`workspace.Car.CFrame = CFrame.new(0, 300, ${v > 0 ? -600 : -100}) workspace.Car.AssemblyLinearVelocity = Vector3.new(0, 0, ${v})`, 12); return rate(); };
  const toward = await go(283.05), away = await go(-283.05);
  check(Math.abs(toward - 340 / 255) < 0.01 && Math.abs(away - 0.8) < 0.01, `coming at 85 m/s: ${toward && toward.toFixed(3)} (want 1.333); going away: ${away && away.toFixed(3)} (want 0.800)`);
  await run(`game.SoundService.DistanceFactor = 6.66`, 0); const half = await go(283.05);
  check(Math.abs(half - 340 / 297.5) < 0.01, `DistanceFactor 6.66: ${half && half.toFixed(3)} (want 1.143)`);
  await run(`game.SoundService.DistanceFactor = 3.33 game.SoundService.DopplerScale = 0 workspace.Car.Horn.PlaybackSpeed = 2`, 0); const none = await go(283.05);
  check(Math.abs(none - 2) < 1e-3, `DopplerScale 0: no shift (PlaybackSpeed 2 plays at ${none})`);
  await run(`game.SoundService.DopplerScale = 1 workspace.Car.Horn.PlaybackSpeed = 1 workspace.Car.Anchored = true workspace.Car.CFrame = CFrame.new(0, 300, -600)
    game:GetService("RunService").Heartbeat:Connect(function(dt) workspace.CurrentCamera.CFrame = workspace.CurrentCamera.CFrame * CFrame.new(0, 0, -283.05 * dt) end)`, 12);
  const ears = await rate();
  check(Math.abs(ears - 1.25) < 0.02, `the listener coming at a still sound at 85 m/s: ${ears && ears.toFixed(3)} (want 1.250)`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
