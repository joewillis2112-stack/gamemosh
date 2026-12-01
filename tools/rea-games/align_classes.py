# Recovers the names of classes R8/ProGuard renamed, for the libraries an app was
# built with, by order-preserving alignment against those libraries.
#
# Why it works: R8 hands out short names in order. Packages are named in the
# order of their original names (b = app.x.data, c = app.x.game, ...), and so are
# classes within a package (b.a = GameSave, b.b = Palettes, b.c = Settings; the
# order is by type descriptor, so Function1; sorts after Function19;). R8 also
# deletes classes, so a renamed package is an in-order subset of the original
# package. Given the library (converted to dex with d8), both sides are read from
# Dalvik bytecode, each class gets a structural fingerprint, and a dynamic
# programme lines the renamed packages up with the library's packages, and the
# classes inside each, in order, maximising fingerprint similarity.
#
# Fingerprint: interface/abstract/enum flags; kept (framework) superclass and
# interfaces; number of fields and methods; method shapes (parameter count, return
# kind); framework methods called; string literals.
#
# Output: a Tiny v2 mapping JADX reads (--mappings-path), and optional JSON.
# Usage: python3 -I align_classes.py app.apk|classes.dex ref.dex... --out m.tiny
#            [--json m.json] [--min 0.6]
import argparse, json, re, struct, sys, zipfile
from collections import Counter

# ---- dex reading -----------------------------------------------------------

def uleb(b, i):
    r = s = 0
    while True:
        x = b[i]; i += 1
        r |= (x & 0x7f) << s; s += 7
        if x < 0x80: return r, i

WIDTH = [1] * 256
def _w(lo, hi, w):
    for k in range(lo, hi + 1): WIDTH[k] = w
for lo, hi, w in [(0x02, 0x02, 2), (0x03, 0x03, 3), (0x05, 0x05, 2), (0x06, 0x06, 3), (0x08, 0x08, 2), (0x09, 0x09, 3),
                  (0x13, 0x13, 2), (0x14, 0x14, 3), (0x15, 0x16, 2), (0x17, 0x17, 3), (0x18, 0x18, 5), (0x19, 0x1a, 2),
                  (0x1b, 0x1b, 3), (0x1c, 0x1c, 2), (0x1f, 0x20, 2), (0x22, 0x23, 2), (0x24, 0x26, 3), (0x29, 0x29, 2),
                  (0x2a, 0x2c, 3), (0x2d, 0x3d, 2), (0x44, 0x6d, 2), (0x6e, 0x72, 3), (0x74, 0x78, 3), (0x90, 0xaf, 2),
                  (0xd0, 0xe2, 2), (0xfa, 0xfb, 4), (0xfc, 0xfd, 3), (0xfe, 0xff, 2)]:
    _w(lo, hi, w)
INVOKE = set(range(0x6e, 0x73)) | set(range(0x74, 0x79))

class Dex:
    def __init__(self, b):
        self.b = b
        (self.sid_n, self.sid_off, self.tid_n, self.tid_off, self.pid_n, self.pid_off,
         self.fid_n, self.fid_off, self.mid_n, self.mid_off, self.cd_n, self.cd_off) = struct.unpack_from('<12I', b, 0x38)
        self._s = {}
    def string(self, k):
        if k not in self._s:
            off = struct.unpack_from('<I', self.b, self.sid_off + 4 * k)[0]
            _, i = uleb(self.b, off)
            self._s[k] = self.b[i:self.b.index(b'\0', i)].decode('utf-8', 'replace')
        return self._s[k]
    def type(self, k):
        return self.string(struct.unpack_from('<I', self.b, self.tid_off + 4 * k)[0])
    def type_list(self, off):
        if not off: return []
        n = struct.unpack_from('<I', self.b, off)[0]
        return [self.type(struct.unpack_from('<H', self.b, off + 4 + 2 * j)[0]) for j in range(n)]
    def proto(self, k):
        _, ret, params = struct.unpack_from('<3I', self.b, self.pid_off + 12 * k)
        return self.type(ret), self.type_list(params)
    def method(self, k):
        c, p, n = struct.unpack_from('<HHI', self.b, self.mid_off + 8 * k)
        return self.type(c), self.string(n), self.proto(p)
    def field(self, k):
        c, t, n = struct.unpack_from('<HHI', self.b, self.fid_off + 8 * k)
        return self.type(c), self.type(t), self.string(n)
    def code_refs(self, off):
        """string literals and methods invoked, from a code item"""
        b = self.b
        n = struct.unpack_from('<I', b, off + 12)[0]
        base, i, strs, calls = off + 16, 0, [], []
        while i < n:
            u = struct.unpack_from('<H', b, base + 2 * i)[0]
            op = u & 0xff
            if op == 0 and u >> 8:  # payloads
                if u == 0x100: w = 4 + struct.unpack_from('<H', b, base + 2 * i + 2)[0] * 2
                elif u == 0x200: w = 2 + struct.unpack_from('<H', b, base + 2 * i + 2)[0] * 4
                elif u == 0x300:
                    ew, sz = struct.unpack_from('<HI', b, base + 2 * i + 2)
                    w = 4 + (sz * ew + 1) // 2
                else: w = 1
                i += w; continue
            if op == 0x1a: strs.append(struct.unpack_from('<H', b, base + 2 * i + 2)[0])
            elif op == 0x1b: strs.append(struct.unpack_from('<I', b, base + 2 * i + 2)[0])
            elif op in INVOKE: calls.append(struct.unpack_from('<H', b, base + 2 * i + 2)[0])
            i += WIDTH[op]
        return [self.string(s) for s in strs], [self.method(m) for m in calls]
    def classes(self):
        b = self.b
        for c in range(self.cd_n):
            cls, flags, sup, ifs, _, _, data, _ = struct.unpack_from('<8I', b, self.cd_off + 32 * c)
            k = dict(desc=self.type(cls), flags=flags, sup=self.type(sup) if sup != 0xffffffff else None,
                     ifs=self.type_list(ifs), fields=[], methods=[], strings=[], calls=[])
            if data:
                i = data
                ns, i = uleb(b, i); ni, i = uleb(b, i); nd, i = uleb(b, i); nv, i = uleb(b, i)
                fidx = 0
                for j in range(ns + ni):
                    if j == ns: fidx = 0
                    d, i = uleb(b, i); _, i = uleb(b, i); fidx += d
                    k['fields'].append((j < ns, self.field(fidx)[1]))
                midx = 0
                for j in range(nd + nv):
                    if j == nd: midx = 0
                    d, i = uleb(b, i); acc, i = uleb(b, i); co, i = uleb(b, i); midx += d
                    _, name, (ret, params) = self.method(midx)
                    k['methods'].append((name, ret, params, acc))
                    if co:
                        s, cl = self.code_refs(co)
                        k['strings'] += s; k['calls'] += cl
            yield k

