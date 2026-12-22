"""Pictures to 2-bit: python pixel/bake.py out.json WxH name=file.png ...   (needs PIL and numpy)
Each picture is levelled, sharpened and dithered (Bayer 4x4) to 4 shades, packed 4 pixels to a byte, base64."""
import base64, json, sys
import numpy as np
from PIL import Image, ImageFilter

BAYER = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]) / 16 + 1 / 32


def twobit(im, size, dither=.8, sharp=140, gamma=1.0, clip=(1, 99)):
    a = np.asarray(im.convert('L').resize(size, Image.LANCZOS).filter(ImageFilter.UnsharpMask(1.2, sharp, 1)), float)
    lo, hi = np.percentile(a, clip)
    a = np.clip((a - lo) / max(1, hi - lo), 0, 1) ** gamma * 3
    b = np.tile(BAYER, (size[1] // 4 + 1, size[0] // 4 + 1))[:size[1], :size[0]]
    return np.clip(np.floor(a + .5 + (b - .5) * dither), 0, 3).astype(np.uint8)


def pack(a):
    a = a.reshape(-1); a = np.pad(a, (0, -len(a) % 4)).reshape(-1, 4)
    return base64.b64encode((a[:, 0] << 6 | a[:, 1] << 4 | a[:, 2] << 2 | a[:, 3]).astype(np.uint8).tobytes()).decode()


if __name__ == '__main__':
    w, h = map(int, sys.argv[2].split('x')); out, sheet = {}, []
    for arg in sys.argv[3:]:
        name, path = arg.split('='); path, *opts = path.split(',')
        opts = {k: v for k, v in (o.split(':') for o in opts)}
        if 'sprite' in opts:                                                 # name=file.png,sprite:68x48 - keeps the clear parts clear
            sw, sh = map(int, opts.pop('sprite').split('x')); im = Image.open(path).convert('RGBA')
            clear = np.asarray(im.getchannel('A').resize((sw, sh), Image.BOX)) < 128
            flat = Image.new('RGBA', im.size, (90, 90, 90, 255)); flat.alpha_composite(im)
            a = twobit(flat, (sw, sh), **{k: float(v) for k, v in opts.items()}); full = np.where(clear, 0, a + 1).astype(np.uint8)
            out[name] = [sw, sh, base64.b64encode(full.tobytes()).decode()]; b = np.zeros((h, w), np.uint8) + 1; b[:sh, :sw] = np.where(clear, 1, a); sheet.append(b); continue
        a = twobit(Image.open(path), (w, h), **{k: float(v) for k, v in opts.items()})
        out[name] = [w, h, pack(a)]; sheet.append(a)
    json.dump(out, open(sys.argv[1], 'w'))
    pal = np.array([[27, 20, 38], [105, 62, 92], [226, 128, 78], [250, 232, 190]], np.uint8); cols = 3
    s = np.zeros((-(-len(sheet) // cols) * (h + 4), cols * (w + 4)), np.uint8)
    for i, a in enumerate(sheet): y, x = i // cols * (h + 4), i % cols * (w + 4); s[y:y + h, x:x + w] = a
    Image.fromarray(pal[s]).resize((s.shape[1] * 2, s.shape[0] * 2), 0).save(sys.argv[1].replace('.json', '.png'))
