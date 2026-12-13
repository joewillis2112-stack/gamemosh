// An EditableImage shown (runtime/editableimages.js, runtime/gui.js, runtime/world.js; classes/EditableImage.yaml), on
// the default place, desktop and phone:
// - an ImageLabel whose ImageContent is Content.fromObject(image) shows its pixels; drawing on it again shows the new
//   ones on a later frame; setting ImageContent back to none hides it;
// - a Decal whose ColorMapContent holds an image draws it on the part (a data URL texture), and follows a redraw;
// - CreateEditableImageAsync from an image file: its size, and pixel (0, 0) is the picture's top-left (rows run down).
import { helpers } from '../gui-helpers.mjs';

export default async function (t) {
  const { check, done, box, luau, shotPx, near, logs } = helpers(t);
  await t.sim(30);
  await luau(`local AS = game:GetService("AssetService")
    _G.img = AS:CreateEditableImage({ Size = Vector2.new(32, 32) })
    _G.img:DrawRectangle(Vector2.new(0, 0), Vector2.new(32, 32), Color3.new(1, 0, 0), 0)
    local g = Instance.new("ScreenGui") g.Name = "Ed"
    local il = Instance.new("ImageLabel") il.Name = "Pic" il.Size = UDim2.fromOffset(96, 96) il.Position = UDim2.fromOffset(40, 40) il.BackgroundTransparency = 1
    il.ImageContent = Content.fromObject(_G.img) il.Parent = g
    g.Parent = game.Players.LocalPlayer.PlayerGui
    local p = Instance.new("Part") p.Name = "EdWall" p.Anchored = true p.Size = Vector3.new(6, 6, 1) p.Position = Vector3.new(0, 20, -30) p.Parent = workspace
    local d = Instance.new("Decal") d.Face = Enum.NormalId.Front d.ColorMapContent = Content.fromObject(_G.img) d.Parent = p`, 3);
  await t.frames(2); await t.page.waitForTimeout(300);
  const centre = async () => { const b = await box('Pic'); const px = await shotPx(); return px(b.x + b.w / 2, b.y + b.h / 2); };
  const red = await centre();
  check(near(red, [255, 0, 0], 10), `the ImageLabel shows the image's pixels (${red})`);
  const decalUrl = () => t.eval(() => { const S = window.studio, p = S.dm.workspace.children.find(c => c.props.Name === 'EdWall'), e = p && S.world.parts.get(p); const d = e && e.decals && e.decals[0]; const tx = d && d.material && d.material.albedoTexture; return tx ? tx.url : null; });
  const u1 = await decalUrl();
  check(typeof u1 === 'string' && u1.startsWith('data:image/png'), `the Decal draws it as a texture (${u1 && u1.slice(0, 30)})`);
  await luau('_G.img:DrawRectangle(Vector2.new(0, 0), Vector2.new(32, 32), Color3.new(0, 0, 1), 0)', 3);
  await t.frames(2); await t.page.waitForTimeout(300);
  const blue = await centre();
  check(near(blue, [0, 0, 255], 10), `drawn on again: the new pixels show (${blue})`);
  const u2 = await decalUrl();
  check(u2 && u2 !== u1, 'and the Decal takes the new picture');
  await luau('game.Players.LocalPlayer.PlayerGui.Ed.Pic.ImageContent = Content.none', 2);
  await t.frames(2); await t.page.waitForTimeout(200);
  const gone = await t.eval(() => { const S = window.studio, pg = S.players.player.children.find(c => c.ClassName === 'PlayerGui'), il = pg.Ed ? null : pg.children.find(c => c.props.Name === 'Ed').children[0], e = S.gui.els.get(il); return !e.img || e.img.style.display === 'none'; });
  check(gone, 'ImageContent set to none: no image');
  await luau(`task.spawn(function()
      local im = game:GetService("AssetService"):CreateEditableImageAsync(Content.fromUri("assets/characters/Textures/texture-b.png"))
      local s = im.Size
      local a, b = im:ReadPixelsBuffer(Vector2.zero, Vector2.one), im:ReadPixelsBuffer(s - Vector2.one, Vector2.one)
      print("fileImage " .. string.format("%d %d %d,%d,%d %d,%d,%d", s.X, s.Y, buffer.readu8(a, 0), buffer.readu8(a, 1), buffer.readu8(a, 2), buffer.readu8(b, 0), buffer.readu8(b, 1), buffer.readu8(b, 2)))
    end)`, 3);
  for (let i = 0; i < 40 && !logs().some(l => l.startsWith('fileImage ')); i++) { await t.page.waitForTimeout(100); await t.sim(2); } // (the file loads)
  const fl = (logs().find(l => l.startsWith('fileImage ')) || '').slice(10);
  // (the file: 1024x1024, top-left 42,42,49, bottom-right 205,137,97)
  check(fl === '1024 1024 42,42,49 205,137,97', `an image file: its size; pixel (0, 0) its top-left, the last its bottom-right (${fl})`);
  done();
}