def load(path):
    out = []
    if path.endswith('.dex'):
        out += Dex(open(path, 'rb').read()).classes()
    else:
        with zipfile.ZipFile(path) as z:
            for n in sorted(z.namelist()):
                if re.fullmatch(r'classes\d*\.dex', n):
                    out += Dex(z.read(n)).classes()
    return out

# ---- fingerprints ------------------------------------------------------------

KEPT = re.compile(r'^\[*L(java|javax|android|dalvik|org/w3c|org/xml|org/json)/')
name_of = lambda d: d[1:-1].replace('/', '.')
pkg_of = lambda n: n.rsplit('.', 1)[0] if '.' in n else ''
def kind(t):
    # primitives keep their letter (I, C, J, Z...): R8 never changes them
    if len(t) == 1: return t
    if t.startswith('['): return '[' + kind(t.lstrip('['))
    return 'F' if KEPT.match(t) else 'O'

def fingerprint(k, depth=0, subs=0):
    f = Counter()
    # place in an inheritance chain among the set's own classes (survives renaming)
    if depth: f['depth:%d' % min(depth, 12)] += 2
    if subs: f['subs:%d' % min(subs, 4)] += 1
    for static, t in k['fields']:
        f['field:%s%s' % ('s' if static else '', kind(t))] += 1
    fl = k['flags']
    f['kind:' + ('interface' if fl & 0x200 else 'enum' if fl & 0x4000 else 'abstract' if fl & 0x400 else 'class')] += 3
    if k['sup'] and KEPT.match(k['sup']) and k['sup'] != 'Ljava/lang/Object;': f['sup:' + k['sup']] += 3
    for t in k['ifs']:
        if KEPT.match(t): f['if:' + t] += 2
    for name, ret, params, acc in k['methods']:
        if name in ('<init>', '<clinit>'): f['m:' + name + '/%d' % len(params)] += 1; continue
        f['shape:%s%d%s' % (kind(ret), len(params), ''.join(sorted(kind(p) for p in params)))] += 1
        if KEPT.match(ret): f['ret:' + ret] += 1
        # names R8 can't change: overrides of framework methods (size, iterator, toString...)
        if len(name) > 2: f['name:' + name] += 1
    for cls, name, _ in k['calls']:
        if KEPT.match(cls): f['call:%s.%s' % (cls, name)] += 1
    for s in k['strings']:
        if 2 < len(s) < 100: f['str:' + s] += 1
    return f

def sim(a, b, ka, kb):
    """how well reference class b explains renamed class a (0..1). R8 only removes
    and inlines, so this is containment of a in b, times a size check."""
    if (a['kind:interface'] > 0) != (b['kind:interface'] > 0): return 0.0
    inter = sum(min(v, b[x]) * W(x) for x, v in a.items() if x in b)
    tot = sum(v * W(x) for x, v in a.items())
    s = inter / tot if tot else 0
    na, nb = len(ka['methods']), len(kb['methods'])
    if na > nb + 1: s *= 0.4                      # R8 doesn't add methods to a class
    s *= 0.7 + 0.3 * ((na + 1) / (nb + 1)) ** 0.5  # prefer references of similar size
    fa, fb = len(ka['fields']), len(kb['fields'])
    if fa > fb + 1: s *= 0.5
    return s
