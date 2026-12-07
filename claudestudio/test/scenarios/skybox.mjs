// A Sky's own skybox (runtime/sky.js skybox, lighting.js; classes/Sky.yaml): six solid-colour faces, then the screen's
// centre looking along each axis shows that face (below the horizon too) (the faces' directions are UNSURE: Ft along -Z, Rt +X, Up +Y, as
// sky.js says); the environment light comes from it; SkyboxOrientation Y 90 turns it (Rt comes to -Z);
// SkyboxBackContent is SkyboxBk; one face back to Roblox's built-in one gives our sky photo again.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const settle = async () => { await t.sim(1); await t.eval(() => window.studio.sky.skyboxReady); await t.sim(2); await t.eval(() => window.studio.lighting.settled()); await t.frames(3); };
  const run = async src => { await t.eval(s => window.studio.vm.run('sb', s), src); await settle(); };
  await t.sim(30);
  // Nothing in front of the sky: no parts, no haze, no post effects (bloom and depth of field would blur the faces).
  await run(`for _, c in workspace:GetChildren() do if c:IsA("BasePart") then c:Destroy() end end
    for _, c in game.Lighting:GetChildren() do if c:IsA("PostEffect") or c:IsA("Atmosphere") then c:Destroy() end end
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.new(0, 3000, 0)`);
  const colours = { Rt: '#ff2828', Lf: '#28ff28', Up: '#2828ff', Dn: '#ffff28', Ft: '#ff28ff', Bk: '#28ffff' };
  const urls = await t.eval(cs => Object.fromEntries(Object.entries(cs).map(([k, c]) => { const v = document.createElement('canvas'); v.width = v.height = 16; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 16, 16); return [k, v.toDataURL('image/png')]; })), colours);
  // The face a pixel shows, by which channels are high.
  const face = ([r, g, b]) => { const m = Math.max(r, g, b, 1), hi = [r, g, b].map(v => v > 0.6 * m ? 1 : 0).join(''); return { '100': 'Rt', '010': 'Lf', '001': 'Up', '110': 'Dn', '101': 'Ft', '011': 'Bk' }[hi] || '?' + hi; };
  const centre = async () => { const png = PNG.sync.read(await t.page.screenshot()), i = ((png.height >> 1) * png.width + (png.width >> 1)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
  // (Dn looked at slantwise: below the horizon our photo's sky is the horizon's colour, here Ft's, so this tells them apart.)
  const DIRS = { Rt: [1, 0, 0], Lf: [-1, 0, 0], Up: [0, 1, 0], Dn: [0, -1, -0.5], Ft: [0, 0, -1], Bk: [0, 0, 1] };
  const look = async d => { await t.eval(([x, y, z]) => window.studio.vm.run('sb', `workspace.CurrentCamera.CFrame = CFrame.lookAt(Vector3.new(0, 3000, 0), Vector3.new(${x}, 3000 + ${y}, ${z}), ${y !== 0 ? 'Vector3.new(0, 0, -1)' : 'Vector3.yAxis'})`), d); await t.sim(1); await t.frames(2); return centre(); };
  const photo = await look(DIRS.Ft), sp0 = await t.eval(() => window.studio.scene.environmentTexture.sphericalPolynomial.x.asArray());
  await run(`local s = game.Lighting:FindFirstChildOfClass("Sky") ${Object.entries(urls).map(([k, u]) => `s.Skybox${k} = "${u}"`).join(' ')}
    print("cont", s.SkyboxBackContent.Uri == s.SkyboxBk, s.SkyboxBackContent.SourceType.Name, s.SkyboxOrientation)`);
  const seen = {};
  for (const [k, d] of Object.entries(DIRS)) seen[k] = await look(d);
  const got = Object.fromEntries(Object.entries(seen).map(([k, px]) => [k, face(px)]));
  check(Object.entries(got).every(([k, f]) => k === f), `each way shows its face (${JSON.stringify(got)}; ${JSON.stringify(seen)})`);
  const sp1 = await t.eval(() => window.studio.scene.environmentTexture.sphericalPolynomial.x.asArray());
  check(sp1.some((v, i) => Math.abs(v - sp0[i]) > 0.05), `the environment light is the skybox's (harmonics x ${sp0.map(v => v.toFixed(3))} -> ${sp1.map(v => v.toFixed(3))})`);
  const said = (t.logs.filter(l => l.includes('[luau] cont ')).pop() || '').replace(/^.*\[luau\] /, '');
  check(said === 'cont true Uri 0, 0, 0', `SkyboxBackContent is SkyboxBk; SkyboxOrientation starts at 0, 0, 0 (${said})`);
  await run(`game.Lighting.Sky.SkyboxOrientation = Vector3.new(0, 90, 0)`);
  const turned = await look(DIRS.Ft), turnedUp = await look(DIRS.Up);
  check(face(turned) === 'Rt' && face(turnedUp) === 'Up', `SkyboxOrientation Y 90: Rt comes round to -Z, Up stays up (${face(turned)} ${turned}; ${face(turnedUp)} ${turnedUp})`);
  await run(`game.Lighting.Sky.SkyboxOrientation = Vector3.zero game.Lighting.Sky.SkyboxFt = "rbxasset://textures/sky/sky512_ft.tex"`);
  const back = await look(DIRS.Ft);
  check(Math.abs(back[0] - photo[0]) + Math.abs(back[1] - photo[1]) + Math.abs(back[2] - photo[2]) < 12, `a built-in face again: our sky photo (${photo} -> ${back})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
