"""Living things for films. A mule: a rigged horse reshaped, moved by a solver of our own, in real fur.
    m = Mule(film, path=[(3, -4), (1, -1)], walk=(0, 5), keys={'neck': [(0, 0), (6, .4)], ...})
Everything is worked out each frame from the time alone, so any frame can be rendered by itself. See film/README.md.
Body: "HORSE [DRAFT HORSE]" by VapTor (CC BY, Sketchfab/Objaverse). Stride measured from "Horse Walk" by creatureanimator (CC BY)."""
import gzip, json, math, os, urllib.request
import bpy, bmesh  # (in this order)
import numpy as np
from mathutils import Matrix

HERE = os.path.dirname(os.path.abspath(__file__)); CACHE = os.path.join(HERE, '..', '..', '.cache', 'film', 'beasts'); HF = 'https://huggingface.co/datasets/allenai/objaverse/resolve/main/'
SCALE = .80; SHUT = 16; GAIT = json.load(open(os.path.join(HERE, 'gaits.json'))); TALL = 1.5; X, Y, Z = np.eye(3)


def _even(v, k): f = np.fft.rfft(v); f[k + 1:] = 0; return np.fft.irfft(f, len(v)).tolist()  # (the measured curves, without their jitter)


for _p, _g in GAIT.items():
    for _q in _g:
        if isinstance(_g[_q], list): _g[_q] = _even(_g[_q], 9 if _p in ('fore', 'hind') else 4)
    if 'duty' in _g: _g['duty'] = .64
smooth = lambda a, b, v: (lambda u: u * u * (3 - 2 * u))(np.clip((v - a) / (b - a + 1e-9), 0, 1))
unit = lambda v: v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


def turn(axis, deg):
    a = math.radians(deg); x, y, z = unit(np.asarray(axis, float)); c, s = math.cos(a), math.sin(a); C = 1 - c
    return np.array([[c + x * x * C, x * y * C - z * s, x * z * C + y * s], [y * x * C + z * s, c + y * y * C, y * z * C - x * s], [z * x * C - y * s, z * y * C + x * s, c + z * z * C]])


def key(keys, t):
    """[(time, value), ...]: eased between, held at the ends."""
    if not isinstance(keys, (list, tuple)): return keys
    for (a, x), (b, y) in zip(keys, keys[1:]):
        if t < b: return x + (y - x) * float(smooth(a, b, t)) if t > a else x
    return keys[-1][1]


def loop(curve, u): n = len(curve); i = (u % 1) * n; k = int(i); return curve[k % n] + (curve[(k + 1) % n] - curve[k % n]) * (i - k)


def base():
    """The horse as it came: points, faces, uvs, weights, joints, in metres, nose to +y, hooves on the ground."""
    f = os.path.join(CACHE, 'horse.npz')
    if not os.path.exists(f):
        os.makedirs(CACHE, exist_ok=True); paths = json.loads(gzip.decompress(urllib.request.urlopen(HF + 'object-paths.json.gz', timeout=120).read())); uid = next(k for k in paths if k.startswith('72506539')); glb = os.path.join(CACHE, 'horse.glb')
        if not os.path.exists(glb): open(glb, 'wb').write(urllib.request.urlopen(HF + paths[uid], timeout=300).read())
        was = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=glb); new = [o for o in bpy.data.objects if o not in was]; o = next(o for o in new if o.type == 'MESH' and o.name.startswith('BASE')); arm = next(o for o in new if o.type == 'ARMATURE'); names = [g.name for g in o.vertex_groups]
        for i in bpy.data.images:
            if i.name.startswith('Image_') and i.size[0]: i.filepath_raw = os.path.join(CACHE, i.name[:7] + '.png'); i.file_format = 'PNG'; i.save()
        bm = bmesh.new(); bm.from_mesh(o.data); bm.transform(o.matrix_world); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4); bm.verts.index_update(); uv, dl = bm.loops.layers.uv.active, bm.verts.layers.deform.active; V = np.array([v.co for v in bm.verts]); W = np.zeros((len(V), len(names)), np.float32)
        for v in bm.verts:
            for g, w in v[dl].items(): W[v.index, g] = w
        F = np.array([[l.vert.index for l in p.loops] for p in bm.faces]); UV = np.array([[l[uv].uv[:] for l in p.loops] for p in bm.faces]); B = arm.data.bones; H = np.array([arm.matrix_world @ B[n].head_local for n in names]); par = np.array([names.index(B[n].parent.name) if B[n].parent else -1 for n in names])
        lo = V[:, 2].min(); V[:, 2] -= lo; H[:, 2] -= lo; np.savez(f, V=V * SCALE, F=F, UV=UV, W=W / np.maximum(W.sum(1, keepdims=True), 1e-6), H=H * SCALE, par=par, names=np.array([n.split('_')[0].replace('Bone.', '').replace('Bone', '000').replace('Armature', 'root') for n in names]))
        for x in new: bpy.data.objects.remove(x)
    return dict(np.load(f))


