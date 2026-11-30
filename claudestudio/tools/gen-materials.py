# Materials Claude Studio draws itself (no CC0 set fits): written to assets/materials/<Material>/ in the same form as
# tools/bake-materials.py (albedo greyscale, 0.5 = the part's Color; OpenGL normal; ORM).
# usage: python3 tools/gen-materials.py
#   CrackedLava: dark rock plates (Voronoi cells, tileable) parted by bright cracks; the cracks sit low, the plates are
#   rough and the cracks smoother. (ambientCG's lava sets are flowing lava, not cracked plates.)
import os, json
import numpy as np
from PIL import Image

N = 512
out = os.path.join(os.path.dirname(__file__), '..', 'assets', 'materials')
rng = np.random.default_rng(11)
enc = lambda g: np.where(g <= 0.0031308, g * 12.92, 1.055 * np.clip(g, 0, None) ** (1 / 2.4) - 0.055)

def voronoi(cells):
    """F1 and F2 distances (in cell units) to jittered points on a torus, so the result tiles."""
    pts = (np.stack(np.meshgrid(np.arange(cells), np.arange(cells), indexing='ij'), -1).reshape(-1, 2) + rng.uniform(0.15, 0.85, (cells * cells, 2)))
    y, x = np.mgrid[0:N, 0:N] / N * cells
    f1 = np.full((N, N), 1e9); f2 = np.full((N, N), 1e9)
    for py, px in pts:
        dy = np.abs(y - py); dy = np.minimum(dy, cells - dy)
        dx = np.abs(x - px); dx = np.minimum(dx, cells - dx)
        d = np.sqrt(dx * dx + dy * dy)
        f2 = np.where(d < f1, f1, np.minimum(f2, d)); f1 = np.minimum(f1, d)
    return f1, f2

def noise(octaves=5):
    """Tileable value noise, summed octaves, 0..1."""
    acc = np.zeros((N, N)); amp = 1; tot = 0
    for o in range(octaves):
        g = 4 * 2 ** o
        grid = np.tile(rng.random((g, g)), (3, 3)) # periodic: upsample a 3 x 3 tiling, keep the middle, so it tiles
        img = Image.fromarray((grid * 255).astype(np.uint8), 'L')
        big = np.asarray(img.resize((3 * N, 3 * N), Image.BICUBIC)).astype(np.float64)[N:2 * N, N:2 * N] / 255
        acc += amp * big; tot += amp; amp *= 0.5
    acc /= tot
    return (acc - acc.min()) / (acc.max() - acc.min())

def crackedlava():
    f1, f2 = voronoi(7)
    edge = f2 - f1                       # 0 on a crack
    n = noise()
    crack = np.clip(1 - edge / (0.07 + 0.05 * n), 0, 1) ** 1.5   # 1 in the crack, soft edges, uneven width
    plate = 0.16 + 0.14 * n + 0.05 * np.clip(f1, 0, 1)           # dark, mottled
    v = plate * (1 - crack) + 1.6 * crack                         # bright cracks (clip above 1 after / 2)
    v = v / v.mean()
    alb = enc(np.clip(v / 2, 0, 1))
    h = (1 - crack) * (0.6 + 0.4 * n)                             # plates high, cracks low
    gy, gx = np.gradient(np.pad(h, 1, mode='wrap'))
    gx, gy = gx[1:-1, 1:-1], gy[1:-1, 1:-1]
    s = 6.0
    nx, ny, nz = -gx * s, gy * s, np.ones_like(h)                 # OpenGL: +Y up
    l = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([nx / l, ny / l, nz / l], -1) * 0.5 + 0.5
    rough = np.clip(0.85 - 0.45 * crack + 0.08 * (n - 0.5), 0.02, 1)
    ao = np.clip(1 - 0.55 * crack, 0, 1)
    d = os.path.join(out, 'CrackedLava'); os.makedirs(d, exist_ok=True)
    Image.fromarray((alb * 255 + 0.5).astype(np.uint8), 'L').convert('RGB').save(f'{d}/albedo.jpg', quality=88)
    Image.fromarray((nrm * 255 + 0.5).astype(np.uint8), 'RGB').save(f'{d}/normal.jpg', quality=92)
    Image.merge('RGB', [Image.fromarray((c * 255 + 0.5).astype(np.uint8), 'L') for c in (ao, rough, np.zeros_like(h))]).save(f'{d}/orm.jpg', quality=92)
    return {'source': 'generated (tools/gen-materials.py)', 'metal': False, 'roughness': round(float(rough.mean()), 3), 'clipped': round(float((v / 2 > 1).mean()), 4)}

meta_path = os.path.join(out, 'meta.json')
meta = json.load(open(meta_path))
meta['CrackedLava'] = crackedlava()
json.dump(meta, open(meta_path, 'w'), indent=1)
print('generated CrackedLava', meta['CrackedLava'])
