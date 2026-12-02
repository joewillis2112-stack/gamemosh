# KayKit characters as R15 bodies

From KayKit's Character Pack: Adventurers 1.0 (Kay Lousberg, CC0 1.0; `LICENSE-kaykit-adventurers.txt`;
github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0), converted by `tools/kaykit.mjs`
into Claude Studio's R15 body files: R15's 16 part nodes with their joints in `extras.r15`, one skinned
mesh on them, KayKit's palette texture. Each `.json` records how it was made and the parts and joints.

| File | Source | Kept pieces | Notes |
|---|---|---|---|
| `rogue.glb` | `Rogue.glb` | Cape | **The default character** (`web/play.js`) |
| `barbarian.glb` | `Barbarian.glb` | Cape, Hat | |
| `knight.glb` | `Knight.glb` | Cape, Helmet | |
| `mage.glb` | `Mage.glb` | Cape, Hat | |

Not converted: `Rogue_Hooded` (green tunic and pointed hood: it reads as another game's hero).
Weapons and props are dropped. The pack's own clips (76 in each character file) are where every R15 body's idle,
walk, run, jump, fall and sit come from: `tools/kaykitanims.mjs` retargets them onto R15's joints
(`assets/characters/r15/anims/`; climb, swim and swimidle are keyed by us, as KayKit has none).
`node tools/kaykitanims.mjs` reads `.cache/kaykit/Rogue.glb`.

Rebuild: put the pack's `Characters/gltf/*.glb` in `.cache/kaykit/`, then for example
`node tools/kaykit.mjs .cache/kaykit/Rogue.glb rogue --keep Cape`.

Gate: turntable goldens `goldens/rogue/` (front, side, back, top, below); `test/kaykit.test.mjs` (the R15 tree,
joints meeting at rest, inverse binds, weights, 5 studs on the ground, winding, arms hanging beside the body).
