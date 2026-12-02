# Handoff (2026-10-11, fourth session)

For a new session picking up Claude Studio. Read CLAUDE.md and RESEARCH.md first (as always), then this.

## Where things stand

- **The editor (Phase 2) is being built by the other session (session_01UMTQXhLsBemuvNJgbY5PGW), 2026-10-12.** `web/editor.html`, `web/editor/`, PLAN.md "Phase 2, 2026-10-12". Pull before touching those files.

- **Rendering range (task 56):** done. PLAN.md, "Rendering range".
- **Character maker, stage 1 (2D reference → blocky):** done and tested. `web/maker.html`, `web/runtime/charmaker.js`.
- **Character maker, stage 2 (generated model → rigged character):** rigging done and tested; realistic generation works through free Hugging Face Spaces plus a CPU texturer (known defects: blotchy back, hip flaps). `web/runtime/rigmesh.js`, `tools/stage2/` (its README has the routes, setup and how the fit works), PLAN.md "Stage 2 built".
- **Terrain (Roblox's smooth terrain, its Fill API, the Terrain Editor's brushes):** done 2026-10-12. PLAN.md, "Terrain (2026-10-12)".
- **Animation (Animate mode, Roblox's animation API, rigs):** done 2026-10-12. PLAN.md, "Animate (2026-10-12)"; sources in INCORPORATE.md.
- **Craft-apps ports (ArtCraft's sibling repos, one tool at a time, tested before the next):**
  - Done: **Paint** (PhotoCraft's brush engine, 2026-10-22), **Image Editor** (layers, PhotoCraft's blend modes, 2026-10-27), **Vector Editor** (VectorCraft's geometry: shapes, pen, Live Corners; re-editable SVG, 2026-11-04), **Adjust** (LightCraft's develop tools in the Image Editor, 2026-11-05). PLAN.md has a section for each. Text tolerance for GUI goldens (2026-11-04): `gui`/`leaderstats` pass in fresh containers.
  - Open on them: Vector: path booleans (VectorCraft `pathops`), text and gradients not ported. Image Editor: layers kept after Apply, selections/masks, zoom/pan, image size. Paint: Unions/wedges/cylinders/balls, colour picking, presets, texture size.
  - Adjust: grading wheels and point curves are in the engine, not yet in the panel; spatial tools (local Highlights/Shadows, Clarity, Dehaze) not ported.
  - Next tool candidates: EffectCraft (motion, particles), FilmCraft (cutscenes). PrintCraft and DesignCraft: no use found.
  - **Editor toolbar: keep it within 1280 px on desktop** (an overflowing toolbar made the first frame ~10 s in headless software rendering and broke editor-play's Play click; RESEARCH.md). It's exactly full: a new tool goes in an existing bar (Image… and Vector… sit in the Paint bar) or replaces a button.
- **Scripts in the editor (2026-11-05):** Insert Object (the Explorer's +) and a script editor with Luau errors as you type. PLAN.md, "Scripts in the editor". Output window in Play from the editor and autocomplete from the engine's own tables (2026-11-05). [Studio] Output errors link back to their script and line. [Studio] Script tabs and hover (2026-11-06); script analysis with Luau's own type checker (2026-11-11; `luau/build-check.sh` builds it after `luau/build.sh`). Open: API prose docs, typed method parameters.
- [Studio] **Rendering reference (2026-11-11):** `reference/rendering/` (README: 41 games, a feature table against our renderer). Next on rendering, from it: particles, outlines and toon shading, volumetric fog, water, a low-res/pixel mode.
- [Studio] **Particles (2026-11-13):** step 1 done: the sequence datatypes and ParticleEmitter class (scripts, type checker, autocomplete know them; `test/sequences.test.mjs`). Step 2 done: the renderer (`web/runtime/particles.js`, lab and scenario, Play and editor). [Studio] Step 3 done (2026-11-15): CastLight, Collision, soft particles, local lights in LightInfluence, budgeted by the new fidelity tiers (`web/runtime/quality.js`: low, phone, high, ultra; the particle scenario runs on all four). Next on particles: Attachment (emitters on attachments), wind. Next on rendering range: the style axis (outlines and toon shading, a pixel mode), volumetric fog, water. PLAN.md, "Particles".
- [Studio] **Own look (2026-11-30):** the user ruled Claude Studio must not look like Roblox (RESEARCH.md §1). Every built-in UI, the editor's theme, the baseplate and the spawn ForceField are ours (`web/runtime/uikit.js`; PLAN.md "Claude Studio's own look"). Start anything visible from the kit. All of Roblox's part materials with a surface now have maps (ambientCG; CrackedLava ours). Open: the default character (Kenney's Blocky Characters) is blocky like Roblox avatars; the user hasn't decided.
- [Copy] **Own look, open items done (2026-12-01, on `main-copy-2026-11-30` only):** default character KayKit's Rogue as an R15 body (`tools/kaykit.mjs`), our own face and colours on generated bodies, terrain textured (`runtime/terraintex.js`), Glass refraction and a ForceField glow of our own (`runtime/specialmats.js`; [Copy2] since replaced by main's, merged 2026-12-02, PLAN.md). PLAN.md "Own look, the open items". Left for the user: Roblox's own R15 clips still drive every R15 body; R6 rigs still draw Kenney's blocky model. [Copy2] The R15 clips are now KayKit's (CC0) and our own (2026-12-02, PLAN.md "R15 clips our own").
- **Mesh editing (task 57):** done another way, 2026-10-12: 3DOO's open rebuild of Blender's BMesh kernel incorporated (`web/modeling/`), with the editor's Edit Mode. No permission rule needed. PLAN.md, "Mesh editing, done another way".

## [Studio] Check of finished work (2026-11-15)

The user asked for a pass that checks and tests what's finished. Hands-on runs in the editor and Play, a CPU probe, and an independent code review (a subagent) of the particle and tier commits; every finding verified before acting.

Fixed in this pass:
- **Properties panel couldn't edit most value types.** Only bool, number, string, Vector3, Color3 and enums were editable; NumberRange and Vector2 showed "[object Object]", and GUI layout (UDim2 Size/Position, Vector2 AnchorPoint, UDim CornerRadius/Padding) and particle sequences were read-only. Now: Vector2 fields; UDim/UDim2 in Studio's "{scale, offset}" text; NumberRange "min max"; NumberSequence as a constant, "start end", or Roblox's serialised form (validated); ColorSequence as a gradient with its end colours editable. `test/scenarios/editor-props.mjs`.
- **Lighting.FogColor was converted to linear twice** (an older bug, found through the review's particle-fog note): `lighting.js` passed a linear colour to Babylon's PBR, which converts again, so a 0.5 grey fog rendered at 25/255. Now sRGB in, as PBR expects; particles convert it the same way. Measured: a fully fogged wall matches an unfogged particle of the fog colour.
- From the review: a huge Rate / Emit / FastForward hung the tab (now bounded by the 5000 cap, FastForward by a minute); soft particles hid particles resting on surfaces (no soft fade for colliding or flat-lying emitters, fade distance half the particle's size); changing a sequence's keypoint count mid-life gave NaN quads (values redrawn); the depth pass stayed on after the last emitter; textures were never freed; a negative FlipbookFramerate sampled outside the atlas; toggling LockedToPart made live particles jump; the low tier's 1 sun cascade was silently 2 (Babylon's minimum). Each has a check in `test/scenarios/particles.mjs`.

Since fixed (2026-11-16): particle CPU cost cut about a third (no per-particle allocations, colour converted once per particle, only live quads uploaded); NaN refused in NumberRange and keypoint times (Luau and JS); locked particles keep their place when their emitter changes part; sequences validated in the JS datatypes (place files skip a bad value with a warning); SunRays on every tier; the `editor-animate` flake (Chromium's tap highlight; turned off on every page). A new emitter's particles appear once its shader has compiled (a frame or two), as with any new material.

## Stage 2: what's next

Done this session: the token works (HF user Jwilly21, read); the realistic route runs end to end (`tools/stage2/mesh_hf.py`, README "Routes"); example `tools/stage2/examples/realistic-adventurer.glb`.

1. **Quota.** A free account gets about 4 min of ZeroGPU a day; this session spent it (resets ~24 h after 07:50 UTC, 2026-10-11). One Kontext edit + one Hunyuan shape fit in a day with a retry spare.
2. **Multi-view run: done (2026-10-20).** Back fixed; the example is the new mesh. Left: a join down the sides (try `--views back,left,right`, two more Kontext calls) and skin flecks at the hips.  The hip flap is fixed on CPU (2026-10-11, fourth session): below the crotch, arm-column vertices go to whichever of arm or leg is nearer along the surface. It costs a thin ring at the bottom of a hand fused to the thigh, which now moves with the leg. A back view also helps both: ask Kontext for the same person from behind and feed front + back to Hunyuan's multi-view inputs (`mv_image_front`, `mv_image_back`); paint the back from that photo instead of borrowing. Costs one more Kontext call per character.
3. Try the other four fixtures (female-person, robot, zombie, soldier) through the route; the robot will test whether "a real person" is the right prompt for non-humans (likely not: let the prompt depend on the subject).
4. The maker page: offer the realistic route from the phone (it needs the token server-side; or keep it as a CLI and load the `.glb`).
5. LODs.
7. ~~The `gui` and `leaderstats` goldens fail in a fresh container.~~ Fixed 2026-11-04: they use `t.golden(name, { text: true })` (tools/golden.mjs): pixels next to an edge don't count, the limit is 0.01%. Passing on desktop and phone.
6. `tools/turntable.mjs --zoom` seemed to have no effect on this mesh (frames it whole regardless); not looked into.

## Tools: checked 2026-10-11 (fourth session)

All verified working in this container:

| Tool | Status |
|---|---|
| rehan-remade/universal-modder | public: the git proxy serves it with no attach (`add_repo` says so). Clone at `/home/user/rehan-remade/universal-modder`; `bin/um --help` works (uv makes its venv). Its skills are already in `.claude/skills`. |
| `npm ci` (root and `claudestudio/`) | ok; preinstalled Chromium at `/opt/pw-browsers/chromium` |
| emsdk + Luau wasm (`luau/build.sh`) | ok, emsdk cached in `build/emsdk`. The rebuilt `web/luau.mjs` differs from the committed one (newer emscripten): the committed file was kept. Rebuild only when the binding changes, and run `npm test` after. |
| `.cache/hf-venv` (gradio_client, pillow, trimesh, rembg) | ok; `HF_TOKEN` valid (read) |
| bpy 4.2.0 | ok: `bash tools/blender-build.sh oracle` prints Blender 4.2.0; a Cycles CPU render works. The venv lives at the repo root's `.cache/bpy-venv`; `claudestudio/.cache/bpy-venv` is a symlink to it (the script expects the latter). |
| Stage 2 CPU setup (TripoSR) | ok after two README fixes: `rembg[cpu]` was missing (TripoSR imports it), and `accelerate` must be 0.24.1 (`transformers` 4.35's `tokenizers` caps huggingface-hub at 0.17). `make.sh` runs end to end. |
| Roblox docs as Markdown | ok (`.../classes/PointLight.md`, `.../enums/Material.md`) |
| rbx-dom | ok: `raw.githubusercontent.com/rojo-rbx/rbx-dom/master/rbx_reflection_database/database.msgpack` |
| Khronos fidelity (`tools/fetch-fidelity.sh`) | ok: 84 models, goldens |
| Blender source (`tools/blender-build.sh fetch`) | ok: v4.2.0 in `claudestudio/.cache/blender-src`. The `dna`/`native` steps are still blocked on the permission rule below. |
| Harness | `tools/play.mjs`, goldens, `tools/test-play.sh`: ok. `gui` and `leaderstats` goldens use a text tolerance (item 7 below). |
| WebSearch, WebFetch, Google Drive | ok |
| ZeroGPU quota | spent for today; resets about 07:50 UTC on 2026-10-12 |

## Mesh editing

No longer blocked: the compile-Blender plan was dropped for 3DOO's kernel (see PLAN.md). `tools/blender-build.sh` stays only as a way to check against real Blender, and isn't needed.

## Setup in a fresh container

- `npm ci` in `claudestudio/` (the repo root has its own `package.json` for Gloamreach, and `npm ci` there too: the tools import `../../node_modules/playwright-core`).
- Stage 2's Python side: `tools/stage2/README.md`, "Setup" (realistic route: a small venv; CPU route: ~7 GB of models in `.cache/hf`).

## The user, lately

- [Studio] Matches Roblox's APIs and behaviour, never its look (2026-11-30): own fonts, palette, shapes, textures; royalty-free/CC0 libraries for gaps.
- Wants range, not a Roblox clone. Quality control both graphical and mechanical, proved by tests that are themselves mutation-checked.
- Decisions about how to build are mine; don't ask for approval of order or approach.
- No paid services.
- Keep replies short. Long notes go in files.
- Never ask for a token in chat. One was pasted once and the user was told to revoke it.
