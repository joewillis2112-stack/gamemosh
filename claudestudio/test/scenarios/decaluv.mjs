// Decal UV transforms (runtime/world.js uvTransform; classes/Decal.yaml), read off the screen: a test image of four
// quadrants (red top left, green top right, blue bottom left, yellow bottom right) on a part's front face, square to the
// camera. UVScale 0.5 shows one quadrant, UVOffset picks which (v runs down the image); Rotation turns the UVs clockwise
// (so the face's top left then shows what was top right); a higher ZIndex draws over a lower one; changes reach the
// texture without rebuilding it.
import { PNG } from 'pngjs';
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('uv', s), src); await t.sim(3); };
  await t.sim(30);
  const img = await t.eval(() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); [['#ff0000', 0, 0], ['#00ff00', 32, 0], ['#0000ff', 0, 32], ['#ffff00', 32, 32]].forEach(([f, x, y]) => { g.fillStyle = f; g.fillRect(x, y, 32, 32); }); return c.toDataURL('image/png'); });
  await run(`local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable
    cam.CFrame = CFrame.lookAt(Vector3.new(0, 50, 12), Vector3.new(0, 50, 0))
    local p = Instance.new("Part") p.Name = "Board" p.Anchored = true p.Size = Vector3.new(8, 8, 1) p.CFrame = CFrame.new(0, 50, 0) p.Parent = workspace
    local d = Instance.new("Decal") d.Name = "Quad" d.Face = Enum.NormalId.Back d.Texture = "${img}" d.Parent = p`);
  await t.frames(3);
  // The board's face on the screen: sample its centre and its top-left area.
  const at = async () => {
    const buf = await t.page.screenshot(), png = PNG.sync.read(buf), W = png.width, H = png.height;
    const px = (fx, fy) => { const x = Math.round(W * fx), y = Math.round(H * fy), i = (y * W + x) * 4; const [r, g, b] = [png.data[i], png.data[i + 1], png.data[i + 2]]; return r > 60 && g > 60 && r > 3 * b && g > 3 * b && Math.abs(r - g) < 0.3 * Math.max(r, g) ? 'yellow' : r > 60 && r > 3 * Math.max(g, b) ? 'red' : g > 60 && g > 3 * Math.max(r, b) ? 'green' : b > 60 && b > 3 * Math.max(r, g) ? 'blue' : [r, g, b].join('/'); }; // (by the strongest channel: the face is lit by the sky alone)
    return { centre: px(0.5, 0.5), topLeft: px(0.42, 0.36), topRight: px(0.58, 0.36), bottomLeft: px(0.42, 0.64) };
  };
  let s = await at();
  check(s.topLeft === 'red' && s.topRight === 'green' && s.bottomLeft === 'blue', `the whole image, the right way round (${JSON.stringify(s)})`);
  const set = async src => { await run(`local d = workspace.Board.Quad ${src}`); await t.frames(2); return at(); };
  s = await set('d.UVScale = Vector2.new(0.5, 0.5)');
  check(s.centre === 'red' && s.topRight === 'red', `UVScale 0.5: the top-left quadrant fills the face (${JSON.stringify(s)})`);
  s = await set('d.UVOffset = Vector2.new(0.5, 0)');
  check(s.centre === 'green', `UVOffset (0.5, 0): the top-right quadrant (${JSON.stringify(s)})`);
  s = await set('d.UVOffset = Vector2.new(0, 0.5)');
  check(s.centre === 'blue', `UVOffset (0, 0.5): the bottom-left quadrant (V runs down the image) (${JSON.stringify(s)})`);
  s = await set('d.UVScale = Vector2.new(1, 1) d.UVOffset = Vector2.zero d.Rotation = 90');
  check(s.topLeft === 'green' && s.bottomLeft === 'red', `Rotation 90: the UVs turned clockwise, the face's top left shows what was top right (${JSON.stringify(s)})`);
  const planes = () => t.eval(() => { const { dm, world } = window.studio, p = dm.workspace.children.find(c => c.props.Name === 'Board'), e = world.parts.get(p); return e.decals.length; });
  const before = await t.eval(() => { const { dm, world } = window.studio, p = dm.workspace.children.find(c => c.props.Name === 'Board'); return world.parts.get(p).decals[0].uniqueId; });
  await set('d.Rotation = 0 d.UVOffset = Vector2.new(0.25, 0)');
  const after = await t.eval(() => { const { dm, world } = window.studio, p = dm.workspace.children.find(c => c.props.Name === 'Board'); return world.parts.get(p).decals[0].uniqueId; });
  check(before === after && (await planes()) === 1, `UV changes reach the same plane's texture, not a rebuilt one (${before} -> ${after})`);
  // ZIndex: a green decal over the red one when its ZIndex is higher, whatever their child order.
  await run(`local p = workspace.Board p.Quad:Destroy()
    local g = Instance.new("Decal") g.Name = "G" g.Face = Enum.NormalId.Back g.Texture = "${img}" g.UVScale = Vector2.new(0.5, 0.5) g.UVOffset = Vector2.new(0.5, 0) g.ZIndex = 2 g.Parent = p
    local r = Instance.new("Decal") r.Name = "R" r.Face = Enum.NormalId.Back r.Texture = "${img}" r.UVScale = Vector2.new(0.5, 0.5) r.ZIndex = 1 r.Parent = p`);
  await t.frames(3);
  s = await at();
  check(s.centre === 'green', `ZIndex 2 over ZIndex 1, though added first (${JSON.stringify(s)})`);
  await run('workspace.Board.R.ZIndex = 3'); await t.frames(2); s = await at();
  check(s.centre === 'red', `raise the other's ZIndex: it draws on top (${JSON.stringify(s)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
