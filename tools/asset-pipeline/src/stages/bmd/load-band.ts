import { type BobSequenceSet, carriedLoadBandOf } from '@open-northland/data';
import { BAND_COLOURS, type CarriedLoad } from './load-band-edit.js';

const RGB = 3;
const BAND_BYTES = BAND_COLOURS * RGB;

/** `data/engine2d/bin/bobs/cr_hum_body_10_variant5.bmd` → `cr_hum_body_10_variant5.bmd`. */
const basename = (bmd: string): string => bmd.slice(bmd.lastIndexOf('/') + 1).toLowerCase();

const entryOf = (name: string) => carriedLoadBandOf(name.replace(/(_variant\d+)?\.bmd$/, ''));

/**
 * `palette` (256 RGB triples) for a sheet baked in one skin: the load band takes the dress band's
 * colours, so the moved load keeps the colours it had, as the renderer's composed palette does. A
 * base palette's load band can hold a key colour. `palette` as it is for a body with no entry.
 */
export function carriedLoadBakePalette(bmdPath: string, palette: Uint8Array): Uint8Array {
  const entry = entryOf(basename(bmdPath));
  if (entry === undefined) return palette;
  const baked = palette.slice();
  const from = entry.fromBand * BAND_BYTES;
  baked.copyWithin(entry.band * BAND_BYTES, from, from + BAND_BYTES);
  return baked;
}

/**
 * The load a woman's sheet carries in her dress band (`CARRIED_LOAD_BANDS`), or undefined for a sheet of
 * a body with no entry. A body shipping no `[bobseq]` table is laid out by its entry's `layout` table.
 */
export function carriedLoadOf(
  bmdPath: string,
  sequenceSets: readonly BobSequenceSet[],
): CarriedLoad | undefined {
  const name = basename(bmdPath);
  const entry = entryOf(name);
  if (entry === undefined) return undefined;
  const { layout, plainWalk, fromBand, band } = entry;
  const tableOf = (file: string) => sequenceSets.find((set) => basename(set.imagelib) === file);
  const table = tableOf(name) ?? (layout === undefined ? undefined : tableOf(`${layout}.bmd`));
  return { name, plainWalk, fromBand, band, sequences: table?.sequences ?? [] };
}
