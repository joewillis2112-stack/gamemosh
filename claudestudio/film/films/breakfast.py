"""Breakfast, half finished: a still meant to pass for a photograph. The room is a real one (photographed all round); everything on the table is scanned or made here."""
import math
import bpy, bmesh
import numpy as np
from mathutils import Vector, Matrix, noise

FILM = dict(size=(1500, 1000), fps=24, seconds=1 / 24)
TOP = .75


def lathe(film, name, profile, mat, n=160, at=(0, 0, 0)):
    p = np.array(profile, float); v = [(r * math.cos(2 * math.pi * j / n), r * math.sin(2 * math.pi * j / n), z) for r, z in p for j in range(n)]; m = len(p); f = [(i * n + j, i * n + (j + 1) % n, (i + 1) * n + (j + 1) % n, (i + 1) * n + j) for i in range(m - 1) for j in range(n)]; o = film.mesh(name, v, f, mat, smooth=True); o.location = at; return o


def curve(points, k=12):  # a smooth line through points
    P = np.array(points, float); out = []; Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    for i in range(len(P) - 1):
        a, b, c, d = Q[i:i + 4]
        for t in np.linspace(0, 1, k, endpoint=False): out.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out + [P[-1]])


def nodes(m):
    t = m.node_tree; b = next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED'); return t, b, t.nodes.new, t.links.new


def glaze(film):
    """Oatmeal stoneware: iron specks, a brown lip where the glaze ran thin, bare clay at the foot, and a surface that isn't quite flat."""
    m = film.paint((.62, .57, .49), .16, name='glaze'); t, b, n, l = nodes(m); b.inputs['Coat Weight'].default_value, b.inputs['Coat Roughness'].default_value = .5, .04
    co = n('ShaderNodeTexCoord'); z = n('ShaderNodeSeparateXYZ'); l(co.outputs['Object'], z.inputs[0]); wob = n('ShaderNodeTexNoise'); wob.inputs['Scale'].default_value = 90; l(co.outputs['Object'], wob.inputs[0]); wide = n('ShaderNodeTexNoise'); wide.inputs['Scale'].default_value = 22; wide.inputs['Detail'].default_value = 5; l(co.outputs['Object'], wide.inputs[0])
    def ramp(src, stops): r = n('ShaderNodeValToRGB'); l(src, r.inputs[0]); e = r.color_ramp.elements; [e.new(.5) for _ in stops[2:]]; [(setattr(e[i], 'position', p), setattr(e[i], 'color', (c, c, c, 1) if isinstance(c, (int, float)) else (*c, 1))) for i, (p, c) in enumerate(stops)]; return r.outputs[0]
    def mix(f, a, c): x = n('ShaderNodeMix'); x.data_type = 'RGBA'; l(f, x.inputs[0]); (l(a, x.inputs[6]) if not isinstance(a, tuple) else setattr(x.inputs[6], 'default_value', (*a, 1))); (l(c, x.inputs[7]) if not isinstance(c, tuple) else setattr(x.inputs[7], 'default_value', (*c, 1))); return x.outputs[2]
    def math_(op, a, c): x = n('ShaderNodeMath'); x.operation = op; (l(a, x.inputs[0]) if not isinstance(a, (int, float)) else setattr(x.inputs[0], 'default_value', a)); (l(c, x.inputs[1]) if not isinstance(c, (int, float)) else setattr(x.inputs[1], 'default_value', c)); return x.outputs[0]
    vor = n('ShaderNodeTexVoronoi'); vor.inputs['Scale'].default_value = 330; l(co.outputs['Object'], vor.inputs[0]); pick = n('ShaderNodeSeparateColor'); l(vor.outputs['Color'], pick.inputs[0]); size = math_('MULTIPLY', ramp(pick.outputs[0], [(.72, 0), (1, .42)]), 1); speck = math_('LESS_THAN', vor.outputs['Distance'], size)
    col = mix(ramp(wide.outputs[0], [(.35, 0), (.7, 1)]), (.60, .54, .455), (.70, .655, .58)); col = mix(math_('MULTIPLY', speck, .82), col, (.13, .075, .04))
    lip = math_('ADD', z.outputs[2], math_('MULTIPLY', math_('SUBTRACT', wob.outputs[0], .5), .006)); col = mix(ramp(math_('MULTIPLY', lip, 10), [(.905, 0), (.945, .85)]), col, (.23, .125, .06)); foot = ramp(math_('MULTIPLY', lip, 100), [(.55, 1), (.72, 0)]); col = mix(foot, col, (.42, .28, .18)); l(col, b.inputs['Base Color'])
    l(mix(foot, (.14, .14, .14), (.8, .8, .8)), b.inputs['Roughness']); inv = n('ShaderNodeInvert'); l(foot, inv.inputs[1]); l(math_('MULTIPLY', inv.outputs[0], .5), b.inputs['Coat Weight'])
    bp = n('ShaderNodeBump'); bp.inputs['Strength'].default_value, bp.inputs['Distance'].default_value = .35, .0016; soft = n('ShaderNodeTexNoise'); soft.inputs['Scale'].default_value = 34; l(co.outputs['Object'], soft.inputs[0]); l(math_('ADD', soft.outputs[0], math_('MULTIPLY', speck, .03)), bp.inputs['Height']); l(bp.outputs[0], b.inputs['Normal']); l(bp.outputs[0], b.inputs['Coat Normal']); return m


