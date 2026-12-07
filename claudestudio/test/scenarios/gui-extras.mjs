// GUI members added from Roblox's API dump (web/datamodel.js GuiObject, GuiButton, TEXT, IMAGE; runtime/gui.js):
// - ImageRectOffset / ImageRectSize show a sprite sheet's cell; ImageColor3 tints an image; ImageTransparency fades the
//   image alone (its children and background stay); ResampleMode Pixelated keeps pixels sharp; IsLoaded once loaded;
// - an ImageButton shows HoverImage while hovered and PressedImage while pressed;
// - MaxVisibleGraphemes shows the first n graphemes, the layout unchanged; ContentText is Text without rich text tags,
//   at once; TextFits;
// - Interactable false: a button takes no clicks, GuiState NonInteractable; GuiState Hover and Press;
// - the right button: MouseButton2Down, MouseButton2Up, MouseButton2Click, SecondaryActivated(InputObject);
// - BorderMode Inset draws the border inside the box, Outline outside;
// - OpenTypeFeatures as CSS font-feature-settings, with OpenTypeFeaturesError; a Path2D drawn over its frame.
import { PNG } from 'pngjs';

export default async function (t) {
  const fail = [];
  const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fail.push(what); };
  const run = async src => { await t.eval(s => window.studio.vm.run('gx', s), src); await t.sim(2); };
  const said = tag => (t.logs.filter(l => l.includes(`[luau] ${tag} `)).pop() || '').replace(new RegExp(`^.*\\[luau\\] ${tag} ?`), '');
  const shot = async () => PNG.sync.read(await t.page.screenshot());
  const px = (png, x, y) => { const i = (png.width * y + x) * 4; return [png.data[i], png.data[i + 1], png.data[i + 2]]; };
  const near = (a, b, tol = 30) => a.every((v, i) => Math.abs(v - b[i]) <= tol);
  await t.sim(30);
  // Test images, made in the page: a sprite sheet (left half red, right half blue), a white square, a 2 x 2 checker.
  const img = await t.eval(() => {
    const make = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); return c.toDataURL(); };
    return {
      sheet: make(64, 32, g => { g.fillStyle = '#f00'; g.fillRect(0, 0, 32, 32); g.fillStyle = '#00f'; g.fillRect(32, 0, 32, 32); }),
      white: make(8, 8, g => { g.fillStyle = '#fff'; g.fillRect(0, 0, 8, 8); }),
      checker: make(2, 2, g => { g.fillStyle = '#000'; g.fillRect(0, 0, 2, 2); g.fillStyle = '#fff'; g.fillRect(1, 0, 1, 1); g.fillRect(0, 1, 1, 1); }),
      hover: make(8, 8, g => { g.fillStyle = '#0f0'; g.fillRect(0, 0, 8, 8); }),
      press: make(8, 8, g => { g.fillStyle = '#ff0'; g.fillRect(0, 0, 8, 8); }),
    };
  });
  await run(`_G.ev = {}
    local sg = Instance.new("ScreenGui") sg.Name = "GX" sg.IgnoreGuiInset = true sg.Parent = game.Players.LocalPlayer.PlayerGui
    local function img(name, x, y, image) local i = Instance.new("ImageLabel") i.Name = name i.Size = UDim2.fromOffset(100, 100) i.Position = UDim2.fromOffset(x, y) i.BackgroundTransparency = 1 i.Image = image i.Parent = sg return i end
    local cell = img("Cell", 20, 20, "${img.sheet}") cell.ImageRectOffset = Vector2.new(32, 0) cell.ImageRectSize = Vector2.new(32, 32)
    img("Whole", 140, 20, "${img.sheet}")
    local tint = img("Tint", 260, 20, "${img.white}") tint.ImageColor3 = Color3.new(0, 1, 0)
    local fade = img("Fade", 380, 20, "${img.white}") fade.ImageTransparency = 1 fade.BackgroundTransparency = 0 fade.BackgroundColor3 = Color3.new(1, 0, 0)
    local kid = Instance.new("Frame") kid.Size = UDim2.fromOffset(30, 30) kid.Position = UDim2.fromOffset(60, 60) kid.BackgroundColor3 = Color3.new(0, 0, 1) kid.BorderSizePixel = 0 kid.Parent = fade
    local sharp = img("Sharp", 500, 20, "${img.checker}") sharp.ResampleMode = Enum.ResamplerMode.Pixelated
    img("Smooth", 620, 20, "${img.checker}")
    local b = Instance.new("ImageButton") b.Name = "Btn" b.Size = UDim2.fromOffset(100, 100) b.Position = UDim2.fromOffset(740, 20) b.BackgroundTransparency = 1 b.AutoButtonColor = false
    b.Image = "${img.white}" b.HoverImage = "${img.hover}" b.PressedImage = "${img.press}" b.Parent = sg
    local tb = Instance.new("TextButton") tb.Name = "Click" tb.Size = UDim2.fromOffset(100, 50) tb.Position = UDim2.fromOffset(20, 200) tb.Text = "Click" tb.Parent = sg
    for _, e in ipairs({ "Activated", "MouseButton1Click", "MouseButton2Down", "MouseButton2Up", "MouseButton2Click" }) do tb[e]:Connect(function() table.insert(_G.ev, e) end) end
    tb.SecondaryActivated:Connect(function(io) table.insert(_G.ev, "SecondaryActivated:" .. io.ClassName .. ":" .. io.UserInputType.Name) end)
    local function frame(name, x, mode) local f = Instance.new("Frame") f.Name = name f.Size = UDim2.fromOffset(40, 40) f.Position = UDim2.fromOffset(x, 300) f.BackgroundColor3 = Color3.new(0, 1, 0) f.BorderColor3 = Color3.new(1, 0, 0) f.BorderSizePixel = 6 f.BorderMode = mode f.Parent = sg end
    frame("Inset", 40, Enum.BorderMode.Inset) frame("Outline", 140, Enum.BorderMode.Outline)
    local l = Instance.new("TextLabel") l.Name = "Typed" l.Size = UDim2.fromOffset(200, 40) l.Position = UDim2.fromOffset(20, 400) l.Text = "Hello there" l.TextSize = 20 l.Parent = sg
    local r = Instance.new("TextLabel") r.Name = "Rich" r.RichText = true r.Text = "<b>Hi</b> &amp; <font color='#f00'>you</font><br/>x" r.Parent = sg
    print("ct", (r.ContentText:gsub("\\n", "|")))
    local s = Instance.new("TextLabel") s.Name = "Small" s.Size = UDim2.fromOffset(20, 20) s.Position = UDim2.fromOffset(300, 400) s.Text = "far too long for it" s.TextSize = 14 s.Parent = sg`);
  await t.sim(20);
  check(said('ct') === 'Hi & you|x', `ContentText: rich text's tags gone, &amp; read, <br/> a new line, at once (${said('ct')})`);
  let png = await shot();
  check(near(px(png, 70, 70), [0, 0, 255]), `ImageRectOffset (32, 0), ImageRectSize 32 x 32: the sheet's blue cell fills the label (${px(png, 70, 70)})`);
  check(near(px(png, 160, 70), [255, 0, 0]) && near(px(png, 220, 70), [0, 0, 255]), `no rect: the whole sheet, red then blue (${px(png, 160, 70)} / ${px(png, 220, 70)})`);
  check(near(px(png, 310, 70), [0, 255, 0]), `ImageColor3 green tints a white image green (${px(png, 310, 70)})`);
  check(near(px(png, 400, 40), [255, 0, 0]) && near(px(png, 455, 95), [0, 0, 255]), `ImageTransparency 1 hides the image alone: the background and a child stay (${px(png, 400, 40)} / ${px(png, 455, 95)})`);
  // The checker scaled 50x: at x 549 / 551 (across the middle) pixelated stays black / white; smooth blends near it.
  const a = px(png, 547, 45), b2 = px(png, 553, 45), sa = px(png, 667, 45), sb = px(png, 673, 45);
  check(a[0] < 20 && b2[0] > 235, `ResampleMode Pixelated: sharp pixels at the edge (${a[0]} / ${b2[0]})`);
  check(sa[0] > 20 || sb[0] < 235, `Default: smoothed at the edge (${sa[0]} / ${sb[0]})`);
  const loaded = await t.eval(() => window.studio.dm.services.Players.props.LocalPlayer.children.find(c => c.ClassName === 'PlayerGui').children.find(c => c.props.Name === 'GX').children.find(c => c.props.Name === 'Cell').props.IsLoaded);
  check(loaded === true, `IsLoaded once the image loaded (${loaded})`);
  // BorderMode: 3 px in from the box's edge, red for Inset; 3 px out, red for Outline (green inside).
  check(near(px(png, 43, 320), [255, 0, 0]) && near(px(png, 137, 320), [255, 0, 0]) && near(px(png, 143, 320), [0, 255, 0]), `BorderMode Inset: the border inside; Outline: outside (${px(png, 43, 320)} / ${px(png, 137, 320)} / ${px(png, 143, 320)})`);
  // ImageButton: hovered, then pressed.
  await t.page.mouse.move(790, 70); await t.sim(2); png = await shot();
  const hov = px(png, 790, 40);
  await t.page.mouse.down(); await t.sim(2); png = await shot();
  const prs = px(png, 790, 40);
  await t.page.mouse.up(); await t.page.mouse.move(640, 650); await t.sim(2);
  check(near(hov, [0, 255, 0]) && near(prs, [255, 255, 0]), `ImageButton: HoverImage while hovered, PressedImage while pressed (${hov} / ${prs})`);
  // GuiState and Interactable.
  const gs = () => t.eval(() => { const g = window.studio.dm.services.Players.props.LocalPlayer.children.find(c => c.ClassName === 'PlayerGui').children.find(c => c.props.Name === 'GX').children.find(c => c.props.Name === 'Click'); const v = g.props.GuiState; return v && v.name || v; });
  await t.page.mouse.move(70, 225); await t.sim(2); const g1 = await gs();
  await t.page.mouse.down(); await t.sim(2); const g2 = await gs(); await t.page.mouse.up(); await t.sim(2);
  await t.page.mouse.click(70, 225, { button: 'right' }); await t.sim(2);
  await run(`print("ev1", table.concat(_G.ev, " ")) _G.ev = {} local b = game.Players.LocalPlayer.PlayerGui.GX.Click b.Interactable = false`);
  await t.page.mouse.click(70, 225); await t.page.mouse.click(70, 225, { button: 'right' }); await t.sim(2); const g3 = await gs();
  await run(`print("ev2", table.concat(_G.ev, " "))`);
  check(g1 === 'Hover' && g2 === 'Press', `GuiState: Hover over a button, Press while held (${g1}, ${g2})`);
  check(said('ev1') === 'MouseButton1Click Activated MouseButton2Down MouseButton2Up MouseButton2Click SecondaryActivated:InputObject:MouseButton2', `the left click, then the right: MouseButton2Down, Up, Click, SecondaryActivated(an InputObject of MouseButton2) (${said('ev1')})`);
  check(said('ev2') === '' && g3 === 'NonInteractable', `Interactable false: no clicks, GuiState NonInteractable (${JSON.stringify(said('ev2'))}, ${g3})`);
  // MaxVisibleGraphemes: 3 of "Hello there" show, laid out where they were.
  const typed = () => t.eval(() => { const S = window.studio, l = S.dm.services.Players.props.LocalPlayer.children.find(c => c.ClassName === 'PlayerGui').children.find(c => c.props.Name === 'GX').children.find(c => c.props.Name === 'Typed'), e = S.gui.els.get(l), r = document.createRange(); r.selectNodeContents(e.span.firstChild); const b = r.getBoundingClientRect(); return { first: e.span.firstChild.data, left: Math.round(b.left), tb: l.props.TextBounds.x }; });
  const full = await typed();
  await run(`game.Players.LocalPlayer.PlayerGui.GX.Typed.MaxVisibleGraphemes = 3`); await t.sim(2);
  const part = await typed();
  check(part.first === 'Hel' && part.left === full.left && part.tb === full.tb, `MaxVisibleGraphemes 3: "Hel" shows, where it was (left ${full.left} -> ${part.left}; TextBounds ${full.tb} -> ${part.tb})`);
  const fits = await t.eval(() => { const g = window.studio.dm.services.Players.props.LocalPlayer.children.find(c => c.ClassName === 'PlayerGui').children.find(c => c.props.Name === 'GX'); return [g.children.find(c => c.props.Name === 'Small').props.TextFits, g.children.find(c => c.props.Name === 'Typed').props.TextFits]; });
  check(fits[0] === false && fits[1] === true, `TextFits: false for text wider than its box, true when it fits (${fits})`);
  // OpenTypeFeatures: the tags drawn as font-feature-settings (the browser lists them sorted); OpenTypeFeaturesError for a malformed or bracketed string.
  const otf = async v => {
    await run(`local l = game.Players.LocalPlayer.PlayerGui.GX.Typed l.OpenTypeFeatures = "${v}" print("otf", l.OpenTypeFeaturesError)`); await t.sim(2);
    const css = await t.eval(() => { const s = window.studio, i = [...s.gui.els.keys()].find(i => i.props.Name === 'Typed'); return getComputedStyle(s.gui.els.get(i).el).fontFeatureSettings; });
    return [css, (t.logs.filter(l => l.includes('[luau] otf')).pop() || '').replace(/^.*\[luau\] otf ?/, '')];
  };
  const o1 = await otf('zero, -liga, ss03'), o2 = await otf('zero[1:3]'), o3 = await otf('zer'), o4 = await otf('');
  check(o1[0] === '"liga" 0, "ss03", "zero"' && o1[1] === '' && o2[1] === 'Partial feature enabling not supported.' && o3[1] === 'Failed to parse features.' && o2[0] === 'normal' && o4[0] === 'normal' && o4[1] === '', `OpenTypeFeatures drawn as font-feature-settings; its errors (${JSON.stringify([o1, o2, o3, o4])})`);
  // Path2D: a red stroke 8 px thick across a white frame's middle, drawn over it (an SVG in the frame's box); hidden,
  // gone; a scale position follows the frame's size.
  await run(`local g = Instance.new("ScreenGui") g.Name = "PathGui" g.Parent = game.Players.LocalPlayer.PlayerGui
    local f = Instance.new("Frame") f.Name = "Board" f.Position = UDim2.fromOffset(40, 300) f.Size = UDim2.fromOffset(200, 100) f.BackgroundColor3 = Color3.new(1, 1, 1) f.Parent = g
    local p = Instance.new("Path2D") p.Name = "Line" p.Color3 = Color3.new(1, 0, 0) p.Thickness = 8 p.Parent = f
    p:SetControlPoints({ Path2DControlPoint.new(UDim2.fromScale(0, 0.5)), Path2DControlPoint.new(UDim2.fromScale(1, 0.5)) })`); await t.sim(2);
  const shotPx = async (x, y) => { const P = PNG.sync.read(await t.page.screenshot()), k = P.width / (await t.eval(() => innerWidth)), i = (Math.round(y * k) * P.width + Math.round(x * k)) * 4; return [P.data[i], P.data[i + 1], P.data[i + 2]]; };
  const at = await t.eval(() => { const s = window.studio, f = [...s.gui.els.keys()].find(i => i.props.Name === 'Board'), a = f.props.AbsolutePosition, z = f.props.AbsoluteSize; return [a.x + z.x / 2, a.y + z.y / 2 + 58, a.y + z.y / 2 + 58 - 20]; }); // (+ the top inset)
  const on = await shotPx(at[0], at[1]), off = await shotPx(at[0], at[2]);
  await run(`game.Players.LocalPlayer.PlayerGui.PathGui.Board.Line.Visible = false`); await t.sim(2);
  const hidden = await shotPx(at[0], at[1]);
  await run(`game.Players.LocalPlayer.PlayerGui.PathGui:Destroy()`); await t.sim(1);
  const red = c => c[0] > 200 && c[1] < 60 && c[2] < 60, white = c => c.every(v => v > 220);
  check(red(on) && white(off) && white(hidden), `Path2D: drawn across its frame (${on}), not beside it (${off}); hidden, not drawn (${hidden})`);
  if (t.shot) await t.shot('gui-extras');
  if (fail.length) throw new Error(fail.length + ' failed');
}
