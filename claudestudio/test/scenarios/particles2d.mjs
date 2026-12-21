// ParticleEmitter2D in the page (runtime/particles2d.js; classes/ParticleEmitter2D.yaml):
// - Emit puts particles on a canvas laid over the parent Frame's element (they draw over it): still ones at its centre
//   show the emitter's Color on our soft glow;
// - moving ones (Speed 100 at EmissionAngle 90) are 31 frames later 51.7 to the right, and the canvas has grown to
//   hold them;
// - Rate emits by itself; ZIndex orders the parent's emitters' canvases;
// - the parent hidden hides them; the emitter destroyed takes its canvas away.
export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async (src, n = 1) => { await t.eval(s => window.studio.vm.run('p2d', s), src); if (n) await t.sim(n); };
  await t.sim(20);
  await run(`local sg = Instance.new("ScreenGui") sg.Name = "Fx" sg.Parent = game.Players.LocalPlayer.PlayerGui
    local card = Instance.new("Frame") card.Name = "Card" card.Size = UDim2.fromOffset(200, 120) card.Position = UDim2.new(0.5, -100, 0.5, -60) card.BackgroundColor3 = Color3.fromRGB(42, 36, 32) card.Parent = sg
    local still = Instance.new("ParticleEmitter2D") still.Name = "Still" still.Rate = 0 still.Speed = NumberRange.new(0) still.Lifetime = NumberRange.new(10) still.Size = NumberSequence.new(16)
    still.EmissionMode = Enum.ParticleEmitter2DEmissionMode.Point still.Color = ColorSequence.new(Color3.fromRGB(227, 107, 69)) still.ZIndex = 2 still.Parent = card
    local mover = Instance.new("ParticleEmitter2D") mover.Name = "Mover" mover.Rate = 0 mover.Speed = NumberRange.new(100) mover.EmissionAngle = 90 mover.Lifetime = NumberRange.new(10)
    mover.EmissionMode = Enum.ParticleEmitter2DEmissionMode.Point mover.Size = NumberSequence.new(10) mover.Color = ColorSequence.new(Color3.fromRGB(46, 139, 135)) mover.ZIndex = 1 mover.Parent = card
    local rain = Instance.new("ParticleEmitter2D") rain.Name = "Rain" rain.Rate = 10 rain.Lifetime = NumberRange.new(10) rain.Speed = NumberRange.new(0) rain.Size = NumberSequence.new(4) rain.Parent = card`, 2);
  await run(`local c = game.Players.LocalPlayer.PlayerGui.Fx.Card c.Still:Emit(12) c.Mover:Emit(1)`, 1);
  const read = () => t.eval(() => {
    const s = window.studio, P = s.particles2d, out = {};
    for (const [inst, e] of P.emitters) {
      const c = e.canvas, el = c && c.parentElement, g = c && c.getContext('2d');
      const mid = c && g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data;
      const card = [...s.gui.els].find(([i]) => i.props.Name === 'Card');
      out[inst.props.Name] = { n: e.em.ps.length, inCard: !!(card && el === card[1].el), shown: !!c && c.style.display !== 'none', z: c && +c.style.zIndex, w: c && parseFloat(c.style.width), mid: mid && [...mid],
        xs: e.em.ps.map(p => +(p.x - (inst.parent.props.AbsolutePosition.x + inst.parent.props.AbsoluteSize.x / 2)).toFixed(1)) };
    }
    return out;
  });
  const a = await read();
  check(a.Still && a.Still.n === 12 && a.Still.inCard && a.Still.shown, `Emit(12): twelve particles, on a canvas over the Frame (${JSON.stringify(a.Still && { n: a.Still.n, inCard: a.Still.inCard })})`);
  const m = a.Still && a.Still.mid;
  check(m && m[3] > 200 && m[0] > 1.6 * m[1] && m[0] > 2 * m[2], `the still ones at the centre in the emitter's coral (${JSON.stringify(m)})`);
  await t.sim(30);
  const b = await read();
  check(b.Mover && b.Mover.xs.length === 1 && Math.abs(b.Mover.xs[0] - 100 * 31 / 60) < 0.2 && b.Mover.w >= 2 * 50, `Speed 100 at EmissionAngle 90: 31 frames on, 51.7 to the right, the canvas wide enough (${JSON.stringify(b.Mover && [b.Mover.xs, b.Mover.w])})`);
  check(b.Rain && b.Rain.n >= 5 && b.Rain.n <= 6, `Rate 10: about five in half a second, by itself (${b.Rain && b.Rain.n})`);
  check(b.Still.z > b.Mover.z, `ZIndex 2 over ZIndex 1 (${b.Still.z} > ${b.Mover.z})`);
  await t.frames(2);
  await t.golden('particles2d', { text: true });
  await run(`game.Players.LocalPlayer.PlayerGui.Fx.Card.Visible = false`, 2);
  const c = await read();
  check(c.Still && !c.Still.shown, 'the Frame hidden: its particles hidden');
  await run(`local card = game.Players.LocalPlayer.PlayerGui.Fx.Card card.Visible = true card.Still:Destroy()`, 2);
  const d = await read(), gone = await t.eval(() => document.querySelectorAll('canvas[data-particles2d]').length);
  check(!d.Still && gone === 2, `destroyed: its canvas gone, the others kept (${gone})`);
  check(!t.logs.some(l => /\[luau\].*(\berror\b|attempt to)/i.test(l)), 'no script errors');
  if (fail.length) throw new Error(fail.length + ' check(s) failed: ' + fail.join('; '));
}
