"""Gives a pixel game's people their voices: python pixel/speak.py long_dusk [--check]  ->  games/long_dusk/voices.json, which build.mjs puts in the page.
The game's words.js exports SPOKEN = [[words, voice, speed, pitch], ...]. In the game: P.say(words) speaks it, P.speech(words) -> { mouth: 0..4, part: 0..1 } or null.
The sound is kept small and clean here (about 3 KB a second; at less, the 4 bits swallow a soft s) and roughened to 4 bits when played, to sit with the chip music. --check has a listener write down what it hears after that."""
import base64, json, os, re, subprocess, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '..', 'voice')); import voice
STEP = 15  # mouth shapes a second


def shapes(v, pitch):
    """0 shut, 1 a little open, 2 wide open, 3 round, 4 lips drawn back or on the teeth: what twelve pixels can show."""
    n = int(np.ceil(len(v['wave']) / v['rate'] / pitch * STEP)); m = voice.mouth(v, (np.arange(n) + .5) / STEP * pitch); out = ''
    for i in range(n): o, w, r, s, b, tg = (m[k][i] for k in ('open', 'wide', 'round', 'shut', 'bite', 'tongue')); out += '0' if s > .45 or o < .06 and r < .4 and b < .4 else '3' if r > .42 else '4' if b > .4 or w > .5 and o < .4 else '2' if o > .42 else '1'
    return out


def rough(x, rate, at=12000):  # the same sum as P.say in pixel.js
    n = round(rate / at); y = np.repeat(x[::n], n)[:len(x)]; return np.round(np.tanh(y * 2.4) * 7) / 7


if __name__ == '__main__':
    name = sys.argv[1]; words = os.path.join(HERE, 'games', name, 'words.js'); lines = json.loads(subprocess.run(['node', '--input-type=module', '-e', f"import {{ SPOKEN }} from {json.dumps(words)}; console.log(JSON.stringify(SPOKEN))"], capture_output=True, text=True, check=True).stdout); out, bad = {}, 0
    for text, who, speed, pitch in lines:
        v = voice.line(re.sub(r'\b([A-Z]{2,})\b', lambda m: m[1].lower(), text), who, speed / pitch); x = v['wave'] / max(1e-6, np.percentile(np.abs(v['wave']), 99.5)); x = np.clip(x * .8, -1, 1).astype(np.float32); r = int(v['rate'] * pitch)
        mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(r), '-ac', '1', '-i', '-', '-ar', '22050', '-c:a', 'libmp3lame', '-b:a', '24k', '-f', 'mp3', '-'], input=x.tobytes(), capture_output=True, check=True).stdout
        out[text] = dict(a=base64.b64encode(mp3).decode(), m=shapes(v, pitch), d=round(len(x) / r, 2))
        if '--check' in sys.argv:
            y = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-f', 'mp3', '-i', '-', '-ar', '48000', '-ac', '1', '-f', 'f32le', '-'], input=mp3, capture_output=True).stdout, np.float32); p = os.path.join(voice.CACHE, 'check.npz'); np.savez(p, wave=rough(y, 48000), rate=48000); h = voice.heard(p); plain = lambda s: re.sub(r'[^a-z ]', '', s.lower()).split(); same = plain(h) == plain(text); bad += not same; print('  ' if same else 'X ', text, '' if same else f'  ->  {h}')
    json.dump(out, open(os.path.join(HERE, 'games', name, 'voices.json'), 'w'), ensure_ascii=False, separators=(',', ':')); print(f"{len(out)} lines, {sum(q['d'] for q in out.values()):.0f} s, {os.path.getsize(os.path.join(HERE, 'games', name, 'voices.json')) / 1024:.0f} KB" + (f', {bad} misheard' if '--check' in sys.argv else ''))
