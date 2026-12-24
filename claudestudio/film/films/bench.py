"""A workbench in the middle of a job: the second still meant to pass for a photograph. The shed is a real one; the shavings, dust and screws are made here."""
import math
import bpy
import numpy as np
import breakfast as B
from mathutils import Vector

FILM = dict(size=(1536, 1024), fps=24, seconds=1 / 24)
TOP = B.TOP


def pine(film):
    """Fresh-cut pine, thin enough for light to come through."""
    m = film.paint((.74, .53, .31), .6, name='shaving'); t, b, n, l = B.nodes(m); uv = n('ShaderNodeTexCoord'); mp = n('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (.7, 30, 1); l(uv.outputs['UV'], mp.inputs[0]); x = n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = 2.2, 4; l(mp.outputs[0], x.inputs[0]); r = n('ShaderNodeValToRGB'); l(x.outputs[0], r.inputs[0]); e = r.color_ramp.elements; e[0].position, e[1].position = .40, .60; e[0].color, e[1].color = (.55, .28, .10, 1), (.86, .69, .46, 1); l(r.outputs[0], b.inputs['Base Color'])
    tr = n('ShaderNodeBsdfTranslucent'); l(r.outputs[0], tr.inputs[0]); mx = n('ShaderNodeMixShader'); mx.inputs[0].default_value = .55; bp = n('ShaderNodeBump'); bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = .5, .0003; l(x.outputs[0], bp.inputs['Height']); l(bp.outputs[0], b.inputs['Normal']); l(bp.outputs[0], tr.inputs['Normal']); b.inputs['Roughness'].default_value = .42; out = next(q for q in t.nodes if q.type == 'OUTPUT_MATERIAL'); l(b.outputs[0], mx.inputs[1]); l(tr.outputs[0], mx.inputs[2]); l(mx.outputs[0], out.inputs[0]); return m


def shaving(film, mat, g, at, long, wide, tight):
    """What a plane peels off: a ribbon that winds itself up, looser towards one end, sliding sideways as it goes, with a torn edge."""
    n, k = max(40, int(long * 1500)), 9; s = np.linspace(0, long, n); r = tight * (1 + g.uniform(.8, 3.2) * (s / long) ** g.uniform(.8, 2) + .22 * np.sin(s * g.uniform(30, 70) + g.uniform(0, 6)) + .10 * np.sin(s * 160 + g.uniform(0, 6))); a = np.cumsum(np.full(n, long / n) / r); x, z = np.cumsum(np.cos(a)) * long / n, np.cumsum(np.sin(a)) * long / n; slide = g.uniform(-.42, .42) * wide * a / (2 * math.pi); edge = lambda q: 1 - .05 * np.convolve(g.random(n + 14), np.ones(15) / 15, 'valid') - .30 * np.maximum(0, np.convolve(g.normal(size=n + 8), np.ones(9) / 3, 'valid') - 1.5); w0, w1 = edge(0) * np.clip(s / .006, .25, 1), edge(2) * np.clip((long - s) / .005, .2, 1)
    v, uv = [], []
    for j in range(k): u = j / (k - 1) * 2 - 1; cup = .0009 * (1 - u * u) + .00035 * np.sin(s * 900 + u * 2) * g.uniform(0, 1); y = slide + wide / 2 * u * (w1 if u > 0 else w0); v.append(np.c_[x - np.sin(a) * cup, y, z + np.cos(a) * cup]); uv.append(np.c_[s / .05, np.full(n, j / (k - 1))])
    V = np.stack(v, 1).reshape(-1, 3); U = np.stack(uv, 1).reshape(-1, 2); f = [(i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j) for i in range(n - 1) for j in range(k - 1)]; V -= V.mean(0); q = g.uniform(-.35, .35); c, d = math.cos(q), math.sin(q); V = V @ np.array([[1, 0, 0], [0, c, -d], [0, d, c]]); V[:, 2] -= V[:, 2].min(); o = film.mesh('shaving', V.tolist(), f, mat, smooth=True); L = o.data.uv_layers.new(name='uv'); L.data.foreach_set('uv', np.array([U[i] for p in f for i in p], np.float32).ravel()); o.location, o.rotation_euler = (*at, film.under(*at) + .0002), (0, 0, g.uniform(0, 6.3)); m = o.modifiers.new('t', 'SOLIDIFY'); m.thickness = .00009; return o


def screw(film, mat, at, turn, L=.038, R=.0019):
    """A countersunk wood screw lying on its side."""
    n = 26; turns = L * .68 / .0021; S = np.linspace(0, 1, 420); v, f = [], []
    for i, u in enumerate(S):
        for j in range(n):
            a = 2 * math.pi * j / n; h = u * L; head = max(0, 1 - h / .0032); body = R * (1 if u < .32 else .74) * min(1, (1 - u) / .10 + .06); th = R * .42 * max(0, math.cos(2 * math.pi * h / .0021 - a)) ** 5 * (u > .32) * min(1, (1 - u) / .06); r = max(body + th, .0040 * head) if h < .0032 else body + th; v.append((h, r * math.cos(a), r * math.sin(a)))
    f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(len(S) - 1) for j in range(n)] + [tuple(range(n))[::-1]]; o = film.mesh('screw', v, f, mat, smooth=True); z = film.under(*at); o.location, o.rotation_euler = (*at, z + .0030), (0, math.radians(3.2), math.radians(turn)); return o


