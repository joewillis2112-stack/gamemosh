"""Baked numbers to small files a page can load: .cache/film/venv/bin/python world/pack.py NAME
Writes world/games/NAME/assets/: webp pictures, geo.bin (all shapes, quantised) and assets.json (what is where).
Values that aren't colours (light, directions) are stored as grey planes stacked in one picture: webp keeps brightness
sharp and smears colour, so three values in r, g and b would come back wrong."""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__)); NAME = sys.argv[1]; DIR = os.path.join(HERE, 'games', NAME); IN = os.path.join(HERE, '..', 'build', 'world', NAME); OUT = os.path.join(DIR, 'assets'); os.makedirs(OUT, exist_ok=True)
sys.path[:0] = [DIR, os.path.join(HERE, '..', 'film'), os.path.join(HERE, '..', 'film', 'films')]
npy = lambda n: np.nan_to_num(np.load(os.path.join(IN, n + '.npy')))
META, GEO = {'tex': {}, 'geo': {}}, bytearray()
u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
srgb = lambda a: np.where(a < .0031308, a * 12.92, 1.055 * np.clip(a, 0, None) ** (1 / 2.4) - .055)
cube = lambda a, top: np.clip(a / top, 0, 1) ** (1 / 3)                                  # light: read back as v*v*v*top


