"""Finds CC0 things on Poly Haven by words, with a contact sheet: python film/find.py "old wood" models|hdris|textures"""
import concurrent.futures as cf, io, json, os, sys, time, urllib.request
from PIL import Image, ImageDraw
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..')); CACHE = os.path.join(ROOT, '..', '.cache', 'film')
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'claude-studio-film'}), timeout=40).read()
words, kind = sys.argv[1].lower().split(), sys.argv[2]
idx = os.path.join(CACHE, kind + '.json')
if not os.path.exists(idx) or time.time() - os.path.getmtime(idx) > 6e5: os.makedirs(CACHE, exist_ok=True); open(idx, 'wb').write(get(f'https://api.polyhaven.com/assets?t={kind}'))
def score(i, a): text = ' '.join([i, a['name'], *a.get('tags', []), *a.get('categories', [])]).lower(); return sum((3 if w in i else 1) for w in words if w in text)
found = sorted(((score(i, a), a.get('download_count', 0), i) for i, a in json.load(open(idx)).items()), reverse=True); found = [i for s, _, i in found if s][:18]
if not found: sys.exit('nothing found')
W, C = 200, 6; s = Image.new('RGB', (W * C, -(-len(found) // C) * (W + 14)), '#222'); d = ImageDraw.Draw(s)
def pic(i):
    try: return Image.open(io.BytesIO(get(f'https://cdn.polyhaven.com/asset_img/thumbs/{i}.png?width={W}&height={W}'))).convert('RGBA')
    except Exception: return None
with cf.ThreadPoolExecutor(8) as ex:
    for k, (i, im) in enumerate(zip(found, ex.map(pic, found))):
        x, y = k % C * W, k // C * (W + 14)
        if im: s.paste(im, (x, y), im)
        d.text((x + 4, y + W + 1), i, fill='white')
out = os.path.join(ROOT, 'build', 'find.png'); os.makedirs(os.path.dirname(out), exist_ok=True); s.save(out); print(' '.join(found)); print('look:', out)
