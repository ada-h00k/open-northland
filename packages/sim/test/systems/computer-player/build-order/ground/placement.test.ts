import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { EconomicSide } from '../../../../../src/components/index.js';
import { Simulation } from '../../../../../src/index.js';
import { type BuildOrderEntry, buildOrderModule } from '../../../../../src/systems/computer-player/index.js';
import { placing } from '../../../../fixtures/buildings.js';
import {
  BARRACKS_ZONE,
  contextOf,
  HQ,
  islandMap,
  LONG_END,
  stripContent,
} from '../../../../fixtures/island-strip.js';
import { FARM_TYPE, HQ_TYPE, makeAiSeat, oneLine, SEAT, seatEconomy, VIKING } from '../../support.js';

const HOME: BuildOrderEntry = { kind: 'place', building: 'home_level_00', count: 1 };
const HELD_BAKERY = {
  kind: 'place',
  building: 'work_bakery_00',
  count: 1,
  holdUntil: { kind: 'tick', tick: Number.MAX_SAFE_INTEGER },
} as const satisfies BuildOrderEntry;

/** A strip east end with room for the bakery's zone and no home beside it. */
const ONE_BAKERY_END = 34;

/** `content` whose seat's nation may not raise the bakery. */
function withoutBakery(content: ContentSet): ContentSet {
  const permissions = {
    job: content.jobs.map((job) => job.typeId),
    house: content.buildings.filter((b) => b.id !== HELD_BAKERY.building).map((b) => b.typeId),
    good: content.goods.map((good) => good.typeId),
  };
  return parseContentSet({
    ...content,
    tribes: content.tribes.map((t) => (t.typeId === VIKING ? { ...t, permissions } : t)),
  });
}

/** Where a seat of `nation` with a farm and no bakery sets its home on the island strip, its bakery's zone as
 *  long as the barracks'. */
function homeSpot(nation: string, stripEnd: number, sides: EconomicSide[] = [], bakeryBanned = false) {
  const strip = stripContent(nation, { work_bakery_00: BARRACKS_ZONE });
  const content = bakeryBanned ? withoutBakery(strip) : strip;
  const sim = new Simulation({ seed: 1, content, map: islandMap(stripEnd) });
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
  sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, HQ_TYPE, VIKING), ...HQ, owner: SEAT });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(content, FARM_TYPE, VIKING),
    x: HQ.x + 5,
    y: HQ.y,
    owner: SEAT,
  });
  makeAiSeat(sim, SEAT, { houseBuild: false });
  seatEconomy(sim, 'islands', sides);
  sim.step();
  const command = buildOrderModule(oneLine([HOME, HELD_BAKERY])).run(
    sim.world,
    { ...contextOf(sim), content },
    SEAT,
  )[0];
  return command?.kind === 'placeBuilding' ? { x: command.x, y: command.y } : null;
}

describe('the ground a nation keeps for its first bakery', () => {
  it('takes no home while other ground is left, and one once nothing else is', () => {
    expect(homeSpot('viking', LONG_END)).not.toBeNull();
    expect(homeSpot('byzantine', LONG_END)).not.toEqual(homeSpot('viking', LONG_END));
    expect(homeSpot('viking', ONE_BAKERY_END)).not.toBeNull();
    expect(homeSpot('byzantine', ONE_BAKERY_END)).toEqual(homeSpot('viking', ONE_BAKERY_END));
  });

  it('is not kept on a seat that may never raise one', () => {
    expect(homeSpot('byzantine', LONG_END, [], true)).toEqual(homeSpot('viking', LONG_END));
  });

  it('is the plot of the ground plan where the seat has one', () => {
    expect(homeSpot('byzantine', LONG_END, ['noRoom'])).toEqual(homeSpot('viking', LONG_END, ['noRoom']));
  });
});
