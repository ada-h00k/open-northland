import { readFile } from 'node:fs/promises';
import { errorMessage } from '../errors.js';
import type { SourceFile } from '../roots.js';
import { runTask } from '../work/task.js';
import {
  type AtlasBake,
  type BakedBobSet,
  type BobSetBake,
  bobSetBake,
  type EncodedAtlas,
  type FailedBake,
} from './atlas-bake.js';
import type { CarriedLoad } from './bmd/load-band-edit.js';

/** Bakes atlases of the source `.bmd`; a file that does not read fails the set as one that does not
 *  decode. */
export async function bakeSourceSet(source: SourceFile, set: Omit<BobSetBake, 'bmd'>): Promise<BakedBobSet> {
  let bmd: Uint8Array;
  try {
    bmd = await readFile(source.path);
  } catch (err) {
    return { failed: errorMessage(err) };
  }
  return runTask(bobSetBake, { ...set, bmd });
}

/** Bakes one palette-less atlas of the source `.bmd`. */
export async function bakeSourceAtlas(
  source: SourceFile,
  as: Exclude<AtlasBake['as'], 'coloured' | 'paletted'>,
  carriedLoad?: CarriedLoad,
): Promise<EncodedAtlas | FailedBake> {
  const baked = await bakeSourceSet(source, { atlases: [{ as }], carriedLoad });
  if ('failed' in baked) return baked;
  const [atlas] = baked.atlases;
  return atlas ?? { failed: 'nothing baked' };
}
