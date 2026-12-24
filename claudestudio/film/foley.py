"""Sound for a film with something alive in it: python film/foley.py film/films/x.py out.wav
The film gives `sound(film)` -> (beds, cues). Beds are sound.py's (wind=.4 ...), each a number or keys [(second, level), ...].
Cues: dict(at=second, clip=name, gain=, pan=-1..1, rate=pitch, far=0..1 (muffled, with air round it), take=(from, to) seconds, fade=(in, out)).
Speech: dict(at=second, say='You came back.', voice='bm_george', speed=.9, ...); the same words give the mouth its shapes (voice/voice.py).
Clips are free recordings (CC0, fetched once) or made here: see CLIPS and the functions below."""
import importlib.util, math, os, subprocess, sys, urllib.request
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, sosfilt
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, 'films')]
import bpy  # (first: it brings mathutils)
import sound as beds_
R = 48000; CACHE = os.path.join(HERE, '..', '..', '.cache', 'film', 'sounds'); FS = 'https://cdn.freesound.org/previews/'
CLIPS = {  # name: (file, from, to) in seconds; all CC0 on freesound.org
    'mule out': ('832/832102_15895934', .02, .84), 'mule in': ('832/832102_15895934', 1.05, 2.42), 'mule out 2': ('832/832102_15895934', 2.62, 4.22),          # "Mules - Mule Breaths, Close Perspective"
    'blow': ('531/531429_2061858', .12, .84), 'puff': ('726/726216_14889307', 19.98, 20.62),                                                                    # a horse's fluttering snort; a donkey's
    'bray': ('868/868304_15895934', 0, 2.9), 'grass': ('479/479778_2524442', 1, 19)}                                                                            # "Mule; Neigh and Short Bray"; horses in tall grass
band = beds_.band