def strap(film, tape):
    """The tape's wrist strap, as webbing that hangs and lies down. The scanned one stood out stiff ("they typically dont stick out without intervention", the user)."""
    import bmesh
    bm = bmesh.new(); bm.from_mesh(tape.data); bm.verts.ensure_lookup_table(); M = tape.matrix_world; seed = max(bm.verts, key=lambda v: v.co.dot(Vector((0, 1, 0))) if abs(v.co.y) > abs(v.co.z) else -9); far = max(bm.verts, key=lambda v: v.co.y); pile, seen = [far], {far}
    while pile: v = pile.pop(); [(seen.add(w), pile.append(w)) for e in v.link_edges for w in [e.other_vert(v)] if w not in seen]
    foot = min((v.co.y for v in seen)); foot = Vector((-.0025, foot + .006, min(v.co.z for v in seen) + .003)); bmesh.ops.delete(bm, geom=list(seen), context='VERTS'); bm.to_mesh(tape.data); bm.free()
    film.foot = (M.copy(), foot); return webbing(film, *film.foot)


def webbing(film, M, foot, lean=-.045, reach=.056):
    n, W = 120, .0050; u = np.linspace(0, 1, n); y = reach * np.sin(math.pi * u) ** .85; x = np.interp(u, [0, .5, 1], [-.0012, .004, .0012]) + .0085 * np.sin(2 * math.pi * u) * np.sin(math.pi * u) ** .6 + lean * np.sin(math.pi * u) ** 2  # a loop of webbing lying on its edge, which is how one comes to rest
    A = [M @ (foot + Vector((x[i], y[i], 0))) for i in range(n)]; lie = np.array([film.under(a.x, a.y) for a in A]); lie = np.convolve(np.pad(lie, 6, 'edge'), np.ones(13) / 13, 'valid') + .0004; rise = np.clip(1 - np.sin(math.pi * u) / .30, 0, 1) ** 2 * .0022; v = [(a.x + .0009 * (j / 3 - .5) * math.sin(9 * u[i]), a.y + .0014 * (j / 3 - .5), lie[i] + rise[i] + W * j / 3) for i, a in enumerate(A) for j in range(4)]; f = [(i * 4 + j, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4) for i in range(n - 1) for j in range(3)]
    web = film.paint((.014, .014, .015), .8, name='webbing'); o = film.mesh('strap', v, f, web, smooth=True); t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .0009; film.weather([o], dust=.5, specks=.6, scuffs=0, chips=0, seed=7); return o