def mug(film, at, turn):
    H, R, W = .096, .0415, .0042
    out = curve([(0, .004), (.026, .004), (.030, .0005), (.0345, .0004), (.0372, .004), (.0402, .016), (R, .045), (R - .0003, .075), (R - .0008, H - .004), (R - .0014, H - .0008), (R - .0028, H), (R - .0043, H - .0016), (R - W - .0006, H - .008), (R - W, .06), (R - W - .0004, .02), (R - W - .007, .0105), (.02, .0085), (0, .008)], 8); o = lathe(film, 'mug', out, None, 200)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bm.to_mesh(o.data); bm.free()
    c = curve([(R - .003, 0, .081), (R + .013, 0, .0835), (R + .0275, 0, .074), (R + .0305, 0, .056), (R + .023, 0, .036), (R + .010, 0, .0245), (R - .003, 0, .0215)], 14); d = np.gradient(c, axis=0); d /= np.linalg.norm(d, axis=1, keepdims=True); v, f, k = [], [], 24
    for i, (p, q) in enumerate(zip(c, d)):
        u = i / (len(c) - 1); s = 1 + .55 * math.exp(-(u / .10) ** 2) + .45 * math.exp(-((1 - u) / .10) ** 2); n = np.cross(q, [0, 1, 0]); v += [tuple(p + np.array([0, 1, 0]) * math.cos(a) * .0072 * s * (1 - .12 * u) + n * math.sin(a) * .0043 * s) for a in np.linspace(0, 2 * math.pi, k, endpoint=False)]
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(len(c) - 1) for j in range(k)] + [tuple(range(k))[::-1], tuple((len(c) - 1) * k + j for j in range(k))]; h = film.mesh('handle', v, f, None, smooth=True)
    bpy.context.view_layer.objects.active = o; [x.select_set(x in (o, h)) for x in film.scene.objects]; bpy.ops.object.join(); r = o.modifiers.new('one', 'REMESH'); r.mode, r.voxel_size, r.use_smooth_shade = 'VOXEL', .00055, True; dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me
    n = len(me.vertices); P = np.empty(n * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); E = np.empty(len(me.edges) * 2, int); me.edges.foreach_get('vertices', E); E = E.reshape(-1, 2); root = np.maximum(*[np.exp(-(np.linalg.norm((P - [R, 0, z]) * [1, .8, .8], axis=1) / .0135) ** 4) for z in (.081, .0225)]); w = np.clip(.18 + root, 0, 1)[:, None]; deg = np.bincount(E.ravel(), minlength=n)[:, None]
    for it in range(34):  # clay pressed into clay: smooth the joins, and take the voxels' steps off everything
        S = np.zeros_like(P); np.add.at(S, E[:, 0], P[E[:, 1]]); np.add.at(S, E[:, 1], P[E[:, 0]]); P += (S / deg - P) * (w if it > 5 else np.maximum(w, .5)) * .6
    ang = np.arctan2(P[:, 1], P[:, 0]); P[:, :2] *= (1 + .006 * np.cos(2 * ang + 1) * P[:, 2:3].ravel() / H)[:, None]; P[:, 2] += .0006 * np.sin(ang * 2 + .4) * (P[:, 2] > .08)  # thrown by hand: never quite round
    me.vertices.foreach_set('co', P.ravel()); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); me.materials.clear(); me.materials.append(glaze(film)); o.location, o.rotation_euler = at, (0, 0, math.radians(turn))
    # the coffee: dark, clinging a little up the wall, with a broken ring of bubbles and a tide mark above it
    r, z = R - W - .0001, .079; cof = film.paint((.020, .0075, .0028), .02, name='coffee'); cof.node_tree.nodes['Principled BSDF'].inputs['IOR'].default_value = 1.34; lathe(film, 'coffee', [(r + .0004, z + .0016), (r - .0004, z + .0007), (r - .0014, z + .0002), (r - .003, z), (r * .5, z), (.0001, z)], cof, 128, at)
    b = bpy.data.materials.new('bubble'); b.use_nodes = True; t = b.node_tree; t.nodes.clear(); a, g, x, fr, u = (t.nodes.new('ShaderNode' + k) for k in ('BsdfTransparent', 'BsdfGlossy', 'MixShader', 'LayerWeight', 'OutputMaterial')); a.inputs[0].default_value = (.80, .62, .42, 1); g.inputs['Roughness'].default_value = .03; fr.inputs[0].default_value = .25; t.links.new(fr.outputs[0], x.inputs[0]); t.links.new(a.outputs[0], x.inputs[1]); t.links.new(g.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], u.inputs[0])
    rnd = np.random.default_rng(4); bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1); ball = bpy.data.meshes.new('bubble'); bm.to_mesh(ball); bm.free(); ball.materials.append(b); ball.polygons.foreach_set('use_smooth', [True] * len(ball.polygons))
    for c0, k, sp in ((2.1, 60, .5), (3.6, 34, .3), (5.2, 14, .5)):
        for _ in range(k): s = .0003 + .0011 * rnd.random() ** 4; q = c0 + rnd.normal() * sp; rr = r - s * .8 - abs(rnd.normal()) * .0016; y = film.add(bpy.data.objects.new('bubble', ball)); y.location = (at[0] + rr * math.cos(q), at[1] + rr * math.sin(q), at[2] + z + .0002); y.scale = (s, s, s * .8)
    return o


