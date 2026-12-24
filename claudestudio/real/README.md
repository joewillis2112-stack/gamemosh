# Real

How to make a picture people take for a photograph. The user's order (2026-12-24): research, build galleries, observe, edit, catalogue, over many passes. This page is the catalogue; read it before any picture meant to look real. **Every pass ends with a picture hidden among real ones for the user to find.**

```
python real/gather.py SUBJECT "words" ...            good photographs (25,000, with camera settings)      --phone: taken on phones
python real/gather.py SUBJECT "mug,table" --snap     ordinary snapshots (149,500), the better guide to "real"; LABELS prints what can be asked for
python real/gather.py ALL                            fetch every subject again on a new machine (subjects.json); then look at .cache/real/SUBJECT.jpg
python real/measure.py picture.jpg --of table,room   where a picture sits among them; ! marks what few real pictures do
python film/patch.py film/films/x.py 950,555,1290,800     one corner of a finished picture again, in under a minute
python film/render.py develop raw.exr out.jpg ev=.4 iso=800 warm=.2     the camera step alone, in seconds, without rendering again
```
(Python: `.cache/film/venv/bin/python`.) A photographic still is a film with `film.photo(samples=170, ev=, iso=, warm=, black=, colour=)`; copy `film/films/breakfast.py`. 1500x1000 takes about five minutes; a look at `--size 60 --samples 24` takes 45 s.

## The user's four (round two, 2026-12-24): check these before anything else

1. **"Tape measurer makes it obvious ... everything else about it looks not quite like one."** I had shown its back: no button, no steel hook. Things everybody owns are judged hardest. `python film/turn.py ID` shows a scanned thing from eight sides; pick the one a child would draw.
2. **"1 wood curl is defying physics ... others also are merging into each other."** 19 of 22 would have fallen over. Nothing small is ever set down by hand: `film.drop(things, onto)` lets it fall, `film.physical(things, onto)` must print `0 wrong`.
3. **"If that wasnt taken on an at least $10,000 camera with studio lighting (which that scene never would be) then the quality and lighting are obvious giveaways."** I first took this to mean "use a bad camera". It doesn't: "the goal is not at all to turn it into something crappy". The light must be one that could be there, near enough to be brighter on one side, and strong enough to throw shadows: `film.window()` at arm's length, the photographed room (`sky`) turned down to about .4. `film.flash()` and `camera='phone' | 'compact' | 'old'` are there for when the picture is meant to be a snapshot.
4. **"Absolutely 0 grain to it ... every other image contains some."** It had been added at full size and lost in shrinking. Always give `width=`, the size it will be seen at. The grain measurement had called it fine because it counted the wood's texture; it now looks only at the calmest patches.

## The big three (user, after seeing it redone): lighting, shadows, surfaces

"A lot of stuff had a plasticy look." Put crops of ours beside crops of real things and it's plain why: a real surface is never one even gradient. It is chips, scuffs, dust in the corners and specks that catch the light.

- **Surfaces:** `film.weather(things, dust=, specks=, scuffs=, chips=, under=, metal=)` goes over whatever a scanned thing already has. Use it on everything; scans arrive clean. Old painted metal: chips .75, metal 1. Plastic that has been in a pocket: scuffs .8, chips .35.
- **Relief:** `film.slab(id, size, deep=.0055)` cuts the cracks in for real, so they hold shadow. A bump map only paints them.
- **Light and shadow:** one window, close (about 1.4 m) and not too big (.5 x .75 m). Shadows are then sharp at a thing's foot and soft at their end, and one side of the table is brighter than the other. A photographed room by itself lights everything from far away, and nothing sits.
- **One story.** "The light is coming from the right and the tool and bucket are lit as if its from the left. They actually have the shadows but are still lit up." A photographed room has lamps of its own; ours had one on the left, 30% of all its light, and it lit the side the window left dark. With any main light, the room only fills: `film.sky(..., cap=4)`, its background kept bright with `seen=`. `film.agree(at)` adds up the light on each side and says so when two lights disagree; the far side should get 5 to 15%.
- **Judge light in clay.** `render.py ... --clay --size 50 --samples 16` draws everything plain grey in under 20 s. Paint and rust hide a wrong light; grey doesn't.
- **Soft things obey too:** a scanned strap or cord is frozen in mid-air. Cut it off and lay your own: cloth through `film.settle(..., hold=[...])`, a strap as a loop resting on its edge (`webbing()` in `films/bench.py`), tried in thirty positions against `film.physical()` until one was clear.

## What makes it real, most important first

