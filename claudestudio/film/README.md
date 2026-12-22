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

Sound is made too: `--cut --sound "wind=.4 fire=.8 crickets=.3 rain=0 surf=0"`.

## Learned the hard way
- **Turn a scattered thing about its own foot.** Done inside `scatter`; turning about the world's centre lifts far bushes off the ground.
- **Scanned plant files hold a demo object** (a whole ball of grass). `load` drops it. If something looks like repeating balls, print the scattered names.
- **Solid blades beat photographed cards:** `grass()` looks better and a frame takes about 20% less time.
- **10 samples plus the denoiser looks the same as 18** in a dusk scene, in 19 s instead of 30 (1280x536, 4 cores).
- **Motion blur triples a frame's time** with thousands of scattered things. Off by default.
- Blender's own fluid solver crashes in the pip build (5.2.6 and 5.3.1). `fire.py` replaces it for flames.
- Look for: things that hover, grass taller than the props, white-hot surfaces near a lamp, pale far ground.
