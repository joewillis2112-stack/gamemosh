"""The Long Dusk: a lantern wagon camped on the plains after sunset."""
import math
import bpy
from mathutils import Vector, noise
from studio import fbm

FILM = dict(size=(1280, 536), fps=24, seconds=6, samples=10, exposure=.35)

WAGON, TURN = (-1.0, 1.2, 0), 28     # where it stands, and its heading
FIRE = (2.35, -1.55, 0)


def ground_height(x, y):
    r = math.hypot(x, y)
    return fbm(x * .22, y * .22, 4, 2) * .10 + fbm(x * .03, y * .03, 3, 9) * min(1, max(0, (r - 6) / 30)) * 1.6


def ground(film):
    n, w = 260, 70.0
    # Finer near the camera: the grid is squeezed toward the middle.
    def at(i): u = i / n * 2 - 1; return w * (.25 * u + .75 * u ** 3)
    verts, dens, stones = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = at(i), at(j)
            verts.append((x, y, ground_height(x, y)))
            d = max(0, min(1, .75 + fbm(x * .35, y * .35, 3, 30) * 1.3))
            f = math.hypot(x - FIRE[0], y - FIRE[1])
            d *= max(.0, min(1, (f - 1.5) / 1.8))                                # trodden round the fire
            path = abs((x + .9 + fbm(y * .1, 0, 2, 4) * 1.2) * .94 - (y - 1) * .5)     # the wagon road
            d *= .3 + .7 * max(0, min(1, (path - .5) / 1.2)) if y > 3 else 1
            wx, wy = x - WAGON[0], y - WAGON[1]
            a = math.radians(-TURN); lx, ly = wx * math.cos(a) - wy * math.sin(a), wx * math.sin(a) + wy * math.cos(a)
            if abs(lx) < 1.9 and abs(ly) < .75: d *= .35                          # in the wagon's shade
            far = math.hypot(x - .7, y + 8.4)                                   # only as much as the camera can see
            d *= max(.035, min(1, 1.25 - far / 17)) * (1 if y > -8.9 and abs(x - .7) < 3 + .62 * (y + 9) else 0)
            dens.append(d); stones.append(1 if far < 22 else .06)
    faces = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    o = film.mesh('ground', verts, faces, film.material('grass_path_2', 2.6, res='4k', tint=(.95, .74, .52), dark=.42, bump=1.6), smooth=True)
    for name, vals in (('grass', dens), ('stones', stones)):
        g = o.vertex_groups.new(name=name)
        for i, v in enumerate(vals):
            if v > .01: g.add([i], v, 'REPLACE')
    return o


def hills(film):
    """Ridges, each farther and nearer the sky's own colour."""
    for k, (dist, tall, color, haze) in enumerate([(160, 10, (.05, .042, .035), .16), (420, 38, (.05, .045, .045), .42), (1100, 120, (.05, .05, .06), .72)]):
        verts, faces, n = [], [], 220
        for i in range(n + 1):
            x = (i / n - .5) * dist * 4.5
            h = tall * (.45 + .75 * fbm(x / dist * 1.7, k * 9, 7, 60 + k * 11))
            for z, back in ((-12, 0), (h * .55, .02), (h, .1)): verts.append((x, dist * (1 + back + .05 * fbm(x / dist * 3, 5, 3, k)), z))
        for i in range(n):
            for r in range(2): a = i * 3 + r; faces.append((a, a + 3, a + 4, a + 1))
        m = film.paint(color, 1, name=f'ridge{k}')
        b = next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED')
        b.inputs['Emission Color'].default_value, b.inputs['Emission Strength'].default_value = (.30, .235, .27, 1), haze * .42
        film.mesh(f'ridge{k}', verts, faces, m, smooth=True)


def wheel(film, r, at, parent, wood, iron, turn=0, lean=0):
    g = film.group('wheel', at, 0); g.parent = parent
    g.rotation_euler = (math.radians(90 + lean), math.radians(turn), 0)

    def ring(r0, r1, w, mat, name, n=72):
        v, f = [], []
        for i in range(n):
            a = i / n * math.tau
            for rr, z in ((r0, -w / 2), (r1, -w / 2), (r1, w / 2), (r0, w / 2)): v.append((rr * math.cos(a), rr * math.sin(a), z))
        for i in range(n):
            for k in range(4): a, b = i * 4 + k, i * 4 + (k + 1) % 4; f.append((a, b, (b + 4) % (n * 4), (a + 4) % (n * 4)))
        o = film.mesh(name, v, f, mat, parent=g)
        b = o.modifiers.new('bevel', 'BEVEL'); b.width, b.segments = .004, 2
        return o
    ring(r - .075, r - .008, .055, wood, 'felloe'); ring(r - .009, r, .06, iron, 'tyre')
    for w, rr in ((.24, .07), (.14, .095)): ring(.012, rr, w, wood, 'hub', 28)
    for z in (.1, -.1): ring(.012, .078, .02, iron, 'hub band', 28) .location.z = z
    n = 14 if r > .65 else 12
    for i in range(n):
        a = i / n * 360
        s = film.box((r - .15, .036, .028), ((.08 + (r - .15) / 2) * math.cos(math.radians(a)), (.08 + (r - .15) / 2) * math.sin(math.radians(a)), 0), (0, 0, a), wood, .008, g, name='spoke')


