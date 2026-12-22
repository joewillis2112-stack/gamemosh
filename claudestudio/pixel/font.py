"""Pixel typefaces to bit fonts: python pixel/font.py out.json name=file.ttf ...   (needs PIL, fonttools)
Finds the size at which one font pixel is one screen pixel, so nothing is blurred or guessed.
Each glyph is [advance, left, rows as numbers from the top of the line]."""
import json, math, sys
from functools import reduce
import numpy as np
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont

CHARS = ''.join(map(chr, range(32, 127))) + '·—’…°×é'


def bake(path, chars=CHARS):
    t = TTFont(path); cmap, gs, em = t.getBestCmap(), t.getGlyphSet(), t['head'].unitsPerEm
    xs = []
    for c in 'HEFLTilnmxz':
        p = RecordingPen(); gs[cmap[ord(c)]].draw(p)
        xs += [round(q[1]) for _, pts in p.value for q in pts if q]
    unit = reduce(math.gcd, [abs(a - b) for a in xs for b in xs if abs(a - b) > 4])
    K = 8                                                                    # drawn 8 times too large, read at pixel centres
    f = ImageFont.truetype(path, em / unit * K)
    asc, desc = f.getmetrics(); hm = t['hmtx']; glyphs, top, bottom = {}, 99, 0
    for c in chars:
        if ord(c) not in cmap: continue
        im = Image.new('L', (60 * K, 60 * K)); ImageDraw.Draw(im).text((10 * K, 40 * K), c, font=f, fill=255, anchor='ls')
        a = np.asarray(im)[K // 2::K, K // 2::K] > 127; ys, x = np.where(a)
        w = round(hm[cmap[ord(c)]][0] / unit)
        if len(ys): top, bottom = min(top, ys.min()), max(bottom, ys.max())
        glyphs[c] = (w, a, (x.min(), x.max()) if len(x) else (10, 9))
    out = {}
    for c, (w, a, (x0, x1)) in glyphs.items():
        out[c] = [w, int(x0 - 10), int(x1 - x0 + 1)] + [int(''.join('1' if v else '0' for v in r[x0:x1 + 1]) or '0', 2) for r in a[top:bottom + 1]]
    return dict(h=int(bottom - top + 1), base=int(39 - top), unit=unit, em=em, g=out)


if __name__ == '__main__':
    fonts = {k: bake(v) for k, v in (a.split('=') for a in sys.argv[2:])}
    json.dump(fonts, open(sys.argv[1], 'w'), separators=(',', ':'), ensure_ascii=False)
    im = Image.new('1', (380, 34 * len(fonts))); y = 3
    for n, f in fonts.items():
        x = 3
        for c in f'{n} {f["h"]}: The Long Dusk. You lost a wheel & 12 oil!':
            g = f['g'].get(c)
            if not g: continue
            for r, bits in enumerate(g[3:]):
                for i in range(g[2]):
                    if bits >> (g[2] - 1 - i) & 1 and 0 <= x + g[1] + i < 380: im.putpixel((x + g[1] + i, y + r), 1)
            x += g[0]
        print(n, 'line', f['h'], 'unit', f['unit'], 'of', f['em']); y += f['h'] + 5
    im.crop((0, 0, 380, y)).resize((1140, y * 3), 0).save(sys.argv[1].replace('.json', '.png'))
