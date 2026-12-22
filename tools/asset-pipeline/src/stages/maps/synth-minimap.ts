import {
  type GfxPattern,
  type HarvestJoinPipeline,
  type HarvestJoinRecord,
  harvestObjectsByEditName,
  type TerrainPattern,
} from '@open-northland/data';
import type { RgbaImage } from '@open-northland/formats/image';
import { encodePng } from '@open-northland/formats/png';
import {
  averagePatternColour,
  cellColourResolver,
  cellColoursFromGround,
  type MinimapFeature,
  type MinimapObjects,
  mapPreviewSize,
  minimapFeatureOfGood,
  minimapObjectLanes,
  minimapScene,
  patternSrcRect,
  rasterizeMinimap,
  type SceneTerrain,
  texturePageKey,
} from '@open-northland/render/data';

/**
 * Fill for cells whose lanes and typeId both resolve no colour, a deliberate divergence from the
 * browser preview's `flatTileColour` palette, which lives outside the pure seam.
 */
const UNRESOLVED_CELL_COLOUR = 0x18222e;

export interface MinimapSynthesizerSources {
  /** The extracted `[GfxPattern]` table - the ground-lane name → texture/UV join. */
  readonly gfxPatterns: readonly GfxPattern[];
  /** The per-typeId representative bindings - their `debugColor` is the laneless fallback. */
  readonly terrainPatterns: readonly TerrainPattern[];
  /** Read an emitted `text_NNN` page back as RGBA; null when the page was never emitted. */
  readonly readPage: (pageKey: string) => Promise<RgbaImage | null>;
  /** The `[GfxLandscape]` records and gathering pipelines that name a placed object's harvested good. */
  readonly landscapeGfx: readonly HarvestJoinRecord[];
  readonly gatheringPipeline: readonly HarvestJoinPipeline[];
}

/** What the content gives a minimap, as JSON-safe data a map converted on another thread takes along. */
export interface MinimapTable {
  /** The mean colour of each ground pattern, by `EditName`; one whose page was never emitted has none. */
  readonly patternColours: Readonly<Record<string, number>>;
  /** The laneless fallback colour by ground typeId. */
  readonly typeColours: Readonly<Record<number, number>>;
  /** The feature each placed object `EditName` draws as, through the good it is harvested for. */
  readonly features: Readonly<Record<string, MinimapFeature>>;
}

/** What a minimap is drawn from: a decoded `map.dat`'s lanes, or a format map's terrain lowered over
 *  the content. */
export type MinimapTerrain = Pick<
  SceneTerrain,
  'width' | 'height' | 'typeIds' | 'ground' | 'elevation' | 'brightness'
> & { readonly objects?: MinimapObjects | undefined };

/** Averages every ground pattern of `sources`; each texture page is read once. */
export async function minimapTable(sources: MinimapSynthesizerSources): Promise<MinimapTable> {
  const patternByName = new Map<string, GfxPattern>();
  for (const row of sources.gfxPatterns) {
    if (row.editName !== undefined && row.texture !== undefined) patternByName.set(row.editName, row);
  }
  const typeColours: Record<number, number> = {};
  for (const row of sources.terrainPatterns) {
    const rgb = row.debugColor;
    if (rgb !== undefined) {
      typeColours[row.typeId] = ((rgb[0] & 0xff) << 16) | ((rgb[1] & 0xff) << 8) | (rgb[2] & 0xff);
    }
  }
  const pages = new Map<string, Promise<RgbaImage | null>>();
  const readPage = (key: string): Promise<RgbaImage | null> => {
    let page = pages.get(key);
    if (page === undefined) {
      page = sources.readPage(key);
      pages.set(key, page);
    }
    return page;
  };
  const patternColours: Record<string, number> = {};
  for (const [name, { texture, coordsA, coordsB }] of patternByName) {
    if (texture === undefined || coordsA === undefined || coordsB === undefined) continue;
    const page = await readPage(texturePageKey(texture));
    if (page === null) continue;
    const rect = patternSrcRect(coordsA, coordsB);
    const colour = averagePatternColour(page.rgba, page.width, page.height, rect);
    if (colour !== undefined) patternColours[name] = colour;
  }
  const features: Record<string, MinimapFeature> = {};
  for (const [name, { goodId }] of harvestObjectsByEditName(
    sources.landscapeGfx,
    sources.gatheringPipeline,
  )) {
    const feature = minimapFeatureOfGood(goodId);
    if (feature !== undefined) features[name] = feature;
  }
  return { patternColours, typeColours, features };
}

/**
 * The synthesizer over `table`: it yields undefined when the map carries no ground lanes or no lane
 * pattern resolves a colour.
 */
export function minimapSynthesizer(
  table: MinimapTable,
): (terrain: MinimapTerrain) => Promise<Uint8Array | undefined> {
  const patternColours = new Map(Object.entries(table.patternColours));
  const features = new Map(Object.entries(table.features));
  return async (terrain) => {
    const ground = terrain.ground;
    if (ground === undefined) return undefined;
    const laneColours = ground.patterns.map((name) => patternColours.get(name));
    if (!laneColours.some((colour) => colour !== undefined)) return undefined;
    const cellColours = cellColoursFromGround(
      ground,
      terrain.width * terrain.height,
      (index) => laneColours[index],
    );
    const { width, height } = mapPreviewSize(terrain.width, terrain.height);
    const scene = minimapScene(
      terrain,
      cellColourResolver(cellColours, (typeId) => table.typeColours[typeId] ?? UNRESOLVED_CELL_COLOUR),
      terrain.objects === undefined
        ? undefined
        : minimapObjectLanes(terrain.width, terrain.height, terrain.objects, (name) => features.get(name)),
    );
    const rgba = rasterizeMinimap(scene, width, height);
    return encodePng({ width, height, rgba });
  };
}
