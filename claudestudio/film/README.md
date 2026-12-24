# Film

Realistic stills and video with Blender's Cycles, on a plain CPU, free. A film is `films/NAME.py`: a `FILM` dict and `build(film)`.

```python
FILM = dict(size=(1280, 536), fps=24, seconds=6, samples=10, exposure=.3)
def build(film):
    film.sky('belfast_sunset_puresky', '4k', strength=.15, turn=-115, seen=1.7)      # lights the scene; seen: how bright the camera sees it
    wood = film.material('weathered_planks', 1.5, dark=.8)                            # one tile covers 1.5 m
    film.box((2, .1, .3), (0, 0, .5), (0, 0, 10), wood, rough=.004)                   # size, place, turn in degrees; Z is up, metres
    film.model('Lantern_01', (1, 0, 0), turn=30)                                      # any Poly Haven model, set on its base
    film.lamp((1, 0, .3), 20, (1, .5, .2), .03, flicker=.3)                           # watts; a flame's flicker
    film.camera([(0, (0, -8, 1.3), (0, 0, 1)), (6, (0, -7, 1.3), (0, 0, 1))], lens=35, fstop=2.4, focus=(0, 0, 1))
```

| Call | What |
|---|---|
| `sky(id, res, strength, turn, seen, tint)`, `sun(elevation, heading, strength, color, size)` | light |
| `lamp(at, power, color, radius, flicker, skip=[], only=[])` | a small light; `skip` the things right beside it, or they bleach |
| `model(id, at, turn, tilt, scale, res, only, parent)`, `load(id, res, lod)` | a scanned model placed; its loose pieces for `scatter` |
| `box`, `tube(points, radius)`, `mesh(name, verts, faces, material, smooth)`, `group(name, at, turn)` | your own shapes; `parent=` a group to move them together |
| `material(id, metres, tint, dark, rough, bump)`, `paint(color, rough, metal, glow=(color, strength))` | surfaces |
| `scatter(ground, pieces, per_m2, scale, sway, wind, mask)`, `grass(height, dry)` | grass, stones, shrubs; `mask` is a vertex group on the ground |
| `fire(at, size, height, res)`, `sparks(at, count, height)` | simulated flames (minutes the first time, then cached), embers |
| `camera(keys, lens, fstop, focus, shake)` | keys: (seconds, from, look at) |

Sound is made too: `--cut --sound "wind=.4 fire=.8 crickets=.3 rain=0 surf=0"`, or `--cut --sound film` when the film has its own cues.

**Meant to pass for a photograph?** Start from `../real/README.md`: `film.photo()`, a real room as the light, `film.under(x, y)` to seat things, `film.settle(mesh, on=[...])` for cloth, `film.drop(things, onto)` and `film.physical(things, onto)` for everything small, `film.weather(things)`, `film.slab(id, size)`, `film.window(at, facing)`, `film.flash()`, `python film/turn.py ID` before using a scanned thing, `camera(..., roll=1)`.

Several shots: call `film.camera(..., cut=6.2)` once each; `cut` is the second that camera takes over. A film can use another's set (`import long_dusk as L`, then `L.wagon(film)`).

## Something alive: `beast.py`

```python
m = beast.Mule(film, path=[(8, 5), (4, 1)], walk=(0, 5.4), height=ground_height, halter=True, fur={'body': 1, 'head': 2.2, 'eyes': 7},
               puffs=[(8.5, 1, .5)], keys=dict(neck=[(0, -13), (6, 7)], look=[(6, 0), (7, 20)], earL=[(6, 6), (6.6, 88)], blink=[...], flare=..., swish=...))
```

- `path`, `walk`: it walks the path from the first second to the second and stops with its feet square. Planted hooves never slide, whatever the path or ground.
- `keys`: `[(second, value), ...]`, eased. Degrees: `neck` up, `look` left, `nose`, `tilt`, `jaw`; ears 0 forward, 90 out and back, below 0 pricked. 0 to 1: `blink`, `flare`, `swish`, `chew`. Left out, it breathes, blinks, flicks and shifts by itself.
- `fur`: 1 with the whole animal in view; `eyes: 7` for a close-up. 470,000 strands add about 5 s a frame.
- `coat=dict(body=(r, g, b), pale=, dark=)` for another mule. `seed` changes its habits.
- `m.steps(end)` lists every hoof fall, so the sound can't miss one.

`gaits.json` is a real walk, measured. Another animal is a new body and its own measured stride; the free models at Objaverse (800,000, on Hugging Face, no login) had both.

**Its sound (`foley.py`).** The film's `sound()` returns beds and cues. Breath and snorts are real mules and horses (free recordings); hooves, grass, rope and the music box are made here. Give every living thing breath, feet and a voice from the first version (user, 2026-12-24), and tie each to the movement: the snort, the head toss, the nostrils and the breath in the air start on the same frame.

**Speech.** A cue can be words: `dict(at=2, say='You came back.', voice='bm_george', speed=.9)`. `voice.line(...)` and `voice.mouth(line, t)` in `../voice/voice.py` give the mouth for the same words: `open, wide, round, shut, bite, tongue`, each 0 to 1, at any second. Try a line first with `studio.mjs say "..." --voice am_onyx`: it prints what a listener hears.

## Learned the hard way
- **Mix for a phone.** A phone plays nothing much under 300 Hz: hooves made of thud and a low tone at 50 Hz measured fine and would not have been heard. Give every low sound an edge or an overtone, and measure the mix with everything under 300 Hz taken away.
- **Look at the edges of the frame when ears go up,** and at the shut eye, not only the open one. Both cost a re-render of *Regret*.
- **Turn a scattered thing about its own foot.** Done inside `scatter`; turning about the world's centre lifts far bushes off the ground.
- **Scanned plant files hold a demo object** (a whole ball of grass). `load` drops it. If something looks like repeating balls, print the scattered names.
- **Solid blades beat photographed cards:** `grass()` looks better and a frame takes about 20% less time.
- **10 samples plus the denoiser looks the same as 18** in a dusk scene, in 19 s instead of 30 (1280x536, 4 cores).
- **Motion blur triples a frame's time** with thousands of scattered things. Off by default.
- Blender's own fluid solver crashes in the pip build (5.2.6 and 5.3.1). `fire.py` replaces it for flames.
- **Check movement with numbers, then pictures.** Stills hid a hoof slamming to a stop and a jerk as it halted; the worst change of speed between frames showed both, next to the same number from a real walk.
- **A leg's reach forward is measured against the body, and the body is moving.** Mixing the two up is what makes a walk look like skating.
- **What an animal is thinking is in its ears.** Frame them.
- Look for: things that hover, grass taller than the props, white-hot surfaces near a lamp, pale far ground.