def W(x):
    return {'kind': 1.0, 'sup': 3.0, 'if': 2.0, 'm': 0.5, 'shape': 1.0, 'ret': 1.0, 'call': 1.5, 'str': 2.0, 'name': 2.5,
            'field': 1.0, 'depth': 2.0, 'subs': 1.0}[x.split(':', 1)[0]]

# ---- alignment ---------------------------------------------------------------

def gen_index(simple):
    # R8's name order: a..z, then aa, ab, ...; shorter first
    return (len(simple), simple)

def align(xs, ys, score, thr):
    """order-preserving alignment of xs into ys; returns (total, [(i, j)])"""
    n, m = len(xs), len(ys)
    S = [[score(x, y) for y in ys] for x in xs]
    D = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            v = S[i - 1][j - 1]
            D[i][j] = max(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1] + (v if v >= thr else -1e9))
    pairs, i, j = [], n, m
    while i and j:
        if D[i][j] == D[i - 1][j]: i -= 1
        elif D[i][j] == D[i][j - 1]: j -= 1
        else: pairs.append((i - 1, j - 1)); i -= 1; j -= 1
    return D[n][m], pairs[::-1]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('app'); ap.add_argument('refs', nargs='+')
    ap.add_argument('--out', required=True); ap.add_argument('--json')
    ap.add_argument('--min', type=float, default=0.6)
    ap.add_argument('--gap', type=float, default=0.01, help='cost of each library class left unpaired in a matched package')
    ap.add_argument('--pkg-min', type=float, default=0.1, help='minimum package score')
    ap.add_argument('--explain', action='store_true', help='print each package\'s best candidates')
    a = ap.parse_args()
    app = [k for k in load(a.app)]
    renamed = [k for k in app if all(len(p) <= 2 for p in name_of(k['desc']).split('.'))]
    # annotation types: R8 strips them from apps, and they look like small interfaces
    ref = [k for r in a.refs for k in load(r) if not k['flags'] & 0x2000]
    def chain_fps(ks):
        by = {k['desc']: k for k in ks}
        subs = Counter(k['sup'] for k in ks)
        def depth(k, seen=0):
            d, c = 0, k
            while c['sup'] in by and d < 20: c = by[c['sup']]; d += 1
            return d
        return {id(k): fingerprint(k, depth(k), subs[k['desc']]) for k in ks}
    fps = chain_fps(app)
    fps.update(chain_fps(ref))

    def group(ks, key):
        g = {}
        for k in ks: g.setdefault(pkg_of(name_of(k['desc'])), []).append(k)
        for p in g: g[p].sort(key=key)
        return g
    obf = group(renamed, lambda k: gen_index(name_of(k['desc']).rsplit('.', 1)[-1]))
    lib = group(ref, lambda k: k['desc'])
    opk = sorted(obf, key=gen_index)
    lpk = sorted(lib)

    memo = {}
    def pkg_align(o, l):
        if (o, l) not in memo:
            # each class pair adds how far it clears the threshold, so weak pairs add little;
            # library classes left unpaired cost a little, so of two packages that fit, the
            # tighter one wins (R8 deletes classes, but a 22-class package is likelier a
            # 24-class library package than a 100-class one)
            tot, pairs = align(obf[o], lib[l], lambda x, y: sim(fps[id(x)], fps[id(y)], x, y) - a.min, 0.0)
            memo[(o, l)] = (tot - a.gap * (len(lib[l]) - len(pairs)) if pairs else 0.0, pairs)
        return memo[(o, l)]
    if a.explain:
        for o in opk:
            best = sorted(((pkg_align(o, l)[0], l) for l in lpk), reverse=True)[:3]
            print(o, len(obf[o]), ' | '.join('%s %.2f' % (l, v) for v, l in best))
    # packages in order too; a package's score is its classes' alignment total
    total, ppairs = align(opk, lpk, lambda o, l: pkg_align(o, l)[0], a.pkg_min)
    result = {}
    for i, j in ppairs:
        o, l = opk[i], lpk[j]
        for x, y in pkg_align(o, l)[1]:
            result[name_of(obf[o][x]['desc'])] = {'match': name_of(lib[l][y]['desc']),
                                                  'score': round(sim(fps[id(obf[o][x])], fps[id(lib[l][y])], obf[o][x], lib[l][y]), 2),
                                                  'package': l}
    for k in renamed:
        result.setdefault(name_of(k['desc']), {'match': None})
    lines = ['tiny\t2\t0\tobf\tnamed'] + ['c\t%s\t%s' % (o.replace('.', '/'), v['match'].replace('.', '/'))
                                         for o, v in sorted(result.items()) if v['match']]
    open(a.out, 'w').write('\n'.join(lines) + '\n')
    if a.json: json.dump(result, open(a.json, 'w'), indent=1)
    print(f'renamed classes: {len(renamed)} in {len(opk)} packages; reference: {len(ref)} classes in {len(lpk)} packages; '
          f'packages matched: {len(ppairs)}; classes named: {sum(1 for v in result.values() if v["match"])}')

if __name__ == '__main__':
    main()
