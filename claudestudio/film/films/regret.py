"""Regret: the left mule broke its rope in the night. It comes back by itself, and it has heard something."""
import numpy as np
from mathutils import Vector
import beast
import long_dusk as L

FILM = dict(size=(1280, 536), fps=24, seconds=12.5, samples=12, exposure=.55)
STOP = 5.4                                                         # it stands from here on; the listening starts at 6.2
PATH = [(7.35, 5.1), (5.5, 2.85), (4.05, 1.0)]
FUR = {'body': 1.0, 'head': 2.2, 'eyes': 7}


def build(film):
    film.sky('belfast_sunset_puresky', '4k', strength=.085, turn=-115, seen=1.15)
    g = L.ground(film); L.hills(film); L.wagon(film); L.camp(film)
    film.scatter(g, film.grass(dry=.72), 95, (.55, 1.2), sway=9, wind=(1, .2), mask='grass', seed=3)
    film.scatter(g, [o for o in film.load('wild_rooibos_bush', '1k', lod=1) if o.type == 'MESH'], .09, (.45, .9), sway=2, wind=(1, .2), mask='grass', seed=5)
    film.scatter(g, [o for o in film.load('namaqualand_stones_01', '1k', lod=1) if o.type == 'MESH'], 1.2, (.5, 1.2), mask='stones', seed=8)
    film.lamp((2.55, -1.75, L.ground_height(2.5, -1.7) + 1.25), 70, (1, .44, .15), .22, flicker=.35, speed=5, seed=1)      # the fire's reach, helped a little
    m = film.mule = beast.Mule(film, path=PATH, walk=(0, STOP), height=L.ground_height, halter=True, puffs=[(4.6, .35, .5), (8.55, 1.0, .5)], fur=FUR, seed=4, keys=dict(
        neck=[(0, -13), (4.4, -11), (5.6, -2), (6.4, -1), (7.1, 7), (9.6, 6), (12.5, 4)], look=[(4.6, 0), (5.6, -9), (6.35, -9), (7.0, 20), (9.0, 24), (12.5, 22)], tilt=[(6.9, 0), (7.6, 5), (9.6, 4)], nose=[(0, 4), (6.4, 3), (7.2, -4), (8.42, -5), (8.66, 5), (8.98, -7), (9.4, -4), (12.5, -3)], blink=[(1.8, 0), (1.9, 1), (2.03, 0), (4.4, 0), (4.5, 1), (4.63, 0), (7.02, 0), (7.12, 1), (7.27, 0), (8.5, 0), (8.6, .8), (8.85, .5), (9.0, 0), (10.95, 0), (11.06, 1), (11.13, 1), (11.32, 0), (12.5, .12)],
        earL=[(0, 40), (2.2, 15), (3.6, 55), (5.2, 10), (6.3, 6), (6.6, 88), (7.6, 70), (8.0, -14), (10.4, -12), (10.7, 30)], earR=[(0, 25), (1.4, 60), (3.0, 20), (6.0, 14), (6.25, -10), (6.7, 95), (7.7, 20), (8.1, -16), (12, -14)],
        flare=[(6.2, .2), (7.8, .5), (8.45, .4), (8.62, 1.7), (8.95, 1.2), (9.4, .5), (10.2, .9), (11.2, .4)], jaw=[(8.5, 0), (8.65, 3), (8.95, 0)], swish=[(1, 0), (1.4, .8), (2.4, 0)]))
    film.camera([(0, (4.75, -5.7, 1.18), (4.15, .4, 1.22)), (6.2, (4.5, -5.0, 1.22), (3.65, .4, 1.26))], lens=36, fstop=2.8, focus=(3.8, .7, 1.4), shake=.012, cut=0)
    m.pose(8.2); head = m.G[m.B['014']]; at = Vector(head[:, :3] @ np.array([0, 1.03, 1.60]) + head[:, 3])
    film.camera([(6.2, at + Vector((.02, -2.46, -.24)), at + Vector((.08, 0, .125))), (9.6, at + Vector((.00, -2.30, -.22)), at + Vector((.08, 0, .135)))], lens=38, fstop=2.8, focus=at + Vector((.0, -.06, .04)), shake=.008, cut=6.2)
    m.pose(10.9); e = m.eye[0]; M = m.G[m.B['014']]; c = Vector(M[:, :3] @ e['c'] + M[:, 3]); out = Vector(M[:, :3] @ e['F'][:, 0]); fwd = Vector(M[:, :3] @ np.array([0, 1, 0])); d = (out + fwd * .75 + Vector((0, 0, .05))).normalized()
    film.camera([(9.6, c + d * .47, c + fwd * .012), (12.5, c + d * .42, c + fwd * .010)], lens=70, fstop=9.0, focus=c + out * .004, shake=.0016, cut=9.6)


def sound():
    """The box in the wagon runs down, the crickets stop, and it listens."""
    import foley as F
    m = beast.Mule(None, path=PATH, walk=(0, STOP), fur=0, detail=0, seed=4); end = FILM['seconds']; near = lambda t: float(np.interp(t, [0, STOP], [.30, .85])); pan = lambda t: float(np.interp(t, [0, STOP], [.45, .05])); g = np.random.default_rng(2); cues = []
    for t, foot, p, what in m.steps(end):
        if what == 'down': cues.append(dict(at=t - .012, clip='hoof', gain=near(t) * (.60 if foot[0] == 'f' else .48) * g.uniform(.8, 1.15), pan=pan(t), rate=g.uniform(.92, 1.08), far=.25 * (1 - t / STOP) if t < STOP else 0)); cues.append(dict(at=t + .02, clip='swish', gain=near(t) * .08, pan=pan(t)))
        else: cues.append(dict(at=t, clip='swish', gain=near(t) * .13, pan=pan(t), rate=g.uniform(.9, 1.1)))
    cues += [dict(at=t, clip='creak', gain=.05 * near(t), pan=pan(t)) for t in (1.3, 2.5, 3.8, 4.9)]
    tune = F.musicbox('a4 - c5 - e5 - d5 c5 b4 - g4 - - - . . a4 - c5 - f5 -', 66, .15, .042, 5.7); cues += [dict(at=0, clip=tune, gain=.15, pan=-.65, far=.35, fade=(.01, .5))]
    cues += [dict(at=2.75, clip='mule in', gain=.07, pan=.2, far=.2), dict(at=4.55, clip='puff', gain=.22, pan=.1), dict(at=6.24, clip='twig', gain=.6, pan=.55, far=.72), dict(at=6.30, clip='swish', gain=.2, pan=.6, far=.7, rate=.7),
             dict(at=6.44, clip='mule in', gain=.30, rate=1.5, take=(0, .95), fade=(.05, .1)), dict(at=6.56, clip='flap', gain=.30, pan=-.1), dict(at=6.72, clip='flap', gain=.24, pan=.12), dict(at=7.95, clip='flap', gain=.22), dict(at=8.52, clip='blow', gain=1.15, pan=.03, fade=(.03, .12)),
             dict(at=9.75, clip='mule in', gain=.42, fade=(.1, .15)), dict(at=11.15, clip='mule out 2', gain=.40, fade=(.08, .3)), dict(at=7.3, clip=F.dark(g, 5.4), gain=.26, pan=.2, fade=(.5, .25))]
    return dict(wind=[(0, .30), (6, .22), (12.5, .30)], fire=[(0, .20), (6.2, .42), (9.6, .34), (12.5, .30)], crickets=[(0, .30), (6.1, .30), (6.35, 0), (12.5, 0)]), cues
