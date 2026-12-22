"""Ambient sound made from nothing: python film/sound.py out.wav seconds wind=.5 fire=.8 crickets=.3 rain=0 surf=0 [seed=1]"""
import sys
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt

R = 48000


def band(x, lo, hi, order=2): return sosfilt(butter(order, [lo, hi], 'band', fs=R, output='sos'), x)
def wander(n, speed, rng, lo=0, hi=1): k = max(4, int(n / R * speed) + 3); return np.interp(np.linspace(0, k - 1, n), np.arange(k), rng.uniform(lo, hi, k))


def wind(n, g): return band(g.standard_normal(n), 90, 480) * wander(n, .8, g, .3, 1) * 1.6 + band(g.standard_normal(n), 500, 1400) * wander(n, .6, g, 0, .35)
def rain(n, g): return band(g.standard_normal(n), 900, 9000) * .5
def surf(n, g): t = np.arange(n) / R; return band(g.standard_normal(n), 120, 2200) * (.25 + .75 * np.clip(np.sin(t * .75 + g.uniform(0, 6)), 0, 1) ** 1.5)


def fire(n, g):
    out = band(g.standard_normal(n), 60, 380) * wander(n, 7, g, .35, 1) * 1.1                    # the low roar
    for at in np.cumsum(g.exponential(.09, int(n / R / .09))):                                  # and the cracks
        i, d = int(at * R), int(R * g.uniform(.002, .014)); loud = min(1.6, g.pareto(2.2) * .22)
        if i + d * 6 >= n: break
        m = d * 6; out[i:i + m] += band(g.standard_normal(m), g.uniform(700, 1800), g.uniform(3500, 9000)) * np.exp(-np.arange(m) / d) * loud * 3
    return out


def crickets(n, g):
    t, out = np.arange(n) / R, np.zeros(n)
    for _ in range(4):
        f, rate, ph = g.uniform(4100, 5000), g.uniform(.9, 1.7), g.uniform(0, 6)
        out += np.sin(2 * np.pi * f * t) * (np.sin(2 * np.pi * g.uniform(24, 32) * t) > .1) * (np.sin(2 * np.pi * rate * t + ph) > .25) * g.uniform(.05, .16)
    return sosfilt(butter(2, 7000, fs=R, output='sos'), out)


if __name__ == '__main__':
    n, opts = int(float(sys.argv[2]) * R), dict(a.split('=') for a in sys.argv[3:]); seed = int(opts.pop('seed', 1)); two = []
    for side in (0, 1):                                                                            # each ear its own, over a shared middle
        mix = np.zeros(n)
        for k, v in opts.items(): a, b = (globals()[k](n, np.random.default_rng(seed + 100 * s)) for s in (0, side + 1)); mix += float(v) * (.75 * a + .4 * b)
        two.append(mix)
    x = np.stack(two, 1); x *= .5 / max(1e-6, np.percentile(np.abs(x), 99.9)); x = np.tanh(x * 1.2); f = int(.4 * R); x[:f] *= np.linspace(0, 1, f)[:, None]; x[-f:] *= np.linspace(1, 0, f)[:, None]
    wavfile.write(sys.argv[1], R, (x * 32000).astype(np.int16))
