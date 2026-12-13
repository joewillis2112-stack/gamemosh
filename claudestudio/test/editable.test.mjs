// EditableImage (web/editable/image.js, datamodel.js; classes/EditableImage.yaml, AssetService CreateEditableImage),
// from Luau: sizes, drawing (rectangles, circles, lines, images, transformed images), combine types and alpha locks,
// Read/WritePixelsBuffer through Luau buffers (luau/binding.cpp T_BUFFER, both ways), errors, Destroy, and
// CreateEditableImageAsync from another image.
import createLuau from '../web/luau.mjs';
import { DataModel } from '../web/datamodel.js';
import { startLuau } from '../web/luau.js';

const out = [];
const dm = new DataModel();
const vm = await startLuau(createLuau, dm, (s, lvl) => out.push((lvl === 2 ? 'ERR ' : '') + s));
let fails = 0;
const check = (ok, what) => { console.log((ok ? 'ok   ' : 'FAIL ') + what); if (!ok) fails++; };
const lua = src => { vm.run('t', src); vm.flush(); };
const ask = src => { out.length = 0; lua(`print(${src})`); return out.join('\n'); };
const frames = n => { for (let i = 0; i < n; i++) { dm.flushDeferred(); vm.step(i / 60); vm.flush(); } };

lua(`local AS = game:GetService("AssetService")
_G.img = AS:CreateEditableImage({ Size = Vector2.new(16, 8) })
_G.px = function(im, x, y) local b = im:ReadPixelsBuffer(Vector2.new(x, y), Vector2.new(1, 1)) return string.format("%d,%d,%d,%d", buffer.readu8(b, 0), buffer.readu8(b, 1), buffer.readu8(b, 2), buffer.readu8(b, 3)) end`);
check(ask('_G.img.Size, typeof(_G.img), _G.px(_G.img, 0, 0)') === '16, 8 Instance 0,0,0,0', `CreateEditableImage: the size asked; a new image is clear (${ask('_G.img.Size, _G.px(_G.img, 0, 0)')})`);
check(ask('game:GetService("AssetService"):CreateEditableImage().Size') === '512, 512', 'the default size is 512x512');
check(/between 1 and 1024/.test(ask('select(2, pcall(function() game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(2000, 4) }) end))')), 'a side over 1024 is an error');

lua(`_G.img:DrawRectangle(Vector2.new(1, 1), Vector2.new(3, 2), Color3.new(1, 0, 0), 0)
_G.img:DrawRectangle(Vector2.new(2, 1), Vector2.new(1, 1), Color3.new(0, 0, 1), 0.5, Enum.ImageCombineType.AlphaBlend)`);
check(ask('_G.px(_G.img, 1, 1), _G.px(_G.img, 3, 2), _G.px(_G.img, 4, 2), _G.px(_G.img, 2, 1)') === '255,0,0,255 255,0,0,255 0,0,0,0 128,0,128,255',
  `DrawRectangle covers [x, x + w) by [y, y + h); AlphaBlend with transparency 0.5 mixes half (${ask('_G.px(_G.img, 2, 1)')})`);
lua(`_G.img:DrawCircle(Vector2.new(10, 4), 2, Color3.new(0, 1, 0), 0, Enum.ImageCombineType.Overwrite, Enum.AntiAliasing.Disabled)`);
check(ask('_G.px(_G.img, 10, 4), _G.px(_G.img, 12, 4), _G.px(_G.img, 13, 4), _G.px(_G.img, 12, 6)') === '0,255,0,255 0,255,0,255 0,0,0,0 0,0,0,0', 'DrawCircle without anti-aliasing: the pixels within the radius');
lua(`_G.img:DrawLine(Vector2.new(0, 7), Vector2.new(15, 7), Color3.new(1, 1, 1), 0, Enum.ImageCombineType.Overwrite, Enum.AntiAliasing.Disabled)`);
check(ask('_G.px(_G.img, 0, 7), _G.px(_G.img, 15, 7), _G.px(_G.img, 7, 6)') === '255,255,255,255 255,255,255,255 0,0,0,0', 'DrawLine: one pixel wide, end to end');

