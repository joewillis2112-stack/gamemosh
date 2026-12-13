// UIShadow (runtime/gui.js; classes/UIShadow.yaml) on the default place:
// - a Frame's Shape shadow: offset, blur and colour as a box-shadow; seen on screen past the frame's edge;
// - two shadows drawn in order of increasing ZIndex (the lower one under: listed last); Inset draws inside;
// - a TextLabel's Text shadow on its text; Enabled false: none; a golden of the look.
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, box, luau, shotPx, near } = helpers(t);
  await t.sim(30);
  await luau(`local g = Instance.new("ScreenGui") g.Name = "Sh"
    local f = Instance.new("Frame") f.Name = "Card" f.Size = UDim2.fromOffset(160, 100) f.Position = UDim2.fromOffset(120, 120) f.BackgroundColor3 = Color3.new(1, 1, 1) f.BorderSizePixel = 0 f.Parent = g
    local s = Instance.new("UIShadow") s.Name = "Drop" s.Color = Color3.new(1, 0, 0) s.Offset = UDim2.fromOffset(12, 16) s.BlurRadius = UDim.new(0, 0) s.Parent = f
    local s2 = Instance.new("UIShadow") s2.Name = "Glow" s2.Color = Color3.new(0, 0, 1) s2.Transparency = 0.5 s2.BlurRadius = UDim.new(0, 10) s2.ZIndex = -5 s2.Parent = f
    local l = Instance.new("TextLabel") l.Name = "Title" l.Size = UDim2.fromOffset(200, 40) l.Position = UDim2.fromOffset(120, 260) l.BackgroundTransparency = 1 l.Text = "Shadowed" l.TextSize = 28 l.Parent = g
    local ts = Instance.new("UIShadow") ts.Mode = Enum.ApplyShadowMode.Text ts.Offset = UDim2.fromOffset(2, 3) ts.BlurRadius = UDim.new(0, 4) ts.Color = Color3.new(0, 0.5, 0) ts.Parent = l
    g.Parent = game.Players.LocalPlayer.PlayerGui`, 3);
  await t.frames(2); await t.page.waitForTimeout(200);
  const style = name => t.eval(n => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), g = pg.children.find(c => c.props.Name === 'Sh'), i = g.children.find(c => c.props.Name === n), el = S.gui.els.get(i).el, cs = getComputedStyle(el); return { box: cs.boxShadow, text: cs.textShadow }; }, name);
  const a = await style('Card');
  check(/^rgb\(255, 0, 0\) 12px 16px 0px 0px, rgba\(0, 0, 255, 0\.5\) 0px 0px 10px 0px$/.test(a.box), `the frame's two shadows, the ZIndex -1 one above the -5 one (${a.box})`);
  const b = await box('Card'), px = await shotPx();
  const below = px(b.x + b.w / 2, b.y + b.h + 8);
  check(near(below, [255, 0, 0], 40), `the red shadow shows below the frame, offset down (${below})`);
  if (t.shot) await t.golden('gui-shadow', { text: true });
  const tl = await style('Title');
  check(/rgb\(0, 128, 0\) 2px 3px 4px/.test(tl.text) && tl.box === 'none', `the label's Text shadow is on its text, not its box (${tl.text} | ${tl.box})`);
  await luau(`local f = game.Players.LocalPlayer.PlayerGui.Sh.Card f.Drop.Inset = true f.Glow.Enabled = false`, 2);
  await t.frames(1);
  const c = await style('Card');
  check(/^rgb\(255, 0, 0\) 12px 16px 0px 0px inset$/.test(c.box), `Inset: inside; Enabled false: gone (${c.box})`);
  done();
}
