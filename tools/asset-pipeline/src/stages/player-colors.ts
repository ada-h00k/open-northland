import { readFile } from 'node:fs/promises';
import {
  type BobSequenceSet,
  type LandscapeGfx,
  type LandscapeType,
  wallFamilyOf,
  wallTakesOwnerPalette,
} from '@open-northland/data';
import { type BmdPaletteBinding, normalizeAssetPath } from '@open-northland/formats/ini';
import { decodePcx } from '@open-northland/formats/pcx';
import {
  PLAYER_COLORS,
  type PlayerColorDef,
  synthesizePlayerSource,
} from '@open-northland/formats/player-palette';
import { reportMissing } from '../report.js';
import type { SourceFile } from '../roots.js';
import { inOrder } from '../work/task.js';
import type { EncodedAtlas, FailedBake } from './atlas-bake.js';
import { bakeSourceAtlas, bakeSourceSet } from './bake-source.js';
import { carriedLoadOf } from './bmd/load-band.js';
import { type BobAtlasCatalog, bobAtlasStem, INDEXED_ATLAS_SUFFIX } from './content-tree.js';
import type { SourceAssetIndex } from './source-files.js';

/** Directory holding the creature `.pcx` palettes, the `playerNN.pcx` player colours among them. */
const CREATURES_DIR = 'Data/engine2d/bin/palettes/creatures';
/** The reference palette the synthetic player colours are toned from. */
const SYNTHETIC_REFERENCE_PCX = 'player01.pcx';
/** Human character bobs get the recolourable indexed atlas; everything else keeps its baked RGB atlas. */
const CHARACTER_BMD_RE = /(^|\/)cr_hum_/i;
/** Whether `bmd` is a human character body or head, which the app draws from its indexed atlas. */
export function isCharacterBmd(bmd: string): boolean {
  return CHARACTER_BMD_RE.test(bmd);
}

/** The guidepost bob. Its board-text indices 23-30 sit inside the `playerNN.pcx` player ramp and those
 *  palettes carry the wood ramp at indices 131-141, so the original draws it through the player's own
 *  full palette. */
const GUIDEPOST_BMD = 'data/engine2d/bin/bobs/ls_guidepost.bmd';

/**
 * The bobs the original draws through their owner's full `playerNN.pcx` palette: the guidepost, and every
 * landscape record whose logic row is `playeridallowed` (the walls and gates). Original behavior: an owned
 * landscape object takes its owner's palette in place of its own `GfxPalette`, so a wall's lashings
 * (indices 16-31, the player ramp) show the owner's colour. A wall family that keeps its own palette
 * ({@link wallTakesOwnerPalette}) stays out.
 */
export function ownerPaletteBmds(ir: {
  readonly landscape: readonly Pick<LandscapeType, 'typeId' | 'playerIdAllowed' | 'id'>[];
  readonly landscapeGfx: readonly Pick<LandscapeGfx, 'logicType' | 'bmd'>[];
}): string[] {
  const owned = new Set(
    ir.landscape
      .filter((row) => {
        const wall = wallFamilyOf(row.id);
        return row.playerIdAllowed && (wall === undefined || wallTakesOwnerPalette(wall));
      })
      .map((row) => row.typeId),
  );
  const bmds = new Set([GUIDEPOST_BMD]);
  for (const record of ir.landscapeGfx) {
    if (owned.has(record.logicType) && record.bmd !== undefined) bmds.add(normalizeAssetPath(record.bmd));
  }
  return [...bmds];
}

/** The building signs and flags; `landscapes.cif` binds its player records to `human_Player01..10` only. */
const SIGN_BMD = 'data/engine2d/bin/bobs/ls_temp.bmd';

/**
 * Reads a `creatures/<file>.pcx` 768-byte trailer palette from the layer that wins it. Throws when the
 * file is in no layer or carries no palette trailer.
 */
async function readCreaturePalette(tree: SourceAssetIndex, file: string): Promise<Uint8Array> {
  const source = tree.get(normalizeAssetPath(`${CREATURES_DIR}/${file}`));
  if (source === undefined) throw new Error(`player-colors: ${file} not found in any source layer`);
  const pal = decodePcx(await readFile(source.path)).palette;
  if (pal === undefined) throw new Error(`player-colors: ${file} has no 256-colour palette trailer`);
  return pal;
}

/**
 * Writes one atlas per player (`<bmd-basename>.player_NN`) for each of `bmds`: the shared indexed sheet
 * coloured through that player's full source palette. Returns how many atlases it wrote. A missing or
 * unreadable `.bmd` is skipped with a warning.
 */
