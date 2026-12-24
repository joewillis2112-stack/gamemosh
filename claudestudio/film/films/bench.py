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


def build(film):
    film.photo(samples=130, ev=1.6, camera='compact', width=1024, contrast=.93, iso=420, sharpen=1.0)
    film.sky('small_workshop', '8k', strength=.26, turn=-207)
    wood = film.material('wood_planks_dirt', 1.0, '4k', bump=1.0); top = film.box((2.0, .74, .045), (.1, .06, TOP - .0225), (0, 0, 0), wood, bevel=.004); bpy.context.view_layer.update(); big = [top]
    def put(id, x, y, turn, tilt=(0, 0)): o = film.model(id, (x, y, film.under(x, y)), turn=turn, tilt=tilt, res='4k'); bpy.context.view_layer.update(); big.extend(q for q in o.children_recursive if q.type == 'MESH')
    put('hand_plane_no4', -.02, .03, 24); put('can_rusted', .235, .225, 200); put('small_oil_can_01', -.30, .27, 40); put('measuring_tape_01', .265, -.045, 52); tool = film.model('flathead_screwdriver', (-.20, -.115, TOP + .012), turn=80, res='4k')
    g = np.random.default_rng(11); m = pine(film); zinc = film.paint((.62, .56, .42), .30, 1, name='zinc'); film.set_down(); small = [q for q in tool.children_recursive if q.type == 'MESH']; driver = small[0]
    for (cx, cy), (sx, sy), k in (((.15, .10), (.09, .07), 22), ((.07, -.07), (.10, .035), 13), ((-.17, .11), (.10, .08), 8), ((-.10, -.12), (.10, .03), 4)):  # let go of above the bench, any way up
        for _ in range(k): o = shaving(film, m, g, (cx + g.normal() * sx, cy + g.normal() * sy), *((g.uniform(.05, .30), g.uniform(.020, .050), g.uniform(.0060, .0140)) if g.random() < .6 else (g.uniform(.02, .09), g.uniform(.006, .030), g.uniform(.014, .040)))); o.modifiers.clear(); o.location.z += .02 + .022 * len(small); o.rotation_euler = g.uniform(0, 6.3, 3); small.append(o)
    for _ in range(9): o = screw(film, zinc, (.15 + g.normal() * .035, -.11 + g.normal() * .03), 0); o.location.z += .02 + .022 * len(small); o.rotation_euler = g.uniform(0, 6.3, 3); small.append(o)
    fallen = film.drop(small, big); wrong = {b[0] for b in film.physical(fallen, big, say=False)}
    for o in small:
        if o is driver: continue
        if o not in fallen or o.name in wrong: bpy.data.objects.remove(o)
        elif o.data.name.startswith('shaving'): t = o.modifiers.new('t', 'SOLIDIFY'); t.thickness = .00009
    left = [o for o in film.scene.objects if o.type == 'MESH' and o is not driver and o.data.name.startswith(('shaving', 'screw'))]; film.physical([driver, *left], big)
    dust = ((.50, .30, .13), (.80, .60, .36)); B.crumbs(film, (.05, .03), 2200, np.array([.15, .09]), 5, dust, .00036, .0040); B.crumbs(film, (-.05, -.08), 1200, np.array([.22, .07]), 6, dust, .00030, .0030)
    film.camera([(0, (.10, -.47, TOP + .50), (.045, .045, TOP))], lens=30, fstop=14, focus=(.0, -.01, TOP + .04), roll=2.3); film.flash(2.2)
