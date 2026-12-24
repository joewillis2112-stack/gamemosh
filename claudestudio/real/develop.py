"""Turns a render's raw light into what a camera would have written: develop(light, ...) -> 8-bit picture. Order matters, and is the order in a camera:
lens (soft, a little glare, colours a hair apart at the edges, darker corners) -> sensor (photon grain, clipping) -> the camera's own cooking (colour noise smeared away, sharpening, tone curve) -> JPEG.
light: height x width x 3, linear, from an EXR. width: the size it will be SEEN at; always give it, so the grain survives. ev: stops brighter. iso: grain (100 clean, 800 a dim room, 3200 a phone at night). room: how bright the light can get before it clips, where .18 is middle grey (2.2 is about 3.6 stops over; white china should land near 200, not 245). Every number is per 1000 pixels of width, so sizes match."""
import io
import numpy as np
from scipy.ndimage import gaussian_filter, zoom


def _blur(a, s): return gaussian_filter(a, (s, s, 0))


def _spread(a, k):  # scales one colour about the middle by a hair
    h, w = a.shape; y, x = np.mgrid[0:h, 0:w].astype(float); y, x = (y - h / 2) * k + h / 2, (x - w / 2) * k + w / 2; from scipy.ndimage import map_coordinates; return map_coordinates(a, [y, x], order=1, mode='nearest')


# Cameras people really own. Pass camera='phone' and so on; anything given by hand wins.
CAMERAS = dict(
    slr=dict(),                                                                                                       # a good camera in careful hands: the look that gave round two away
    phone=dict(iso=1000, soft=.75, sharpen=1.5, halo=1.5, smear=.55, room=1.35, contrast=1.08, colour=1.08, corners=.25, black=.02, jpeg=84),        # small sensor: noise, then software that wipes it into smears and sharpens the edges back
    compact=dict(iso=800, soft=.7, sharpen=1.15, halo=1.3, smear=.25, room=1.15, contrast=1.15, colour=1.05, fringe=.8, corners=.55, black=.015, jpeg=86),      # a pocket camera: clips early, coloured edges
    old=dict(iso=1600, soft=.85, sharpen=.9, halo=1.2, smear=.1, room=1.05, contrast=1.1, colour=.95, fringe=1.0, corners=.6, black=.03, jpeg=78))


def camera(kind, light, **own): return develop(light, **{**CAMERAS[kind], **own})


def develop(light, width=0, halo=.9, smear=0.0, ev=0.0, iso=400, warm=0.0, soft=.45, glare=.035, fringe=.35, corners=.35, black=.012, contrast=1.0, colour=1.0, sharpen=.55, room=2.2, seed=0, jpeg=90):
    a = np.maximum(np.asarray(light, float)[..., :3], 0) * 2 ** ev; h, w = a.shape[:2]; u = w / 1000; g = np.random.default_rng(seed)
    if width and width < w:  # shrink the light, not the picture: grain added first and shrunk after is averaged away, and the smooth parts come out like glass (the user saw it at once)
        from PIL import Image; H = round(h * width / w); a = np.stack([np.asarray(Image.fromarray(a[..., c].astype(np.float32)).resize((int(width), H), Image.BOX if w % width == 0 else Image.LANCZOS), float) for c in range(3)], 2); a = np.maximum(a, 0); h, w = a.shape[:2]; u = w / 1000
    a *= [2 ** (warm * .25), 1, 2 ** (-warm * .35)]
    # the lens
    a = a * (1 - glare) + glare * (.6 * _blur(np.minimum(a, 40), 9 * u) + .4 * _blur(np.minimum(a, 40), 60 * u)); a = _blur(a, soft * u)
    if fringe: a[..., 0], a[..., 2] = _spread(a[..., 0], 1 - fringe / 1000), _spread(a[..., 2], 1 + fringe / 1000)
    y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]; r2 = (x * x + (y * h / w) ** 2) / (1 + (h / w) ** 2); a *= (2 ** (-corners * r2 * (1 + .5 * r2)))[..., None]
    # the sensor: light comes in lumps (grain grows with the root of the light), plus a floor of its own; blue is the noisiest once white is balanced
    full = 24000 * 100 / iso; gain = np.array([1.25, 1.0, 1.55]); e = np.minimum(a, room) * full / gain; e = e + np.sqrt(np.maximum(e, 0)) * g.normal(size=a.shape) + (2.2 + .004 * iso ** .8) * g.normal(size=a.shape); n = np.minimum(e * gain / full, room)
    # neighbours share what they saw (each pixel has one colour of its own), and the camera wipes colour noise harder than grain
    n = _blur(n, .45 * max(1, u * .8)); l = n @ [.25, .6, .15]; c = n - l[..., None]; c = _blur(c, 1.1 * u); 
    if smear:  # noise reduction: where there is little going on, detail and noise go together
        q = gaussian_filter(l, 1.3 * u); act = np.sqrt(np.maximum(gaussian_filter((l - q) ** 2, 2.5 * u), 0)) / (q + .02); k = smear / (1 + (act / .07) ** 2); l = l * (1 - k) + q * k
    l = l + sharpen * np.clip(l - gaussian_filter(l, halo * u), -.12, .12); n = np.maximum(l[..., None] + c, 0)
    # tone: middle grey stays put, bright parts roll off a little and then clip, darks sink but never to nothing
    t = np.log2(np.maximum(n, 1e-5) / .18); s = 1 / (1 + np.exp(-(t * .80 * contrast + .02))); lo, hi = (1 / (1 + np.exp(-(np.log2(v / .18) * .80 * contrast + .02))) for v in (.0012, room)); s = np.clip((s - lo) / (hi - lo), 0, 1); mid = (1 / (1 + np.exp(-.02)) - lo) / (hi - lo); s = s ** (np.log(.46) / np.log(mid)); s = black + (1 - black) * s
    m = s @ [.3, .59, .11]; s = m[..., None] + (s - m[..., None]) * colour * (1 - .35 * np.clip((m - .8) / .2, 0, 1))[..., None]; p = (np.clip(s, 0, 1) * 255 + g.random(s.shape) * .9).astype(np.uint8)
    if not jpeg: return p
    from PIL import Image; b = io.BytesIO(); Image.fromarray(p).save(b, 'JPEG', quality=jpeg, subsampling=2); return np.asarray(Image.open(b))