def crumbs(film, mid, n, spread, seed, tones=((.30, .115, .028), (.72, .47, .20)), size=.00042, most=.0052):
    """Flakes come in every size, a few big and very many tiny, and lie where the eating was."""
    g = np.random.default_rng(seed); m = film.paint((.52, .27, .085), .55, name='crumb'); t, b, nn, l = nodes(m); b.inputs['Subsurface Weight'].default_value, b.inputs['Subsurface Scale'].default_value = .25, .002; i = nn('ShaderNodeObjectInfo'); r = nn('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].color, e[1].color = (*tones[0], 1), (*tones[1], 1); l(i.outputs['Random'], r.inputs[0]); l(r.outputs[0], b.inputs['Base Color']); kinds = []
    for k in range(9):
        c = 7 + k % 4; a = np.sort(g.uniform(0, 2 * math.pi, c)); rad = g.uniform(.45, 1, c) * [1, .6][k % 2]; rim = np.c_[np.cos(a) * rad, np.sin(a) * rad * g.uniform(.5, .9)]; bend = g.uniform(.1, .6); z = lambda p: bend * p[:, 0] ** 2 - .2 * bend * p[:, 1] + g.normal(0, .03, len(p)); top = np.c_[rim, z(rim) + .10]; low = np.c_[rim * .95, z(rim) - .02]; v = [tuple(p) for p in top] + [tuple(p) for p in low] + [(0, 0, .13), (0, 0, 0)]; f = [(j, (j + 1) % c, 2 * c) for j in range(c)] + [((j + 1) % c + c, j + c, 2 * c + 1) for j in range(c)] + [(j + c, (j + 1) % c + c, (j + 1) % c, j) for j in range(c)]; o = film.mesh('flake', v, f, m); kinds.append(o.data); bpy.data.objects.remove(o)
    put = []; bpy.context.view_layer.update()
    for _ in range(n):
        s = min(most, size * (1 - g.random()) ** -.66); p = np.array(mid) + g.normal(0, 1, 2) * spread * (1.25 if s < .0008 else 1); z = film.under(*p); o = film.add(bpy.data.objects.new('crumb', kinds[g.integers(9)])); put.append(o); o.location = (*p, z + s * .05); o.rotation_euler = (g.normal(0, .25), g.normal(0, .25), g.uniform(0, 6.3)); o.scale = (s, s, s * g.uniform(.6, 1.3))


def linen(film):
    m = film.material('rough_linen', .16, '4k', space='UV', bump=.9); t, b, n, l = nodes(m); old = b.inputs['Base Color'].links[0].from_socket; bw = n('ShaderNodeRGBToBW'); l(old, bw.inputs[0]); r = n('ShaderNodeValToRGB'); l(bw.outputs[0], r.inputs[0]); e = r.color_ramp.elements; e[0].position, e[1].position = .06, .42; e[0].color, e[1].color = (.36, .32, .26, 1), (.70, .655, .57, 1)
    uv = n('ShaderNodeTexCoord'); x = n('ShaderNodeSeparateXYZ'); l(uv.outputs['UV'], x.inputs[0]); s = n('ShaderNodeValToRGB'); l(x.outputs[1], s.inputs[0]); s.color_ramp.interpolation = 'CONSTANT'; q = s.color_ramp.elements; q[0].color = (0, 0, 0, 1); q[1].position, q[1].color = .035, (1, 1, 1, 1)
    for p, c in ((.043, 0), (.047, 1), (.050, 0)): k = q.new(p); k.color = (c, c, c, 1)
    d = n('ShaderNodeMix'); d.data_type, d.blend_type = 'RGBA', 'MULTIPLY'; l(s.outputs[0], d.inputs[0]); l(r.outputs[0], d.inputs[6]); d.inputs[7].default_value = (.42, .12, .09, 1); l(d.outputs[2], b.inputs['Base Color']); b.inputs['Sheen Weight'].default_value, b.inputs['Sheen Roughness'].default_value = .25, .5; b.inputs['Roughness'].default_value = .85; return m


def used(film, wood):
    """What years of breakfasts leave on a lacquered top: a cup's ring, wipe marks in the shine, a few scratches."""
    t, b, n, l = nodes(wood); c = n('ShaderNodeTexCoord'); g = lambda op, a, d, e=0: (lambda x: ([setattr(x, 'operation', op)], [l(v, x.inputs[i]) if hasattr(v, 'links') else setattr(x.inputs[i], 'default_value', v) for i, v in enumerate((a, d, e))], x.outputs[0])[-1])(n('ShaderNodeMath')); geo = n('ShaderNodeNewGeometry')
    def tex(scale, stretch, detail=4): m = n('ShaderNodeMapping'); m.inputs['Scale'].default_value = stretch; m.inputs['Rotation'].default_value[2] = .5; l(geo.outputs['Position'], m.inputs[0]); x = n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = scale, detail; l(m.outputs[0], x.inputs[0]); return x.outputs[0]
    wipe = tex(9, (1, 5, 1)); blot = tex(30, (1, 1, 1), 6); fine = tex(260, (1, 26, 1), 2); rough = g('ADD', g('MULTIPLY', wipe, .26), g('MULTIPLY', blot, .16)); rough = g('ADD', rough, g('MULTIPLY', g('GREATER_THAN', fine, .665), .16)); mark = 0
    for (x, y), r, wide, deep in (((.075, -.165), .0372, .0011, .75), ((.105, .165), .0368, .0009, .5)):
        p = n('ShaderNodeVectorMath'); p.operation = 'DISTANCE'; l(geo.outputs['Position'], p.inputs[0]); p.inputs[1].default_value = (x, y, TOP); d = g('ABSOLUTE', g('SUBTRACT', g('ADD', p.outputs['Value'], g('MULTIPLY', g('SUBTRACT', blot, .5), .0022)), r), 0); ring = g('SUBTRACT', 1, g('MINIMUM', g('DIVIDE', d, wide), 1)); ring = g('MULTIPLY', ring, g('MULTIPLY', g('GREATER_THAN', tex(14, (1, 1, 1), 2), .43), deep)); mark = g('MAXIMUM', ring, mark)
    old = b.inputs['Base Color'].links[0].from_socket; k = n('ShaderNodeMix'); k.data_type, k.blend_type = 'RGBA', 'MULTIPLY'; l(mark, k.inputs[0]); l(old, k.inputs[6]); k.inputs[7].default_value = (.30, .20, .13, 1); l(k.outputs[2], b.inputs['Base Color']); l(g('ADD', g('MULTIPLY', rough, .9), g('MULTIPLY', mark, .2)), b.inputs['Coat Roughness']); b.inputs['Coat Weight'].default_value = .55


def knife(film, at, turn):
    """A table knife from a drawer: one piece of steel, a bit scratched."""
    L = .212; S = np.linspace(0, 1, 60); half = np.interp(S, [0, .04, .10, .30, .43, .50, .56, .80, .93, .985, 1], [.0052, .0078, .0082, .0060, .0046, .0050, .0085, .0098, .0096, .0062, .0015]); th = np.interp(S, [0, .06, .40, .52, .60, 1], [.0032, .0046, .0036, .0026, .0011, .0008]); off = np.interp(S, [0, .55, .9, 1], [0, 0, .0012, .0052]); k = 20; v = [(L * (s - .5), off[i] + half[i] * math.cos(a), th[i] / 2 * (1 + (abs(math.sin(a)) ** .7) * (1 if math.sin(a) > 0 else -1))) for i, s in enumerate(S) for a in np.linspace(0, 2 * math.pi, k, endpoint=False)]
    f = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(59) for j in range(k)] + [tuple(range(k))[::-1], tuple(59 * k + j for j in range(k))]; m = film.paint((.60, .585, .56), .2, 1, name='steel'); t, b, n, l = nodes(m); c = n('ShaderNodeTexCoord'); p = n('ShaderNodeMapping'); p.inputs['Scale'].default_value = (1, 30, 30); l(c.outputs['Object'], p.inputs[0]); x = n('ShaderNodeTexNoise'); x.inputs['Scale'].default_value, x.inputs['Detail'].default_value = 60, 5; l(p.outputs[0], x.inputs[0]); r = n('ShaderNodeMapRange'); l(x.outputs[0], r.inputs[0]); r.inputs[3].default_value, r.inputs[4].default_value = .10, .34; l(r.outputs[0], b.inputs['Roughness']); o = film.mesh('knife', v, f, m, smooth=True); o.location, o.rotation_euler = at, (0, 0, math.radians(turn)); return o


