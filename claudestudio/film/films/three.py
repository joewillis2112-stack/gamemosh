"""Round three: one thing on a table, framed the way people frame one thing on a table."""
import math
import bpy
import numpy as np
import breakfast as B

FILM = dict(size=(1536, 1024), fps=24, seconds=1 / 24)
TOP = B.TOP


def glass(film, got):
    """Coated glass: nearly black to look into, a clear picture of the window on it, violet where it turns away, a breath of haze."""
    for o in got:
        for sl in o.material_slots:
            if sl.material and sl.material.name.endswith('_lens'):
                m = sl.material = film.paint((.004, .004, .006), .03, name='coated'); t, b, n, l = B.nodes(m); b.inputs['IOR'].default_value = 1.38; b.inputs['Specular Tint'].default_value = (.62, .50, 1, 1); b.inputs['Coat Weight'].default_value, b.inputs['Coat Roughness'].default_value, b.inputs['Coat IOR'].default_value, b.inputs['Coat Tint'].default_value = .6, .015, 1.25, (.75, 1, .85, 1); x = n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = 160, 6; c = n('ShaderNodeTexCoord'); l(c.outputs['Object'], x.inputs[0]); r = n('ShaderNodeMapRange'); l(x.outputs[0], r.inputs[0]); r.inputs[1].default_value, r.inputs[2].default_value, r.inputs[3].default_value, r.inputs[4].default_value = .45, .75, .02, .16; l(r.outputs[0], b.inputs['Roughness'])


def build(film):
    film.photo(samples=75, ev=.45, camera='slr', width=1536, iso=800, warm=-.10, black=.03, colour=.95)
    film.sky('lythwood_room', '8k', strength=.8, turn=163, seen=.7, cap=4); film.window((-1.15, .50, TOP + .62), (0, 0, TOP), (.6, .85), power=60); film.lamp((.34, -1.25, TOP + 1.15), 5, (1, .80, .58), .07); film.agree((0, 0, TOP))
    top, feel = film.slab('wood_table_worn', (1.5, .95), at=(0, .16, TOP), thick=.03, tile=1.25, deep=.0004, step=.0015, shift=(.2, .1), bump=.18); film.weather([top], dust=.10, specks=.10, scuffs=.7, chips=0, soft=.35, dirt=(.45, .42, .38)); film.set_down(); got = []
    def put(id, x, y, turn, lift=0, only=None, **wear): o = film.model(id, (x, y, film.under(x, y) + lift), turn=turn, res='4k', only=only); bpy.context.view_layer.update(); q = [q for q in o.children_recursive if q.type == 'MESH']; got.extend(q); film.weather(q, seed=len(got), **wear)
    put('Camera_01', .0, .0, 22, dust=.22, specks=.5, scuffs=.35, chips=0, soft=.4, skip=('_lens',)); glass(film, got)
    put('binder_notebook', .275, .115, 66, dust=.2, specks=.3, scuffs=.4, chips=.2, under=(.30, .20, .12))
    film.set_down(); film.physical(got, [feel])
    B.crumbs(film, (.02, -.05), 60, np.array([.22, .10]), 3, ((.35, .33, .30), (.75, .72, .66)), .00016, .0012)
    body = next(q for q in got if q.name.startswith('Camera_01') and 'strap' not in q.name); P = film._points(body); eye = np.array([.055, -.40, TOP + .165]); mid = (P.min(0) + P.max(0)) / 2; near = P[np.argsort(np.linalg.norm(P - eye, axis=1))[:60]].mean(0)
    film.camera([(0, tuple(mid + [.06, -.365, .125]), tuple(mid + [.012, -.03, -.012]))], lens=50, fstop=5.0, focus=tuple(near + [0, .012, 0]), roll=-1.4)