class Mule:
    LEGS = {'foreL': ('043', '045', '047'), 'foreR': ('044', '046', '048'), 'hindL': ('033', '035', '037', '039'), 'hindR': ('034', '036', '038', '040')}  # (the model's L is +x)
    LANDS = {'hindL': 0, 'foreL': .25, 'hindR': .5, 'foreR': .75}

    def __init__(s, film=None, path=((0, 0), (0, 1)), walk=(0, 0), speed=1.05, keys=None, height=None, seed=1, name='mule', fur=1.0, detail=1, coat=None, halter=False, puffs=()):
        s.film, s.name, s.keys, s.walk, s.seed = film, name, keys or {}, walk, seed; s.height = height or (lambda x, y: 0.0); s.speed = speed; s.period = 1.22; s.stride = speed * s.period; s.coat_kw = coat or {}
        d = base(); s.names = d['names'].tolist(); s.par = d['par']; s.B = {n: i for i, n in enumerate(s.names)}; V, H, W = s.reshape(d['V'], d['H'], d['W']); s.H = H
        P = np.asarray(path, float); fine = P if len(P) < 3 else np.array([s._catmull(P, u) for u in np.linspace(0, len(P) - 1, 200)]); seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))]; s.path = fine; s.along = seg; s.length = seg[-1]
        s._mesh(V, d['F'], d['UV'], W, detail); s._feet(); s.hair = []; s._eyes(); s._coat(); s.straps = []
        if halter: s._halter()
        s._vapour(puffs)
        if fur: s._fur(fur)
        s.pose(0)
        if film: bpy.app.handlers.frame_change_post.append(lambda sc, dg=None: s.pose((sc.frame_current - 1) / film.scene.render.fps))

    @staticmethod
    def _catmull(P, u): i = min(int(u), len(P) - 2); f = u - i; a, b, c, d = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]; return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3)

    # ---- from horse to mule
    def reshape(s, V, H, W):
        V, H = V.copy(), H.copy(); B = s.B; w = lambda *n: W[:, [B[k] for k in n]].sum(1, keepdims=True)
        def about(c, M, k, bones=()):  # move the points weighted k, and these joints with them
            V[:] = V + k * ((V - c) @ M.T + c - V)
            for b in bones: H[B[b]] = (H[B[b]] - c) @ M.T + c
        for hip in (('033', '035', '037', '039'), ('034', '036', '038', '040'), ('043', '045', '047'), ('044', '046', '048')):  # finer legs, narrow hooves
            for a, b in zip(hip, hip[1:] + (None,)):
                p = H[B[a]]; q = H[B[b]] if b else p - Z * .2; u = unit(q - p); T = (V - p) - ((V - p) @ u)[:, None] * u; slim = .92 if a in hip[:2] else .80 if b else .74; V[:] = V - T * (1 - slim) * W[:, [B[a]]]
        k = w('000', '001', '002', '003'); V[:, 0:1] *= 1 - .16 * k; crest = smooth(1.55, 2.0, V[:, 2:3]) * k; V[:, 2:3] -= .045 * crest; V[:, 0:1] *= 1 - .22 * crest  # a thin, flat neck with no crest
        body = w('root', '005', '006', '007', '008', '009', '010', '011', '012', '025', '026', '031', '032'); V[:, 0:1] *= 1 - .09 * body
        sheath = np.exp(-(((V - [0, -.50, .84]) / [.10, .17, .13]) ** 2).sum(1, keepdims=True)); V[:, 2:3] += .075 * sheath; V[:, 2:3] -= body * .060 * np.exp(-((V[:, 1:2] + .16) / .30) ** 2) * smooth(1.05, .85, V[:, 2:3])  # and a hay belly
        for sd in (1, -1): c = np.array([.076 * sd, .975, 1.754]); V[:] = V + np.exp(-(np.linalg.norm(V - c, axis=1, keepdims=True) / .042) ** 2) * (V - c) * [.12, .42, .42]
        head = w('004', '013', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '049', '050', '051', '052', '053', '054', '055', '056', '057', '058'); c = H[B['004']].copy(); hb = [n for n in s.names if n in ('013', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '049', '050', '051', '052', '053', '054', '055', '056', '057', '058')]; about(c, np.diag([1.05, 1.09, 1.07]), head, hb)  # a big plain head
        chin = w('019', '020'); about(H[B['019']] + [0, -.02, .01], turn(X, SHUT), chin, ('020',))  # mouth shut
        for a, b, c, d in (('051', '053', '055', 1), ('052', '054', '056', -1)):  # the ears that make it a mule
            c0 = H[B[b]].copy(); tip = V[W[:, B[c]].argmax()]; ear = w(a, b, c); u = unit(V[(W[:, B[c]] > .5) & (V[:, 2] > np.percentile(V[W[:, B[c]] > .5][:, 2], 80))].mean(0) - c0); up = ((V - c0) @ u)[:, None]; k = ear * smooth(0, .03, up); V[:] = V + k * (u * up * 1.25 + ((V - c0) - up * u) * (.28 + .30 * np.sin(np.clip(up / .11, 0, 1) * math.pi)))
        s.earw = w('051', '053', '055', '052', '054', '056'); return V, H, W

    # ---- the surface
    def _mesh(s, V, F, UV, W, detail):
        m = bpy.data.meshes.new(s.name); m.from_pydata(V.tolist(), [], F.tolist()); u = m.uv_layers.new(name='uv'); u.data.foreach_set('uv', UV.astype(np.float32).ravel()); o = bpy.data.objects.new(s.name, m); bpy.context.scene.collection.objects.link(o)
        if detail:
            bm = bmesh.new(); bm.from_mesh(m); dl = bm.verts.layers.deform.verify(); bm.verts.ensure_lookup_table()
            for i, j in zip(*np.nonzero(W > .004)): bm.verts[i][dl][int(j)] = float(W[i, j])
            bmesh.ops.join_triangles(bm, faces=bm.faces, angle_face_threshold=.7, angle_shape_threshold=.9, cmp_uvs=True); bm.to_mesh(m); bm.free()
            for n in s.names: o.vertex_groups.new(name=n)
            q = o.modifiers.new('s', 'SUBSURF'); q.levels = q.render_levels = detail; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m2 = bpy.data.meshes.new_from_object(e); o.modifiers.clear(); o.data = m2; bpy.data.meshes.remove(m); m = m2; n = len(m.vertices); W = np.zeros((n, len(s.names)), np.float32); V = np.empty(n * 3); m.vertices.foreach_get('co', V); V = V.reshape(-1, 3)
            for v in m.vertices:
                for g in v.groups: W[v.index, g.group] = g.weight
            W /= np.maximum(W.sum(1, keepdims=True), 1e-6); o.vertex_groups.clear()
        m.polygons.foreach_set('use_smooth', np.ones(len(m.polygons), bool)); s.o, s.m, s.V, s.W = o, m, V, W; m.calc_loop_triangles(); t = np.empty(len(m.loop_triangles) * 3, np.int32); m.loop_triangles.foreach_get('vertices', t); s.T = t.reshape(-1, 3)
        e = np.empty(len(m.edges) * 2, np.int32); m.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)

    # ---- where the feet go: each one lands under the place it will carry, and stays there
    def _feet(s):
        s.leg = {}
        for n, b in s.LEGS.items():
            hoof = s.W[:, s.B[b[-1]]] > .9; P = s.V[hoof]; low = P[P[:, 2] < P[:, 2].min() + .02]; s.leg[n] = dict(under=.20 if n[0] == 'h' else .14, b=[s.B[k] for k in b], sole=np.r_[low.mean(0)[:2], P[:, 2].min()], toe=low[:, 1].max(), heel=low[:, 1].min(), H=s.H[[s.B[k] for k in b]])

    EASE = 1.15  # strides it takes to stop

    def beat(s, t):
        """How far through the walk, in strides, and how much it is walking (0 standing, 1 full)."""
        a, b = s.walk
        if b <= a: return 9.0, 0.0
        u = (t - a) / s.period; end = (b - a) / s.period; return u, float(1 - smooth(end - s.EASE, end + .25, u))

    def final(s): a, b = s.walk; return (b - a) / s.period if b > a else 0.0

    def gone(s, beats):  # strides covered by the body: it slows to nothing while the feet finish their steps
        end = s.final(); w = min(s.EASE, end) or 1; x1 = end - w; y = np.clip((beats - x1) / w, 0, 1); return min(beats, x1) + w * float(y - y ** 3 + y ** 4 / 2)

    def spot(s, beats):
        """Where the body's middle is after so many strides, and its heading (degrees; 0 looks to +y)."""
        d = min(s.gone(beats) * s.stride, s.length); p = np.array([np.interp(d, s.along, s.path[:, k]) for k in (0, 1)]); q = np.array([np.interp(min(d + .25, s.length), s.along, s.path[:, k]) for k in (0, 1)]) - np.array([np.interp(max(min(d, s.length) - .25, 0), s.along, s.path[:, k]) for k in (0, 1)])
        if d < 0: p = s.path[0] + unit(s.path[1] - s.path[0]) * d
        return p, math.degrees(math.atan2(-q[0], q[1]))

    def foot(s, n, t, beats, final):
        """The sole's place, its tilt and its heading; whether it carries; the shin's lean from the measured stride."""
        g = GAIT[n[:4]]; duty = g['duty']; u = beats - s.LANDS[n]; k = math.floor(u); f = u - k; L = s.leg[n]['sole']; still = float(smooth(final - .2, final + .5, beats))
        def plant(k): p, h = s.spot(min(k + s.LANDS[n] + duty / 2, final)); r = turn(Z, h); q = r @ np.r_[L[0], L[1] + s.leg[n]['under'], 0]; return np.r_[p + q[:2], 0], h
        a, ha = plant(k)
        L_ = s.leg[n]; tip = L_['toe'] - L[1]; roll = lambda p, deg, w, h: p + turn(Z, h) @ np.r_[0, tip * (1 - math.cos(math.radians(deg))) * w, 0]  # the heel peels off first; the toe is the last to go
        if f < duty or k + s.LANDS[n] + duty / 2 >= final: peel = 0.0 if k + s.LANDS[n] + duty / 2 >= final else loop(g['hoof'], f) * float(smooth(duty - .12, duty, f)); return roll(a, peel, 1, ha), peel, ha, 1, loop(g['cannon'], min(f, duty)) * (1 - still)
        b, hb = plant(k + 1); v = (f - duty) / (1 - duty); far = np.linalg.norm(b - a) / s.stride; q = float(smooth(0, 1, v))  # (over the ground; leaves and lands as gently as the measured one)
        few = min(1, .45 + far); p = a + (b - a) * q; p[2] = loop(g['z'], f) * TALL * few * smooth(0, .15, v) * smooth(0, .15, 1 - v); few += (1 - few) * (1 - float(smooth(0, .4, v))); return roll(p, loop(g['hoof'], f) * few, 1 - float(smooth(0, .4, v)), ha), loop(g['hoof'], f) * few, ha + (hb - ha) * q, 0, loop(g['cannon'], f) * few

    # ---- the whole animal at one moment
    def bones(s, t):
        K = lambda n, d=0.0: key(s.keys.get(n, d), t); B, H = s.B, s.H; beats, going = s.beat(t); final = s.final(); ph = beats % 1; p, head = s.spot(beats); g = GAIT; am = going ** .7; rng = s.seed
        n1 = lambda f, k=0: math.sin(t * f + k + rng) * .6 + math.sin(t * f * 1.71 + 2 * k + rng * 3) * .4  # slow, never still
        s.ground = s.height(*p); breath = K('breath', math.sin(t * 2 * math.pi / 3.6) * .5 + .5); s.breath = breath
        c = np.r_[0, -.05, 0]; tr = lambda b, q: am * loop(g[b][q], ph)
        trunk = turn(Z, head + tr('barrel', 'yaw') * .25) @ turn(X, tr('barrel', 'pitch') * .45) @ turn(Y, -tr('barrel', 'roll') * .45 + (1 - am) * n1(.5) * .5)
        at = np.r_[p, s.ground - .030 * am - .004 + tr('barrel', 'z') * TALL + (1 - am) * n1(.4, 1) * .003] ; at[:2] += (turn(Z, head) @ np.r_[tr('barrel', 'x') * TALL * .5 + (1 - am) * n1(.33, 2) * .012, 0, 0])[:2]
        G = np.zeros((len(s.names), 3, 4)); mid = np.r_[0, -.2, 1.0]; put = lambda R, o: np.c_[R, o]; root = put(trunk, at + trunk @ (np.r_[0, 0, 0] - mid) + [0, 0, mid[2]] + (turn(Z, head) @ np.r_[0, mid[1], 0])); local = {}
        up, side, twist = K('neck'), K('look'), K('tilt'); nod = am * 1.6
        for i, b in enumerate(('000', '001', '002', '003')): local[b] = turn(Z, side * .15) @ turn(X, up * (.30, .28, .22, .2)[i] + nod * loop(g['neck']['pitch'], ph) * .10 + (1 - am) * n1(.45, i) * .35)
        local['004'] = turn(Z, side * .28) @ turn(X, K('nose') - up * .55 + nod * loop(g['head']['pitch'], ph) * .3 + n1(.7, 5) * .5) @ turn(Y, twist)
        local['019'] = turn(X, -K('jaw') - max(0, n1(5.2, 3)) * 5 * K('chew')); local['026'] = turn(X, 4 + 3 * n1(1.1, 4)) @ turn(Y, 6 * n1(.9, 2) + 9 * am * math.sin(ph * 2 * math.pi)); sw = K('swish')
        for i, b in enumerate(('027', '028', '029')): local[b] = turn(X, -4 + i) @ turn(Y, (5 + 26 * sw) * math.sin(t * (1.3 + 5.2 * sw) - i * .9 + rng) + 4 * am * math.sin(ph * 2 * math.pi - i))
        for sd, (a, b, c2), k in ((1, ('051', '053', '055'), 'earL'), (-1, ('052', '054', '056'), 'earR')):  # each ear on its own: turn (forward 0, back 100), lean out
            flick = max(0, math.sin(t * 2.3 + sd * 1.7 + rng) * math.sin(t * .73 + sd + rng) - .72) * 60; tw = K(k, 12 * n1(.6, sd)) + flick; axis = unit(s.H[B[c2]] - s.H[B[b]]); local[b] = turn(axis, -sd * tw) @ turn(X, -.05 * tw + 3 * am * math.sin(ph * 4 * math.pi + sd)) @ turn(Y, sd * (6 + .10 * tw))
        for sd, b in ((1, '008'), (0, '025')): local[b] = turn(Z, tr('croup', 'yaw') * .22) @ turn(Y, -tr('croup', 'roll') * .25)
        for i in s._order():
            q = s.par[i]; P = G[q] if q >= 0 else root; R = local.get(s.names[i]); 
            if R is None: G[i] = P; continue
            h = H[i]; G[i] = put(P[:, :3] @ R, P[:, :3] @ (h - R @ h) + P[:, 3])
        ap = lambda M, v: M[:, :3] @ v + M[:, 3]; s.feet = {}
        for n, L in s.leg.items():
            pos, pitch, hd, down, lean = s.foot(n, t, beats, final); R = turn(Z, hd) @ turn(X, pitch); sole = L['sole']; ends = [(turn(X, pitch) @ np.r_[0, e - sole[1], 0])[2] for e in (L['toe'], L['heel'])]; at_ = np.r_[pos[:2], s.height(*pos[:2]) + max(pos[2], 0) - min(ends + [0])]; s.feet[n] = (at_.copy(), down)
            J = L['H']; T = at_ + R @ (J[-1] - sole); G[L['b'][-1]] = put(R, at_ - R @ sole); fwd = turn(Z, hd) @ Y; lat = turn(Z, hd) @ X; top = ap(G[s.par[L['b'][0]]], J[0]); ln = [np.linalg.norm(J[i + 1] - J[i]) for i in range(len(J) - 1)]
            def mid2(A, C, a, b):
                d = np.linalg.norm(C - A); u = (C - A) / d; d2 = min(d, (a + b) * .9995); x = (a * a - b * b + d2 * d2) / (2 * d2); h = math.sqrt(max(a * a - x * x, 0)); nn = unit(fwd - (fwd @ u) * u); return A + u * x + nn * h
            if len(J) == 3:
                over = np.linalg.norm(T - top) - sum(ln) * .997; reach = unit(T - top); top = top + reach * (over if down else max(over, 0)) + (turn(Z, hd) @ np.r_[0, np.clip((at_ - (p[0], p[1], 0)) @ fwd - sole[1], -.4, .4) * .10, 0]); knee = mid2(top, T, *ln); J2 = [top, knee, T]
            else:
                R0 = turn(Z, hd); best = None
                for dt in (0, 3, -3, 6, -6, 9, -9, 13, -13, 18, -18, 24, -24, 32, -32, 40): 
                    hock = T + R0 @ turn(X, lean + dt) @ (J[2] - J[3]); 
                    if np.linalg.norm(hock - top) < (ln[0] + ln[1]) * .992: best = hock; break
                hock = best if best is not None else T + R0 @ turn(X, lean) @ (J[2] - J[3]); over = np.linalg.norm(hock - top) - (ln[0] + ln[1]) * .998; top = top + unit(hock - top) * max(over, 0); J2 = [top, mid2(top, hock, ln[0], ln[1]), hock, T]
            for i, b in enumerate(L['b'][:-1]): G[b] = s._span(J[i], J[i + 1], J2[i], J2[i + 1], lat)
        return G

    def steps(s, end, fps=120):
        """Every time a hoof comes down or leaves: (time, foot, place, 'down' or 'up'). For the sound."""
        out, was = [], {}
        for i in range(int(end * fps)):
            t = i / fps; beats = s.beat(t)[0]; final = s.final()
            for n in s.LEGS:
                p, _, _, down, _ = s.foot(n, t, beats, final)
                if n in was and was[n] != down: out.append((t, n, p.tolist(), 'down' if down else 'up'))
                was[n] = down
        return out

    def pose(s, t):
        s.t = t; G = s.G = s.bones(t); breath = s.breath; K = lambda n, d=0.0: key(s.keys.get(n, d), t)
        M = (s.W @ G.reshape(len(G), 12)).reshape(-1, 3, 4); P = s.V.copy(); ribs = np.exp(-(((s.V - [0, .02, 1.02]) / [9, .42, .40]) ** 2).sum(1)); P[:, 0] *= 1 + .022 * breath * ribs; P[:, 2] -= .010 * breath * ribs * (s.V[:, 2] < 1.0); s._blink(P, K('blink', s._blinks(t)))
        flare = K('flare', .35 * breath); P += s.nose * flare
        s.P = np.einsum('nij,nj->ni', M[:, :, :3], P) + M[:, :, 3]; s.m.vertices.foreach_set('co', s.P.astype(np.float32).ravel()); s.m.update(); s._follow(t); return s.P

    def _order(s):
        if not hasattr(s, '_ord'):
            dep = lambda i: 0 if s.par[i] < 0 else 1 + dep(s.par[i]); s._ord = sorted(range(len(s.par)), key=dep)
        return s._ord

    @staticmethod
    def _span(a, b, a2, b2, lat):  # carry the bone a-b to a2-b2, its side kept to the side
        f = lambda u, l: (lambda x: np.c_[x, np.cross(u, x), u])(unit(l - (l @ u) * u)); u, v = unit(b - a), unit(b2 - a2); k = np.linalg.norm(b2 - a2) / np.linalg.norm(b - a); E0, E1 = f(u, X), f(v, lat); R = E1 @ np.diag([1, 1, k]) @ E0.T; return np.c_[R, a2 - R @ a]

    # ---- eyes
    def _eyes(s):
        s.eye = []; head = s.B['014']; m = bpy.data.materials.new('eye'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; L = lambda a, i, c, j: t.links.new(a.outputs[i], c.inputs[j]); co = t.nodes.new('ShaderNodeTexCoord'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (0, 50, 94); ln = t.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; ramp = t.nodes.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements
        e[0].position, e[0].color = .47, (.0012, .0014, .0022, 1); e[1].position, e[1].color = .58, (.050, .021, .008, 1); q = e.new(.90); q.color = (.028, .011, .005, 1); q = e.new(1.0); q.color = (.006, .003, .002, 1); L(co, 'Object', mp, 0); L(mp, 0, ln, 0); L(ln, 'Value', ramp, 0); L(ramp, 0, b, 'Base Color'); b.inputs['Roughness'].default_value = .25; b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .015; b.inputs['Coat IOR'].default_value = 1.45
        for sd in (1, -1):
            c = np.array([.0813 * sd, 0, 0]); near = s.W[:, head] > .5; hole = s._rim(sd); c = hole.mean(0); out = unit(np.array([sd * 1.0, .28, -.04])); R = .0275; ball = c - out * R * .82; v, f = [], []; n1, n2 = 40, 24
            for i in range(n2 + 1):
                for j in range(n1): a, g = math.pi * i / n2, 2 * math.pi * j / n1; bulge = 1 + .07 * max(0, math.cos(a)) ** 14; v.append((R * bulge * math.cos(a), R * math.sin(a) * math.cos(g), R * math.sin(a) * math.sin(g)))
            f = [(i * n1 + j, i * n1 + (j + 1) % n1, (i + 1) * n1 + (j + 1) % n1, (i + 1) * n1 + j) for i in range(n2) for j in range(n1)]; me = bpy.data.meshes.new('eye'); me.from_pydata(v, [], f); me.polygons.foreach_set('use_smooth', [True] * len(f)); me.materials.append(m); o = bpy.data.objects.new('eye', me); bpy.context.scene.collection.objects.link(o); x = out; y = unit(np.cross(Z, x)); s.eye.append(dict(o=o, c=c, ball=ball, R=R, F=np.c_[x, y, np.cross(x, y)], hole=hole, sd=sd))
        n = s.V - np.array([0, 1.165, 1.47]); s.nose = np.zeros_like(s.V)  # nostrils that open: found by where the skin turns in, either side of the nose's tip
        for sd in (1, -1): c = np.array([.047 * sd, 1.205, 1.49]); q = np.exp(-(np.linalg.norm(s.V - c, axis=1) / .026) ** 2)[:, None]; s.nose += q * np.array([.010 * sd, .002, .003])

    def _rim(s, sd):
        e = np.sort(np.concatenate([s.T[:, [0, 1]], s.T[:, [1, 2]], s.T[:, [2, 0]]]), axis=1); u, n = np.unique(e, axis=0, return_counts=True); P = s.V[np.unique(u[n == 1])]; return P[P[:, 0] * sd > 0]

    def _blinks(s, t):  # every few seconds, now and then twice
        u = (t + s.seed * .77) / 3.9; k = math.floor(u); f = (u - k) * 3.9; at = 1.2 + 1.6 * abs(math.sin(k * 12.9)); b = lambda x: max(0, 1 - abs(x - .11) / .11) if 0 < x < .22 else 0; return max(b(f - at), b(f - at - .34) if k % 3 == 1 else 0)

    def _blink(s, P, k):
        shut = .90 * min(1, k)
        for e in s.eye:
            d = s.V - e['c']; up = d[:, 2]; r = np.linalg.norm(d * [1, .72, 1], axis=1); w = 1 - smooth(.014, .042, r); lo = e['hole'][:, 2].min() - e['c'][2]; P[:, 2] += w * .10 * np.where(up > lo * .8, np.minimum(lo * 1.06 - up, 0), 0); P += (w * .10 * (up > lo * .8) * .0045)[:, None] * e['F'][:, 0]  # at rest the lid sits a little low
            if not shut: continue
            q = e['hole'] - e['c']; h = q @ e['F'][:, 1]; o = np.argsort(h); h, z = h[o], q[o, 2]; low = z <= z[0] + (z[-1] - z[0]) * (h - h[0]) / (h[-1] - h[0]) + 1e-6; rim = np.interp(d @ e['F'][:, 1], h[low], z[low]) - .0008; over = np.maximum(up - rim, 0)  # closing: down to the lower lid's own edge, which rises to the corners
            w = (1 - smooth(.0225, .048, r)) * shut; P[:, 2] -= w * over; P += (w * smooth(0, .004, over) * .0045)[:, None] * e['F'][:, 0]

    # ---- what colour, where: a brown mule, pale at the muzzle, round the eyes and under the belly, dark down the legs
    def _coat(s):
        V, W, B = s.V, s.W, s.B; w = lambda *n: W[:, [B[k] for k in n if k in B]].sum(1); near = lambda c, r: np.exp(-(np.linalg.norm((V - c) / r, axis=1)) ** 2); n = len(V); q = s.coat_kw; g = np.random.default_rng(s.seed); f = g.normal(size=(24, 3)) * 9; ph = g.uniform(0, 6, 24); mott = sum(np.sin(V @ f[i] + ph[i]) for i in range(24)) / 24
        hue = lambda k, d: np.array(q.get(k, d)); body, pale, dark, skin = hue('body', (.062, .029, .0135)), hue('pale', (.40, .29, .18)), hue('dark', (.013, .009, .007)), np.array([.020, .015, .014]); C = np.tile(body, (n, 1)) * (1 + .55 * mott)[:, None]; mix = lambda k, c: C.__setitem__(slice(None), C + (np.asarray(c) - C) * np.clip(k, 0, 1)[:, None])
        front, back = w('043', '044', '045', '046', '047', '048'), w('033', '034', '035', '036', '037', '038', '039', '040'); s.legw = front + back; mix(.75 * smooth(.62, .30, V[:, 2]) * (s.legw > .3), dark); mix(.35 * w('000', '001', '002', '003') * smooth(1.4, 1.75, V[:, 2]), dark); mix(.8 * smooth(.94, .80, V[:, 2]) * (1 - np.clip(s.legw * 1.4, 0, 1)) * (np.abs(V[:, 1]) < .75), pale * .8); mix(.55 * np.exp(-(V[:, 0] / .02) ** 2) * (V[:, 2] > 1.25) * (V[:, 1] < .35), dark)
        s.muz = smooth(1.00, 1.22, V[:, 1] - (V[:, 2] - 1.45) * .75 + .030 * mott + .02 * np.sin(V[:, 2] * 70)) * (V[:, 1] > .94); mix(.80 * s.muz, pale * .62); tipn = np.exp(-(np.linalg.norm((V - [0, 1.215, 1.43]) / [.06, .035, .055], axis=1)) ** 2); mix(.65 * tipn, skin * 3.2); lips = w('019', '020') * .3
        for sd in (1, -1): mix(.75 * near([.075 * sd, 0, 0] + s.eye[0]['c'] * [0, 1, 1], [.05, .050, .036]), pale * .72); mix(1.0 * near([.047 * sd, 1.205, 1.49], [.026, .026, .026]), skin * 1.4)
        for e in s.eye: r = np.linalg.norm((V - e['c']) * [1, .7, 1.25], axis=1); mix(smooth(.0245, .0180, r), skin * .6)
        s.ears = w('051', '052', '053', '054', '055', '056'); tip = smooth(1.95, 2.08, V[:, 2]); mix(.75 * s.ears * tip, dark); s.hoof = np.where((w('047', '048', '039', '040') > .5) & (V[:, 2] < .062 + .012 * (V[:, 1] % .05) / .05), 1.0, 0); mix(s.hoof, (.050, .038, .030))
        s.C = np.clip(C, .002, 1); a = s.m.color_attributes.new('coat', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.c_[s.C, np.ones(n)].astype(np.float32).ravel())
        m = bpy.data.materials.new('hide'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; at = t.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'coat'; t.links.new(at.outputs[0], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .62; b.inputs['Specular IOR Level'].default_value = .3; nm = t.nodes.new('ShaderNodeNormalMap'); im = t.nodes.new('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.join(CACHE, 'Image_2.png')); im.image.colorspace_settings.name = 'Non-Color'; nm.inputs[0].default_value = .7; t.links.new(im.outputs[0], nm.inputs[1]); no = t.nodes.new('ShaderNodeTexNoise'); no.inputs['Scale'].default_value = 420; no.inputs['Detail'].default_value = 5; co = t.nodes.new('ShaderNodeTexCoord'); uvm = t.nodes.new('ShaderNodeUVMap'); t.links.new(uvm.outputs[0], no.inputs['Vector']); bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .55; bp.inputs['Distance'].default_value = .0012; t.links.new(no.outputs[0], bp.inputs['Height']); t.links.new(nm.outputs[0], bp.inputs['Normal']); t.links.new(bp.outputs[0], b.inputs['Normal']); s.m.materials.clear(); s.m.materials.append(m)

    # ---- hair: strands that remember their place on the skin
    def _strands(s, name, tri, bary, d, length, thick, tone, lift, points=4, curl=.25, skin=0.0):
        """Roots on triangles; d: which way each lies, at rest. Lengths in metres; lift: degrees off the skin."""
        T = s.T[tri]; a, b, c = (s.V[T[:, i]] for i in range(3)); e1, e2 = b - a, c - a; nn = unit(np.cross(e1, e2)); d = unit(d - (d * nn).sum(1, keepdims=True) * nn); L = np.radians(lift)[:, None]; go = d * np.cos(L) + nn * np.sin(L); end = d * np.cos(L * (1 - curl * 2)) + nn * np.sin(L * (1 - curl * 2)); inv = np.linalg.inv(np.stack([e1, e2, nn], 2)); co = lambda v: np.einsum('nij,nj->ni', inv, v); N = len(tri)
        cu = bpy.data.hair_curves.new(name); cu.add_curves([points] * N); o = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(o); u = np.linspace(0, 1, points); rad = (thick[:, None] * (1 - .85 * u ** 1.6)).astype(np.float32); at = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT'); at.data.foreach_set('value', rad.ravel()); at = cu.attributes.new('tone', 'FLOAT_COLOR', 'CURVE'); at.data.foreach_set('color', np.c_[tone, np.ones(N)].astype(np.float32).ravel()); cu.materials.append(s._hairmat()); s.hair.append(dict(cu=cu, T=T, bary=bary, a=co(go), b=co(end), L=length, u=u, sink=skin)); return o

    def _hairmat(s):
        if getattr(s, '_hm', None): return s._hm
        m = s._hm = bpy.data.materials.new('hair'); m.use_nodes = True; t = m.node_tree; h = t.nodes.new('ShaderNodeBsdfHairPrincipled'); h.model = 'CHIANG'; h.parametrization = 'COLOR'; a = t.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'tone'; t.links.new(a.outputs[0], h.inputs['Color']); h.inputs['Roughness'].default_value = .38; h.inputs['Radial Roughness'].default_value = .55; h.inputs['Coat'].default_value = .0; t.links.new(h.outputs[0], t.nodes['Material Output'].inputs[0]); return m

    def _fur(s, amount):
        """amount: 1 for a whole animal in view, 3 or so for a close-up; or {'body': 1, 'head': 4}."""
        s.close = amount.get('eyes', 1) if isinstance(amount, dict) else 1; amt = amount if isinstance(amount, dict) else {'body': amount, 'head': amount * 1.6}; g = np.random.default_rng(s.seed + 5); V, W, B, T = s.V, s.W, s.B, s.T; w = lambda *n: W[:, [B[k] for k in n]].sum(1)
        neck, face, ear = w('000', '001', '002', '003'), w('004', '013', '014', '015', '016', '017', '018', '019', '020', '021', '022', '023', '024', '049', '050'), s.ears; trunk = np.clip(1 - neck - face - ear - s.legw, 0, 1); poll, nose = s.H[B['013']], np.array([0, 1.2, 1.42]); fall = unit(nose - poll)
        flow = trunk[:, None] * [0, -1, -.30] + neck[:, None] * [0, -.55, -.85] + face[:, None] * fall + s.legw[:, None] * [0, -.25, -1] + ear[:, None] * np.array([0, .25, 1]); flow = flow + np.sin(V @ np.array([[5, 9, 0], [0, 7, 8], [9, 0, 5]]).T + [0, 2, 4]) * .06
        long = trunk * .014 + neck * .015 + face * .0075 + ear * .010 + s.legw * .010; long = long * (1 - .30 * s.muz) + .008 * smooth(.95, .82, V[:, 2]) * trunk; dens = (1.0 - s.hoof) * (trunk + neck + s.legw + face * 1.5 + ear * 1.6)
        for e in s.eye: q = np.linalg.norm(V - e['c'], axis=1); dens = dens * (1 + (s.close - 1) * np.exp(-(q / .10) ** 4))
        dens = dens * (1 + 2.2 * s.muz)
        for e in s.eye: dens = dens * smooth(.0165, .0225, np.linalg.norm((V - e['c']) * [1, .66, 1.25], axis=1))
        for sd in (1, -1): dens = dens * smooth(.012, .020, np.linalg.norm(V - [.047 * sd, 1.205, 1.49], axis=1))
        a, b, c = (V[T[:, i]] for i in range(3)); area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2; mid = lambda v: v[T].mean(1); hd = mid(face + ear + neck * smooth(1.35, 1.6, V[:, 2])); per = 62000 * (amt['body'] * (1 - hd) + amt['head'] * hd) * mid(dens) * area; count = g.poisson(np.clip(per, 0, None)); tri = np.repeat(np.arange(len(T)), count); N = len(tri); q = g.random((N, 2)); q = np.where(q.sum(1, keepdims=True) > 1, 1 - q, q); bary = np.c_[1 - q.sum(1), q]; at = lambda v: (v[T[tri]] * (bary[..., None] if v.ndim > 1 else bary)).sum(1); root = at(V); clump = np.sin(root @ (g.normal(size=(3, 3)) * 130)) * .05
        tone = at(s.C) * np.exp(g.normal(0, .22 + .20 * at(s.muz), N))[:, None] * (1 + .10 * np.sin(root[:, 1:2] * 60)); sparse = np.sqrt(1 / np.maximum(amt['body'] * (1 - hd[tri]) + amt['head'] * hd[tri], .05)); s.o_fur = s._strands('coat', tri, bary, at(flow) + clump + g.normal(0, .13, (N, 3)), at(long) * g.uniform(.65, 1.2, N), .00026 * np.clip(sparse, .35, 1.6) / np.sqrt(np.clip(at(dens), 1, 9)) * g.uniform(.8, 1.2, N), tone * 1.25, 9 + 7 * g.random(N)); s.count = N
        # the mane, cut short and standing; a scrap of forelock; hair inside the ears; whiskers; lashes
        nrm = unit(np.cross(b - a, c - a)); m3 = V[T].mean(1); top = (np.abs(m3[:, 0]) < .017) & (nrm[:, 2] > .35) & (m3[:, 1] > .28) & (m3[:, 1] < .835) & (m3[:, 2] > 1.40); dark = np.array([.010, .007, .006]); hm = amt['head']
        def patch(name, ok, n, d, L, thick, col, lift, points=5, curl=.1, spread=.12):
            i = np.nonzero(ok)[0]
            if not len(i): return
            tr = g.choice(i, n, p=area[i] / area[i].sum()); q = g.random((n, 2)); q = np.where(q.sum(1, keepdims=True) > 1, 1 - q, q); d = np.broadcast_to(np.asarray(d, float), (n, 3)); s._strands(name, tr, np.c_[1 - q.sum(1), q], d + g.normal(0, spread, (n, 3)), L * g.uniform(.6, 1.1, n), np.full(n, thick) * g.uniform(.8, 1.2, n), np.tile(col, (n, 1)) * np.exp(g.normal(0, .25, n))[:, None], np.full(n, float(lift)) + g.normal(0, 7, n), points, curl)
        patch('mane', top, int(9000 * min(hm, 3)), (0, .5, .2), .060, .00022, dark, 74, curl=.02); patch('forelock', (np.abs(m3[:, 0]) < .022) & (m3[:, 1] > .835) & (m3[:, 1] < .885) & (nrm[:, 2] > .3), 1500, (0, .9, -.4), .075, .0002, dark, 40, curl=.5)
        inside = (mid(s.ears) > .5) & (nrm[:, 1] > .25); patch('earhair', inside, int(3500 * min(hm, 3)), (0, .3, 1), .019, .00012, (.34, .25, .17), 34, spread=.35); patch('whiskers', (mid(s.muz) > .7) & (nrm[:, 2] < .45), 170, (0, .4, -1), .046, .00017, (.10, .08, .065), 58, spread=.40)
        for e in s.eye:
            r = np.linalg.norm(m3 - e['c'], axis=1); patch('lashes', (r < .030) & (m3[:, 2] > e['c'][2] + .008), 220, e['F'][:, 0] + [0, 0, -.25], .013, .00014, dark, 38, curl=-.4, spread=.10)
        fet = w('047', '048', '039', '040'); m2 = mid(fet); patch('feather', (m2 > .4) & (nrm[:, 1] < -.35) & (m3[:, 2] > .10) & (m3[:, 2] < .20), 2600, (0, -.4, -1), .034, .00018, dark * 1.3, 24, spread=.2)
        # the tail: strands along a line that hangs from the dock
        n = 6000; s.tail = dict(s0=g.beta(1.0, 1.2, n) * .62, ang=g.uniform(0, 2 * math.pi, n), off=np.sqrt(g.random(n)), L=np.clip(g.normal(.80, .13, n), .3, 1.02), lock=g.integers(0, 46, n), wob=g.normal(0, 1, (n, 2)), n=n, u=np.linspace(0, 1, 9)); cu = bpy.data.hair_curves.new('tail'); cu.add_curves([9] * n); o = bpy.data.objects.new('tail', cu); bpy.context.scene.collection.objects.link(o); at2 = cu.attributes.get('radius') or cu.attributes.new('radius', 'FLOAT', 'POINT'); at2.data.foreach_set('value', np.tile(.00026 * (1 - .7 * s.tail['u'] ** 2), n).astype(np.float32)); at2 = cu.attributes.new('tone', 'FLOAT_COLOR', 'CURVE'); at2.data.foreach_set('color', np.c_[np.tile(dark, (n, 1)) * np.exp(g.normal(0, .3, n))[:, None], np.ones(n)].astype(np.float32).ravel()); cu.materials.append(s._hairmat()); s.tail['cu'] = cu

    # ---- a rope halter, and what is left of the rope it was tied with
    def _halter(s):
        from mathutils.bvhtree import BVHTree
        tree = BVHTree.FromPolygons(s.V.tolist(), s.T.tolist()); poll, nose = s.H[s.B['013']], np.array([0, 1.2, 1.42]); down = unit(nose - poll); R = .0062
        def ring(c, n, k=44):  # round the head where this plane cuts it
            u = X; v = np.cross(n, u); out = []
            for i in range(k):
                a = 2 * math.pi * i / k; d = u * math.cos(a) + v * math.sin(a); o = np.array(c, float); hit = tree.ray_cast((o + d * .5).tolist(), (-d).tolist()); out.append(np.array(hit[0]) + np.array(hit[1]) * R * .8)
            return np.array(out)
        def lay(a, b, k=12):  # over the skin from here to there
            out = []
            for u in np.linspace(0, 1, k): p = a + (b - a) * u; q = tree.find_nearest(p.tolist()); out.append(np.array(q[0]) + np.array(q[1]) * R * .8)
            return np.array(out)
        band = ring((0, 1.045, 1.545), unit(down + [0, .10, .0])); crown = ring((0, .872, 1.70), unit(np.array([0, .80, -.38]))); col = lambda P, c: P[np.argmin(np.linalg.norm(P - c, axis=1))]
        cheek = [lay(col(band, [.09 * sd, 1.04, 1.53]), col(crown, [.10 * sd, .90, 1.60])) for sd in (1, -1)]; chin = band[band[:, 2].argmin()]; s.chin = chin
        from scipy.spatial import cKDTree; near = cKDTree(s.V)
        for P, shut in ((band, True), (crown, True), (cheek[0], False), (cheek[1], False)):
            if shut: P = np.vstack([P, P[:2]])
            _, i = near.query(P, 6); s.straps.append(s._rope(P, R, s.W[i].mean(1)))
        m = 15; s.lead = s._rope(np.array([chin - Z * .05 * i for i in range(m)]), R * 1.15, None); s.knots = [s._rope(np.array([p + d * q for q in (-.009, 0, .009)]), R * 1.9, np.tile(s.W[near.query(p)[1]], (3, 1))) for p, d in ((chin - Z * .004, X), (cheek[0][0], Z), (cheek[1][0], Z))]; s.straps += s.knots

    def _rope(s, P, r, W):
        m = getattr(s, '_ropemat', None)
        if m is None:
            m = s._ropemat = bpy.data.materials.new('rope'); m.use_nodes = True; t = m.node_tree; b = t.nodes['Principled BSDF']; uv = t.nodes.new('ShaderNodeUVMap'); w = t.nodes.new('ShaderNodeTexWave'); mp = t.nodes.new('ShaderNodeMapping'); mp.inputs['Rotation'].default_value = (0, 0, .75); mp.inputs['Scale'].default_value = (3, 3, 3); w.inputs['Scale'].default_value = .32; w.inputs['Distortion'].default_value = .6; ramp = t.nodes.new('ShaderNodeValToRGB'); e = ramp.color_ramp.elements; e[0].color, e[1].color = (.045, .028, .015, 1), (.30, .21, .12, 1); bp = t.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = .9; bp.inputs['Distance'].default_value = .002
            for a, i, c, j in ((uv, 0, mp, 0), (mp, 0, w, 0), (w, 1, ramp, 0), (ramp, 0, b, 'Base Color'), (w, 1, bp, 'Height'), (bp, 0, b, 'Normal')): t.links.new(a.outputs[i], c.inputs[j])
            b.inputs['Roughness'].default_value = .9
        n, k = len(P), 8; f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)] + [tuple(range(k))[::-1], tuple((n - 1) * k + j for j in range(k))]; me = bpy.data.meshes.new('rope'); me.from_pydata(np.zeros((n * k, 3)).tolist(), [], f); me.polygons.foreach_set('use_smooth', [True] * len(f)); d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))] / (2 * math.pi * r); uv = me.uv_layers.new(name='uv'); q = []
        for i in range(n - 1):
            for j in range(k): q += [(j / k, d[i]), ((j + 1) / k, d[i]), ((j + 1) / k, d[i + 1]), (j / k, d[i + 1])]
        q += [(0, 0)] * (2 * k); uv.data.foreach_set('uv', np.array(q, np.float32).ravel()); me.materials.append(m); o = bpy.data.objects.new('rope', me); bpy.context.scene.collection.objects.link(o); return dict(me=me, P=P, r=r, W=W, k=k)

    def _tube(s, h, P):
        d = unit(np.gradient(P, axis=0)); a = np.where(np.abs(d[:, :1]) < .8, X, Z); u = unit(np.cross(d, a)); v = np.cross(d, u); g = 2 * math.pi * np.arange(h['k']) / h['k']; h['me'].vertices.foreach_set('co', (P[:, None] + h['r'] * (np.cos(g)[None, :, None] * u[:, None] + np.sin(g)[None, :, None] * v[:, None])).astype(np.float32).ravel()); h['me'].update()

    # ---- breath that shows in the cold: puffs = [(second, how hard, how long), ...]
    def _vapour(s, puffs):
        s.vap = []
        if not puffs: return
        m = bpy.data.materials.new('breath'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); out, mx, tr, df, inf, co, ns, ln, r1, mu, mu2 = [t.nodes.new('ShaderNode' + n) for n in ('OutputMaterial', 'MixShader', 'BsdfTransparent', 'BsdfTranslucent', 'ObjectInfo', 'TexCoord', 'TexNoise', 'VectorMath', 'MapRange', 'Math', 'Math')]; ln.operation = 'LENGTH'; mu.operation = mu2.operation = 'MULTIPLY'; ns.inputs['Scale'].default_value = 1.7; ns.inputs['Detail'].default_value = 4; df.inputs[0].default_value = (.95, .95, 1, 1); r1.inputs[1].default_value, r1.inputs[2].default_value, r1.inputs[3].default_value, r1.inputs[4].default_value = 1.0, .1, 0, 1; r1.interpolation_type = 'SMOOTHSTEP'; add = t.nodes.new('ShaderNodeVectorMath'); add.operation = 'ADD'
        for a, i, c, j in ((co, 'Object', ln, 0), (ln, 'Value', r1, 0), (co, 'Object', add, 0), (inf, 'Location', add, 1), (add, 0, ns, 'Vector'), (r1, 0, mu, 0), (ns, 0, mu, 1), (mu, 0, mu2, 0), (inf, 'Alpha', mu2, 1), (mu2, 0, mx, 0), (tr, 0, mx, 1), (df, 0, mx, 2), (mx, 0, out, 0)): t.links.new(a.outputs[i], c.inputs[j])
        me = bpy.data.meshes.new('puff'); me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)]); me.materials.append(m); g = np.random.default_rng(3)
        for at, hard, long in puffs:
            for sd in (1, -1):
                for i in range(int(13 * hard ** .5)): o = bpy.data.objects.new('puff', me); bpy.context.scene.collection.objects.link(o); o.visible_shadow = False; s.vap.append(dict(o=o, t=at + long * i / 13, hard=hard, sd=sd, n=g.normal(0, 1, 5), g=None))

    def _breathe(s, t):
        cam = bpy.context.scene.camera
        for v in s.vap:
            a = t - v['t']; o = v['o']; o.hide_render = not 0 < a < 2.6
            if o.hide_render: continue
            if v['g'] is None: G = s.bones(v['t'])[s.B['015']]; v['g'] = (G[:, :3] @ np.array([.050 * v['sd'], 1.225, 1.485]) + G[:, 3], unit(G[:, :3] @ np.array([.38 * v['sd'], .75, -.62])))
            p, d = v['g']; k = v['hard']; n = v['n']; q = p + (d + n[:3] * .14) * 1.5 * k ** .5 * (1 - math.exp(-a * 3.2)) / 3.2 + np.array([.05 * a, .02 * a, .05 * a * a]); size = .022 + (.17 + .03 * n[3]) * a ** .65; o.location = q.tolist(); o.scale = (size,) * 3; o.color = (1, 1, 1, float(.52 * k ** .5 * smooth(0, .06, a) * math.exp(-a * 2.0)))
            if cam: o.rotation_euler = cam.matrix_world.to_euler()

    def _set(s, cu, P): a = cu.attributes['position']; a.data.foreach_set('vector', P.astype(np.float32).ravel()); cu.update_tag()

    def _follow(s, t):
        M = s.G[s.B['014']]
        for e in s.eye: R = M[:, :3] @ e['F']; c = M[:, :3] @ e['ball'] + M[:, 3]; m = np.eye(4); m[:3, :3] = R; m[:3, 3] = c; e['o'].matrix_world = Matrix(m.tolist())
        for h in s.hair:
            a, b, c = (s.P[h['T'][:, i]] for i in range(3)); E = np.stack([b - a, c - a, unit(np.cross(b - a, c - a))], 2); go, end = unit(np.einsum('nij,nj->ni', E, h['a'])), unit(np.einsum('nij,nj->ni', E, h['b'])); r = a * h['bary'][:, :1] + b * h['bary'][:, 1:2] + c * h['bary'][:, 2:3] - E[:, :, 2] * .0006; u = h['u'][None, :, None]; s._set(h['cu'], r[:, None] + h['L'][:, None, None] * (go[:, None] * (u - u * u / 2) + end[:, None] * u * u / 2))
        s._breathe(t)
        for h in s.straps: M = (h['W'] @ s.G.reshape(len(s.G), 12)).reshape(-1, 3, 4); s._tube(h, np.einsum('nij,nj->ni', M[:, :, :3], h['P']) + M[:, :, 3])
        if getattr(s, 'chin', None) is not None:  # each bit of the rope hangs under where the bit above was a moment ago
            hd = s.B['019']; at = [(lambda g: g[:, :3] @ s.chin + g[:, 3])(s.bones(t - .045 * i)[hd]) for i in range(9)] + []; n = len(s.lead['P']); at = np.array([[np.interp(i * 8 / (n - 1), range(9), np.array(at)[:, k]) for k in range(3)] for i in range(n)]); at[:, 2] = at[0, 2] - .048 * np.arange(n) + np.interp(np.arange(n), [n - 3, n - 1], [0, .012]); at[:, 0] += .006 * np.sin(np.arange(n) * .9); at[:, 1] += .010 * np.sin(np.arange(n) * .5 + 1); s.bones(t); s._tube(s.lead, at)
        if getattr(s, 'tail', None):
            q = s.tail; J = [s.G[s.B[b]][:, :3] @ s.H[s.B[b]] + s.G[s.B[b]][:, 3] for b in ('027', '028', '029', '030')]; d = unit(J[-1] - J[-2]); p = J[-1]; line = list(J)
            for i in range(6): d = unit(d * .72 + np.array([0, 0, -.28 * 1.4])); p = p + d * .085; line.append(p)
            line = np.array(line); k = np.linspace(0, len(line) - 1, 60); C = np.stack([np.interp(k, range(len(line)), line[:, i]) for i in range(3)], 1); C = np.array([C[max(i - 4, 0):i + 5].mean(0) for i in range(60)]); C[0] = line[0]; v = q['s0'][:, None] + (q['L'][:, None] - q['s0'][:, None]) * q['u'][None]; x = v * 59; i = np.clip(x.astype(int), 0, 58); c = C[i] + (C[i + 1] - C[i]) * (x - i)[..., None]; hd = unit(s.G[s.B['025']][:, :3] @ X); bk = np.cross(Z, hd); fat = (.011 + .036 * np.sin(np.clip(v, 0, 1) * math.pi) ** .9) * q['off'][:, None]; ang = q['ang'][:, None] + .5 * v; wob = .013 * v ** 1.5
            lk = q['lock']; la, lb = np.sin(lk * 12.99) * 43758 % 1 * 6.283, np.sin(lk * 78.2) * 12543 % 1; pull = np.clip(v - .35, 0, 1) * 1.1; out = (.050 * lb[:, None] * pull) * (1 + .6 * np.sin(v * 9 + la[:, None])); fat = fat * (1 - .72 * np.clip(pull, 0, 1))  # it falls in locks, and they part toward the end
            s._set(q['cu'], c + (fat * np.cos(ang) + out * np.cos(la[:, None]) + wob * q['wob'][:, :1])[..., None] * hd + (fat * np.sin(ang) + out * np.sin(la[:, None]) + wob * q['wob'][:, 1:])[..., None] * bk)