def napkin(film, at, turn, size=.36, n=64, seed=3, bend=1.3, wave=.18, lean=25):
    """Linen, dropped, not arranged: a cloth falls on the table and is left as it lands."""
    v = [(size * (i / n - .5), size * (j / n - .5), 0) for j in range(n + 1) for i in range(n + 1)]; f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]; uv = [(x / size + .5, y / size + .5) for x, y, _ in v]; m = linen(film); o = film.mesh('napkin', v, f, m, smooth=True)
    l = o.data.uv_layers.new(name='uv'); l.data.foreach_set('uv', np.array([uv[i] for p in f for i in p], np.float32).ravel() * (size)); P = np.array(v); q = np.linspace(-size / 2, size / 2, 2001); th = bend * np.sin(2 * math.pi * q / wave + seed + 1.4 * np.sin(q * 13 + seed)) * np.interp(np.abs(q), [0, size * .3, size * .5], [1, .8, .25]); X_, Z_ = np.cumsum(np.cos(th)) * size / 2000, np.cumsum(np.sin(th)) * size / 2000; u = P[:, 0] + .10 * P[:, 1] * np.sin(P[:, 1] * 9)  # only bent, never stretched: what cloth can do
    P[:, 0], P[:, 2] = np.interp(u, q, X_ - X_.mean()), np.interp(u, q, Z_); a = math.radians(lean); P[:, 1], P[:, 2] = P[:, 1] * math.cos(a), P[:, 2] + P[:, 1] * math.sin(a); P[:, 2] += .012 - P[:, 2].min(); o.data.vertices.foreach_set('co', P.ravel()); o.location, o.rotation_euler = at, (0, 0, math.radians(turn))
    bpy.context.view_layer.update(); return o


