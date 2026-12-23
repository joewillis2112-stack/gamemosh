# UI

How screens get made here, and the kit for hand-drawn ones (`ink.js`).

> The user, 2026-12-22, on the first versions of both games: "the ui's are still pretty mediocre. I heavily appreciate the broader font use, the overall deeper design involved, but every ui is still just lacking in personality."

They were right. Those screens had good fonts and spacing, but they were web-page parts (rounded buttons, captions, bars) laid over a believable world. Nobody in that world would have made them.

## Start here, before any layout

Write these four lines first. If one is hard to answer, the screen will come out generic.

1. **Whose hand made this screen?** Someone in the world: a watchman filling in a log, a shopkeeper, whoever painted the wagon. Give them an opinion.
2. **What is it, as an object?** A page, a sign, a tag, a chalkboard, a dial, a tattoo. Buttons are things you'd touch there: strike a match, turn a page.
3. **What does each number look like if you can't write the number?** Night left is a candle burning down. Nights kept are tally marks. How far you've come is ink on a map.
4. **What does it say when nothing is happening?** ("Tobias says the sun is not getting any more set.")

**Don't reach for paper and ink by habit.** It belongs to *The Long Dusk*. A submarine gets gauges and grease pencil, a noodle bar gets a lit menu and receipts, a spaceship run by accountants gets forms in triplicate. If two games here end up with the same screens, the second one skipped question 1.

## Checks

- Cover the title. Could this screen be from another game? Then it isn't done.
- Every person has a face, and the face shows how they are.
- Lines have a voice, and each is worth reading once. A line seen five times needs four others.
- **Personality never costs clarity.** What you can press still looks pressable, is 44 px or more on a phone, and reads in one glance. Wood grain through the words looked like crossed-out text; it now stops short of them.
- Decoration that answers the player (an eye that opens as you aim, a goods icon that changes with the choice) beats decoration that sits there.
- **Personality is in what it says and does, not in loud lettering.** The user on First Watch's log, all in large handwriting: "the font is a fair but exaggerated", and a note "takes up about 1/3 of the screen". Anything a player must read is in a plain book face at 17 to 20 px. Handwriting is for a name, a signature, a remark. One joke in five lines.
- **In play, words get a tenth of the screen at most,** counted from the screen's edge to the end of the note, not the note alone. Use the gap between things already there. Two lines on a phone.
- **Music and sound are part of it.** The user on why the 2-bit game works: "the personality in the music, sounds, menus, gameplay, etc. are appealing and similar". One idea through all of them.
- Text fits. Bots can prove it: `P.flag(...)` in a 2-bit game reports words that run under the choices or off the edge.
- Look at it at phone size, with the longest name and the largest number in it.

## `ink.js`: things drawn by a hand

Marks swell and taper like a pen, and redraw slightly differently a few times a second (not under reduced motion). No image files.

| Call | What you get |
|---|---|
| `mark('eye', { size, color, weight, seed, open: .4 })` | a `<canvas>` to put in the page. `m.set({ open: 1 })` changes it. `w`, `h` in place of `size`; `boil: false` for many small still ones; `live: 1` keeps it answering to `set` |
| `draw(ctx, shape, { box, color, weight, drawn })` | the same on your own canvas; `drawn` 0 to 1 shows it part-way through being drawn |
| `onPaper(el, { seed, tone, tear: 'tb', rough, burnt, lines, mug })` | torn paper behind an element, refitted when its size changes |
| `write(el, 'Kept by ~~Pell~~ you', { pace, delay, even })` | handwriting that writes itself. `~~crossed out~~`, `__underlined__`. `even: 1` for a print face. Gives back the ms it takes; screen readers get the clean sentence |
| `snug(box, el)` | trims a slip of paper to the words on it |
| `INK_CSS` | the few lines of CSS the above needs; put it in the page once |

**Shapes:** the list is `SHAPES` in `ink.js` (eye, candle, match, feed, lamp, stone, boot, cricket, hand, ring, tally, arrow and more). A shape is a few strokes in a 100 by 100 box, `'x,y x,y x,y'` for each, or a function when it has a state. A new one is a line or two; draw it at 300 px and look at it before using it at 40.

Example to copy from: `world/games/long_dusk/game.js` and its `style.css`.

**Traps:** a page rule on plain `canvas` also hits every mark (use `body>canvas`). Slips need `box-sizing: border-box` or they run off a phone.

## Personality in the other kits

- **On the set itself:** `W.paint(canvas, { at, turn, half, lo, hi })` paints a picture onto the 3D world's cloth, lit like the rest. First Watch's title is on the wagon.
- **2-bit faces:** `pixel/faces.js`. `face(P, 'Tobias', x, y, { mood: 'well'|'glad'|'poor'|'ill'|'gone', t, s, talk })` draws the same person every time from their name, 22 by 24. Pass an object in place of the name to design someone.
- **2-bit choices:** set `P.menuRow = (option, x, y, w, h, on, i) => {}` to draw choices as things (signposts, picture cards); `P.menu(options, { cells: [[x, y, w, h], ...] })` lays them out anywhere.