| What the eye believes | How it goes wrong | How to do it here |
|---|---|---|
| **Light from a real room.** Every reflection and shadow comes from a place with windows, mess and corners | Lamps placed by hand, a painted sky, black nothing behind | An indoor HDRI (`film.sky('kiara_interior', '8k', turn=)`) lights the scene and stands out of focus behind it. Draw what the camera will see for six `turn`s before choosing: side light and a readable background |
| **A camera took it.** Soft lens, grain, a little glare, darks that never reach black | Razor-clean, or a film look laid over the top | `develop.py`, in a camera's own order: lens, sensor, tone. Render to EXR and leave Blender's tone curve out |
| **Things sit on things.** Weight, contact, a dark line underneath | Sunk 20 mm into the board; hovering | `film.under(x, y)` gives the height to set a thing on. Call `film.set_down()` after the big things: scattering two thousand small ones then takes under a second instead of a minute. Anything that could roll or tip goes through `film.drop()` |
| **Scanned objects, in the middle of use** | One perfect object, centred | Poly Haven at 4k. Cut some off with the frame, turn each its own way |
| **Someone was here.** Crumbs in every size (few big, very many tiny) where the eating was, a cup's ring, wipe marks in the shine, scratches | An even sprinkle; clean surfaces | `crumbs()` and `used()` in `breakfast.py`: wear goes in the shine more than in the colour |
| **Thin things let light through.** Shavings, leaves, paper, ears glow where the light is behind them | Solid all the way: a wood shaving that looks like pasta | Mix half `Translucent` into the surface, real thickness under .1 mm, and the grain strong enough to see (`pine()` in `films/bench.py`) |
| **Nothing is flat, round or straight.** A mug out of true by half a millimetre, glaze that ripples | Lathe-perfect, one roughness all over | Noise in the shape, the bump and the roughness, each at its own size |
| **Cloth is bent, never squeezed** | Tight buckles all over, like crêpe | Start from a sheet that is only curved, let `film.settle()` drop it, bending stiffness about 4 |
| **Sharpness varies.** One place crisp, the rest falling away | Even detail everywhere, or none (the mule's eye) | f/2 to f/2.8 indoors; keep the busiest detail at the focus |
| **Held by a hand** | Dead level, dead centre | `roll=1` or so, subject off centre, camera at a sitting person's height |

## What the numbers say (163 real pictures of tables, rooms and glass)

Darkest tone about 16 of 255, not 0. Half of all pictures blow nothing out to white; nine in ten under 2.5%. Middling colour (saturation .2), loud in one small place. Grain about 1 level at 1280 wide. Sharpest edges 2 to 4 pixels wide. *Regret*'s eye close-up was more saturated and more even than every one of 227 pictures; its wide shots were short of fine detail. Inside the range proves nothing by itself; outside it is a reason to look.

## Noticed in the pictures

- Snapshots: one colour of light spills over everything (yellow bulbs, blue window), and nobody corrected it. Windows are pure white. Half the frame is something that wasn't the subject.
- Used cups have a brown drip under the lip and a tide line inside. Old wood has chips and filled cracks that catch light. Pastry shines only where the glaze pooled.
- White china isn't white: six pieces sampled ran from about 90 to 200 of 255, tinted by the room, with only the highlight near 255. Its highlight has the window's shape. (My first mug came out at 243 and looked rendered; `room=` in `develop.py` fixed it.)
- Glass is drawn by its dark edges, not its shine. Water climbs where it meets the glass.
- One "real" kitchen among Google's snapshots carries a rendering program's watermark. People already take good renders for photographs.

## Passes

1. **Still life indoors** (2026-12-24): gallery of 15 subjects, measuring, the camera step, `film/films/breakfast.jpg`. Known weak: the cloth has no weave you can see and one odd knot, the knife is too simple, the table's grain is soft close up.
2. **A workbench** (same day): `film/films/bench.py`, four looks against the first one's ten, because the rules were written down and the room was chosen by drawing six views of it. Every measurement in range.
3. Next: surfaces close up (cloth, skin, wet things, glass with water), each against its own photographs. The mule's eye again, as the test.
4. Outdoors in daylight. 5. The same quality moving: hand-held camera, motion blur, grain that changes every frame. 6. A person.

**Results.** Round 1 spoiled. Round 2 (the workbench, 2026-12-24): the user picked ours, first try, for the four reasons above. The lineup was partly to blame: ours was the only arranged scene with a room behind it, the other five were close shots of one thing. Next time ours must share their framing, or the odd one out is found by its style, not by its realism.

**Running the test:** six pictures, one ours, same size, same subject, all put through the same JPEG. Say nothing about the picture while making it, not in messages and not in the names of steps: the first test was spoiled that way. Pick snapshots for the other five, with their makers' names in the message.