def build(film):
    film.photo(samples=170, ev=.2, iso=800, warm=.17, black=.03, colour=.92)
    film.sky('kiara_interior', '8k', strength=1, turn=-219)
    wood = film.material('oak_veneer_01', .9, '4k', dark=.62, tint=(1, .86, .70), bump=.5); used(film, wood); top = film.box((1.5, .86, .034), (0, .02, TOP - .017), (0, 0, 0), wood, bevel=.004)
    film.model('wooden_cutting_board', (-.075, -.005, TOP), turn=14, res='4k'); bpy.context.view_layer.update(); z = film.under(-.10, .0); film.model('croissant', (-.095, .0, z - .0015), turn=-28, res='4k'); mug(film, (.232, .10, TOP), -42); film.model('jug_01', (-.27, .30, TOP), turn=150, res='4k')
    knife(film, (.175, -.095, TOP + .0003), 68)
    cloth = film.settle(napkin(film, (.365, -.09, TOP), 196), 50, on=[top], bending_stiffness=4.0); su = cloth.modifiers.new('fine', 'SUBSURF'); su.levels = su.render_levels = 2; so = cloth.modifiers.new('thick', 'SOLIDIFY'); so.thickness = .0007
    crumbs(film, (-.085, -.05), 620, np.array([.075, .038]), 1); crumbs(film, (.06, -.16), 130, np.array([.12, .05]), 2)
    film.camera([(0, (.055, -.66, TOP + .30), (.05, .03, TOP + .05))], lens=42, fstop=2.6, focus=(-.03, -.045, TOP + .06), roll=1.1)
