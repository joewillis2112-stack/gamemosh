"""Real photographs to learn from: python real/gather.py SUBJECT "coffee table wood" ["window light cup" ...] [--not "text sign"] [--want 14] [--drop 3,7] [--phone | --snap]
Two sources, both free with no login, downloaded once. Unless told otherwise, Unsplash's open catalogue: 25,000 good photographs with their camera settings; a picture must have every word of a search among its keywords.
--snap: Google's Open Images, 149,500 ordinary snapshots, badly lit and cluttered, which is what "real" mostly looks like. There a search is one or more things that must be in it, as named in its list ("mug,croissant"; LABELS prints them).
Snapshots are CC BY: they may be shown to people with their maker's name, which SUBJECT.json holds.
Everything lands in .cache/real, never in the repo (the catalogue's terms: keep and study, don't pass on): SUBJECT/N.jpg, 1280 wide, SUBJECT.json with each one's camera settings, and SUBJECT.jpg, the contact sheet to look at.
The repo keeps only the searches (subjects.json), so SUBJECT alone gathers the same pictures again on a new machine; ALL does every subject. --phone: only pictures taken on phones."""
import concurrent.futures as cf, csv, io, json, os, subprocess, sys, urllib.request, zipfile
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.normpath(os.path.join(HERE, '..', '..', '.cache', 'real')); DATA = os.path.join(CACHE, 'unsplash'); csv.field_size_limit(10 ** 9)


def catalogue():
    if not os.path.exists(os.path.join(DATA, 'photos.tsv000')):
        os.makedirs(DATA, exist_ok=True); z = os.path.join(DATA, 'lite.zip'); subprocess.run(['curl', '-sfL', '-o', z, 'https://unsplash-datasets.s3.amazonaws.com/lite/latest/unsplash-research-dataset-lite-latest.zip'], check=True)
        for n in ('photos.tsv000', 'keywords.tsv000'): open(os.path.join(DATA, n), 'wb').write(zipfile.ZipFile(z).read(n))
        os.remove(z)
    idx = os.path.join(DATA, 'index.json')
    if not os.path.exists(idx):
        words = {}
        for r in csv.DictReader(open(os.path.join(DATA, 'keywords.tsv000')), delimiter='\t'):
            c = max(float(r['ai_service_1_confidence'] or 0), 100 * float(r['ai_service_2_confidence'] or 0), 90 if r['suggested_by_user'] == 't' else 0)
            if c >= 30: words.setdefault(r['photo_id'], {})[r['keyword']] = round(c)
        out = {}
        for r in csv.DictReader(open(os.path.join(DATA, 'photos.tsv000')), delimiter='\t'): out[r['photo_id']] = dict(img=r['photo_image_url'], by=f"{r['photographer_first_name']} {r['photographer_last_name']}".strip(), camera=r['exif_camera_model'], iso=r['exif_iso'], f=r['exif_aperture_value'], mm=r['exif_focal_length'], s=r['exif_exposure_time'], what=r['ai_description'] or r['photo_description'][:80], n=int(r['stats_downloads'] or 0), k=words.get(r['photo_id'], {}))
        json.dump(out, open(idx, 'w'))
    return json.load(open(idx))


def snapshots():
    idx = os.path.join(CACHE, 'snap', 'index.json')
    if not os.path.exists(idx):
        d = os.path.dirname(idx); os.makedirs(d, exist_ok=True); B = 'https://storage.googleapis.com/openimages/'; F = {'cls.csv': 'v5/class-descriptions-boxable.csv', 'validation.csv': 'v5/validation-annotations-bbox.csv', 'test.csv': 'v5/test-annotations-bbox.csv', 'validation-i.csv': '2018_04/validation/validation-images-with-rotation.csv', 'test-i.csv': '2018_04/test/test-images-with-rotation.csv'}
        with cf.ThreadPoolExecutor(5) as ex: list(ex.map(lambda kv: subprocess.run(['curl', '-sfL', '-o', os.path.join(d, kv[0]), B + kv[1]], check=True), F.items()))
        name = {r[0]: r[1].lower() for r in csv.reader(open(os.path.join(d, 'cls.csv')))}; out = {}
        for q in ('validation', 'test'):
            for r in csv.DictReader(open(os.path.join(d, q + '.csv'))): size = (float(r['XMax']) - float(r['XMin'])) * (float(r['YMax']) - float(r['YMin'])); k = out.setdefault(r['ImageID'], dict(set=q, k={}))['k']; n = name.get(r['LabelName'], '?'); k[n] = round(max(k.get(n, 0), size), 3)
            for r in csv.DictReader(open(os.path.join(d, q + '-i.csv'))):
                if r['ImageID'] in out: out[r['ImageID']].update(by=r['Author'], page=r['OriginalLandingURL'], licence=r['License'], what=r['Title'][:80])
        json.dump(out, open(idx, 'w')); [os.remove(os.path.join(d, f)) for f in F]
    return json.load(open(idx))


