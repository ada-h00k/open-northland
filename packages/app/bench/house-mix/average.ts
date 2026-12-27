import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import type { ContentSet } from '@open-northland/data';
import { TICKS_PER_MINUTE } from '@open-northland/sim';
import type { BenchReport } from '../report/index.js';
import { MEASURED_MINUTE, type SuiteMatch } from './suite.js';

/** One computer seat's town at the measured minute. */
export interface Town {
  readonly nation: number;
  /** Finished houses by building id. One under upgrade is a building site and not counted; one upgraded counts
   *  once, as the level it stands at. */
  readonly standing: ReadonlyMap<string, number>;
}

/** A finished match's towns, and by name the seats without one, which would pass for a nation that builds
 *  nothing: nobody lives there any more, or no house was ever finished. */
export interface MatchTowns {
  readonly towns: readonly Town[];
  readonly townless: readonly string[];
}

export function townsOf(match: SuiteMatch, report: BenchReport): MatchTowns {
  const seats = report.players?.checkpoints.at(-1)?.seats ?? [];
  const towns: Town[] = [];
  const townless: string[] = [];
  for (const [seat, nation] of match.nations) {
    const row = seats.find((sample) => sample.seat === seat);
    if (row === undefined || row.tick < MEASURED_MINUTE * TICKS_PER_MINUTE) {
      throw new Error(`${match.mapId}: seat ${seat} was not counted at minute ${MEASURED_MINUTE}`);
    }
    if (row.totals.adults === 0 || row.totals.buildingsFinished === 0) {
      townless.push(`${match.mapId} seat ${seat} (tribe ${nation})`);
    } else {
      towns.push({ nation, standing: new Map(row.buildings.map((house) => [house.type, house.standing])) });
    }
  }
  return { towns, townless };
}

/** Every building some nation may put up, by type id. */
function buildableIds(content: ContentSet): readonly string[] {
  const nations = content.tribes.filter(({ typeId }) => CIVILIZATIONS.includes(typeId));
  return [...content.buildings]
    .sort((a, b) => a.typeId - b.typeId)
    .filter(({ typeId }) => nations.some(({ permissions }) => permissions?.house.includes(typeId) ?? true))
    .map(({ id }) => id);
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** By building id, how many a town has standing: the mean of the nations' own means, so a nation with more
 *  towns weighs no more. */
export function meanStanding(content: ContentSet, towns: readonly Town[]): ReadonlyMap<string, number> {
  const byNation = CIVILIZATIONS.map((nation) => towns.filter((town) => town.nation === nation));
  if (byNation.some((own) => own.length === 0)) throw new Error('a nation has no town to count');
  return new Map(
    buildableIds(content).map((id) => [
      id,
      mean(byNation.map((own) => mean(own.map(({ standing }) => standing.get(id) ?? 0)))),
    ]),
  );
}
