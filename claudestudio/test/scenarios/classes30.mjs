// Batch 30's classes in the page (web/datamodel.js; runtime/adornments.js, runtime/gui.js, runtime/touches.js,
// runtime/viewports.js):
// - SurfaceSelection draws a panel over its Adornee's TargetSurface: on Top, it lies flat just above the part's top,
//   the top's size; on Right, it stands just off the +X face;
// - UIBlur blurs what is behind its Frame (the element's backdrop filter), tinted by Color unless it's white; turned
//   off, no filter;
// - a part's TouchInterest, destroyed, ends its Touched events (a ball dropped on it touches only the part that kept
//   its own);
// - a ViewportFrame shows its parts through a ViewportCamera.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const lua = src => t.eval(s => window.studio.vm.run('classes30', s), src);
  const out = () => t.logs.filter(l => l.includes('[luau]')).map(l => l.replace(/^\w+ \[luau\] /, ''));
  await t.sim(30);
  await lua(`
    local block = Instance.new("Part") block.Name = "Block" block.Anchored = true block.Size = Vector3.new(6, 2, 4) block.CFrame = CFrame.new(-7, 3, 8) block.Color = Color3.fromRGB(240, 236, 228) block.Parent = workspace
    local top = Instance.new("SurfaceSelection") top.Name = "TopSel" top.Adornee = block top.TargetSurface = Enum.NormalId.Top top.Color3 = Color3.fromRGB(227, 107, 69) top.Parent = workspace
    local side = Instance.new("SurfaceSelection") side.Name = "SideSel" side.Adornee = block side.TargetSurface = Enum.NormalId.Right side.Color3 = Color3.fromRGB(46, 139, 135) side.Transparency = 0.3 side.Parent = workspace
    -- Two pads; a ball dropped on each. One pad's TouchInterest is destroyed.
    for i, name in { "Kept", "Cut" } do
      local pad = Instance.new("Part") pad.Name = name pad.Anchored = true pad.Size = Vector3.new(4, 1, 4) pad.CFrame = CFrame.new(-30 + i * 8, 0.5, -40) pad.Parent = workspace
      pad.Touched:Connect(function(hit) print("touched", name, hit.Name) end)
      local ball = Instance.new("Part") ball.Name = "Ball" .. name ball.Shape = Enum.PartType.Ball ball.Size = Vector3.new(1, 1, 1) ball.Position = pad.Position + Vector3.new(0, 6, 0) ball.Parent = workspace
    end
    workspace.Cut.TouchInterest:Destroy()
    -- A frame over the view, blurring what's behind it; a ViewportFrame with a ViewportCamera.
    local sg = Instance.new("ScreenGui") sg.Parent = game:GetService("Players").LocalPlayer.PlayerGui
    local f = Instance.new("Frame") f.Name = "Glass" f.Size = UDim2.fromOffset(260, 160) f.Position = UDim2.new(0.5, -300, 0, 70) f.BackgroundColor3 = Color3.new(1, 1, 1) f.BackgroundTransparency = 0.8 f.Parent = sg
    local blur = Instance.new("UIBlur") blur.Name = "Blur" blur.Strength = Enum.UIBlurStrength.Medium blur.Parent = f
    local g = Instance.new("Frame") g.Name = "Tinted" g.Size = UDim2.fromOffset(160, 160) g.Position = UDim2.new(0.5, 0, 0, 70) g.BackgroundTransparency = 1 g.Parent = sg
    local tint = Instance.new("UIBlur") tint.Strength = Enum.UIBlurStrength.Light tint.Color = Color3.fromRGB(227, 107, 69) tint.Transparency = 0.5 tint.Parent = g
    local vf = Instance.new("ViewportFrame") vf.Name = "View" vf.Size = UDim2.fromOffset(140, 140) vf.Position = UDim2.new(1, -160, 1, -160) vf.BackgroundColor3 = Color3.fromRGB(42, 36, 32) vf.Parent = sg
    local cube = Instance.new("Part") cube.Size = Vector3.new(2, 2, 2) cube.Color = Color3.fromRGB(227, 107, 69) cube.CFrame = CFrame.Angles(0.4, 0.6, 0) cube.Parent = vf
    local vc = Instance.new("ViewportCamera") vc.CFrame = CFrame.lookAt(Vector3.new(0, 1, 6), Vector3.zero) vc.Parent = vf vf.CurrentCamera = vc
    print("built", true)
  `);
  await t.sim(90); await t.frames(2);
  const st = await t.eval(() => {
    const s = window.studio, w = s.dm.workspace, find = n => w.children.find(c => c.props.Name === n);
    const at = n => { const e = s.adornments.items.get(find(n)); if (!e || !e.root.isEnabled()) return null; const p = e.root.position, sc = e.root.scaling; return [p.x, p.y, p.z, sc.x, sc.y].map(v => +v.toFixed(3)); };
    const el = name => { for (const [inst, e] of s.gui.els) if (inst.props.Name === name) return getComputedStyle(e.el).backdropFilter; return null; };
    const vp = [...s.gui.viewports].find(([i]) => i.props.Name === 'View'), c = vp && vp[1].vp;
    const view = c ? [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data] : null;
    return { top: at('TopSel'), side: at('SideSel'), glass: el('Glass'), tinted: el('Tinted'), view };
  });
  check(JSON.stringify(st.top) === JSON.stringify([-7, 4.01, 8, 6, 4]), `SurfaceSelection on Top: a panel the top's size, just above it (${JSON.stringify(st.top)})`);
  check(JSON.stringify(st.side) === JSON.stringify([-3.99, 3, 8, 4, 2]), `SurfaceSelection on Right: a panel the +X face's size (Z by Y), just off it (${JSON.stringify(st.side)})`);
  check(st.glass === 'blur(12px)', `UIBlur (Medium, white) blurs what is behind its frame (${st.glass})`);
  check(/^blur\(6px\) url\("?#uiblur-[\d_-]+"?\)$/.test(st.tinted || ''), `a tinted UIBlur adds its colour filter (${st.tinted})`);
  check(st.view && st.view[3] === 255 && st.view[0] > 1.3 * st.view[1] && st.view[0] > 1.5 * st.view[2], `a ViewportFrame draws its coral cube through a ViewportCamera (centre ${JSON.stringify(st.view)})`);
  const touches = [...new Set(out().filter(l => l.startsWith('touched ')))];
  check(touches.includes('touched Kept BallKept') && !touches.some(l => l.startsWith('touched Cut')), `with its TouchInterest destroyed, a pad's Touched no longer fires; the other pad's does (${touches.join(', ') || 'none'})`);
  await t.golden('classes30');
  await lua(`game:GetService("Players").LocalPlayer.PlayerGui.ScreenGui.Glass.Blur.Enabled = false`);
  await t.sim(2);
  const off = await t.eval(() => { for (const [inst, e] of window.studio.gui.els) if (inst.props.Name === 'Glass') return getComputedStyle(e.el).backdropFilter; return null; });
  check(off === 'none', `UIBlur.Enabled false takes the filter off (${off})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
