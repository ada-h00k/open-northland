import { basename, join } from 'node:path';
import {
  BOB_ATLASES_PATH,
  type BobAtlasSet,
  bobAtlasSet,
  encodeAtlasGeometry,
  type ServedBobAtlas,
} from '@open-northland/data';
import {
  ATLAS_PALETTE_BYTES,
  type BobAtlas,
  packBobAtlas,
  packIndexedBobAtlas,
} from '@open-northland/formats/atlas/index';
import type { Bmd } from '@open-northland/formats/bmd/index';
import { writeFileWithParents } from '../files.js';
import { atlasEncoder, type EncodedAtlas, type PalettedBobAtlas } from './atlas-bake.js';

// The output tree is served as static files, so each directory's name is the URL root the app fetches
// it at, and every file inside is lower-cased because the IR's references are.

/** Bob atlases plus the player and GUI colour LUTs. */
export const BOBS_DIR = 'bobs';
/** Ground texture pages and transition overlays. */
export const TEXTURES_DIR = 'textures';
/** Sound clips as FLAC and Ogg Opus, their per-folder banks and the bank index. */
export const SOUNDS_DIR = 'sounds';
/** Decoded map grids and their sidecars. */
export const MAPS_DIR = 'maps';

/**
 * Writes `value` as pretty-printed JSON (2-space indent, trailing newline) to `<outDir>/<relPath>`,
 * creating the parent directory.
 */
export async function writeJsonFile(outDir: string, relPath: string, value: unknown): Promise<void> {
  await writeFileWithParents(join(outDir, relPath), `${JSON.stringify(value, null, 2)}\n`);
}

/** The relative paths a bob atlas write produced (under `outDir`). */
export interface BobAtlasFiles {
  readonly image: string;
}

/**
 * How the app reads a stem's sheet: the RGBA loader, the `.indexed` loader that reads coverage from
 * green, the straight `displacement` loader of an effect, or the colouring of a `paletted` sheet.
 */
export type ServedSheetLayout = 'rgba' | 'indexed' | 'displacement' | 'paletted';

/** A kept stem: its served entry and the layout the app reads its sheet in. */
interface CatalogStem {
  readonly served: ServedBobAtlas;
  readonly layout: ServedSheetLayout;
}

/** The layout the app picks for a stem by name, as `loadLayer` does. */
function layoutByName(stem: string): ServedSheetLayout {
  return stem.endsWith(`.${INDEXED_ATLAS_SUFFIX}`) ? 'indexed' : 'rgba';
}

/**
 * The run's bob atlases: each stage writes its sheets under {@link BOBS_DIR} through {@link serve} or
 * {@link writeAtlas}, and the manifests stay here until {@link writeDocument} serves them all as one
 * {@link BOB_ATLASES_PATH}, so a boot fetches one file instead of one per stem. Stems sharing a frame
 * layout (a bob set's recolours) share one geometry entry.
 */
export class BobAtlasCatalog {
  readonly #stems = new Map<string, CatalogStem>();
  /** The sheets this run wrote; stems and bob sets share some. */
  readonly #written = new Set<string>();

  constructor(readonly outDir: string) {}

  /** Encodes a packed atlas and serves it as {@link serve} does. */
  async writeAtlas(
    stem: string,
    atlas: BobAtlas | PalettedBobAtlas,
    layout?: 'displacement',
  ): Promise<BobAtlasFiles> {
    return this.serve(stem, await atlasEncoder()(atlas), layout);
  }

