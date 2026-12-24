---
name: claude-studio
description: Make realistic video or stills (rendered with Blender, free, no GPU), realistic 3D games that run in a phone or PC browser, and 2-bit pixel games that run as one HTML file, with Claude Studio in this repo. Use whenever someone asks for a video, film shot, render, photo-like picture, product shot, scene, 3D game, first-person game, pixel art, retro or text-adventure game, or game art and there is no paid generator to call. Covers finding CC0 assets, building the scene, looking at it, rendering, sound, and testing.
---

# Claude Studio

You can't generate photos or video directly, but you can build a scene and photograph it. That is what this is for.
One command, run from the repo root: `node claudestudio/studio.mjs` (prints its usage). First time: `... setup`.

| Asked for | Use | Read first | Example to copy from |
|---|---|---|---|
| Realistic video, a still, a product or place shot | film kit | `claudestudio/film/README.md` | `claudestudio/film/films/long_dusk.py` |
| A picture or shot meant to pass for a real photograph | film kit with `film.photo()`, checked against real photographs | `claudestudio/real/README.md` | `claudestudio/film/films/breakfast.py` |
| 2-bit game, pixel art, a text or menu game | pixel console | `claudestudio/pixel/README.md` | `claudestudio/pixel/games/long_dusk/` |
| 3D game, first person, high-end look, on a phone or PC | world kit | `claudestudio/world/README.md` | `claudestudio/world/games/long_dusk/` |
| Someone who speaks, in any of these | voice kit: `studio.mjs say "..."`, `voices` | the top of `claudestudio/voice/voice.py` | the shopkeepers in `claudestudio/pixel/games/long_dusk/` |
| Any screen, menu, HUD or label in the above | your own idea first, then the ink kit if it suits | `claudestudio/ui/README.md` | either game's screens |

## How good work gets made here

1. **Look early, look small.** A 60% still at 10 samples takes about 15 s. Render one after every real change and open the image. Never start a full render from a scene you haven't looked at.
2. **Say what is wrong before changing anything.** Too dark, floating, too tall, wrong size, repeating. Fix the worst one. Three to six rounds gets from "works" to "good".
3. **Use scanned things for objects and your own shapes for what the scene is about.** `find` searches 500+ CC0 models, 1000 skies, 870 surfaces. Model the hero yourself from boxes, tubes and meshes, with wood or metal surfaces on it.
4. **Light carries it.** One photographed sky, turned so the bright part is behind the subject; one warm light inside or near the subject; dim the sky until the warm light shows.
5. **Screens are things from the world, made by someone in it.** Before any layout, answer the four questions in `ui/README.md`: whose hand, what object, what each number looks like, what it says when idle. Good fonts on web-page buttons is what the user called "lacking in personality". Don't reuse another game's answer.
6. **Anything alive has breath, feet and a voice from its first version,** tied to its movement (`film/README.md`, "Something alive"). You can't hear: measure loudness over time, take away everything under 300 Hz to hear what a phone would, and let the voice kit's listener write down speech.
7. **Prove it before saying it's done:** look at first, middle and last frames; for a game, run the bots and screenshots on a phone size.

## Spending less

- Read the README, not the kit's source. Copy the example's shape instead of designing a new one.
- `studio.mjs` prints one or two lines a call. Don't tail Blender's own output.
- A film set becomes a 3D place with one `place.py`: build once, use it as a film, a game and pixel art.
- Pictures for a game come from small film scenes baked to 2 bits: about 10 lines and 10 s each.
- Put a row in `claudestudio/BENCH.md` when a piece is finished. Beat the last row of its kind on at least one of tokens, seconds or looks.
