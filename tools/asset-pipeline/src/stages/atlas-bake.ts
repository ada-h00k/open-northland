import {
  type BobAtlas,
  type FrameEdit,
  type PackBobAtlasOptions,
  packBobAtlas,
  packDisplacementBobAtlas,
  packIndexedBobAtlas,
  packShadowBobAtlas,
} from '@open-northland/formats/atlas/index';
import type { AtlasManifest } from '@open-northland/formats/atlas/pack';
import { type Bmd, decodeBmd } from '@open-northland/formats/bmd/index';
import type { RgbaImage } from '@open-northland/formats/image';
import { errorMessage } from '../errors.js';
import type { Task } from '../work/task.js';
import {
  atlasImageExtension,
  atlasImageName,
  encodeAtlasImage,
  encodePalettedSheet,
  PALETTED_SHEET_EXTENSION,
} from './atlas-image.js';
import { type CarriedLoad, carriedLoadBandEdit } from './bmd/load-band-edit.js';

// Baking is kept between runs under a digest of the code this module reaches, so it imports no value of
// `@open-northland/data` or another package that changes with the rules.

/**
 * One recolour of an indexed bob set: the indexed atlas (`packIndexedBobAtlas`, with the alpha options
 * the RGB bake would take) and this stem's palette. It is served as the indexed sheet (an
 * `index-coverage-png`) plus the palette, which the app draws the sheet through, so the bob set's
 * recolours cost one sheet. A stem the DOM shows carries its frames in colour beside as `picture`.
 */
export interface PalettedBobAtlas {
  readonly indexed: BobAtlas;
  readonly palette: Uint8Array;
  /** The stem's frames in colour for the app's DOM, packed like `indexed`. */
  readonly picture?: BobAtlas;
}

/** A packed atlas in its served files. */
export interface EncodedAtlas {
  /** The sheet's content-addressed file name, a key of {@link files} like the other two names. */
  readonly image: string;
  /** A `'build-time'` bake's time sheet. */
  readonly timeImage?: string;
  readonly picture?: { readonly image: string; readonly manifest: AtlasManifest };
  /** The palette the app colours the sheet through; set for a {@link PalettedBobAtlas}. */
  readonly palette?: Uint8Array;
  readonly manifest: AtlasManifest;
  readonly files: ReadonlyMap<string, Uint8Array>;
}

/** The encoder of a group of atlases, which encodes a sheet they share once: a WebP or, with graded
 *  alpha, a PNG; for a paletted sheet an `index-coverage-png`. */
export function atlasEncoder(): (atlas: BobAtlas | PalettedBobAtlas) => Promise<EncodedAtlas> {
  const sheets = new Map<RgbaImage, Promise<readonly [string, Uint8Array]>>();
  const encodeOnce = (image: RgbaImage, paletted: boolean) => {
    let sheet = sheets.get(image);
    if (sheet === undefined) {
      const extension = paletted ? PALETTED_SHEET_EXTENSION : atlasImageExtension(image);
      const encoded = paletted ? encodePalettedSheet(image) : encodeAtlasImage(image, extension);
      sheet = encoded.then((bytes) => [atlasImageName(image, extension), bytes] as const);
      sheets.set(image, sheet);
    }
    return sheet;
  };
  return async (atlas) => {
    const paletted = 'indexed' in atlas;
    const packed = paletted ? atlas.indexed : atlas;
    const picture = paletted ? atlas.picture : undefined;
    const [image, timeImage, pictureImage] = await Promise.all([
      encodeOnce(packed.image, paletted),
      packed.timeImage === undefined ? undefined : encodeOnce(packed.timeImage, false),
      picture === undefined ? undefined : encodeOnce(picture.image, false),
    ]);
    return {
      image: image[0],
      ...(timeImage === undefined ? {} : { timeImage: timeImage[0] }),
      ...(picture === undefined || pictureImage === undefined
        ? {}
        : { picture: { image: pictureImage[0], manifest: picture.manifest } }),
      ...(paletted ? { palette: atlas.palette } : {}),
      manifest: packed.manifest,
      files: new Map([image, timeImage, pictureImage].filter((sheet) => sheet !== undefined)),
    };
  };
}

/** One atlas to bake of a bob set: a palette-less layout, the frames coloured through `palette`, or the
 *  indexed sheet served with `palette`, and with the coloured frames beside it for a `picture`. */
export type AtlasBake =
  | { readonly as: 'indexed' | 'shadow' | 'displacement' }
  | { readonly as: 'coloured'; readonly palette: Uint8Array }
  | { readonly as: 'paletted'; readonly palette: Uint8Array; readonly picture: boolean };

/** A bob set and the atlases to bake of it. */
export interface BobSetBake extends Omit<PackBobAtlasOptions, 'editFrame' | 'maxWidth'> {
  /** The source `.bmd`'s bytes. */
  readonly bmd: Uint8Array;
  readonly atlases: readonly AtlasBake[];
  /** Moves a woman's carried load to its own band ({@link carriedLoadBandEdit}). */
  readonly carriedLoad?: CarriedLoad | undefined;
}

/** Why a bob set or one of its atlases was not baked. */
export interface FailedBake {
  readonly failed: string;
}

/** The atlases in the order asked, or why the whole set was not baked. */
export type BakedBobSet = FailedBake | { readonly atlases: readonly (EncodedAtlas | FailedBake)[] };

/**
 * Decodes, packs and encodes one bob set. A set that does not decode or pack fails whole and an atlas
 * that does not pack or encode fails alone, as values the caller reports; a sheet that no longer pairs
 * its carry walks throws, which fails the run.
 */
async function bakeBobSet({ bmd, atlases, carriedLoad, ...options }: BobSetBake): Promise<BakedBobSet> {
  let decoded: Bmd;
  try {
    decoded = decodeBmd(bmd);
  } catch (err) {
    return { failed: errorMessage(err) };
  }
  // Outside the guards: see the throw above.
  const editFrame: FrameEdit | undefined =
    carriedLoad === undefined ? undefined : carriedLoadBandEdit(carriedLoad, decoded);
  const packing: PackBobAtlasOptions = { ...options, ...(editFrame === undefined ? {} : { editFrame }) };
  let indexed: BobAtlas | undefined;
  try {
    if (atlases.some(({ as }) => as === 'indexed' || as === 'paletted'))
      indexed = packIndexedBobAtlas(decoded, packing);
  } catch (err) {
    return { failed: errorMessage(err) };
  }
  const pack = (bake: AtlasBake): BobAtlas | PalettedBobAtlas => {
    if (bake.as === 'coloured') return packBobAtlas(decoded, bake.palette, packing);
    if (bake.as === 'shadow') return packShadowBobAtlas(decoded);
    if (bake.as === 'displacement') return packDisplacementBobAtlas(decoded);
    if (indexed === undefined) throw new Error('the indexed sheet was not packed');
    if (bake.as !== 'paletted') return indexed;
    const { palette, picture } = bake;
    return { indexed, palette, ...(picture ? { picture: packBobAtlas(decoded, palette, packing) } : {}) };
  };
  const encode = atlasEncoder();
  return {
    atlases: await Promise.all(
      atlases.map(async (bake) => {
        try {
          return await encode(pack(bake));
        } catch (err) {
          return { failed: errorMessage(err) };
        }
      }),
    ),
  };
}

export const bobSetBake: Task<BobSetBake, BakedBobSet> = {
  module: import.meta.url,
  name: 'bobSetBake',
  run: bakeBobSet,
  kept: (baked) => !('failed' in baked) && !baked.atlases.some((atlas) => 'failed' in atlas),
};
