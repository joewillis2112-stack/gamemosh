"""Characters that speak: free, made on this machine, with the time of every sound so a mouth can follow.
  python voice.py say "You came back." [--voice am_michael] [--speed .92] [--out line.wav]    makes the line, prints how long it is and what a listener hears
  python voice.py voices        the voices there are (a: American, b: British; f, m)
From a film or a game's build (any Python with numpy): `import voice; v = voice.line('You came back.', 'am_michael', .92)`
  v['wave'], v['rate'] the sound; v['sounds'] [[sound, from, to], ...] in seconds; voice.mouth(v, t) -> dict(open, wide, round, shut, bite, tongue), each 0 to 1
Lines are kept in .cache/voice/lines, so each is made once. The speaker is Kokoro 82M (Apache licence), the listener Whisper; about 800 MB, fetched on first use. (The half-size speaker returns broken sound for some lines.)."""
import hashlib, json, os, subprocess, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.normpath(os.path.join(HERE, '..', '..', '.cache', 'voice')); PY = os.path.join(CACHE, 'venv', 'bin', 'python')
FILES = {'kokoro.onnx': 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX-timestamped/resolve/main/onnx/model.onnx', 'voices.bin': 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin'}


def setup():
    """Its own Python, so the speech engine can't disturb Blender's."""
    if not os.path.exists(PY): subprocess.run([sys.executable, '-m', 'venv', os.path.join(CACHE, 'venv')], check=True)
    if subprocess.run([PY, '-c', 'import kokoro_onnx, faster_whisper'], capture_output=True).returncode: subprocess.run([PY, '-m', 'pip', '-q', 'install', 'kokoro-onnx==0.6.1', 'faster-whisper'], check=True)
    os.makedirs(os.path.join(CACHE, 'model'), exist_ok=True)
    for f, url in FILES.items():
        p = os.path.join(CACHE, 'model', f)
        if not os.path.exists(p): subprocess.run(['curl', '-sfL', '-o', p + '.part', url], check=True); os.replace(p + '.part', p)


def _make(text, voice, speed, out):
    import kokoro_onnx, onnxruntime as rt
    o = rt.SessionOptions(); o.intra_op_num_threads = 2; k = kokoro_onnx.Kokoro.from_session(rt.InferenceSession(os.path.join(CACHE, 'model', 'kokoro.onnx'), o, providers=['CPUExecutionProvider']), os.path.join(CACHE, 'model', 'voices.bin'))
    k.has_timings = True  # (this model calls them 'durations'; the engine looks for 'duration')
    def edges(d, n): f = np.maximum(1, np.round(d)); f[0] -= 3; f[-1] += 3; f = np.r_[0, np.cumsum(f)]; return np.round(f * n / f[-1]).astype(np.int64)
    kokoro_onnx.token_edges = edges  # the sound comes three frames (75 ms) before the model says it does; its makers take the same three off
    a, r, s = k.create_timed(text, voice, speed, lang='en-gb' if voice[0] == 'b' else 'en-us', trim=False); i = max(0, int((s[0].start - .09) * r)); loud = np.nonzero(np.abs(a) > .01 * np.abs(a).max())[0]; a = a[i:loud[-1] + int(.12 * r)]; off = i / r  # cut by the sounds' own times
    a[:60] *= np.linspace(0, 1, 60); np.savez(out, wave=a.astype(np.float32), rate=r, sounds=json.dumps([[x.phoneme, round(max(0, x.start - off), 4), round(min(len(a) / r, x.end - off), 4)] for x in s]))


def line(text, voice='am_michael', speed=1.0):
    p = os.path.join(CACHE, 'lines', hashlib.sha1(f'{voice}|{speed}|{text}'.encode()).hexdigest()[:16] + '.npz')
    if not os.path.exists(p):
        setup(); os.makedirs(os.path.dirname(p), exist_ok=True); r = subprocess.run([PY, os.path.abspath(__file__), '_make', text, voice, str(speed), p], capture_output=True, text=True)
        if r.returncode: raise RuntimeError(r.stderr[-800:])
    d = np.load(p); return dict(wave=d['wave'].astype(float), rate=int(d['rate']), sounds=json.loads(str(d['sounds'])), text=text, voice=voice)