export async function convertPlayerPaletteAtlases(
  bmds: readonly string[],
  atlases: BobAtlasCatalog,
  tree: SourceAssetIndex,
): Promise<number> {
  const palettes = await readPlayerSourcePalettes(tree);
  const baked = await inOrder(bmds, async (bmdRef) => {
    const subject = `player atlases of ${bmdRef}`;
    const source = tree.get(normalizeAssetPath(bmdRef));
    if (source === undefined) {
      reportMissing('player colours', subject, 'not found in any source layer');
      return [];
    }
    const recolours = await bakeRecolours(source, palettes);
    if ('failed' in recolours) {
      reportMissing('player colours', subject, recolours.failed);
      return [];
    }
    // The `player_NN` suffix is a string contract with the app's `playerPaletteAtlasStem`.
    return PLAYER_COLORS.map((color, at) => ({
      stem: bobAtlasStem(source.rel, `player_${String(color.id).padStart(2, '0')}`),
      atlas: recolours[at],
    }));
  });
  let emitted = 0;
  for (const { stem, atlas } of baked.flat()) {
    if (atlas === undefined) continue;
    await atlases.serve(stem, atlas);
    emitted++;
  }
  return emitted;
}

/** Every player colour's full source palette, by {@link PLAYER_COLORS} slot. */
export async function readPlayerSourcePalettes(tree: SourceAssetIndex): Promise<Uint8Array[]> {
  const reference = await readCreaturePalette(tree, SYNTHETIC_REFERENCE_PCX);
  return Promise.all(PLAYER_COLORS.map((color) => playerSourcePalette(tree, reference, color)));
}

/** The source `.bmd` as one paletted atlas per palette, or why one of them did not bake. */
async function bakeRecolours(
  source: SourceFile,
  palettes: readonly Uint8Array[],
): Promise<EncodedAtlas[] | FailedBake> {
  const baked = await bakeSourceSet(source, {
    atlases: palettes.map((palette) => ({ as: 'paletted', palette, picture: false })),
  });
  if ('failed' in baked) return baked;
  const encoded: EncodedAtlas[] = [];
  for (const atlas of baked.atlases) {
    if ('failed' in atlas) return atlas;
    encoded.push(atlas);
  }
  return encoded;
}

/**
 * Writes the sign atlas of each synthetic player colour under the stem the original's own palettes
 * give it (`ls_temp.human_playerNN`, one-based), toned from player 0's palette; it takes the place of
 * one already served there. A colour without sign records of its own reads it with player 0's, whose
 * frames every player's records share.
 */
export async function convertSignPlayerAtlases(
  atlases: BobAtlasCatalog,
  tree: SourceAssetIndex,
): Promise<number> {
  const source = tree.get(normalizeAssetPath(SIGN_BMD));
  if (source === undefined) throw new Error('sign atlases: ls_temp.bmd not found in any source layer');
  const reference = await readCreaturePalette(tree, SYNTHETIC_REFERENCE_PCX);
  const synthetic = PLAYER_COLORS.filter((color) => color.source.kind === 'synthetic');
  const palettes = await Promise.all(synthetic.map((color) => playerSourcePalette(tree, reference, color)));
  const recolours = await bakeRecolours(source, palettes);
  if ('failed' in recolours) throw new Error(`sign atlases: ${recolours.failed}`);
  for (const [at, atlas] of recolours.entries()) {
    const color = synthetic[at];
    if (color === undefined) continue;
    const suffix = `human_player${String(color.id + 1).padStart(2, '0')}`;
    await atlases.serve(bobAtlasStem(source.rel, suffix), atlas);
  }
  return synthetic.length;
}

/** A colour's full source palette: its shipped `playerNN.pcx`, or `reference` toned to it. */
async function playerSourcePalette(
  tree: SourceAssetIndex,
  reference: Uint8Array,
  color: PlayerColorDef,
): Promise<Uint8Array> {
  return color.source.kind === 'pcx'
    ? readCreaturePalette(tree, color.source.file)
    : synthesizePlayerSource(reference, color.source);
}

/**
 * Emits an indexed atlas (`<bmd-basename>.indexed`) for every human character `.bmd`
 * in `bindings`, deduped because many bindings share one body. A missing or malformed `.bmd` is skipped
 * with a warning. `sequenceSets` (the IR's `bobSequences`) pair a woman's carry walks for
 * {@link carriedLoadOf}.
 */
export async function convertIndexedCharacterAtlases(
  bindings: readonly BmdPaletteBinding[],
  atlases: BobAtlasCatalog,
  tree: SourceAssetIndex,
  sequenceSets: readonly BobSequenceSet[],
): Promise<string[]> {
  const characterBmds = new Set<string>();
  for (const b of bindings) {
    if (isCharacterBmd(b.bmd) && /\.bmd$/i.test(b.bmd)) characterBmds.add(b.bmd);
  }
  const baked = await inOrder([...characterBmds], async (bmdRef) => {
    const source = tree.get(bmdRef);
    if (source === undefined) {
      reportMissing('player colours', `indexed ${bmdRef}`, 'not found in any source layer');
      return undefined;
    }
    const atlas = await bakeSourceAtlas(source, 'indexed', carriedLoadOf(bmdRef, sequenceSets));
    if ('failed' in atlas) {
      reportMissing('player colours', `indexed ${bmdRef}`, atlas.failed);
      return undefined;
    }
    return { stem: bobAtlasStem(source.rel, INDEXED_ATLAS_SUFFIX), atlas };
  });
  const done: string[] = [];
  for (const body of baked)
    if (body !== undefined) done.push((await atlases.serve(body.stem, body.atlas)).image);
  return done;
}