def cover(film, parent, cloth):
    """Canvas over the bows: it sags between them, flares at the ends and is drawn in by a rope at the back."""
    L, nu, nv, bows = 1.62, 150, 90, 6
    v, uv = [], []
    for i in range(nu + 1):
        u = i / nu * 2 - 1
        end = max(0, abs(u) - .9) / .1
        for j in range(nv + 1):
            a = j / nv * math.pi
            c, s = math.cos(a), math.sin(a)
            y = .66 * math.copysign(abs(c) ** .62, c)
            z = 1.36 + 1.28 * abs(s) ** .66
            x = L * u + math.copysign(1, u) * .26 * abs(u) ** 3 * abs(s) ** 1.2              # the bonnet
            t = (u / .9 * .5 + .5) * (bows - 1); between = math.sin(math.pi * (t % 1)) ** 2 if abs(u) < .9 else 0
            sag = between * (.045 + .02 * noise.noise((round(t - .5), 3, 1)))
            pull = noise.noise((u * 9, a * 3, 2)) * .014 + noise.noise((u * 26, a * 5, 7)) * .006
            fold = math.sin(a * 46 + 3 * noise.noise((a * 3, 1, u))) * .017 * end
            k = 1 - sag - end * (.16 if u < 0 else .05)
            z = 1.36 + (z - 1.36) * k + (pull + fold) * s
            y = y * k + (pull + fold) * c
            skirt = max(0, 1 - s * 3.2)                                                  # the lower edge ripples between its ties
            y += math.copysign(1, c) * skirt * (.018 * math.sin(u * 40) + .02)
            v.append((x, y, z)); uv.append((u * L, a))
    f = [(i * (nv + 1) + j, (i + 1) * (nv + 1) + j, (i + 1) * (nv + 1) + j + 1, i * (nv + 1) + j + 1) for i in range(nu) for j in range(nv)]
    o = film.mesh('cover', v, f, cloth, smooth=True, parent=parent, uvs=uv)
    return L


def canvas(film):
    m = bpy.data.materials.new('canvas'); m.use_nodes = True
    t = m.node_tree; t.nodes.clear()
    n, l = t.nodes.new, t.links.new
    out, dif, tra, mix, coord = n('ShaderNodeOutputMaterial'), n('ShaderNodeBsdfDiffuse'), n('ShaderNodeBsdfTranslucent'), n('ShaderNodeMixShader'), n('ShaderNodeTexCoord')
    stain, ramp, streak = n('ShaderNodeTexNoise'), n('ShaderNodeValToRGB'), n('ShaderNodeMapping')
    streak.inputs['Scale'].default_value = (3.2, 1.1, .7)
    stain.inputs['Scale'].default_value, stain.inputs['Detail'].default_value, stain.inputs['Roughness'].default_value = 1.7, 8, .62
    l(coord.outputs['Object'], streak.inputs[0]); l(streak.outputs[0], stain.inputs[0]); l(stain.outputs[0], ramp.inputs[0])
    e = ramp.color_ramp.elements
    e[0].position, e[0].color, e[1].position, e[1].color = .3, (.36, .29, .2, 1), .62, (.74, .66, .52, 1)
    weave = n('ShaderNodeTexNoise'); weave.inputs['Scale'].default_value, weave.inputs['Detail'].default_value = 260, 2
    bump = n('ShaderNodeBump'); bump.inputs['Strength'].default_value, bump.inputs['Distance'].default_value = .35, .002
    l(coord.outputs['Object'], weave.inputs[0]); l(weave.outputs[0], bump.inputs['Height'])
    for b in (dif, tra): l(ramp.outputs[0], b.inputs[0]); l(bump.outputs[0], b.inputs['Normal'])
    mix.inputs[0].default_value = .42
    l(dif.outputs[0], mix.inputs[1]); l(tra.outputs[0], mix.inputs[2]); l(mix.outputs[0], out.inputs[0])
    return m


