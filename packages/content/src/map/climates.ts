import { GROUND_CLIMATES, type GroundClimate } from '@open-northland/data';

/** The pattern edit groups of `pattern.cif` whose ground is a country of its own (authored); every other one
 *  is temperate. */
const CLIMATE_OF_GROUP: Readonly<Record<string, GroundClimate>> = {
  'sand all': 'desert',
  'desertStone all': 'desert',
  'desertBrown all': 'desert',
  'redEarth all': 'desert',
  'crackedClay all': 'desert',
  'snow all': 'snow',
  'dirtySnow all': 'snow',
  'ice all': 'snow',
  'mountain all': 'mountain',
};

const TEMPERATE = GROUND_CLIMATES.indexOf('temperate');

/** What {@link climateLane} reads of a map's ground: the pattern names and each cell's upper triangle. */
interface PatternedGround {
  readonly patterns: readonly string[];
  readonly a: ArrayLike<number>;
}

interface PatternRow {
  readonly editName?: string | undefined;
  readonly editGroups?: readonly string[] | undefined;
}

/** Each cell's index in `GROUND_CLIMATES`, off the pattern of its upper triangle; undefined for a map whose
 *  ground is all temperate. */
export function climateLane(
  ground: PatternedGround,
  rows: readonly PatternRow[] | undefined,
): Uint8Array | undefined {
  const byName = new Map<string, number>();
  for (const { editName, editGroups } of rows ?? []) {
    const group = editGroups?.find((name) => CLIMATE_OF_GROUP[name] !== undefined);
    const climate = group === undefined ? undefined : CLIMATE_OF_GROUP[group];
    if (editName !== undefined && climate !== undefined)
      byName.set(editName, GROUND_CLIMATES.indexOf(climate));
  }
  const byPattern = ground.patterns.map((name) => byName.get(name) ?? TEMPERATE);
  if (byPattern.every((climate) => climate === TEMPERATE)) return undefined;
  const lane = new Uint8Array(ground.a.length);
  for (let cell = 0; cell < lane.length; cell++) lane[cell] = byPattern[ground.a[cell] ?? -1] ?? TEMPERATE;
  return lane;
}