def search_snaps(cat, things, avoid):  # the things asked for, big in the picture but not all of it
    T = [t.strip() for t in things.split(',')]; hits = [(sum(min(r['k'][t], .35) for t in T), i) for i, r in cat.items() if all(t in r['k'] for t in T) and not any(a in r['k'] for a in avoid)]; return [i for _, i in sorted(hits, reverse=True)]


def search(cat, words, avoid, phone):
    hits = []
    for id, r in cat.items():
        if phone and not any(p in r['camera'].lower() for p in ('iphone', 'pixel', 'sm-', 'oneplus', 'moto', 'nexus', 'mi ')): continue
        text = r['what'].lower(); score = 0; ks = r['k']
        if any(a in text or any(a in k for k in ks) for a in avoid): continue
        for w in words:
            s = max([c * (1 if w in k.split() else .6) for k, c in ks.items() if w in k] + [100 if w in text.split() else 0]); score += s if s else -1e6
        if score > 0: hits.append((score, r['n'], id))
    return [i for _, _, i in sorted(hits, reverse=True)]


def fetch(url, path, width=1280):
    if not os.path.exists(path): b = urllib.request.urlopen(urllib.request.Request(url + (f'?w={width}&q=95&fm=jpg' if 'unsplash' in url else ''), headers={'User-Agent': 'claude-studio'}), timeout=40).read(); Image.open(io.BytesIO(b)).convert('RGB').save(path, quality=96)


def sheet(files, path, w=300, h=226, cols=6):
    s = Image.new('RGB', (w * cols, h * -(-len(files) // cols)), '#222'); d = ImageDraw.Draw(s)
    for k, (name, f) in enumerate(files): im = Image.open(f).convert('RGB'); im.thumbnail((w - 4, h - 4)); x, y = k % cols * w, k // cols * h; s.paste(im, (x + 2, y + 2)); d.rectangle((x + 2, y + 2, x + 12 + 7 * len(name), y + 16), fill='black'); d.text((x + 6, y + 4), name, fill='yellow')
    s.save(path, quality=88)


def gather(subject, R):
    """R: dict(searches=[[words, want, phone], ...], avoid=[...], drop=[ids])"""
    d = os.path.join(CACHE, subject); os.makedirs(d, exist_ok=True); cards, have = [], set(); cats = {}
    for q, want, kind in R['searches']:
        snap = kind == 'snap'; cat = cats.setdefault(snap, None) or cats.update({snap: snapshots() if snap else catalogue()}) or cats[snap]
        for i in [i for i in (search_snaps(cat, q, R['avoid']) if snap else search(cat, q.split(), R['avoid'], kind == 'phone')) if i not in have][:want]:
            have.add(i); r = {k: v for k, v in cat[i].items() if k not in 'kn'}; r.setdefault('img', f"https://s3.amazonaws.com/open-images-dataset/{r.get('set')}/{i}.jpg"); cards.append(dict(n=len(cards) + 1, id=i, found=q, **r))
    cards = [c for c in cards if c['n'] not in R['drop']]
    with cf.ThreadPoolExecutor(6) as ex: list(ex.map(lambda c: fetch(c['img'], os.path.join(d, f"{c['n']}.jpg")), cards))
    json.dump(cards, open(d + '.json', 'w'), indent=0, ensure_ascii=False); sheet([(str(c['n']), os.path.join(d, f"{c['n']}.jpg")) for c in cards], d + '.jpg'); print(f'{subject}: {len(cards)} pictures. Look: {d}.jpg')


if __name__ == '__main__':
    a = sys.argv[1:]; opt = lambda k, d='': a[a.index(k) + 1] if k in a else d; book = os.path.join(HERE, 'subjects.json'); B = json.load(open(book)) if os.path.exists(book) else {}
    if a and a[0] == 'LABELS': sys.exit(', '.join(sorted({k for r in snapshots().values() for k in r['k']})))
    if not a: sys.exit(__doc__ + '\nSubjects so far: ' + ', '.join(B))
    for subject in B if a[0] == 'ALL' else [a[0]]:
        R = B.setdefault(subject, dict(searches=[], avoid=[], drop=[])); R['searches'] += [[q.lower(), int(opt('--want', 14)), 'phone' if '--phone' in a else 'snap' if '--snap' in a else ''] for i, q in enumerate(a[1:], 1) if not q.startswith('--') and a[i - 1] not in ('--want', '--drop', '--not')]; R['avoid'] += [w for w in opt('--not').lower().split() if w not in R['avoid']]; R['drop'] += [int(x) for x in opt('--drop').split(',') if x]; gather(subject, R)
    open(book, 'w').write('{\n' + ',\n'.join(f'{json.dumps(k)}: {json.dumps(v)}' for k, v in B.items()) + '\n}\n')
