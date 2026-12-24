# Pixel

A tiny console for 2-bit games: four shades, real pixel typefaces, dithered pictures, chip sound, touch and keys. Output is one HTML file (the first game is 151 KB). A game is a folder in `games/`:

(`python` below is `.cache/film/venv/bin/python`, from `studio.mjs setup`.)

| File | What |
|---|---|
| `game.json` | `title`, `about`, `w`, `h`, `back`, `palettes` (four colours each, dark to light; the first is used at the start) |
| `game.js` | `export default async (P, data, rand) => {...}` |
| `fonts.json` | `python pixel/font.py fonts.json title=A.ttf body=B.ttf` (pixel typefaces from Google Fonts: Jacquard 12/24, Jersey 10/15, Micro 5) |
| `pics.json` | `python pixel/bake.py pics.json 192x112 camp=camp.png wagon=w.png,sprite:68x48` (a `.png` contact sheet lands beside it: look at it) |
| `bots.js` | players for `studio.mjs pixel NAME bots`: hundreds of whole games in a second or two. Balance with these, not by feel |

`P.draw = t => {}` paints every frame; the story is ordinary `await`s.

- **Paint** (shade 0 to 3): `cls rect px line disc ring panel spr(rows) pic(name, x, y, fade) img(name, x, y)`; `shade`, `dither(x, y, w, h, value or fn)` take fractions.
- **Words:** `text(s, x, y, {font, c, align, max, shadow})`, `wrap(s, width)`, `lines(rows, x, y, step)`, `width(s)`.
- **Wait:** `await P.menu(['A', {label, note, off}], {x, y, w, step})` gives the index; `await P.wait(ms)`, `P.tap()`, `P.word('Name?')` (a real text box; phones raise the keyboard).
- **Choices as things:** `P.menuRow = (option, x, y, w, h, on, i) => {}` draws them your way, `cells: [[x, y, w, h], ...]` puts them anywhere (picture cards), `P.at()` is the one under the finger.
- **People:** `faces.js`, `face(P, name, x, y, { mood, t, s, talk })`: a face made from a name, with moods.
- **Colour:** `P.pal(name, ms)` fades. One palette per place does more for a game's look than any drawing.
- **Sound:** `P.sounds.hit = [['pulse', 'e4', 0, .1, .2]]`, `P.sfx('hit')`; `P.music({ bpm, tracks: [['tri', .25, 'a2 - e2 .']] })`.
- **Speech:** the game's `words.js` exports `SPOKEN = [[words, voice, speed, pitch], ...]`; `python pixel/speak.py NAME --check` makes the voices (about 4 KB a second in the page) and a listener writes down what it hears of each. Then `P.say(words)` speaks and the tune drops under it, and `P.speech(words)` gives the mouth's shape for `face(..., { talk })` and how much of the text to show. Keep the words on screen too: phones are often silent.
- **Keep:** `P.save(k, v)`, `P.load(k, default)`. Save the run whenever the player could close the tab.
- **In bots:** `P.headless` is true and nothing waits; skip mini-games with a fair random result. `P.flag('...')` reports something that doesn't fit; the bots print the list.

`look.mjs` plays with keys and puts screenshots in one sheet; `--start='{"start":{"stop":3}}'` starts partway (the game reads `data.start`).

Weather goes behind the actors, with a wisp in front: fog drawn last hid the mules completely. A walk needs feet that stay on the ground and slide back with it; legs that only swing look like scissors.

Text under 10 pixels tall is too small on a phone. Dark things need a mid-tone behind them. Draw creatures at 1x and look at them enlarged: the first moths looked like angry faces.
