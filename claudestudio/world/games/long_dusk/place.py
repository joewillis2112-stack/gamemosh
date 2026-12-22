"""The camp of The Long Dusk as a place to walk round: the film's set, plus what the film never showed."""
import math
import long_dusk as L

SIZE = 64                       # metres across that the game draws in full; beyond is the panorama
SKIES = dict(dusk=dict(id='belfast_sunset_puresky', strength=.15, turn=-115, seen=1.7), dark=dict(id='qwantani_night_puresky', strength=.02, turn=40, seen=3.0))
LAMPS = ('fire', 'wagon')       # groups of lamps, each baked apart; the sky is always one
EXPOSURE = .35
height = L.ground_height
STICKS = 'dry_branches_medium_01'
GAME = dict(fire=L.FIRE[:2], wagon=(*L.WAGON[:2], L.TURN))   # what the game needs to know (assets.json, place)


def grass(x, y):
    """How thick the grass stands, 0..1."""
    d = max(0, min(1, .78 + L.fbm(x * .35, y * .35, 3, 30) * 1.3)); f = math.hypot(x - L.FIRE[0], y - L.FIRE[1])
    d *= max(0, min(1, (f - 1.7) / 2.0))
    road = abs((x + .9 + L.fbm(y * .1, 0, 2, 4) * 1.2) * .94 - (y - 1) * .5)
    if y > 3 or y < -5: d *= .15 + .85 * max(0, min(1, (road - .5) / 1.3))
    wx, wy = x - L.WAGON[0], y - L.WAGON[1]; a = math.radians(-L.TURN); lx, ly = wx * math.cos(a) - wy * math.sin(a), wx * math.sin(a) + wy * math.cos(a)
    if abs(lx) < 1.9 and abs(ly) < .75: d *= .35
    return d


def build(film):
    film.fire = film.sparks = lambda *a, **k: None                          # the game burns its own
    at = lambda x, y, down=0: (x, y, height(x, y) - down)
    film.lights = 'wagon'; L.wagon(film)
    film.lights = 'fire'; L.camp(film)
    film.lights = 'main'
    film.model('dead_tree_trunk_02', at(5.5, -2.9, .05), 98, scale=.92, res='1k')                    # to sit on, with its back to the dark
    for id, x, y, turn, s, down in (('namaqualand_boulder_02', 8.6, -6.4, 30, .95, .1), ('namaqualand_boulder_03', -8.2, -7.6, 100, 1.1, .12), ('namaqualand_boulder_02', 11.5, 5.5, 200, 1.3, .12),
                                    ('namaqualand_boulder_03', -12.5, 4.0, 10, 1.2, .1), ('dead_quiver_trunk', -5.4, -4.6, 40, 1.0, .1), ('dead_quiver_trunk', 7.2, 8.6, 170, 1.25, .1)):
        film.model(id, at(x, y, down), turn, tilt=(4, -3) if 'trunk' in id else (0, 0), scale=s, res='1k')
    # someone who came this way before
    gx, gy = -7.6, 6.2; g = film.group('grave', at(gx, gy), 24); w = film.material('weathered_planks', 1.2, dark=.7, res='1k')
    film.box((.11, .05, 1.3), (0, .85, .5), (0, 3, 0), w, rough=.01, parent=g); film.box((.7, .05, .11), (0, .82, .82), (0, -4, 0), w, rough=.01, parent=g)
    stone = film.material('rock_ground', .7, dark=.6, res='1k')
    for i in range(30): a, r = film.random.uniform(0, 6.28), film.random.uniform(0, 1) ** .5; film.box((.22, .18, .14), (math.cos(a) * r * .5, math.sin(a) * r * .9 - .2, .03 + (1 - r) * .16), [film.random.uniform(0, 60) for _ in range(3)], stone, .04, g, .03)


def far(film, sky):
    """What stands beyond: seen only in the panorama."""
    import pictures_land as P
    P.plain(film, height, film.material('grass_path_2', 2.6, tint=(.95, .8, .55), dark=.36)); L.hills(film)
    if sky == 'dark':                                                                 # the haze that lights far ridges goes out with the sun
        import bpy
        for m in bpy.data.materials:
            if m.name.startswith('ridge'): next(x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = .004
