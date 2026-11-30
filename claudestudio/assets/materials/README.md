# Materials

Textures for Roblox's Material names, from ambientCG (CC0 1.0, https://ambientcg.com).
Each folder: `albedo.jpg` (greyscale, 0.5 = the part's Color; the engine tints it, as
Roblox tints its materials), `normal.jpg` (OpenGL convention), `orm.jpg` (R ambient
occlusion, G roughness remapped to the material's mean, B metalness). 512 px, from the
1K sets. `meta.json` records the source asset, target roughness and the share of
albedo texels clipped.

| Material | ambientCG asset |
|---|---|
| Wood | Wood094 |
| WoodPlanks | WoodFloor040 |
| Brick | Bricks101 |
| Cobblestone | PavingStones141 |
| Concrete | Concrete034 |
| Grass | Grass004 |
| Sand | Ground080 |
| Granite | Granite002A |
| Marble | Marble012 |
| DiamondPlate | DiamondPlate008B |
| CorrodedMetal | Metal041B |
| Fabric | Fabric061 |
| Pebble | Gravel023 |
| Ice | Ice003 |
| Slate | Rock022 |
| Rock | Rock030 |
| Basalt | Rock031 |
| Sandstone | Rock056 |
| Limestone | Rock023 |
| Pavement | PavingStones136 |
| Foil | Foil003 |
| LeafyGrass | Grass001 |
| Snow | Snow014 |
| Mud | Ground054 |
| Ground | Ground110 |
| Asphalt | Asphalt031 |
| Salt | Gravel041 |
| Glacier | Ice004 |
| Cardboard | Cardboard002 |
| Carpet | Carpet016 |
| CeramicTiles | Tiles107 |
| ClayRoofTiles | RoofingTiles012A |
| RoofShingles | RoofingTiles003 |
| Leather | Leather037 |
| Plaster | Plaster001 |
| Rubber | Rubber004 |
| CrackedLava | ours: `tools/gen-materials.py` (Voronoi plates and bright cracks; ambientCG's lava sets are flowing lava) |

Added 2026-11-30 [Studio]: every other Roblox part material with a surface (Glass and ForceField are shaders and
stay Plastic-drawn). Picked from contact sheets of ambientCG's top results per name, by structure (the albedo is
greyscale and tinted, so hue doesn't matter).

Baked by `tools/bake-materials.py` (greyscale = luminance / mean,
contrast x0.7, stored at half).