def clip(name):
    f, a, b = CLIPS[name]; p = os.path.join(CACHE, f.replace('/', '_') + '.mp3')
    if not os.path.exists(p) or not os.path.getsize(p): os.makedirs(CACHE, exist_ok=True); got = urllib.request.urlopen(urllib.request.Request(FS + f + '-hq.mp3', headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).read(); open(p, 'wb').write(got)
    x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-i', p, '-t', str(b - a), '-ac', '1', '-ar', str(R), '-f', 'f32le', '-'], capture_output=True).stdout, np.float32).astype(float); return x / max(1e-6, np.percentile(np.abs(x), 99.5))


HOOF = 6.5  # how much of the hoof's edge: a phone cannot play the thud under it


def hoof(g, hard=.4):
    """A hoof on dry ground: the weight, the edge, and the grit it turns over."""
    n = int(.34 * R); t = np.arange(n) / R; f = g.uniform(62, 78); low = np.sin(2 * np.pi * (f * t + 26 * (1 - np.exp(-t * 34)) / 34 * 3)) * np.exp(-t * 24); edge = band(g.standard_normal(n), 260, 1500) * np.exp(-t * 75) * (.5 + hard); heel = np.roll(edge, int(.038 * R)) * .55; heel[:int(.038 * R)] = 0; grit = band(g.standard_normal(n), 1800, 7500) * (g.random(n) < .012) * 9 * np.exp(-np.maximum(t - .03, 0) * 15); return (low * .9 + (edge + heel) * HOOF + sosfilt(butter(1, 7000, fs=R, output='sos'), grit) * .55) * .8


def swish(g, long=.42):
    """Grass dragged aside by a leg: a slice of the real thing, shaped."""
    x = clip('grass'); n = int(long * R); i = g.integers(0, len(x) - n); return band(x[i:i + n], 700, 9000) * np.sin(np.linspace(0, math.pi, n)) ** 1.5


def creak(g, long=.22): n = int(long * R); t = np.arange(n) / R; f = g.uniform(210, 340); saw = ((t * f * (1 + .25 * np.sin(t * 19))) % 1 - .5); return band(saw * (g.random(n) < .5), 500, 3200) * np.sin(np.linspace(0, math.pi, n)) ** 2
def twig(g): n = int(.12 * R); t = np.arange(n) / R; return band(g.standard_normal(n), 900, 6500) * (np.exp(-t * 160) + .5 * np.exp(-np.abs(t - .021) * 300)) * 1.5
def flap(g): n = int(.09 * R); return band(g.standard_normal(n), 150, 1200) * np.sin(np.linspace(0, math.pi, n)) ** 3
def dark(g, long=6.0):
    """Something low that comes up slowly. The weight is under 60 Hz; the two voices above it, not quite in tune, are what a phone can play."""
    n = int(long * R); t = np.arange(n) / R; e = np.clip(t / (long * .55), 0, 1) ** 2; ph = 2 * np.pi * np.cumsum(np.interp(t, [0, long], [55, 41])) / R; low = np.sin(ph) + .5 * np.sin(ph * 1.497 + .4 * np.sin(t * 2.2)) + .25 * np.sin(ph * 2.01); up = 2 * np.pi * np.cumsum(np.interp(t, [0, long], [330, 311])) / R; voice = np.sin(up) + np.sin(up * 1.0061 + 1) + .5 * np.sin(up * 1.498) + .35 * np.sin(up * 2.004 + .5); return (low * .6 + voice * .30 * (1 + .3 * np.sin(t * 5.1))) * e


def musicbox(notes, bpm, start=0.0, slow=0.0, stop=1e9):
    """notes: 'a4 - c5 .' in eighths. slow: how much each note lags the last. Runs down and quits at `stop`."""
    names = dict(c=0, d=2, e=4, f=5, g=7, a=9, b=11); out, t, gap = np.zeros(int((stop + 3) * R)) if stop < 1e8 else np.zeros(60 * R), start, 30 / bpm
    for k in range(400):
        n = notes.split()[k % len(notes.split())]
        if t > stop: break
        if n not in '-.':
            sag = 1 - .05 * min(1, max(0, (gap / (30 / bpm) - 1) / 1.6)); f = 880 * 2 ** ((names[n[0]] + ('#' in n) + 12 * (int(n[-1]) + 1) - 69) / 12) * sag; m = int(2.0 * R); u = np.arange(m) / R; x = np.sin(2 * np.pi * f * u) * np.exp(-u * 3.2) + .22 * np.sin(2 * np.pi * f * 3.01 * u) * np.exp(-u * 11) + .14 * np.sin(2 * np.pi * f * 5.43 * u) * np.exp(-u * 40); i = int(t * R); m = min(m, len(out) - i); out[i:i + m] += x[:m]
        t += gap; gap *= 1 + slow
    return out


def air(x, far, g):  # distance: the top goes first, then the ground and the hills answer
    if far <= 0: return x
    y = sosfilt(butter(1, 16000 * (1 - far) ** 2 + 700, fs=R, output='sos'), x); n = int(.9 * R); ir = band(g.standard_normal(n), 200, 2600) * np.exp(-np.arange(n) / R * 7) * .02; wet = np.convolve(y, ir) if len(y) < 4 * R else np.fft.irfft(np.fft.rfft(y, len(y) + n) * np.fft.rfft(ir, len(y) + n)); out = np.zeros(len(y) + n); out[:len(y)] = y * (1 - .5 * far); out[:len(wet)] += wet[:len(out)] * far * 2; return out


def said(c):
    sys.path.insert(0, os.path.join(HERE, '..', 'voice')); import voice
    v = voice.line(c['say'], c.get('voice', 'am_michael'), c.get('speed', 1.0)); x = v['wave']; n = int(len(x) * R / v['rate']); return np.interp(np.arange(n) * v['rate'] / R, np.arange(len(x)), x) / max(1e-6, np.percentile(np.abs(x), 99.5))


def mix(seconds, beds, cues, seed=1):
    n = int(seconds * R); g = np.random.default_rng(seed); L, Rr = np.zeros(n), np.zeros(n); at = np.arange(n) / R
    for k, v in beds.items():
        lv = v if np.isscalar(v) else np.interp(at, *zip(*v)); mid = getattr(beds_, k)(n, np.random.default_rng(seed))
        for ch, sd in ((L, 1), (Rr, 2)): ch += lv * (.75 * mid + .4 * getattr(beds_, k)(n, np.random.default_rng(seed + 100 * sd)))
    for c in cues:
        x = said(c) if 'say' in c else c['clip']; x = clip(x) if isinstance(x, str) and x in CLIPS else globals()[x](g) if isinstance(x, str) else np.asarray(x)
        if 'take' in c: x = x[int(c['take'][0] * R):int(c['take'][1] * R)]
        if c.get('rate', 1) != 1: x = np.interp(np.arange(0, len(x) - 1, c['rate']), np.arange(len(x)), x)
        a, b = c.get('fade', (.012, .06)); e = np.ones(len(x)); i, j = min(int(a * R), len(x) // 2), min(int(b * R), len(x) // 2); e[:i] = np.linspace(0, 1, i); e[len(x) - j:] = np.linspace(1, 0, j); x = air(x * e, c.get('far', 0), g) * c.get('gain', 1); i = int(c['at'] * R); p = (c.get('pan', 0) + 1) * math.pi / 4
        if i < 0: x, i = x[-i:], 0
        m = min(len(x), n - i)
        if m > 0: L[i:i + m] += x[:m] * math.cos(p) * 1.2; Rr[i:i + m] += x[:m] * math.sin(p) * 1.2
    y = np.stack([L, Rr], 1); y *= .55 / max(1e-6, np.percentile(np.abs(y), 99.95)); y = np.tanh(y * 1.25); f = int(.3 * R); y[:f] *= np.linspace(0, 1, f)[:, None]; y[-f:] *= np.linspace(1, 0, f)[:, None]; return y


if __name__ == '__main__':
    name = os.path.splitext(os.path.basename(sys.argv[1]))[0]; spec = importlib.util.spec_from_file_location(name, sys.argv[1]); mod = importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); secs = mod.FILM['seconds']; b, c = mod.sound(); wavfile.write(sys.argv[2], R, (mix(secs, b, c) * 32000).astype(np.int16)); print(f'{sys.argv[2]}: {secs} s, {len(c)} cues')
