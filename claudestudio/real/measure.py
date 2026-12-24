"""Where a picture sits among real photographs: python real/measure.py picture.png [more.png ...] [--of table,room]
Prints each number and the share of real photographs below it. Near 0 or 100 means few real pictures look like that: a place to look, not a verdict."""
import glob, json, os, sys
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
from scipy.ndimage import gaussian_filter, sobel, uniform_filter
HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.normpath(os.path.join(HERE, '..', '..', '.cache', 'real'))
SAY = dict(black='darkest tone (1st percentile), 0-255', white='brightest tone (99th percentile)', middle='median tone', clipped='% of pixels blown to pure white', crushed='% of pixels pure black', colour='median saturation, 0-1', loud='saturation of the most colourful 2%', grain='grain in the calmest patches (levels); wood or cloth does not count', grain_dark='the same in the dark', grain_colour='colour share of the grain', edge='sharpest edges: width in pixels at 1280 wide', detail='fine detail against coarse (spectrum slope; real scenes about -1.0 to -1.4)', flat='% of the picture with no texture at all', busy='uneven detail: how much sharpness varies across the picture')


def numbers(path):
    im = Image.open(path).convert('RGB'); k = 1280 / im.width
    if abs(k - 1) > .02: im = im.resize((1280, round(im.height * k)), Image.LANCZOS)
    a = np.asarray(im, float); y = a @ [.299, .587, .114]; mx, mn = a.max(2), a.min(2); sat = (mx - mn) / np.maximum(mx, 8); o = {}
    o['black'], o['middle'], o['white'] = np.percentile(y, [1, 50, 99]); o['clipped'] = 100 * (mn >= 253).mean(); o['crushed'] = 100 * (mx <= 3).mean(); o['colour'] = np.median(sat); o['loud'] = np.percentile(sat[mx > 40], 98) if (mx > 40).any() else 0
    hi = y - gaussian_filter(y, 1.2); base = gaussian_filter(y, 4); g = np.hypot(sobel(base, 0), sobel(base, 1)); s = np.sqrt(np.maximum(uniform_filter(hi ** 2, 9), 0)); smooth = (g < np.percentile(g, 30)) & (y > 6) & (y < 248); o['grain'] = np.median(s[smooth]) if smooth.sum() > 500 else np.nan
    n = 24; H, W = y.shape; P = lambda z: z[:H // n * n, :W // n * n].reshape(H // n, n, W // n, n).swapaxes(1, 2).reshape(-1, n * n); m = P(y).mean(1); ok = (m > 12) & (m < 236) & (P(a.max(2)).max(1) < 252); rough = np.sqrt((P(hi) ** 2).mean(1)); wide = P(gaussian_filter(y, 2) - gaussian_filter(y, 7)).std(1); cb = a[..., 2] - y; hc = P(cb - gaussian_filter(cb, 1.2)).std(1)
    if ok.sum() > 40: calm = ok & (wide <= np.percentile(wide[ok], 8)); o['grain'] = np.median(rough[calm]); o['grain_colour'] = np.median(hc[calm]) / max(.05, o['grain']); d = ok & (m < 70); o['grain_dark'] = np.median(rough[d & (wide <= np.percentile(wide[d], 10))]) if d.sum() > 40 else np.nan
    else: o['grain'] = o['grain_colour'] = o['grain_dark'] = np.nan
    gx = np.abs(np.diff(y, axis=1)); r = np.abs(y[:, 8:] - y[:, :-8]); m = gx[:, 4:-3]; big = r > np.percentile(r, 99.5); o['edge'] = np.percentile(r[big] / np.maximum(m[big], .5), 10); o['flat'] = 100 * (s < .35).mean()
    n = min(y.shape) // 2 * 2; c = y[(y.shape[0] - n) // 2:, (y.shape[1] - n) // 2:][:n, :n]; w = np.hanning(n); F = np.abs(np.fft.fftshift(np.fft.fft2((c - c.mean()) * w[:, None] * w))); q = np.hypot(*np.indices((n, n)) - n // 2).astype(int); rad = np.bincount(q.ravel(), F.ravel()) / np.bincount(q.ravel()); f = np.arange(8, int(n * .35)); o['detail'] = np.polyfit(np.log(f), np.log(rad[f]), 1)[0]
    t = np.log(uniform_filter(hi ** 2, 65)[32::64, 32::64] + .05); o['busy'] = t.std(); return {k: round(float(v), 3) for k, v in o.items()}


def book(subjects=None):
    p = os.path.join(CACHE, 'numbers.json'); B = json.load(open(p)) if os.path.exists(p) else {}; files = [f for f in glob.glob(os.path.join(CACHE, '*', '*.jpg')) if 'unsplash' not in f]; todo = [f for f in files if os.path.relpath(f, CACHE) not in B]
    if todo:
        with ProcessPoolExecutor(4) as ex: B.update(zip((os.path.relpath(f, CACHE) for f in todo), ex.map(numbers, todo, chunksize=8)))
        json.dump(B, open(p, 'w'))
    return [v for k, v in B.items() if not subjects or k.split(os.sep)[0] in subjects]


if __name__ == '__main__':
    a = sys.argv[1:]; of = a[a.index('--of') + 1].split(',') if '--of' in a else None; pics = [x for i, x in enumerate(a) if x != '--of' and (not i or a[i - 1] != '--of')]; real = book(of); mine = [numbers(p) for p in pics]
    print(f'{len(real)} real photographs' + (f' of {", ".join(of)}' if of else '')); print(' ' * 13 + '   real: 10%    50%    90%  ' + ''.join(f'{os.path.basename(p)[-15:]:>17s}' for p in pics))
    for k in SAY:
        v = np.array([r[k] for r in real if r[k] == r[k]]); lo, md, hi = np.percentile(v, [10, 50, 90]); print(f'{k:13s}{lo:12.2f} {md:6.2f} {hi:6.2f}  ' + ''.join((f"{m[k]:9.2f} {100 * (v < m[k]).mean():4.0f}%{'!' if not 5 < 100 * (v < m[k]).mean() + 50 * (v == m[k]).mean() < 95 else ' '} " if m[k] == m[k] else '             -   ') for m in mine))
    print('\n'.join(f'  {k}: {SAY[k]}' for k in SAY) if '--help' in a else '(! = fewer than 1 real picture in 20 is this far out)')