# ---- the mouth. What each sound asks of it: (open, wide, round, shut, bite, tongue, how much it insists, how far it reaches in seconds)
V = lambda o, w=0, r=0: (o, w, r, 0, 0, 0, 1.0, .085)
SOUNDS = {**{k: V(.95) for k in 'ɑa'}, 'æ': V(.80, .45), **{k: V(.50, .1) for k in 'ʌɐ'}, 'ə': (.32, .1, 0, 0, 0, 0, .45, .06), 'ᵻ': (.28, .3, 0, 0, 0, 0, .45, .06), 'ɔ': V(.72, 0, .45), 'o': V(.52, 0, .70), 'ɛ': V(.55, .40), 'e': V(.45, .55), 'ɪ': V(.32, .50), 'i': V(.22, .90), 'ʊ': V(.32, 0, .55), 'u': V(.20, 0, .95), 'ɚ': V(.32, 0, .35), 'ɜ': V(.38, 0, .30),
    **{k: (0, .1, 0, 1, 0, 0, 6.0, .050) for k in 'pbm'}, **{k: (.10, .2, 0, 0, 1, 0, 3.5, .050) for k in 'fv'}, 'w': (.12, 0, 1, 0, 0, 0, 2.2, .075), **{k: (.16, 0, .60, 0, 0, 0, 1.5, .065) for k in 'ʃʒʧʤ'}, **{k: (.10, .35, 0, 0, 0, .3, 1.4, .055) for k in 'sz'}, **{k: (.20, .15, 0, 0, 0, .8, .9, .050) for k in 'tdnlɾ'}, **{k: (.22, .1, 0, 0, 0, 1, 1.6, .055) for k in 'θð'}, **{k: (.26, .1, 0, 0, 0, 0, .5, .050) for k in 'kɡgŋhʔ'}, **{k: (.22, 0, .45, 0, 0, .2, 1.1, .065) for k in 'ɹr'}, 'j': (.18, .65, 0, 0, 0, 0, 1.0, .060)}
REST = (.02, .05, 0, .35, 0, 0, .9, .10); LEAD = .035  # lips get there a little before the sound does


def mouth(v, t):
    """Every sound pulls the mouth its way, most at its own middle, so neighbours blend as they do in speech."""
    if 'pull' not in v:
        S = []; end = 0; early = None
        for p, a, b in v['sounds']:
            if p in 'ˈˌ': early = a; continue  # a stress mark's time is really the start of its vowel
            if early is not None: a, early = early, None
            if a - end > .10: S.append(((end + a) / 2, a - end, REST))
            if p in SOUNDS: S.append(((a + min(b, a + .16)) / 2, min(b - a, .16), SOUNDS[p]))  # (the last sound before a stop is given the silence too)
            elif p == 'ː' and S: c, n, q = S[-1]; S[-1] = (c + (b - a) / 2, n + b - a, q)
            elif p in '.,;:!?—…' and b - a > .06: S.append(((a + b) / 2, b - a, REST))
            if p in 'pbtdkɡ' and b - a > .24: S.append(((a + .16 + b) / 2, b - a - .16, REST))
            end = b
        last = len(v['wave']) / v['rate']; S += [(-.15, .3, REST), (last + .1, .4, REST)]; v['pull'] = tuple(np.array(x, float) for x in zip(*[(c, n, q[6], q[7], *q[:6]) for c, n, q in S]))
    c, n, k, reach, *want = v['pull']; d = np.maximum(np.abs(np.asarray(t, float)[..., None] + LEAD - c) - n * .30, 0); w = k * np.exp(-(d / reach) ** 1.4 * 2.2) + 1e-9; w /= w.sum(-1, keepdims=True); return dict(zip(('open', 'wide', 'round', 'shut', 'bite', 'tongue'), ((w * x).sum(-1) for x in want)))


def heard(path):
    """What a listener makes of it: words, so a line nobody can follow is caught here."""
    return subprocess.run([PY, os.path.abspath(__file__), '_hear', path], capture_output=True, text=True).stdout.strip()


if __name__ == '__main__':
    what, a = sys.argv[1] if len(sys.argv) > 1 else '', sys.argv[2:]; opt = lambda k, d: a[a.index('--' + k) + 1] if '--' + k in a else d
    if what == '_make': _make(a[0], a[1], float(a[2]), a[3])
    elif what == '_hear':
        import faster_whisper; d = np.load(a[0]); x = d['wave']; n = int(len(x) * 16000 / int(d['rate'])); y = np.interp(np.arange(n) * len(x) / n, np.arange(len(x)), x).astype(np.float32); m = faster_whisper.WhisperModel('small.en', device='cpu', compute_type='int8', cpu_threads=2, download_root=os.path.join(CACHE, 'model', 'hear')); print(' '.join(s.text.strip() for s in m.transcribe(y)[0]))
    elif what == 'voices': setup(); print(' '.join(k for k in np.load(os.path.join(CACHE, 'model', 'voices.bin')) if k[0] in 'ab'))
    elif what == 'say':
        v = line(a[0], opt('voice', 'am_michael'), float(opt('speed', 1))); out = opt('out', None); p = os.path.join(CACHE, 'lines', hashlib.sha1(f"{v['voice']}|{float(opt('speed', 1))}|{a[0]}".encode()).hexdigest()[:16] + '.npz'); print(f"{len(v['wave']) / v['rate']:.2f} s, {len(v['sounds'])} sounds. A listener hears: {heard(p)}")
        if out:
            from scipy.io import wavfile; wavfile.write(out, v['rate'], (v['wave'] / max(1e-6, np.abs(v['wave']).max()) * 30000).astype(np.int16)); print(out)
    else: print(__doc__)
