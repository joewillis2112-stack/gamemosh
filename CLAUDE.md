# CLAUDE.md

## Claude Studio has moved (2026-12-26)

It lives in its own repo now: https://github.com/joewillis2112-stack/Studio, with its tools, notes, plan and way of working. Do all studio work there. `claudestudio/` here is the archive: don't build on it, and don't copy changes back.

**Before starting any task in this repo, read [RESEARCH.md](RESEARCH.md).** It's the working log, covering:
- the working agreement with the user
- past mistakes and how to avoid them
- what has been learned about game mashups
- technical lessons from building Gloamreach
- ways of working that held up
- open questions and a session log

When a task goes sideways, check RESEARCH.md for a lesson that already covers it. At the end of a task, add what you learned there, plus a line to the session log.

## IMPORTANT: what Claude Studio is for (user, 2026-12-22)

It is **Claude's studio**: the tools any Claude uses here to make realistic video, high-end-looking 3D games, 2-bit games and designed pieces. **Moving on from Roblox:** nothing more gets built to match Roblox's feature list. Improve token use, rendering quality and rendering speed with every piece (`claudestudio/BENCH.md`). The six things that mean "done", and the rules against looping, are at the top of `claudestudio/PLAN.md`. Start with the `claude-studio` skill.

## IMPORTANT: Claude Studio must not look like Roblox (user, 2026-11-30)

The user's words:
> "Now you remember, this should not be significantly visually similar to roblox. I noticed some interact button pop-ups and other textures looked very similar. Thats something easy enough to generate, remember to use different fonts, and remember there are 1000s of royalty free everythings at your disposal to help with those other gaps."

The same, as a rule:
- **Match Roblox's APIs and behaviour, never its look.** Nobody who plays Roblox should recognise a built-in UI element, texture, effect or the editor as Roblox's.
- **Everything the engine draws itself is our own design:** prompts, notifications, hotbar, player list, menu, touch controls and buttons, effects (the spawn ForceField), default textures (the baseplate) and the editor's theme. Start from `claudestudio/web/runtime/uikit.js` (Lexend; paper, ink and coral).
- **Different fonts.** Our own UI never uses Roblox's fonts or look-alikes. (Enum.Font stand-ins for a game's own text are behaviour and stay.)
- **Generate what's easy to generate** (UI shapes, icons, simple and procedural textures). **For the other gaps, use royalty-free/CC0 libraries**: thousands of assets are available (Poly Haven, ambientCG, Kenney, OpenGameArt, Google Fonts), brought in through the asset gate.
- Never port a Roblox CoreScript's visuals or copy Roblox's textures, colours or icons. Keep Roblox's layouts and sizes only where they are behaviour (for example, where the jump button sits and how big it is).
- Details and what was changed: RESEARCH.md §1 and §4e ("Look audit").

The rules that matter most (details in RESEARCH.md §1):
- Push deliverables straight to `main` (no PRs; the user asked, 2026-10-07). Never force-push `main`.
- **Another session works on this repo at the same time (user, 2026-10-11).** Before making any change, `git fetch origin main` and check what it changed; pull it in first. Re-check right before every commit and push, re-run the tests for anything either session touched, and never overwrite or revert the other session's work.
- **Label what you write in the shared notes (user, 2026-11-05).** Start each new RESEARCH.md entry (§1 rules, §2 mistakes, lessons, session log) and each HANDOFF/PLAN status line with your session's tag: `[Studio]` for the Claude Studio session, `[REA]` for the reverse-engineering one (a new session picks its own and says so in its first entry). Leave older, untagged lines as they are.
- Don't watch PRs or schedule check-ins unless asked. If an auto-subscription appears, unsubscribe.
- Write notes, findings and long summaries to files. Keep chat replies short.
- **Claude Studio must not look like Roblox (user, 2026-11-30):** the IMPORTANT rule above.
- No legal caveats. These are personal, never-distributed projects.
- Be terse, say "I don't know" rather than guess, and verify agent claims before reporting them.

Layout:
- `src/`: the Gloamreach game
- `tests/`: Playwright suites
- `tools/build.mjs`: single-file HTML build
- `gamecorner/`: Game Corner Arcade, the first attempt, a game-in-game rather than a true mosh (Pokémon Red + PICO-8 cabinets). See its README; build with `gamecorner/build.sh`
- `pokecraft/`: Pokécraft, Pokémon Red in an endless first-person Minecraft world, Pixelmon-style (MinecraftOSS worldgen + open-pokered + three.js). See its README; build with `pokecraft/build.sh`
- `dukecraft/`: Dukecraft, Duke Nukem 3D in Minecraft (Duke's own CON scripts run its aliens in Pokécraft's Minecraft world). See its README and PLAN.md; build with `dukecraft/build.sh`
- `dukequake/`: Duke × Quake, one engine running both games' own rules. Phase 1 done: id's Quake server ported to Rust, bit-exact against id's C (`dukequake/oracle/run.sh`). See its README and PLAN.md
- `claudestudio/`: Claude Studio. `studio.mjs` is the front door; `film/` renders realistic video with Blender, `pixel/` makes 2-bit games as one HTML file, `world/` makes 3D games lit by Blender that run in a browser, `real/` is the library for pictures that pass as photographs (read its README before making one), `voice/` makes characters speak, `ui/` is how screens get designed (read its README before making any UI) plus the hand-drawn ink kit; `web/` is the older Roblox-style 3D engine (frozen). See PLAN.md's top section
- `mashup-research/`: verified game and rewrite research, in rounds
- `GAMEMOSH_BRIEF.md`: early research