def put(name, im, q=88, **meta): im.save(os.path.join(OUT, name + '.webp'), quality=q, method=6, **({'exact': True} if im.mode == 'RGBA' else {})); META['tex'][name] = dict(w=im.width, h=im.height, **meta)
def half(a, n): return a.reshape(a.shape[0] // n, n, a.shape[1] // n, n, *a.shape[2:]).mean((1, 3)) if n > 1 else a
def planes(name, ps, q=90, **meta): put(name, Image.fromarray(np.vstack([u8(p) for p in ps])), q, planes=len(ps), **meta)


def grow(a, times=10):
    """Fills the empty gaps between pieces from their edges, so small mips don't pull black in."""
    empty = a.reshape(*a.shape[:2], -1).sum(2) <= 1e-6
    for _ in range(times):
        if not empty.any(): break
        s, c = np.zeros_like(a), np.zeros(a.shape[:2])
        for d in ((0, 1), (0, -1), (1, 0), (1, -0 - 1)): r = np.roll(a, d[1], d[0]); k = ~np.roll(empty, d[1], d[0]); s += r * (k[..., None] if a.ndim == 3 else k); c += k
        fill = empty & (c > 0); a = a.copy(); a[fill] = (s[fill].T / c[fill]).T; empty &= ~fill
    return a


def quiet(a, r=1.0):
    """Takes the speckle of a short bake out of light, keeping edges: a small median, then a slight blur."""
    b = np.clip(a, 0, 40) ** (1 / 3); top = max(1e-6, b.max()); i = Image.fromarray((b / top * 65535 / 257).astype(np.uint8)); m = np.asarray(i.filter(ImageFilter.MedianFilter(3)), float) / 255 * top
    lone = np.abs(b - m) > .12 * (m + .05); b = np.where(lone, m, b)
    p = np.pad(b, 1, 'edge'); s = sum(p[1 + j:p.shape[0] - 1 + j, 1 + k:p.shape[1] - 1 + k] * w for j, k, w in ((0, 0, 4), (0, 1, 2), (0, -1, 2), (1, 0, 2), (-1, 0, 2), (1, 1, 1), (1, -1, 1), (-1, 1, 1), (-1, -1, 1))) / 16
    return (b * (1 - .5 * r) + s * .5 * r) ** 3


def shape(name, file, extra=None):
    d = np.load(os.path.join(IN, file + '.npz')); pos, nor, uv, idx = d['pos'], d['nor'], d['uv'], d['idx']
    ok = np.isfinite(pos).all(1) & np.isfinite(nor).all(1) & np.isfinite(uv).all(1); tri = idx.reshape(-1, 3); idx = tri[ok[tri].all(1)].reshape(-1)
    lo, hi = pos[ok].min(0), pos[ok].max(0); e = {'lo': lo.tolist(), 'size': (hi - lo).tolist(), 'n': len(pos), 'tris': len(idx) // 3}
    def add(k, a):
        while len(GEO) % 4: GEO.append(0)
        e[k] = [len(GEO), a.dtype.name, a.shape[1] if a.ndim > 1 else 1]; GEO.extend(a.tobytes())
    add('pos', np.pad(np.round(np.clip((pos - lo) / np.maximum(hi - lo, 1e-6), 0, 1) * 65535), ((0, 0), (0, 1))).astype(np.uint16)); add('nor', np.pad(np.round(nor * 127), ((0, 0), (0, 1))).astype(np.int8)); add('uv', np.round(np.clip(uv, 0, 1) * 65535).astype(np.uint16))
    if extra is not None: add('mat', np.pad(u8(extra(uv)), ((0, 0), (0, 2))))
    add('idx', idx.astype(np.uint32 if len(pos) > 65535 else np.uint16)); META['geo'][name] = e


# the set
surface = npy('set_surface'); n = surface.shape[0]; take = lambda uv: surface[np.clip(((1 - uv[:, 1]) * n).astype(int), 0, n - 1), np.clip((uv[:, 0] * n).astype(int), 0, n - 1)][:, 1:3] * [1, 1]
def mats(uv): m = take(uv).copy(); m[m[:, 1] < .1, 1] = 0; return m                         # scans carry a token glow that isn't one
shape('set', 'set', mats)
color = grow(npy('set_color')); put('set_color', Image.fromarray(u8(srgb(color))), 86)
nr = grow(npy('set_normal')); planes('set_surface', [nr[..., 0], nr[..., 1], nr[..., 2], grow(surface[..., 0])], 78)
for w in ('set', 'ground'):
    L = [npy(f'{w}_light_{g}') for g in ('sky', 'fire', 'wagon')]; tops = [.6, 1.6, 1.2]
    soft = lambda a, t: a / (1 + a / t)                                                              # right beside a lamp: rolls off, not bleached
    v = [L[0].mean(2), soft(L[1][..., 0], 2.0), soft(L[2][..., 0], 2.0)]; planes(w + '_light', [cube(quiet(grow(a) if w == 'set' else a), t) for a, t in zip(v, tops)], 90, tops=tops)
    if w == 'ground': META['sky'] = (L[0].reshape(-1, 3).mean(0) / L[0].mean()).tolist()
# the ground
import place
h = half(npy('ground_height'), 2); lo, hi = float(h.min()), float(h.max())
while len(GEO) % 4: GEO.append(0)
META['ground'] = dict(size=place.SIZE, n=h.shape[0], lo=lo, hi=hi, at=len(GEO)); GEO.extend(np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16).tobytes())      # north row first
put('ground_grass', Image.fromarray(u8(half(npy('ground_grass'), 2))), 90)
from studio import CACHE
g = os.path.join(CACHE, 'grass_path_2'); pick = lambda k: Image.open(sorted(os.path.join(g, f) for f in os.listdir(g) if f.startswith(k) and '_1k' in f)[0]).resize((1024, 1024), Image.LANCZOS)
tint = np.array([.95, .74, .52]) * .42; c = np.asarray(pick('diffuse').convert('RGB'), float) / 255; lin = np.where(c < .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4) * tint; put('ground_color', Image.fromarray(u8(srgb(lin * 1.6))), 84, gain=1 / 1.6)
d = np.asarray(pick('displacement').convert('F'), float); d = (d - d.min()) / (d.max() - d.min()); k = 1024 / 2.6 * .05; nx, ny = (np.roll(d, 1, 1) - np.roll(d, -1, 1)) * k / 2, (np.roll(d, -1, 0) - np.roll(d, 1, 0)) * k / 2; z = 1 / np.sqrt(1 + nx ** 2 + ny ** 2)
planes('ground_surface', [nx * z * .5 + .5, ny * z * .5 + .5, np.asarray(pick('rough').convert('L'), float) / 255, d], 86)
# beyond, and the flame
for s in ('dusk', 'dark'):
    p = npy('pano_' + s); top = float(np.percentile(p, 99.95)); put('pano_' + s, Image.fromarray(u8(cube(p, top))), 90, top=top, lo=-7, hi=90)
f = npy('flame'); N, fh, fw, _ = f.shape; sheet = f.reshape(8, 8, fh, fw, 3).transpose(0, 2, 1, 3, 4).reshape(8 * fh, 8 * fw, 3); top = float(np.percentile(f, 99.9)); put('flame', Image.fromarray(u8(np.sqrt(np.clip(sheet / top, 0, 1)))), 84, top=top, wide=1.35 * fw / fh, tall=1.35)
# loose things
parts = json.load(open(os.path.join(IN, 'parts.json'))); find = lambda n, k: next(f for m, i, f in parts[n] if k in i)
for i in range(3): shape(f'stick{i}', f'stick{i}')
put('stick_color', Image.open(find('stick', '_diff')).convert('RGB').resize((512, 512), Image.LANCZOS), 84)
shape('lantern', 'lantern'); put('lantern_color', Image.open(find('lantern', '_diff')).convert('RGB').resize((1024, 1024), Image.LANCZOS), 86)
planes('lantern_surface', [np.asarray(Image.open(find('lantern', k)).convert('L').resize((512, 512), Image.LANCZOS), float) / 255 for k in ('roughness', 'metallic')], 86)
META['place'] = {k: getattr(place, k) for k in ('SIZE', 'EXPOSURE')}; META['place'].update(getattr(place, 'GAME', {}))
open(os.path.join(OUT, 'geo.bin'), 'wb').write(GEO); json.dump(META, open(os.path.join(OUT, 'assets.json'), 'w'))
for f in sorted(os.listdir(OUT)): print(f'{os.path.getsize(os.path.join(OUT, f)) / 1024:7.0f} KB  {f}')
