import { packBobAtlas } from '@open-northland/formats/atlas/index';
import { decodeBmd } from '@open-northland/formats/bmd/index';
import { errorMessage } from '../../errors.js';
import { reportMissing } from '../../report.js';
import { DATA_BOBS_DIR, type SourceRoots } from '../../roots.js';
import { type BobAtlasCatalog, emitIndexedAndPreviewAtlas, writeJsonFile } from '../content-tree.js';
import { identityPalette, writeLutPng } from '../palette-lut.js';
import { readShippedSourceFile } from '../source-files.js';
import {
  AMULET_SOURCE_PALETTE,
  type AmuletPalette,
  ENGINE_AMULET_PALETTES,
  rampedPalette,
} from './amulet-palettes.js';
import { buildGoodIcons, GOODS_ATLAS_STEM, type GoodIcon, loadGoods } from './icons.js';
import { loadGoodsPalette, loadPaletteAliases } from './palettes.js';

export { resolveGoodIcons } from './icons.js';

/**
 * Goods-icon extraction. A good's icon is its on-map pile graphic: the engine shares one monochrome bob
 * sheet and recolours it per good through a `goods_*`/landscape palette, so a good maps to a (frame,
 * palette) pair rather than a pre-rendered bitmap. Taking the state-1 pile frame as the storehouse icon is
 * observed from the original 1024×768 storehouse, not an extracted lookup.
 */

/** The shared good-pile bob sheet (165 bobs, up to 5 growth states per good). */
const GOODS_BMD = `${DATA_BOBS_DIR}/ls_goods.bmd`;

/** `loadLayer` stem of the emitted recolourable indexed goods atlas. */
const GOODS_INDEXED_STEM = `${GOODS_ATLAS_STEM}.indexed`;
/** Stem of the emitted `256 × N` goods palette LUT PNG under `/bobs/`. */
const GOODS_PALETTE_LUT_STEM = 'goods-palettes-lut';
/** The `content/goods/` subtree, served at `/goods/`. */
const GOODS_CONTENT_DIR = 'goods';
/** The palette the RGBA preview atlas is coloured through; any real goods palette works. */
const PREVIEW_PALETTE = 'goods_wood';
/** The neutral palette the app's iconless-good fallback recolours through, pinned into the LUT so its row
 *  exists even when no bound good references it. */
const GENERIC_ICON_PALETTE = 'goods01';
const AMULET_PALETTE_BY_NAME: ReadonlyMap<string, AmuletPalette> = new Map(
  Object.values(ENGINE_AMULET_PALETTES).map((palette) => [palette.name, palette]),
);

/** The emitted `goods/manifest.json`. */
export interface GoodsManifest {
  readonly indexedStem: string;
  readonly previewStem: string;
  readonly paletteLutStem: string;
  /** Palette LUT row order (row index = array index) - the app maps a {@link GoodIcon.palette} to its row. */
  readonly palettes: string[];
  /** good string id → its icon binding. */
  readonly icons: Record<string, GoodIcon>;
}

export interface GoodsStageSummary {
  readonly frames: number;
  readonly palettes: number;
  readonly icons: number;
}

/**
 * Decode `ls_goods.bmd` into an indexed + preview atlas, stack the referenced recolor palettes into a LUT,
 * build the good→icon bindings, and write them under `outDir`.
 */
export async function convertGoodsStage(
  roots: SourceRoots,
  outDir: string,
  bobAtlases: BobAtlasCatalog,
): Promise<GoodsStageSummary> {
  let icons: Record<string, GoodIcon>;
  try {
    icons = await buildGoodIcons(roots, await loadGoods(roots));
  } catch (err) {
    reportMissing('goods', 'good icons', `good tables unreadable: ${errorMessage(err)}`);
    icons = {};
  }

  const amuletBase = icons.amulet_defense ?? icons.amulet_strength;
  if (amuletBase !== undefined) {
    const added = Object.entries(ENGINE_AMULET_PALETTES).map(
      ([id, { name }]) => [id, { ...amuletBase, palette: name }] as const,
    );
    icons = { ...Object.fromEntries(added), ...icons };
  }

  const paletteAliases = await loadPaletteAliases(roots);

  // Sorted so the LUT row order is stable across runs.
  const paletteNames = [
    ...new Set([...Object.values(icons).map((i) => i.palette), PREVIEW_PALETTE, GENERIC_ICON_PALETTE]),
  ].sort();
  const paletteByName = new Map<string, Uint8Array>();
  const ordered: Uint8Array[] = [];
  for (const name of paletteNames) {
    const amulet = AMULET_PALETTE_BY_NAME.get(name);
    let palette =
      amulet === undefined
        ? await loadGoodsPalette(roots, name, paletteAliases)
        : rampedPalette(
            (await loadGoodsPalette(roots, AMULET_SOURCE_PALETTE, paletteAliases)) ?? identityPalette(),
            amulet.ramp,
          );
    if (palette === undefined) {
      reportMissing('goods', `palette "${name}"`, 'unavailable; the goods draw on a neutral row');
      palette = identityPalette();
    }
    paletteByName.set(name, palette);
    ordered.push(palette);
  }

  let frames = 0;
  try {
    const bmd = decodeBmd(await readShippedSourceFile(roots, GOODS_BMD));
    const emitted = await emitIndexedAndPreviewAtlas(
      bobAtlases,
      GOODS_ATLAS_STEM,
      bmd,
      PREVIEW_PALETTE,
      paletteByName.get(PREVIEW_PALETTE) ?? identityPalette(),
    );
    for (const name of AMULET_PALETTE_BY_NAME.keys()) {
      const palette = paletteByName.get(name);
      if (palette === undefined) continue;
      await bobAtlases.writeAtlas(`${GOODS_ATLAS_STEM}.${name}`, packBobAtlas(bmd, palette));
    }
    frames = emitted.frames;
  } catch (err) {
    reportMissing('goods', 'atlas', `${GOODS_BMD} unreadable: ${errorMessage(err)}`);
  }

  await writeLutPng(outDir, GOODS_PALETTE_LUT_STEM, ordered);

  const manifest: GoodsManifest = {
    indexedStem: GOODS_INDEXED_STEM,
    previewStem: `${GOODS_ATLAS_STEM}.${PREVIEW_PALETTE}`,
    paletteLutStem: GOODS_PALETTE_LUT_STEM,
    palettes: paletteNames,
    icons,
  };
  await writeJsonFile(outDir, `${GOODS_CONTENT_DIR}/manifest.json`, manifest);

  return { frames, palettes: paletteNames.length, icons: Object.keys(icons).length };
}
