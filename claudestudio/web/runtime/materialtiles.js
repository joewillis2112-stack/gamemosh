// Textured materials (assets/materials, CC0 from ambientCG): greyscale albedo
// tinted by the part's Color, as Roblox tints its materials; a normal map; AO,
// roughness and metalness packed in one map. `tile` is studs per repeat; UVs
// are box-projected in studs, so a texture keeps its scale on any size of part.
export const TEXTURED = {
  Wood: { tile: 8 }, WoodPlanks: { tile: 8 }, Brick: { tile: 12 }, Cobblestone: { tile: 16 }, Concrete: { tile: 12 },
  Grass: { tile: 8 }, Sand: { tile: 12 }, Granite: { tile: 8 }, Marble: { tile: 12 }, DiamondPlate: { tile: 4 },
  CorrodedMetal: { tile: 8 }, Fabric: { tile: 4 }, Pebble: { tile: 10 }, Ice: { tile: 12 },
  // 2026-11-30 [Studio]: the rest (ambientCG; CrackedLava generated, tools/gen-materials.py).
  Slate: { tile: 12 }, Rock: { tile: 12 }, Basalt: { tile: 12 }, Sandstone: { tile: 12 }, Limestone: { tile: 12 },
  CrackedLava: { tile: 16 }, Pavement: { tile: 16 }, Foil: { tile: 4 }, LeafyGrass: { tile: 8 }, Snow: { tile: 12 },
  Mud: { tile: 12 }, Ground: { tile: 12 }, Asphalt: { tile: 12 }, Salt: { tile: 8 }, Glacier: { tile: 12 },
  Cardboard: { tile: 4 }, Carpet: { tile: 6 }, CeramicTiles: { tile: 8 }, ClayRoofTiles: { tile: 8 }, RoofShingles: { tile: 8 },
  Leather: { tile: 4 }, Plaster: { tile: 12 }, Rubber: { tile: 6 },
};