def build(film):
    film.photo(samples=90, ev=.35, camera='slr', width=1536, iso=800, black=.03, colour=.95, contrast=.95)
    film.sky('small_workshop', '8k', strength=1.2, turn=-207, seen=.35, cap=4); film.window((1.32, .36, TOP + .70), (0, 0, TOP), (.5, .75), power=88); film.agree((0, 0, TOP))
    top, feel = film.slab('wood_planks_dirt', (1.7, .74), at=(.1, .06, TOP), thick=.045, deep=.0055); film.weather([top], dust=.22, specks=.5, scuffs=.25, chips=0, soft=.8); big = [feel]; got = {}
    def put(id, x, y, turn, **wear):
        o = film.model(id, (x, y, film.under(x, y)), turn=turn, res='4k'); bpy.context.view_layer.update(); got[id] = q = [q for q in o.children_recursive if q.type == 'MESH']; big.extend(q); film.weather(q, seed=len(got), **wear)
    put('hand_plane_no4', -.02, .03, 24, dust=.25, specks=.6, scuffs=.35, chips=.15, under=(.30, .29, .28), metal=1); put('can_rusted', .235, .225, 200, dust=.4, specks=.4, scuffs=.2, chips=0); put('small_oil_can_01', -.30, .25, 40, dust=.5, specks=.6, scuffs=.7, chips=.75, under=(.34, .32, .30), metal=1); put('measuring_tape_01', .265, -.045, 52, dust=.35, specks=.8, scuffs=.8, chips=.35, under=(.09, .09, .09), soft=.4)
    strap(film, got['measuring_tape_01'][0]); tool = film.model('flathead_screwdriver', (-.27, -.07, TOP + .014), turn=68, res='4k')
    g = np.random.default_rng(11); m = pine(film); zinc = film.paint((.62, .56, .42), .30, 1, name='zinc'); film.set_down(); small = [q for q in tool.children_recursive if q.type == 'MESH']; driver = small[0]; film.weather([driver], dust=.2, scuffs=.5, chips=.4, under=(.20, .10, .05))
    for (cx, cy), (sx, sy), k in (((.15, .10), (.09, .07), 22), ((.07, -.07), (.10, .035), 13), ((-.17, .11), (.10, .08), 8), ((-.10, -.12), (.10, .03), 4)):  # let go of above the bench, any way up
        for _ in range(k): o = shaving(film, m, g, (cx + g.normal() * sx, cy + g.normal() * sy), *((g.uniform(.05, .30), g.uniform(.020, .050), g.uniform(.0060, .0140)) if g.random() < .6 else (g.uniform(.02, .09), g.uniform(.006, .030), g.uniform(.014, .040)))); o.modifiers.clear(); o.location.z += .02 + .022 * len(small); o.rotation_euler = g.uniform(0, 6.3, 3); small.append(o)
    for _ in range(9): o = screw(film, zinc, (.15 + g.normal() * .035, -.11 + g.normal() * .03), 0); o.location.z += .02 + .022 * len(small); o.rotation_euler = g.uniform(0, 6.3, 3); small.append(o)
    fallen = film.drop(small, big); wrong = {b[0] for b in film.physical(fallen, big, say=False)}
    for o in small:
        if o is driver: continue
        if o not in fallen or o.name in wrong: bpy.data.objects.remove(o)
        elif o.data.name.startswith('shaving'): t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .00009
    left = [o for o in film.scene.objects if o.type == 'MESH' and o is not driver and o.data.name.startswith(('shaving', 'screw'))]; film.physical([driver, *left], big)
    for k, (mid, n, wide, size, most) in enumerate((((.05, .03), 1500, (.15, .09), .00022, .0030), ((-.05, -.08), 900, (.24, .08), .00018, .0022), ((.02, .06), 260, (.10, .06), .0006, .0060))): B.crumbs(film, mid, n, np.array(wide), 5 + k, ((.42, .23, .09), (.84, .66, .42)), size, most)
    film.camera([(0, (.12, -.55, TOP + .42), (.055, .04, TOP + .005))], lens=35, fstop=5.6, focus=(.0, -.01, TOP + .04), roll=1.2)