  /**
   * Writes an atlas's sheets under {@link BOBS_DIR} and keeps the stem's manifest naming them. A picture
   * must be placed like the sheet it stands beside. A stem served again takes the later atlas, as its
   * file did. `layout` defaults to the one the app picks by the stem's name.
   */
  async serve(stem: string, atlas: EncodedAtlas, layout?: 'displacement'): Promise<BobAtlasFiles> {
    const { image, timeImage, picture, palette } = atlas;
    if (palette !== undefined && palette.length !== ATLAS_PALETTE_BYTES) {
      throw new Error(`atlas: ${stem} palette has ${palette.length} bytes, expected ${ATLAS_PALETTE_BYTES}`);
    }
    const geometry = encodeAtlasGeometry(atlas.manifest);
    if (
      picture !== undefined &&
      JSON.stringify(encodeAtlasGeometry(picture.manifest)) !== JSON.stringify(geometry)
    ) {
      throw new Error(`atlas: ${stem} picture is not placed like its indexed sheet`);
    }
    for (const [name, bytes] of atlas.files) {
      if (this.#written.has(name)) continue;
      this.#written.add(name);
      await writeFileWithParents(join(this.outDir, BOBS_DIR, name), bytes);
    }
    const sheet = {
      image,
      ...(palette === undefined
        ? {}
        : {
            palette: Buffer.from(palette).toString('base64'),
            imageEncoding: 'index-coverage-png' as const,
          }),
      ...(timeImage === undefined ? {} : { buildImage: timeImage }),
      ...(picture === undefined ? {} : { picture: picture.image }),
    };
    this.#stems.set(stem, {
      served: { sheet, geometry },
      layout: layout ?? (palette === undefined ? layoutByName(stem) : 'paletted'),
    });
    return { image: `${BOBS_DIR}/${image}` };
  }

  /**
   * Refuses stems sharing a content-addressed sheet in a way the app cannot tell apart. Pixi caches a
   * loaded sheet by URL with the upload mode of its first load, so one sheet takes one layout. Stems
   * sharing an RGB sheet and geometry share their frames, and the construction reveal caches its bakes
   * by frame, so they must also share their time sheet. Every conflict is reported at once, since a
   * rerun costs a full conversion.
   */
  #assertSharable(): void {
    const layoutOfImage = new Map<string, readonly [string, ServedSheetLayout]>();
    const revealOfFrames = new Map<string, readonly [string, string | undefined]>();
    const conflicts: string[] = [];
    for (const [stem, { served, layout }] of this.#stems) {
      const { image, palette, buildImage } = served.sheet;
      const loaded = layoutOfImage.get(image);
      if (loaded === undefined) layoutOfImage.set(image, [stem, layout]);
      else if (loaded[1] !== layout) {
        conflicts.push(`${loaded[0]} (${loaded[1]}) and ${stem} (${layout}) load ${image} differently`);
      }
      // A paletted stem colours a page of its own, so its frames are its own.
      if (palette !== undefined) continue;
      const { width, height, firstBobId, frames } = served.geometry;
      const framesKey = `${image}:${width}x${height}@${firstBobId}:${frames}`;
      const revealed = revealOfFrames.get(framesKey);
      if (revealed === undefined) revealOfFrames.set(framesKey, [stem, buildImage]);
      else if (revealed[1] !== buildImage) {
        conflicts.push(
          `${revealed[0]} and ${stem} share the frames of ${image} but not their time sheet ` +
            `(${revealed[1] ?? 'none'} vs ${buildImage ?? 'none'})`,
        );
      }
    }
    if (conflicts.length > 0) {
      throw new Error(`atlas: stems share a sheet the app would draw wrongly: ${conflicts.join('; ')}`);
    }
  }

  /** The served document of every stem written so far; throws as {@link assertSharable} says. */
  document(): BobAtlasSet {
    this.#assertSharable();
    return bobAtlasSet([...this.#stems].map(([stem, { served }]) => [stem, served] as const));
  }

  /** Writes {@link document} to {@link BOB_ATLASES_PATH}; compact, since nobody reads it by eye. */
  async writeDocument(): Promise<void> {
    await writeFileWithParents(join(this.outDir, BOB_ATLASES_PATH), JSON.stringify(this.document()));
  }
}

/** The two `loadLayer` stems {@link emitIndexedAndPreviewAtlas} wrote, plus the atlas frame count. */
export interface IndexedAtlasStems {
  /** `<keyStem>.indexed` - the recolourable indexed atlas (palette index in red, coverage in green). */
  readonly indexedStem: string;
  /** `<keyStem>.<previewSuffix>` - the RGBA atlas coloured through the preview palette. */
  readonly previewStem: string;
  readonly frames: number;
}

/** The suffix of an indexed atlas (palette index in red, coverage in green, opaque), which the app loads
 *  by name. */
export const INDEXED_ATLAS_SUFFIX = 'indexed';

/**
 * Packs a decoded bob container into an indexed atlas the app recolours at draw time plus an RGBA
 * preview coloured through `previewPalette`, which the DOM shows as it is (the goods' pile icons),
 * written under {@link BOBS_DIR} as `<keyStem>.indexed` and `<keyStem>.<previewSuffix>` (the naming the
 * app-side loaders mirror).
 */
export async function emitIndexedAndPreviewAtlas(
  atlases: BobAtlasCatalog,
  keyStem: string,
  bmd: Bmd,
  previewSuffix: string,
  previewPalette: Uint8Array,
): Promise<IndexedAtlasStems> {
  const indexed = packIndexedBobAtlas(bmd);
  const indexedStem = `${keyStem}.${INDEXED_ATLAS_SUFFIX}`;
  const previewStem = `${keyStem}.${previewSuffix}`;
  await atlases.writeAtlas(indexedStem, indexed);
  await atlases.writeAtlas(previewStem, packBobAtlas(bmd, previewPalette));
  return { indexedStem, previewStem, frames: indexed.manifest.frames.length };
}

/**
 * The flat {@link BOBS_DIR} stem a source `.bmd`'s derived atlas is served at: the lower-cased basename
 * plus `.<suffix>`. The app addresses every atlas by basename under one flat `/bobs/` route, so a bob in
 * a subdirectory or a mixed-case layer must still land at exactly this name. `suffix` (a palette slug,
 * or `indexed`/`shadow`) keeps recolours of one shared body bob apart.
 */
export function bobAtlasStem(bmdRel: string, suffix: string): string {
  const name = basename(bmdRel).replace(/\.bmd$/i, '');
  return `${name.toLowerCase()}.${suffix}`;
}

/**
 * Rejects distinct `.bmd` sources whose atlases would claim one {@link bobAtlasStem}. The served
 * namespace is flat, so `bobs/nowe/mur.bmd` and `bobs/mur.bmd` would silently clobber each other; the
 * owned corpus has no such pair. Pass one suffix family at a time, since across families the names
 * cannot meet. Every colliding pair is reported at once because a rerun costs a full conversion.
 */
export function assertDistinctBobBasenames(bmdRefs: Iterable<string>): void {
  const byBasename = new Map<string, string>();
  const collisions: string[] = [];
  for (const ref of bmdRefs) {
    const base = basename(ref).toLowerCase();
    const first = byBasename.get(base);
    if (first === undefined) byBasename.set(base, ref);
    else if (first !== ref) collisions.push(`"${first}" and "${ref}" -> ${bobAtlasStem(ref, '<suffix>')}`);
  }
  if (collisions.length > 0) {
    throw new Error(
      'bob basename collision - the served atlas namespace is flat, so each of these pairs would ' +
        `claim one name: ${collisions.join('; ')}. Rename one .bmd of each pair and re-run`,
    );
  }
}