// Buffers both ways.
lua(`local b = buffer.create(2 * 1 * 4)
buffer.writeu8(b, 0, 10) buffer.writeu8(b, 1, 20) buffer.writeu8(b, 2, 30) buffer.writeu8(b, 3, 40)
buffer.writeu8(b, 4, 50) buffer.writeu8(b, 5, 60) buffer.writeu8(b, 6, 70) buffer.writeu8(b, 7, 255)
_G.img:WritePixelsBuffer(Vector2.new(14, 0), Vector2.new(2, 1), b)
_G.rb = _G.img:ReadPixelsBuffer(Vector2.new(14, 0), Vector2.new(2, 1))`);
check(ask('typeof(_G.rb), buffer.len(_G.rb), _G.px(_G.img, 14, 0), _G.px(_G.img, 15, 0)') === 'buffer 8 10,20,30,40 50,60,70,255', 'WritePixelsBuffer and ReadPixelsBuffer: RGBA bytes with alpha, through Luau buffers');
check(/must hold 8 bytes/.test(ask('select(2, pcall(function() _G.img:WritePixelsBuffer(Vector2.new(0, 0), Vector2.new(2, 1), buffer.create(4)) end))')) && /within/.test(ask('select(2, pcall(function() _G.img:ReadPixelsBuffer(Vector2.new(15, 0), Vector2.new(2, 1)) end))')),
  'a buffer of the wrong length, or a region outside the image, is an error');

// Images into images.
lua(`_G.dot = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(2, 2) })
_G.dot:DrawRectangle(Vector2.new(0, 0), Vector2.new(2, 2), Color3.new(1, 1, 0), 0)
_G.canvas = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(8, 8) })
_G.canvas:DrawImage(Vector2.new(0, 0), _G.dot)
_G.canvas:DrawImageTransformed(Vector2.new(5, 5), Vector2.new(2, 2), 0, _G.dot, { SamplingMode = Enum.ResamplerMode.Pixelated })`);
check(ask('_G.px(_G.canvas, 1, 1), _G.px(_G.canvas, 2, 2), _G.px(_G.canvas, 3, 3), _G.px(_G.canvas, 6, 6), _G.px(_G.canvas, 7, 7)') === '255,255,0,255 0,0,0,0 255,255,0,255 255,255,0,255 0,0,0,0',
  'DrawImage at its position; DrawImageTransformed scaled 2x about its centre, the pivot put at (5, 5)');
lua(`_G.lock = game:GetService("AssetService"):CreateEditableImage({ Size = Vector2.new(1, 1) })
_G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(1, 0, 0), 0.5)
_G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(0, 0, 1), 0, Enum.ImageCombineType.Overwrite, Enum.ImageAlphaType.LockCanvasAlpha)`);
check(ask('_G.px(_G.lock, 0, 0)') === '0,0,255,128', 'LockCanvasAlpha keeps the canvas alpha while the colour changes');
check(/ImageCombineType/.test(ask('select(2, pcall(function() _G.lock:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(), 0, Enum.AntiAliasing.Enabled) end))')), 'an item of the wrong enum is an error');

// From another image; Destroy.
lua(`task.spawn(function() _G.copy = game:GetService("AssetService"):CreateEditableImageAsync(Content.fromObject(_G.dot)) end)`);
frames(3);
check(ask('_G.copy and _G.copy.Size, _G.copy and _G.px(_G.copy, 1, 1)') === '2, 2 255,255,0,255', 'CreateEditableImageAsync from an EditableImage: a copy');
lua('_G.dot:Destroy()');
check(/destroyed/.test(ask('select(2, pcall(function() _G.dot:DrawRectangle(Vector2.new(0, 0), Vector2.new(1, 1), Color3.new(), 0) end))')) && ask('_G.px(_G.copy, 0, 0)') === '255,255,0,255', 'after Destroy its methods are errors; the copy is its own');
check(!out.some(l => l.startsWith('ERR ')), 'no script errors: ' + out.filter(l => l.startsWith('ERR ')).join(' | '));

console.log(fails ? fails + ' FAILED' : 'PASS');
process.exit(fails ? 1 : 0);
