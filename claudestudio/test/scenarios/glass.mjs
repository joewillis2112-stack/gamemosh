// See-through Glass refracts (runtime/world.js glassLook) on tiers with glassRefraction:
// - a Glass pane at Transparency 0.5 on the high tier: drawn opaque, its material refracting the shared image of the
//   opaque scene (drawn only while some Glass refracts), Transparency of it; the image holds the wall behind it and
//   not the pane itself, nor a see-through part (as in Roblox, see-through things don't show through Glass);
// - what's seen through it: the wall's stripes, bent (a golden);
// - Transparency 0 or Material Plastic: no refraction, the image no longer drawn; Transparency 1: not drawn;
// - the phone tier: blended by Transparency as any part; back on high, refracting again (a new image, the old one let go).
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('glass', s), src); await t.sim(4); };
  await t.sim(30);
  await run(`local function part(name, size, cf, color, mat) local p = Instance.new("Part") p.Name = name p.Anchored = true p.Size = size p.CFrame = cf p.Color = color p.Material = mat p.Parent = workspace return p end
    for i = 0, 7 do part("Stripe" .. i, Vector3.new(1, 10, 0.5), CFrame.new(33 + i * 2, 5, -20), i % 2 == 0 and Color3.fromRGB(30, 30, 40) or Color3.fromRGB(240, 200, 80), Enum.Material.SmoothPlastic) end
    part("Back", Vector3.new(16, 10, 0.5), CFrame.new(40, 5, -20.6), Color3.fromRGB(240, 200, 80), Enum.Material.SmoothPlastic)
    local g = part("Pane", Vector3.new(8, 6, 1), CFrame.new(40, 4, -12) * CFrame.Angles(0, math.rad(35), 0), Color3.fromRGB(200, 225, 235), Enum.Material.Glass) g.Transparency = 0.5
    local ghost = part("Ghost", Vector3.new(2, 2, 2), CFrame.new(40, 4, -16), Color3.fromRGB(255, 0, 0), Enum.Material.SmoothPlastic) ghost.Transparency = 0.5
    local cam = workspace.CurrentCamera cam.CameraType = Enum.CameraType.Scriptable cam.CFrame = CFrame.lookAt(Vector3.new(40, 5, 2), Vector3.new(40, 4.5, -16))`);
  const state = () => t.eval(() => {
    const S = window.studio, W = S.world, find = n => [...W.parts].find(([i]) => i.props.Name === n), [, pane] = find('Pane'), rt = W.glassRT;
    const list = rt && rt.renderList ? rt.renderList.map(m => m.metadata && m.metadata.instance && m.metadata.instance.props.Name).filter(Boolean) : [];
    return { tier: W.glassScale, refract: !!(pane.mat && pane.mat.subSurface.isRefractionEnabled), intensity: pane.mat && pane.mat.subSurface.refractionIntensity, texture: !!(pane.mat && pane.mat.subSurface.refractionTexture === rt && rt),
      visibility: pane.mesh.visibility, visible: pane.mesh.isVisible, drawn: !!rt && S.scene.customRenderTargets.includes(rt), list };
  });
  await t.frames(3);
  let s = await state();
  check(s.tier === 0.5 && s.refract && s.intensity === 0.5 && s.texture && s.visibility === 1 && s.drawn, `high tier, Transparency 0.5: opaque, refracting the scene image at 0.5, which is drawn (${JSON.stringify({ ...s, list: undefined })})`);
  check(s.list.includes('Stripe0') && s.list.includes('Back') && !s.list.includes('Pane') && !s.list.includes('Ghost'), `the image holds the wall, not the pane nor a see-through part (${s.list.join(' ')})`);
  // What shows through: the stripes (contrast across the pane), not a flat colour.
  const through = await t.eval(async () => {
    const S = window.studio; S.frames(2); await S.scene.whenReadyAsync(); S.frames(2);
    const c = document.getElementById('c'), g = S.scene.getEngine()._gl, W = c.width, H = c.height, px = new Uint8Array(W * H * 4);
    g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px);
    const y = Math.round(H * 0.5), lum = []; // a row across the middle of the pane
    for (let x = Math.round(W * 0.42); x < Math.round(W * 0.58); x++) { const i = (y * W + x) * 4; lum.push(0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]); }
    return { min: Math.min(...lum), max: Math.max(...lum) };
  });
  check(through.max - through.min > 40, `through the pane the stripes show (luminance ${through.min.toFixed(0)} to ${through.max.toFixed(0)})`);
  if (t.shot) { await t.shot('glass'); await t.golden('glass-pane'); }
  await run(`workspace.Pane.Transparency = 0`);
  const opaque = await state();
  await run(`workspace.Pane.Transparency = 0.5 workspace.Pane.Material = Enum.Material.Plastic`);
  const plastic = await state();
  await run(`workspace.Pane.Material = Enum.Material.Glass workspace.Pane.Transparency = 1`);
  const gone = await state();
  check(!opaque.refract && !opaque.drawn && !plastic.refract && plastic.visibility === 0.5 && !plastic.drawn && !gone.visible && !gone.drawn,
    `Transparency 0, or Plastic: no refraction and the image isn't drawn; Transparency 1: not drawn at all (${JSON.stringify([opaque, plastic, gone].map(x => [x.refract, x.drawn, x.visibility, x.visible]))})`);
  // Tiers (as the in-game menu switches them: every system's setTier; the test page pins the chosen one).
  await run(`workspace.Pane.Transparency = 0.5`);
  await t.eval(() => window.studio.graphics.apply('phone')); await t.frames(3);
  const phone = await state();
  if (t.shot) { await t.shot('glass-blend'); await t.golden('glass-pane-blend'); }
  await t.eval(() => window.studio.graphics.apply('high')); await t.frames(3);
  const high = await state();
  check(phone.tier === 0 && !phone.refract && phone.visibility === 0.5 && !phone.drawn && high.tier === 0.5 && high.refract && high.visibility === 1 && high.texture && high.drawn,
    `phone tier: blended by Transparency, no image; high again: refracting (${JSON.stringify([phone, high].map(x => ({ ...x, list: undefined })))})`);
  if (fail.length) throw new Error(fail.length + ' failed');
}