def wagon(film):
    g = film.group('wagon', WAGON, TURN)
    g.location.z = ground_height(WAGON[0], WAGON[1]) - .02
    board = film.material('weathered_planks', 1.5, tint=(1, .84, .66), dark=.75, bump=1.3)
    beam = film.material('rough_wood', .9, tint=(1, .85, .7), dark=.62, bump=1.2)
    iron = film.paint((.055, .05, .047), .5, .85, name='iron')
    rope = film.paint((.36, .27, .16), .95, name='rope')
    R, F = .72, .58
    # running gear
    for x, r in ((-1.05, R), (1.12, F)):
        film.box((.13, 1.36, .13), (x, 0, r), material=beam, parent=g, rough=.004)
        film.box((.12, 1.12, .92 - r), (x, 0, r + (.92 - r) / 2 + .03), material=beam, parent=g, rough=.004)
        for side in (-1, 1):
            wheel(film, r, (x, side * .79, r), g, beam, iron, turn=film.random.uniform(0, 25), lean=side * 2.5)
            film.box((.06, .3, .06), (x, side * .78, r), material=iron, parent=g)
    film.box((2.5, .11, .11), (.05, 0, .82), material=beam, parent=g, rough=.005)
    # bed
    for i in range(6): film.box((3.2, .185, .035), (0, -.48 + i * .192, .955), material=board, parent=g, rough=.004, bevel=.004)
    for side in (-1, 1):
        for k in range(3): film.box((3.24, .03, .188), (0, side * .585, 1.075 + k * .195), (film.random.uniform(-.8, .8), 0, 0), board, .005, g, .004)
        for i in range(5): film.box((.075, .035, .66), (-1.45 + i * .725, side * .617, 1.24), material=beam, parent=g, rough=.004)
        for i in range(5): film.box((.012, .012, .03), (-1.45 + i * .725, side * .64, 1.42), material=iron, parent=g, bevel=.003)
    for end in (-1, 1):
        for k in range(2 if end > 0 else 3): film.box((.03, 1.14, .19), (end * 1.6, 0, 1.075 + k * .195), material=board, parent=g, bevel=.005, rough=.004)
    # the tongue, down on the grass, with its yoke
    film.box((2.75, .1, .09), (2.62, 0, .34), (0, 10.5, 0), beam, .015, g, .008)
    film.box((.09, 1.15, .08), (1.75, 0, .56), material=beam, parent=g, rough=.006)
    film.tube([(3.75, -.62 + i * .0775, .17 + .05 * math.cos((i / 16 - .5) * math.pi * 4)) for i in range(17)], .05, beam, g, 10, 'yoke')
    # bows and canvas
    bow = beam
    for i in range(6):
        u = (i / 5 * 2 - 1) * .9
        pts = []
        for j in range(41):
            a = j / 40 * math.pi; c, s = math.cos(a), math.sin(a)
            pts.append((1.62 * u + math.copysign(1, u) * .26 * abs(u) ** 3 * abs(s) ** 1.2, .62 * math.copysign(abs(c) ** .62, c), 1.36 + 1.225 * abs(s) ** .66))
        film.tube(pts, .016, bow, g, name='bow')
    cover(film, g, canvas(film))
    # ropes from the canvas's edge to the bed
    for side in (-1, 1):
        for i in range(9):
            x = -1.5 + i * .375
            film.tube([(x, side * .70, 1.40), (x + .02, side * .675, 1.27), (x + film.random.uniform(-.04, .04), side * .635, 1.14)], .006, rope, g, name='tie')
    # what it carries
    film.model('wine_barrel_01', (-.95, .1, .98), 20, scale=.62, parent=g)
    film.model('wooden_crate_01', (.3, .18, .98), 95, scale=.9, parent=g)
    film.model('wooden_crate_02', (-.25, -.2, .98), 80, scale=.85, parent=g)
    film.model('wooden_bucket_01', (-1.2, -.99, .43), 40, scale=.8, parent=g)
    film.tube([(-1.2, -.99, .8), (-1.2, -.97, .92), (-1.2, -.68, .95)], .007, rope, g)
    film.lamp((.35, 0, 1.95), 95, (1, .5, .17), .06, flicker=.35, speed=5, seed=3).parent = g
    # the lantern at the front bow, swinging a little
    swing = film.group('swing', (1.86, -.30, 2.22)); swing.parent = g
    for f in range(0, film.frames + 2):
        t = f / film.fps
        swing.rotation_euler = (math.radians(3.2 * math.sin(t * 2.1)), math.radians(2.2 * math.sin(t * 1.7 + 1)), 0)
        swing.keyframe_insert('rotation_euler', frame=f)
    lantern = film.model('Lantern_01', (0, 0, -.42), 30, parent=swing)
    film.tube([(0, 0, .07), (0, 0, -.03)], .005, iron, swing)
    flame = film.paint((1, .6, .3), glow=((1, .5, .16), 60), name='wick')
    film.box((.012, .012, .035), (0, 0, -.27), material=flame, parent=swing, bevel=.004)
    film.lamp((0, 0, -.26), 9, (1, .52, .2), .02, flicker=.3, seed=5).parent = swing
    return g


