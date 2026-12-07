// Lighting.ColorShift_Top and ColorShift_Bottom (runtime/lighting.js; classes/Lighting.yaml), read off the screen on a
// grey block at 14:30 (the sun up in -X, +Y, -Z): ColorShift_Top red reddens its sunlit -X face and leaves its +X face
// (turned away) alone; ColorShift_Bottom blue blues the +X face and leaves the -X face alone; both black again, as before.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('cs', s), src); await t.sim(2); await t.eval(() => window.studio.lighting.settled()); await t.frames(3); };
  await t.sim(30);
  await run(`for _, c in game.Lighting:GetChildren() do if c:IsA("PostEffect") then c:Destroy() end end
    local p = Instance.new("Part") p.Name = "Block" p.Anchored = true p.Size = Vector3.new(8, 8, 8) p.CFrame = CFrame.new(0, 200, 0) p.Color = Color3.fromRGB(160, 160, 160) p.Material = Enum.Material.SmoothPlastic p.Parent = workspace
    workspace.CurrentCamera.CameraType = Enum.CameraType.Scriptable`);
  // The centre pixel looking at one face, square on.
  const face = async x => {
    await t.eval(x => window.studio.vm.run('cs', `workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(${x}, 200, 0), Vector3.new(0, 200, 0))`), x); await t.sim(1); await t.frames(2);
    const P = PNG.sync.read(await t.page.screenshot()), i = ((P.height >> 1) * P.width + (P.width >> 1)) * 4; return [P.data[i], P.data[i + 1], P.data[i + 2]];
  };
  const both = async () => ({ lit: await face(-20), away: await face(20) });
  const d = (a, b) => a.map((v, i) => v - b[i]);
  const base = await both();
  await run(`game.Lighting.ColorShift_Top = Color3.new(1, 0, 0)`); const top = await both();
  await run(`game.Lighting.ColorShift_Top = Color3.new(0, 0, 0) game.Lighting.ColorShift_Bottom = Color3.new(0, 0, 1)`); const bottom = await both();
  await run(`game.Lighting.ColorShift_Bottom = Color3.new(0, 0, 0)`); const again = await both();
  const dt = d(top.lit, base.lit), dta = d(top.away, base.away), db = d(bottom.away, base.away), dbl = d(bottom.lit, base.lit);
  check(dt[0] > 15 && Math.abs(dt[1]) < 6 && Math.abs(dt[2]) < 6 && dta.every(v => Math.abs(v) < 4), `ColorShift_Top red: the sunlit face redder, the far face unchanged (${dt}; ${dta})`);
  check(db[2] > 15 && Math.abs(db[0]) < 6 && dbl.every(v => Math.abs(v) < 4), `ColorShift_Bottom blue: the far face bluer, the sunlit face unchanged (${db}; ${dbl})`);
  check(d(again.lit, base.lit).every(v => Math.abs(v) < 3) && d(again.away, base.away).every(v => Math.abs(v) < 3), `both black again: as before (${again.lit} vs ${base.lit}; ${again.away} vs ${base.away})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
