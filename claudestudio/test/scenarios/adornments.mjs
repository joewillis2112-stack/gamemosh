// 3D adornments drawn (runtime/adornments.js; web/datamodel.js GuiBase3d): a SelectionBox around a part (edge bars of
// LineThickness, faces in SurfaceColor3), a SelectionSphere, and handles on a part (box, sphere, cylinder, cone,
// pyramid, line, wireframe) placed at Adornee * SizeRelativeOffset * CFrame; one AlwaysOnTop behind a wall draws over it;
// Visible false and a missing Adornee hide one; a golden of the look.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('ad', s), src); await t.sim(3); };
  await t.sim(30);
  await run(`local cam = workspace.CurrentCamera
    cam.CameraType = Enum.CameraType.Scriptable
    cam.CFrame = CFrame.lookAt(Vector3.new(0, 12, 34), Vector3.new(0, 5, 0))
    local function part(name, pos, size, color)
      local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = size p.Position = pos p.Color = color p.Parent = workspace return p
    end
    local a = part("Boxed", Vector3.new(-10, 3, 0), Vector3.new(4, 4, 4), Color3.fromRGB(230, 225, 215))
    local sb = Instance.new("SelectionBox") sb.Adornee = a sb.LineThickness = 0.2 sb.Color3 = Color3.fromRGB(240, 110, 80)
    sb.SurfaceColor3 = Color3.fromRGB(240, 110, 80) sb.SurfaceTransparency = 0.8 sb.Parent = a
    local b = part("Ball", Vector3.new(0, 3, 0), Vector3.new(3, 3, 3), Color3.fromRGB(120, 170, 220)) b.Shape = Enum.PartType.Ball
    local ss = Instance.new("SelectionSphere") ss.Adornee = b ss.Color3 = Color3.fromRGB(40, 160, 150) ss.SurfaceTransparency = 0.85 ss.SurfaceColor3 = Color3.fromRGB(40, 160, 150) ss.Parent = b
    local c = part("Handles", Vector3.new(10, 3, 0), Vector3.new(2, 2, 2), Color3.fromRGB(200, 200, 200))
    local function handle(cls, props) local h = Instance.new(cls) h.Adornee = c for k, v in props do h[k] = v end h.Parent = c return h end
    handle("ConeHandleAdornment", { Name = "Up", Radius = 0.5, Height = 2, SizeRelativeOffset = Vector3.new(0, 1, 0), CFrame = CFrame.Angles(math.rad(90), 0, 0), Color3 = Color3.fromRGB(80, 200, 120) })
    handle("BoxHandleAdornment", { Name = "Side", Size = Vector3.new(1, 1, 1), SizeRelativeOffset = Vector3.new(1, 0, 0), CFrame = CFrame.new(0.5, 0, 0), Color3 = Color3.fromRGB(240, 110, 80), Transparency = 0.2 })
    handle("SphereHandleAdornment", { Name = "Front", Radius = 0.6, SizeRelativeOffset = Vector3.new(0, 0, 1), CFrame = CFrame.new(0, 0, 0.6), Color3 = Color3.fromRGB(90, 140, 230) })
    handle("CylinderHandleAdornment", { Name = "Ring", Radius = 2, Height = 0.2, Angle = 270, CFrame = CFrame.new(0, -1.5, 0) * CFrame.Angles(math.rad(90), 0, 0), Color3 = Color3.fromRGB(240, 200, 70), Shading = Enum.AdornShading.Shaded })
    handle("PyramidHandleAdornment", { Name = "Tip", Size = 1, Height = 1.5, Sides = 5, SizeRelativeOffset = Vector3.new(-1, 0, 0), CFrame = CFrame.Angles(0, math.rad(90), 0), Color3 = Color3.fromRGB(160, 100, 220) })
    handle("LineHandleAdornment", { Name = "Ray", Length = 6, Thickness = 4, CFrame = CFrame.lookAt(Vector3.zero, Vector3.new(0, 1, 1)), Color3 = Color3.fromRGB(30, 30, 30) })
    local w = handle("WireframeHandleAdornment", { Name = "Wire", Color3 = Color3.fromRGB(240, 110, 80) })
    w:AddPath({ Vector3.new(-2, 4, 0), Vector3.new(2, 4, 0), Vector3.new(0, 6, 0) }, true)
    w.Color3 = Color3.fromRGB(40, 160, 150) w:AddLine(Vector3.new(0, 4, 0), Vector3.new(0, 6, 0))
    -- Behind a wall: one drawn over it, one hidden by it.
    local wall = part("Wall", Vector3.new(24, 4, 4), Vector3.new(14, 8, 1), Color3.fromRGB(91, 93, 105))
    local back = part("Back", Vector3.new(24, 4, -2), Vector3.new(1, 1, 1), Color3.fromRGB(91, 93, 105))
    handle("BoxHandleAdornment", { Name = "OnTop", Adornee = back, Size = Vector3.new(2, 2, 2), CFrame = CFrame.new(-4, 0, 0), AlwaysOnTop = true, ZIndex = 5, Color3 = Color3.fromRGB(240, 110, 80) })
    handle("BoxHandleAdornment", { Name = "Behind", Adornee = back, Size = Vector3.new(2, 2, 2), CFrame = CFrame.new(4, 0, 0), Color3 = Color3.fromRGB(40, 160, 150) })
    local gone = Instance.new("SelectionBox") gone.Name = "NoAdornee" gone.Parent = workspace
    local off = Instance.new("SelectionBox") off.Name = "Hidden" off.Adornee = a off.Visible = false off.Parent = workspace`);
  await t.sim(5); await t.frames(2);
  const info = await t.eval(() => {
    const { adornments } = window.studio, out = {};
    for (const [ad, e] of adornments.items) out[ad.props.Name || ad.ClassName] = { on: e.root.isEnabled(), p: e.root.position.asArray().map(v => +v.toFixed(3)), s: e.root.scaling.asArray().map(v => +v.toFixed(3)), group: Math.max(0, ...e.root.getChildMeshes().map(m => m.renderingGroupId)) };
    return out;
  });
  check(info.SelectionBox && info.SelectionBox.on && info.SelectionSphere && info.SelectionSphere.on, `the SelectionBox and SelectionSphere are drawn (${JSON.stringify([info.SelectionBox, info.SelectionSphere])})`);
  // The cone sits on the part's top face (SizeRelativeOffset (0, 1, 0) of half its 2-stud size), turned so its tip points up.
  check(info.Up && info.Up.on && JSON.stringify(info.Up.p) === '[10,4,0]', `a handle at Adornee * SizeRelativeOffset * CFrame (${JSON.stringify(info.Up)})`);
  check(info.Side && JSON.stringify(info.Side.p) === '[11.5,3,0]' && info.Ring && info.Ring.s.join() === '2,2,0.2', `offsets and sizes: a box beside it, a ring's Radius and Height (${JSON.stringify([info.Side, info.Ring])})`);
  check(info.OnTop && info.OnTop.group === 1 && info.Behind && info.Behind.group === 0, `AlwaysOnTop draws over the world; the other doesn't (${JSON.stringify([info.OnTop, info.Behind])})`);
  check(!info.NoAdornee && (!info.Hidden || !info.Hidden.on), `no Adornee or Visible false: not drawn (${JSON.stringify([info.NoAdornee, info.Hidden])})`);
  const tip = await t.eval(() => { const { adornments } = window.studio; for (const [ad, e] of adornments.items) if (ad.props.Name === 'Up') { const m = e.root.getChildMeshes()[0]; m.computeWorldMatrix(true); const b = m.getBoundingInfo().boundingBox; return [b.minimumWorld.y, b.maximumWorld.y].map(v => +v.toFixed(2)); } return null; });
  check(tip && tip[0] === 4 && tip[1] === 6, `the cone runs from its base at the face to its tip Height above (${tip})`);
  const wire = await t.eval(() => { const { adornments } = window.studio; for (const [ad, e] of adornments.items) if (ad.props.Name === 'Wire') return e.root.getChildMeshes().map(m => m.material.albedoColor.toGammaSpace().asArray().map(v => Math.round(v * 255)).join('/')); return null; });
  check(wire && wire.length === 4 && wire.slice(0, 3).every(c => c === '240/110/80') && wire[3] === '40/160/150', `the wireframe: its closed path (3 lines) in the colour then, and a line in the next colour (${wire})`);
  if (t.shot) await t.golden('adornments');
  await run(`workspace.Handles.Up.Visible = false workspace.Boxed.SelectionBox.Adornee = nil`); await t.frames(1);
  const after = await t.eval(() => { const { adornments } = window.studio, out = {}; for (const [ad, e] of adornments.items) out[ad.props.Name || ad.ClassName] = e.root.isEnabled(); return out; });
  check(after.Up === false && after.SelectionBox === false, `Visible false, or the Adornee taken away, hides it (${JSON.stringify(after)})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
