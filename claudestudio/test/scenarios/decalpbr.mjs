// A Decal's PBR maps (classes/Decal.yaml; runtime/world.js decalMaps), on a block's front face at night with no ambient
// light, read off the screen and the decal's material:
// - ColorMap is Texture (setting one sets the other, ColorMapContent with them);
// - EmissiveMaskContent white, EmissiveTint red: the decal glows red in the dark; EmissiveStrength 0: it doesn't;
// - NormalMap, RoughnessMap and MetalnessMap reach the material (its bump map, and roughness and metalness packed in one map).
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 2) => { await t.eval(s => window.studio.vm.run('dp', s), src); await t.sim(n); await t.frames(3); };
  const said = tag => t.logs.filter(l => l.includes(`[luau] ${tag} `)).map(l => l.replace(/^.*\[luau\] [^ ]+ /, ''));
  await t.sim(30);
  const img = await t.eval(() => { const one = c => { const v = document.createElement('canvas'); v.width = v.height = 8; const g = v.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 8, 8); return v.toDataURL('image/png'); }; return { white: one('#ffffff'), grey: one('#808080'), flat: one('#8080ff') }; });
  await run(`for _, c in game.Lighting:GetChildren() do if c:IsA("PostEffect") or c:IsA("Atmosphere") then c:Destroy() end end
    local L = game.Lighting L.ClockTime = 0 L.Brightness = 0 L.Ambient = Color3.new() L.OutdoorAmbient = Color3.new() L.EnvironmentDiffuseScale = 0 L.EnvironmentSpecularScale = 0
    local p = Instance.new("Part") p.Name = "Board" p.Anchored = true p.Size = Vector3.new(8, 8, 1) p.CFrame = CFrame.new(0, 200, 0) p.Color = Color3.new(0, 0, 0) p.Parent = workspace
    local d = Instance.new("Decal") d.Name = "Sign" d.Face = Enum.NormalId.Front d.ColorMap = "${img.white}" d.Parent = p
    print("cm", d.Texture == d.ColorMap, d.ColorMapContent.Uri == d.Texture, d.TextureContent.Uri == d.Texture)
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(0, 200, -12), Vector3.new(0, 200, 0))`, 10);
  check(said('cm')[0] === 'true true true', `ColorMap is Texture, ColorMapContent and TextureContent their Content (${said('cm')[0]})`);
  const centre = async () => { const P = PNG.sync.read(await t.page.screenshot()), i = ((P.height >> 1) * P.width + (P.width >> 1)) * 4; return [P.data[i], P.data[i + 1], P.data[i + 2]]; };
  const dark = await centre();
  await run(`local d = workspace.Board.Sign d.EmissiveMaskContent = Content.fromUri("${img.white}") d.EmissiveTint = Color3.new(1, 0, 0)`, 10);
  const glow = await centre();
  await run(`workspace.Board.Sign.EmissiveStrength = 0`, 10);
  const off = await centre();
  check(glow[0] - dark[0] > 100 && glow[1] < glow[0] / 3 && glow[2] < glow[0] / 3 && off[0] - dark[0] < 20, `EmissiveMaskContent with EmissiveTint red glows red in the dark (${dark} -> ${glow}); EmissiveStrength 0: not (${off})`);
  await run(`local d = workspace.Board.Sign d.NormalMapContent = Content.fromUri("${img.flat}") d.RoughnessMap = "${img.grey}" d.MetalnessMap = "${img.white}"`, 30);
  const mat = await t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'Board'), e = S.world.parts.get(p), m = e.decals[0] && e.decals[0].material; return m ? { bump: !!m.bumpTexture, rm: !!m.metallicTexture, g: m.useRoughnessFromMetallicTextureGreen, b: m.useMetallnessFromMetallicTextureBlue } : null; });
  check(mat && mat.bump && mat.rm && mat.g && mat.b, `NormalMap, RoughnessMap and MetalnessMap reach the decal's material (${JSON.stringify(mat)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
