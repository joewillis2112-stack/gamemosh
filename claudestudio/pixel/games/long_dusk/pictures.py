"""The Long Dusk (2-bit game): its places, built with the film kit and rendered small. pixel/bake.py makes them 2-bit.
.cache/film/venv/bin/python pixel/games/long_dusk/pictures.py [names]  ->  build/pixel/long_dusk/raw/*.png"""
import math, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); STUDIO = os.path.join(HERE, '..', '..', '..')
sys.path[:0] = [os.path.join(STUDIO, 'film'), os.path.join(STUDIO, 'film', 'films')]
import bpy
import long_dusk as L
from mathutils import noise
from studio import Film, fbm

OUT = os.path.abspath(os.path.join(STUDIO, 'build', 'pixel', 'long_dusk', 'raw'))
W, H, X = 192, 112, 3


def land(film, height, mat, w=60, n=150, at=(0, 0)):
    p = [((i / n * 2 - 1)) for i in range(n + 1)]
    sq = [w * (.3 * u + .7 * u ** 3) for u in p]
    v = [(x + at[0], y + at[1], height(x + at[0], y + at[1])) for y in sq for x in sq]
    f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    return film.mesh('land', v, f, mat, smooth=True)


def water(film, z=0, w=900, wave=.05, dark=.02):
    m = film.paint((dark, dark, dark * 1.2), .06, name='water')
    t = m.node_tree; n = t.nodes.new('ShaderNodeTexNoise'); b = t.nodes.new('ShaderNodeBump'); c = t.nodes.new('ShaderNodeTexCoord'); s = t.nodes.new('ShaderNodeMapping')
    s.inputs['Scale'].default_value = (.5, 1.6, 1); n.inputs['Scale'].default_value = 1.4; b.inputs['Distance'].default_value = wave
    t.links.new(c.outputs['Object'], s.inputs[0]); t.links.new(s.outputs[0], n.inputs[0]); t.links.new(n.outputs[0], b.inputs['Height'])
    t.links.new(b.outputs[0], next(x for x in t.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Normal'])
    return film.mesh('water', [(-w, -w, z), (w, -w, z), (w, w, z), (-w, w, z)], [(0, 1, 2, 3)], m)


def house(film, at, turn, size=(4, 5, 2.6), roof=1.9, lit=True):
    g = film.group('house', at, turn); w, d, h = size
    wall, tile, beam = film.house_mats
    film.box((w, d, h), (0, 0, h / 2), material=wall, parent=g, bevel=0)
    film.mesh('gable', [(-w / 2, -d / 2, h), (w / 2, -d / 2, h), (0, -d / 2, h + roof), (-w / 2, d / 2, h), (w / 2, d / 2, h), (0, d / 2, h + roof)], [(0, 1, 2), (3, 5, 4)], wall, parent=g)
    a = math.degrees(math.atan2(roof, w / 2)); l = math.hypot(roof, w / 2) + .45
    for s in (-1, 1): film.box((l, d + .7, .1), (s * (w / 4 + .1), 0, h + roof / 2 - .08), (0, s * a, 0), tile, .01, g)
    glow = film.paint((1, .7, .4), glow=((1, .55, .22), 5), name='window')
    for x in (-w * .25, w * .25): film.box((.62, .06, .8), (x, -d / 2, h * .56), material=glow if lit else beam, parent=g, bevel=0); film.box((.07, .1, .8), (x, -d / 2 - .02, h * .56), material=beam, parent=g, bevel=0)
    film.box((.8, .08, 1.7), (0, -d / 2, .85), material=beam, parent=g, bevel=0)
    film.box((.5, .5, 1.5), (w * .22, d * .2, h + roof), material=wall, parent=g, bevel=0)


def sky(film, strength=.3, seen=1.6, id='belfast_sunset_puresky', turn=-115): film.sky(id, '2k', strength, turn, seen)


def put_wagon(film, at, turn):
    keep = L.WAGON, L.TURN, L.ground_height
    L.WAGON, L.TURN, L.ground_height = at, turn, lambda x, y: at[2]
    g = L.wagon(film); L.WAGON, L.TURN, L.ground_height = keep
    return g


def camp(f):
    L.build(f); f.camera([(0, (2.1, -8.6, 1.35), (.35, 0, 1.45))], lens=36)

def river(f):
    sky(f, .35); h = lambda x, y: -.9 + 1.6 * min(1, max(0, (abs(y - 6 - math.sin(x * .12) * 1.5) - 4.2) / 3)) + fbm(x * .2, y * .2, 4, 3) * .35
    g = land(f, h, f.material('dry_ground_rocks', 3, dark=.6), 70, at=(0, 6)); water(f, -.28, wave=.09); L.hills(f)
    f.scatter(g, [o for o in f.load('coast_land_rocks_02', '1k') if o.type == 'MESH'], .012, (.2, .5), seed=4)
    for x, y, s, t in ((-3.6, 5.2, .55, 30), (3.2, 7.4, .4, 100), (.8, 4.2, .3, 200)): f.model('namaqualand_boulder_02', (x, y, -.75), t, scale=s, res='1k')
    put_wagon(f, (.6, -.4, .62), 62); f.lamp((2.6, -2.2, 2.2), 90, radius=.2)
    f.camera([(0, (-5.2, -6.6, 2.5), (1.2, 5, .5))], lens=30)

def woods(f):
    sky(f, .16, 1.9); g = land(f, lambda x, y: fbm(x * .15, y * .15, 4, 5) * .5, f.material('forest_ground_04', 3, dark=.6), 60, at=(0, 10))
    trees = f.model('fir_tree_01', (-4.6, 3, 0), 10, res='1k'); kids = [o for o in trees.children_recursive if o.type == 'MESH']
    r = f.random
    for i in range(34):
        y = r.uniform(2, 34); x = r.choice((-1, 1)) * r.uniform(2.6 + y * .05, 5 + y * .55)
        e = f.group('tree', (x, y, 0), r.uniform(0, 360), scale=r.uniform(.7, 1.15))
        for o in kids: c = o.copy(); f.scene.collection.objects.link(c); c.parent = e
    put_wagon(f, (.2, 4.4, .1), 74); f.lamp((.9, 1.4, 1.6), 160, radius=.2); f.lamp((.2, 9, 2), 260, radius=.4)
    f.camera([(0, (-.4, -6.5, 1.7), (.1, 6, 2.6))], lens=27)

def salt(f):
    sky(f, .5, 1.3); land(f, lambda x, y: fbm(x * 2, y * 2, 3, 3) * .015, f.material('dry_ground_01', 2.2, tint=(1, 1, 1), dark=1.9, bump=2, rough=.75), 400, at=(0, 60)); L.hills(f)
    f.model('bull_head', (.62, -3.4, .0), 205, tilt=(-18, 0), scale=1.0, res='1k'); f.model('dead_tree_trunk_02', (-3.2, 1, 0), 40, scale=.8, res='1k')
    put_wagon(f, (-3.4, 13, 0), 12); f.lamp((.2, -4.6, .9), 9, radius=.2)
    f.camera([(0, (.1, -5.2, .62), (-.3, 4, 1.05))], lens=30)

def town(f):
    sky(f, .2, 1.7); land(f, lambda x, y: fbm(x * .3, y * .3, 3, 3) * .08, f.material('stony_dirt_path', 3, dark=.6), 60, at=(0, 8)); L.hills(f)
    f.house_mats = f.material('wood_plank_wall', 2, dark=.5, res='1k'), f.material('dark_wooden_planks', 1.6, dark=.35, res='1k'), f.material('rough_wood', 1, dark=.4, res='1k')
    for x, y, t, s in ((-5.6, 4, 40, (4, 5, 2.8)), (5.4, 3.4, -42, (4.4, 5, 3.4)), (-7.4, 11.5, 30, (4, 6, 3.6)), (6.8, 11.5, -32, (4, 5, 2.7)), (-3.0, 18.5, 12, (4, 5, 2.6)), (3.6, 20, -10, (5, 6, 4.6))): house(f, (x, y, 0), t, s)
    for x, y in ((-2.6, 2.2), (3.0, 9.5)): f.model('street_lamp_01', (x, y, 0), 90, scale=.8, res='1k'); f.lamp((x, y - .3, 2.9), 60, radius=.1)
    put_wagon(f, (.9, 5.4, .03), 70); f.camera([(0, (-.2, -5.6, 1.7), (.2, 6, 2.1))], lens=26)

def snow(f):
    sky(f, .22, .9); f.sun(9, 250, 5, (1, .85, .8), 1)
    white = f.paint((.86, .88, .95), .6, name='snow'); rock = f.paint((.10, .10, .13), .9, name='rock')
    path = lambda x, y: fbm(x * .3, y * .3, 4, 5) * .3 + max(0, abs(x + .3) - 3.2) * .5 * min(1, max(0, y / 4 + .6)); land(f, path, white, 60, 180, at=(0, 10))
    for k, (d, tall, seed) in enumerate(((70, 34, 3), (150, 92, 11))):                        # two walls of ridged peaks, the pass between them
        ridge = lambda x, y: tall * (1 - abs(fbm(x / d * 2.1, y / d * 2.1, 7, seed)) * 1.7) * min(1, .30 + abs(x) / d * 1.1) * max(0, 1 - abs(y - d) / (d * .5)) - 3
        land(f, ridge, white, d * 1.3, 260, at=(0, d))
    put_wagon(f, (-.2, 3.4, .1), 58); f.lamp((1.6, .8, 1.8), 110, radius=.2); f.camera([(0, (-.4, -7, 1.5), (0, 6, 3.0))], lens=28)

def marsh(f):
    sky(f, .22, 1.7, 'kloppenheim_07_puresky'); land(f, lambda x, y: -.12 + fbm(x * .22, y * .22, 4, 8) * .55, f.material('forest_ground_06', 3, dark=.4), 60, at=(0, 10)); water(f, 0, wave=.015); L.hills(f)
    for x, y, t, s in ((-3.4, 1.5, 0, 1), (3.5, 4, 120, 1.2), (-5.5, 9, 60, 1.3), (6, 13, 200, 1.5), (-1.5, 19, 20, 1.6)): f.model('quiver_tree_02' if 0 else 'dead_quiver_trunk', (x, y, -.1), t, tilt=(f.random.uniform(-9, 9), f.random.uniform(-9, 9)), scale=s, res='1k')
    for i in range(9): x, y = f.random.uniform(-6, 6), f.random.uniform(0, 14); f.lamp((x, y, f.random.uniform(.4, 1.6)), 5, radius=.05); f.box((.05,) * 3, (x, y, .9), material=f.paint((1, 1, .8), glow=((1, .9, .5), 40)), bevel=0)
    put_wagon(f, (.6, 5.5, .06), 66); f.camera([(0, (-.3, -5.5, 1.15), (.1, 6, 1.5))], lens=28)

def tower(f, lit):
    sky(f, .45 if lit else .18, 1.6, turn=-115 if not lit else -115); land(f, lambda x, y: -3 + 7.4 * max(0, min(1, (10.5 - math.hypot(x - 5, (y - 14) * .8) + 5.5 * fbm(x * .13, y * .13, 3, 2) + 2.2 * abs(fbm(x * .5, y * .5, 4, 8))) / 6.5)) ** 1.25 + fbm(x * .55, y * .55, 5, 5) * 1.1 * min(1, max(0, math.hypot(x - 5, y - 14) - 2.6) / 2), f.material('aerial_grass_rock', 6, dark=.6), 60, 200, at=(3, 12)); water(f, -1.2, wave=.16)
    for x, y, s, t in ((-3.2, 5.5, .09, 0), (0, 3.6, .06, 90)): f.model('coastal_cliff_01', (x, y, -2.4), t, scale=s, res='1k')
    white, dark = f.paint((.8, .78, .72), .7), f.paint((.12, .1, .1), .6); n = 28; g = f.group('tower', (5, 14.5, 4.2))
    ring = lambda r, z: [(r * math.cos(i / n * math.tau), r * math.sin(i / n * math.tau), z) for i in range(n)]
    def barrel(rz, m): v = [p for r, z in rz for p in ring(r, z)]; f.mesh('t', v, [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(len(rz) - 1) for i in range(n)], m, smooth=True, parent=g)
    for k in range(5): barrel([(1.75 - k * .16, k * 1.7), (1.59 - k * .16, (k + 1) * 1.7)], white if k % 2 == 0 else dark)
    barrel([(1.35, 8.5), (1.35, 8.75), (.0, 8.75)], dark); barrel([(1.0, 10.4), (.9, 10.9), (0, 11.5)], dark)
    for i in range(8): f.box((.06, .06, 1.7), (.8 * math.cos(i * .785), .8 * math.sin(i * .785), 9.55), material=dark, parent=g, bevel=0)
    if lit:
        f.box((.8, .8, 1.2), (0, 0, 9.5), material=f.paint((1, .9, .7), glow=((1, .75, .4), 90)), parent=g, bevel=.2); f.lamp((5, 13, 14), 2600, radius=.6)
        beam = f.paint((1, .9, .7), glow=((1, .8, .5), .9), name='beam')
        for a, l in ((172, 60), (8, 50)):
            c, s = math.cos(math.radians(a)), math.sin(math.radians(a)); o = f.mesh('beam', [(5, 14.4, 13.95), (5, 14.4, 13.5), (5 + c * l, 14.4 + s * 3, 13.2 + l * .02), (5 + c * l, 14.4 + s * 3, 15.8 + l * .1)], [(0, 1, 2, 3)], beam)
    else: f.box((.5, .5, .8), (0, 0, 9.4), material=dark, parent=g)
    put_wagon(f, (1.2, 8.2, 1.35), 40); f.lamp((.8, 5.8, 3.2), 60, radius=.2)
    f.camera([(0, (-7.5, -7.5, 5.4), (1.0, 12, 6.6))], lens=24)

def lighthouse(f): tower(f, False)
def dawn(f): tower(f, True)

def grave(f):
    sky(f, .2, 1.7); g = land(f, L.ground_height, f.material('grass_path_2', 2.6, dark=.5), 60); L.hills(f)
    for i in range(26): a, r = f.random.uniform(0, 6.28), f.random.uniform(0, 1) ** .5; f.model('namaqualand_stones_01', (math.cos(a) * r * .55, math.sin(a) * r * .95 - .2, .02 + (1 - r) * .16), f.random.uniform(0, 360), scale=1.5, res='1k', only='_e') if i < 9 else f.box((.2, .17, .13), (math.cos(a) * r * .5, math.sin(a) * r * .9 - .2, .05 + (1 - r) * .16), [f.random.uniform(0, 60) for _ in range(3)], f.material('rock_ground', .7, dark=.6, res='1k'), .04, rough=.03)
    w = f.material('weathered_planks', 1.2, dark=.7, res='1k'); f.box((.11, .05, 1.25), (0, .85, .55), (0, 3, 0), w, rough=.01); f.box((.7, .05, .11), (.0, .82, .82), (0, -4, 0), w, rough=.01)
    f.model('Lantern_01', (.42, -.6, .02), 20, res='1k'); f.lamp((.42, -.62, .24), 9, radius=.03, color=(1, .55, .25)); f.lamp((.2, -1.6, .8), 12, radius=.2)
    f.scatter(g, [o for o in f.load('grass_medium_01', '1k', lod=1) if 'tiny' not in o.name], 30, (.6, 1.2), mask=None, seed=3) if 0 else None
    f.camera([(0, (-.9, -3.4, .75), (.08, .3, .62))], lens=32)

def wagon_side(f):                                                       # the travelling sprite: straight from the side, no wheels (the game turns those)
    sky(f, 1.1); f.scene.render.film_transparent = True; f.scene.render.resolution_x, f.scene.render.resolution_y = 68 * 6, 48 * 6
    put_wagon(f, (0, 0, 0), 0); f.lamp((2.4, -3.4, 2.2), 260, color=(1, .8, .6), radius=.3)
    for o in f.scene.objects:
        if o.name.startswith(('wheel', 'wooden_bucket', 'yoke')): 
            for c in (o, *o.children_recursive): c.hide_render = True
    f.camera([(0, (.12, -12, 1.55), (.12, 0, 1.55))], lens=50); c = f.scene.camera.data; c.type, c.ortho_scale = 'ORTHO', 4.35


names = sys.argv[1:] or ['camp', 'river', 'woods', 'salt', 'town', 'snow', 'marsh', 'lighthouse', 'dawn', 'grave']
os.makedirs(OUT, exist_ok=True)
for name in names:
    t = time.time(); f = Film(name, size=(W * X, H * X), seconds=6, samples=12, exposure=.6)
    try: globals()[name](f)
    except Exception as e: print(name, 'FAILED', repr(e)[:300], flush=True); continue
    f.scene.frame_set(30); f.scene.render.filepath = os.path.join(OUT, name + '.png'); f.scene.render.use_persistent_data = False
    bpy.ops.render.render(write_still=True); print(f'{name} {time.time() - t:.0f}s', flush=True)
