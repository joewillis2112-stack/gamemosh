// UIGradient Type, Scale and TileMode (runtime/gui.js gradientCss; classes/UIGradient.yaml): four frames, each a gradient
// from coral to teal: Linear at Scale 0.5 mirrored, Radial, Elliptical repeating, Conical from Rotation 0; the CSS each
// becomes, and a golden of the look.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  await t.sim(30);
  await t.eval(() => window.studio.vm.run('gt', `local sg = Instance.new("ScreenGui") sg.Name = "Grads" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local function frame(name, x, props)
      local f = Instance.new("Frame") f.Name = name f.Position = UDim2.fromOffset(x, 120) f.Size = UDim2.fromOffset(180, 120) f.BackgroundColor3 = Color3.new(1, 1, 1) f.BorderSizePixel = 0 f.Parent = sg
      local g = Instance.new("UIGradient") g.Color = ColorSequence.new(Color3.fromRGB(227, 107, 69), Color3.fromRGB(43, 140, 130))
      for k, v in props do g[k] = v end g.Parent = f
    end
    frame("Lin", 40, { Scale = 0.5, TileMode = Enum.GradientTileMode.Mirror })
    frame("Rad", 260, { Type = Enum.GradientType.Radial })
    frame("Ell", 480, { Type = Enum.GradientType.Elliptical, Scale = 0.5, TileMode = Enum.GradientTileMode.Repeat })
    frame("Con", 700, { Type = Enum.GradientType.Conical })`));
  await t.sim(3); await t.frames(2);
  const bg = await t.eval(() => { const out = {}; for (const d of document.querySelectorAll('div')) if (d._inst && ['Lin', 'Rad', 'Ell', 'Con'].includes(d._inst.props.Name)) out[d._inst.props.Name] = getComputedStyle(d).backgroundImage.split('(')[0]; return out; });
  check(bg.Lin === 'repeating-linear-gradient' && bg.Rad === 'radial-gradient' && bg.Ell === 'repeating-radial-gradient' && bg.Con === 'conic-gradient', `each Type and TileMode is its CSS gradient (${JSON.stringify(bg)})`);
  if (t.shot) await t.golden('gradient-types');
  if (fail.length) throw new Error(fail.length + ' failed');
}
