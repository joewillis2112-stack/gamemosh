# World

3D games that look like the film kit's renders and run in a browser, phones included. You build a place with the film kit; Blender works out its light with every bounce; the game mixes that light live.

```
studio.mjs world NAME bake --draft     # a minute: rough, to check everything
studio.mjs world NAME pack             # build/world/NAME -> world/games/NAME/assets (small webp + geo.bin)
studio.mjs world NAME look shots.mjs out.png
studio.mjs world NAME bake             # the real one: 40 to 60 minutes on 4 cores, in the background
studio.mjs world NAME build            # one HTML file, and build/world/NAME.page.html to publish as an artifact
studio.mjs world NAME check            # half a minute: no black frames, no broken numbers. Every time before it goes out
```

A game is a folder in `games/`:

| File | What |
|---|---|
| `place.py` | `build(film)`: the set, made with the film kit. `far(film, sky)`: what only the panorama sees. `height(x, y)`, `grass(x, y)`. `SKIES` (two: `dusk` and `dark`), `LAMPS` (groups of lights), `EXPOSURE`, `GAME` (numbers the game needs) |
| `rules.js` | the game as plain logic, nothing drawn, so bots can play it |
| `bots.mjs` | hundreds of whole games in seconds. A bot must only see what a player could |
| `game.js` | `export default async ({ canvas, load, tier, test }) => ({ W, frame, ... })` |
| `game.json` | `title`, `first` (loading screen), `about` |
| `fonts.css` | `python world/fonts.py fonts.css "Family=file.ttf"` |
| `style.css` | this game's own look. `world/style.css` holds only what every game shares. How to design the screens: `../ui/README.md` |

**Light groups are the trick.** Set `film.lights = 'fire'` before adding lamps; each group is baked apart (soft shadows, bounces, glow through canvas) into one plane of one picture. In the game `U.uFire`, `U.uWag` and `U.uSky` turn them up and down for nothing.

`createWorld` gives `W`: `look(x, y, z, turn, tilt)`, `height(x, y)`, `U` (every dial: `uSky uMix uFire uLevel uWag uLan uFog uNight uFeed`), `eyes`, `stick()`, `lantern`, `staff`, `grass(share)`, `pace(ms)` (keeps the frame rate by dropping pixels, then grass), `paint(canvas, { at, turn, half, lo, hi })` (a picture on the set's cloth, lit like the rest), `render(dt)`. Distances are metres; north is +y; up is +z.

`U.uDay` tints the evening sky and its light (warm and bright early, 1 1 1 as baked).

`controls.js` (touch and keyboard), `sound.js` (all sound made on the spot; `createSound({ box })` plays a tune on a music box that stands somewhere and can run down), `style.css` (the basics) are shared.

## Learned the hard way
- **Bake as one object.** Per-object baking set up Blender 276 times and never finished; merged, the same step took seconds. Pieces are stacked at the origin in their own space so projected wood grain stays right.
- **Light and directions go in grey planes, not r, g, b.** WebP blurs colour and keeps brightness.
- **Light is stored as its cube root,** so the dark end keeps its steps.
- **Right beside a lamp, roll the light off** (`pack.py`, `soft`), or stones bleach.
- **The ground of the night is not the colour of the night sky.** Mist that takes the horizon's colour turned the plain into a lake.
- **A draft light map is 512 pixels for the whole set.** Stripes and blotches on small things are that, not a bug.
- **Zero-size holes break a bevel** (NaN points), and one NaN empties the whole atlas. `pack.py` drops them; fix the shape.
- **Scanned materials carry a token "emission"** that isn't light. Read as ember glow, it tinted every scanned prop near the fire red and ridged, and I blamed the draft light map first. When something looks wrong, draw one layer at a time (colour, normal, each light) before deciding why.
- **Bake everything again after the set changes.** The atlas layout changes with it; old light on new shapes looks like camouflage.
- **Orange fire goes pink** under Blender's film curve if green and blue climb with brightness. Keep blue near zero.
- **Bots that see everything prove nothing.** Give them only what the light shows, and check they aren't just stuck on a crate.
- **Anything the player must aim at needs a mark, and the mark must answer** (the eye in `game.js`, `S.aim` in the rules).
- **What made frames a fifth cheaper:** draw grass before the ground, work out mist and ground slope per corner instead of per pixel, no shine on the ground, fetch only the sky in use, skip grass outside the view. Measure by switching one thing off at a time.
- **Never resize the canvas while the game runs.** It wipes the frame just drawn: a black flash each time (the user saw them). `W.scale` shrinks the picture behind the canvas instead, right before the next frame.
- **A chip may turn `pow` of a hair under zero into a broken number, and glow spreads one of those over the whole screen.** Clamp first; the lens also drops them.
- **A `//` in the middle of a long line silences the rest of it.** Two did: the fire's light roll-off and the list `W.grass` thins. Nothing errored. Use `/* */`, or put the comment last.
- **Start in light.** Give at least a minute of evening to learn the hands in before anything can go wrong.
- Software drawing here takes 1 to 3 s a frame. It shows the look, never the speed.