def camp(film):
    z = ground_height(*FIRE[:2])
    burning = [film.model('stone_fire_pit', (*FIRE[:2], z - .06), 15, scale=.82)]
    char = film.material('burned_ground_01', .6, dark=.55, bump=1)
    logs = film.load('dry_branches_medium_01', '2k')
    logs = [o for o in logs if o.type == 'MESH' and max(o.dimensions) > .3][:3]
    for i in range(9):                                                                   # a teepee of wood
        a = i / 9 * math.tau + film.random.uniform(-.2, .2)
        r = .24
        top = Vector((FIRE[0] + math.cos(a + 2.6) * .03, FIRE[1] + math.sin(a + 2.6) * .03, z + .44 + film.random.uniform(-.05, .05)))
        foot = Vector((FIRE[0] + math.cos(a) * r, FIRE[1] + math.sin(a) * r, z + .06))
        d, k = top - foot, 7
        pts = [foot + d * (j / k) + Vector([film.random.uniform(-.008, .008) for _ in range(3)]) for j in range(k + 1)]
        burning.append(film.tube(pts, film.random.uniform(.018, .034), char, sides=8, name='log'))
    ember = film.paint((.05, .02, .01), .9, glow=((1, .13, .015), 14), name='ember')
    for i in range(46):
        a, r = film.random.uniform(0, math.tau), film.random.uniform(0, .21)
        s = film.random.uniform(.012, .035)
        film.box((s, s * 1.3, s * .7), (FIRE[0] + math.cos(a) * r, FIRE[1] + math.sin(a) * r, z + .075), [film.random.uniform(0, 90) for _ in range(3)], ember if i % 3 else char, .004, rough=.004, name='ember')
    film.fire((FIRE[0], FIRE[1], z + .08), .24, 1.25, res=96, wind=(.05, .02), glow=30)
    film.lamp((FIRE[0], FIRE[1], z + .62), 170, (1, .42, .13), .16, flicker=.5, speed=5, seed=1, skip=burning)
    film.lamp((FIRE[0], FIRE[1], z + .5), 9, (1, .36, .1), .14, flicker=.5, speed=5, seed=1, only=burning)
    film.sparks((FIRE[0], FIRE[1], z + .2), 44, seed=4)
    film.model('folding_wooden_stool', (3.55, -.75, ground_height(3.55, -.75)), 200)
    film.model('wooden_crate_02', (3.35, -2.35, ground_height(3.35, -2.35)), 30, scale=.9)
    film.model('brass_pot_02', (3.32, -2.32, ground_height(3.35, -2.35) + .30), 70, scale=.75)
    film.model('wooden_bucket_02', (1.12, -.75, ground_height(1.12, -.75) - .015), 0, scale=.8)
    film.model('tree_stump_01', (-3.1, -2.3, ground_height(-3.1, -2.3) - .05), 60, scale=.55)
    for i in range(3): film.model('dry_branches_medium_01', (.55 - i * .13, -2.5 + i * .12, ground_height(.5, -2.4) + i * .03), 60 + i * 25, scale=.8, only='_a' if i == 0 else None)


def build(film):
    film.sky('belfast_sunset_puresky', '4k', strength=.15, turn=-115, seen=1.7)
    g = ground(film)
    hills(film)
    wagon(film)
    camp(film)
    film.scatter(g, film.grass(dry=.72), 95, (.6, 1.35), sway=9, wind=(1, .2), mask='grass', seed=3)
    film.scatter(g, [o for o in film.load('wild_rooibos_bush', '1k', lod=1) if o.type == 'MESH'],   .09, (.45, .9), sway=2, wind=(1, .2), mask='grass', seed=5)
    film.scatter(g, [o for o in film.load('namaqualand_stones_01', '1k', lod=1) if o.type == 'MESH'], 1.2, (.5, 1.2), mask='stones', seed=8)
    film.camera([(0, (.95, -8.3, 1.32), (.62, 0, 1.14)), (6, (.7, -7.0, 1.34), (.6, 0, 1.16))], lens=32, fstop=2.4, focus=(-.2, -.2, 1.4), shake=.02)
