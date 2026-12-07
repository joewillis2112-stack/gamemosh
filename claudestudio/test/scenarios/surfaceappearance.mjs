// SurfaceAppearance (runtime/world.js meshLook / surfaceLook; classes/SurfaceAppearance.yaml) on a glTF MeshPart with its
// own texture: a SurfaceAppearance's ColorMap (a green image) draws instead, tinted by Color; AlphaMode Transparency takes
// the map's alpha; ColorMapContent is the same map; taking it away gives the file's own look back. Read off the screen and
// the mesh's materials.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 3) => { await t.eval(s => window.studio.vm.run('sa', s), src); await t.sim(n); };
  await t.sim(30);
  const green = await t.eval(() => { const c = document.createElement('canvas'); c.width = c.height = 8; const g = c.getContext('2d'); g.fillStyle = '#20e030'; g.fillRect(0, 0, 8, 8); return c.toDataURL('image/png'); });
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable
    cam.CFrame = CFrame.lookAt(Vector3.new(6, 56, 8), Vector3.new(0, 50, 0))
    local p = Instance.new("MeshPart") p.Name = "Crate" p.Anchored = true p.MeshId = "assets/models/BoxTextured.glb" p.Size = Vector3.new(6, 6, 6) p.CFrame = CFrame.new(0, 50, 0) p.Parent = workspace`, 30);
  await t.frames(3);
  const mats = () => t.eval(() => { const { dm, world } = window.studio, p = dm.workspace.children.find(c => c.props.Name === 'Crate'), e = world.parts.get(p); const ms = [...new Set(e.meshPart.render.map(m => m.material).filter(Boolean))]; return ms.map(m => ({ tex: m.albedoTexture && (m.albedoTexture.url || '').slice(0, 22), alpha: m.useAlphaFromAlbedoTexture, color: m.albedoColor && [m.albedoColor.r, m.albedoColor.g, m.albedoColor.b].map(v => +v.toFixed(3)) })); });
  const centre = async () => { const png = PNG.sync.read(await t.page.screenshot()), i = ((png.height >> 1) * png.width + (png.width >> 1)) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
  for (let i = 0; i < 60 && !(await mats()).length; i++) await t.sim(5); // (the file loads)
  await t.frames(3);
  const own = await mats(), ownPx = await centre();
  check(own.length > 0, `the MeshPart's file loaded (${JSON.stringify(own)})`);
  await run(`local sa = Instance.new("SurfaceAppearance") sa.ColorMap = "${green}" sa.Parent = workspace.Crate`, 10);
  await t.frames(3);
  let m = await mats(), px = await centre();
  check(m.length && m.every(x => x.tex === 'data:image/png;base64,') && px[1] > px[0] * 1.5 && px[1] > px[2] * 1.5, `the ColorMap draws instead of the file's texture (${JSON.stringify(own)} -> ${JSON.stringify(m)}; centre ${ownPx} -> ${px})`);
  await run(`local sa = workspace.Crate.SurfaceAppearance sa.Color = Color3.new(1, 0, 0) sa.AlphaMode = Enum.AlphaMode.Transparency print("sac", sa.ColorMapContent.Uri == sa.ColorMap, sa.ColorMapContent.SourceType.Name)`, 3);
  await t.frames(2);
  m = await mats();
  const said = t.logs.filter(l => l.includes('[luau] sac ')).pop() || '';
  check(m.every(x => x.color[0] > 0.9 && x.color[1] < 0.01 && x.alpha === true) && /sac true Uri/.test(said), `Color tints it; AlphaMode Transparency takes the map's alpha; ColorMapContent is the ColorMap (${JSON.stringify(m)}; ${said.replace(/^.*\[luau\] /, '')})`);
  await run(`workspace.Crate.SurfaceAppearance:Destroy()`, 3);
  await t.frames(2);
  m = await mats(); px = await centre();
  check(JSON.stringify(m) === JSON.stringify(own) && Math.abs(px[0] - ownPx[0]) + Math.abs(px[1] - ownPx[1]) + Math.abs(px[2] - ownPx[2]) < 12, `taken away: the file's own look again (${JSON.stringify(m)}; centre ${px} vs ${ownPx})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
