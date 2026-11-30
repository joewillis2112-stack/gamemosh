# Names renamed (R8/ProGuard) classes by matching them against reference classes
# whose names are known, e.g. the library jars an app was built with (decompiled by
# JADX the same way as the app). Each class gets a fingerprint: its string literals,
# the kept (framework) types it extends or implements, the kept methods it calls, and
# its size. A renamed class matches the reference class it shares the rarest
# features with, if the match is clearly better than the runner-up.
# Writes a Tiny v2 mapping that JADX reads (--mappings-path), so its output uses the
# recovered names.
# Usage: python3 -I match_classes.py <app-jadx-sources> <ref-jadx-sources>... \
#            --out mapping.tiny [--json matches.json] [--min 2.0] [--margin 1.3]
import re, sys, os, glob, json, math, argparse
from collections import Counter

ap = argparse.ArgumentParser()
ap.add_argument('app')
ap.add_argument('refs', nargs='+')
ap.add_argument('--out', required=True)
ap.add_argument('--json')
ap.add_argument('--min', type=float, default=2.0, help='minimum score')
ap.add_argument('--margin', type=float, default=1.3, help='best must beat runner-up by this factor')
a = ap.parse_args()

KEPT = re.compile(r'^(java|javax|android|androidx\.annotation|dalvik|org\.w3c|org\.xml|org\.json)\.')
STR = re.compile(r'"((?:[^"\\]|\\.){3,200})"')
CALL = re.compile(r'\b((?:java|android|javax)\.[\w.]+)\.(\w+)\(')
IMPORT = re.compile(r'^import ([\w.]+);', re.M)
DECL = re.compile(r'^(?:public |private |protected |static |final |abstract |sealed )*(?:class|interface|enum) \w')
# one method declaration per line in JADX output: modifiers ... name(args) [throws ...] {
METHOD = re.compile(r'^\s+(?:public|private|protected|static|final|synchronized|abstract|native|default)\b[^=;"]*\)\s*(?:throws [\w., ]+)?\s*\{\s*$')
SIMPLE = re.compile(r'\b([A-Z]\w+)\.(\w+)\(')

def fingerprint(path):
    src = open(path, encoding='utf-8', errors='replace').read()
    imports = {i.rsplit('.', 1)[-1]: i for i in IMPORT.findall(src)}
    full = lambda t: imports.get(t, ('java.lang.' + t) if t in ('Object', 'Runnable', 'Iterable', 'Comparable', 'CharSequence', 'Throwable', 'Exception', 'RuntimeException', 'Cloneable') else t)
    f = Counter()
    for s in STR.findall(src):
        f['s:' + s] += 1
    decl = next((l for l in src.split('\n') if DECL.match(l)), '')
    decl = re.sub(r'<[^<>]*>', '', re.sub(r'<[^<>]*>', '', decl.split('{')[0]))
    for kw in ('extends', 'implements'):
        mm = re.search(r'\b' + kw + r'\s+(.*?)(?:\bimplements\b|$)', decl)
        for t in (mm.group(1).split(',') if mm else ()):
            t = full(t.strip())
            if t and KEPT.match(t):
                f['t:' + t] += 1
    for cls, meth in CALL.findall(src):
        f['c:' + cls + '.' + meth] += 1
    for t, meth in SIMPLE.findall(src):
        t = full(t)
        if KEPT.match(t):
            f['c:' + t + '.' + meth] += 1
    nm = sum(1 for l in src.split('\n') if METHOD.match(l))
    f['n:methods~' + str(min(nm, 40) // 4)] += 1
    return f

def load(root):
    out = {}
    for p in glob.glob(root + '/**/*.java', recursive=True):
        name = os.path.relpath(p, root)[:-5].replace('/', '.')
        fp = fingerprint(p)
        if len(fp) > 1: out[name] = fp
    return out

app = load(a.app)
ref = {}
for r in a.refs: ref.update(load(r))
# rarity: a feature found in few reference classes says more
df = Counter(k for fp in ref.values() for k in set(fp))
N = len(ref) + 1
idf = lambda k: math.log(N / (1 + df[k])) if not k.startswith('n:') else 0.3
index = {}
for name, fp in ref.items():
    for k in fp: index.setdefault(k, []).append(name)

renamed = lambda n: all(len(p) <= 2 for p in n.split('.'))  # a.b.c-style names only
matches = {}
for name, fp in app.items():
    if not renamed(name): continue
    cand = Counter()
    for k in fp:
        if k.startswith('n:') or df[k] == 0: continue
        for r in index.get(k, ())[:200]:
            cand[r] += idf(k)
    scored = []
    for r, _ in cand.most_common(20):
        rf = ref[r]
        shared = sum(idf(k) for k in fp if k in rf)
        only = sum(idf(k) for k in rf if k not in fp and not k.startswith('n:')) * 0.25
        scored.append((shared - only, r))
    scored.sort(reverse=True)
    if not scored: continue
    best, second = scored[0], (scored[1] if len(scored) > 1 else (0, None))
    ok = best[0] >= a.min and best[0] >= a.margin * max(second[0], 0.01)
    matches[name] = {'match': best[1] if ok else None, 'score': round(best[0], 2),
                     'runner_up': second[1], 'runner_score': round(second[0], 2), 'best': best[1]}

# Tiny v2: classes only (JADX renames classes from it; members keep JADX names)
lines = ['tiny\t2\t0\tobf\tnamed']
for name, m in sorted(matches.items()):
    if m['match']:
        lines.append('c\t' + name.replace('.', '/') + '\t' + m['match'].replace('.', '/'))
open(a.out, 'w').write('\n'.join(lines) + '\n')
if a.json: json.dump(matches, open(a.json, 'w'), indent=1)
named = sum(1 for m in matches.values() if m['match'])
print(f'renamed classes in app: {len(matches)}; matched: {named}; reference classes: {len(ref)}')
