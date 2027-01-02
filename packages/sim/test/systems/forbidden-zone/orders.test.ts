import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Equipment,
  EquipOrder,
  NeedOrder,
  Resting,
  Settler,
  SiteAssignment,
  setStockAmount,
  TrainingOrder,
} from '../../../src/components/index.js';
import type { PlayerCommand } from '../../../src/core/commands/index.js';
import { fx, ONE, playerCommand, type Simulation } from '../../../src/index.js';
import { BARRACKS_DRILL_TICKS } from '../../../src/systems/settlers/drives/training.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { testContent } from '../../fixtures/content.js';
import { needsOf, setNeeds } from '../../fixtures/settler.js';
import { BUILDER, constructionContent, HOUSE } from '../economy/construction/system/support.js';
import {
  CARRIER,
  CROSSING_TICKS,
  EAST,
  houseAt,
  houseInZone,
  inZone,
  MID_ROW,
  newSim,
  PLAYER,
  paint,
  person,
  soldierJob,
  WEST,
  wall,
  ZONE_TILE,
} from './support.js';

/** The fixture's headquarters, which stores food, and its armoury, which stores boots. */
const LARDER = 1;
const ARMOURY = 22;
const FOOD = 3;
const SHOES = 8;
const BARRACKS = 91;
/** The adult without a trade. */
const CIVILIST = 6;
/** Below the level at which he goes to eat unbidden. */
const PECKISH = fx.div(ONE, fx.fromInt(4));
/** Ticks into the course at which the zone is painted over it. */
const HALF_COURSE = Math.floor(BARRACKS_DRILL_TICKS / 2);
/** The whole course and the walk to it. */
const COURSE_TICKS = CROSSING_TICKS + BARRACKS_DRILL_TICKS;

function barracksContent(): ContentSet {
  const base = testContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          typeId: BARRACKS,
          id: 'barracks',
          kind: 'training',
          workers: [{ jobType: CARRIER, count: 1 }],
        },
      ],
    }),
  );
}

function order(sim: Simulation, command: PlayerCommand): void {
  sim.enqueue(playerCommand(PLAYER, command));
}

function paintZone(sim: Simulation): void {
  paint(sim, [[ZONE_TILE, MID_ROW]]);
}

/** Step until `done`, or fail. */
function runUntil(sim: Simulation, done: () => boolean, max: number): void {
  for (let t = 0; t < max; t++) {
    if (done()) return;
    sim.step();
  }
  throw new Error(`not done within ${max} ticks`);
}

describe('orders into the forbidden zone', () => {
  it('fetches the boots a civilian is ordered to put on from a store inside, and walks out in them', () => {
    const sim = newSim();
    const store = houseInZone(sim, ARMOURY, true);
    setStockAmount(sim.world, store, SHOES, 1);
    const e = person(sim, CARRIER, WEST, MID_ROW);
    paintZone(sim);
    order(sim, { kind: 'equipGood', entity: e, group: 'boots', slot: 0, goodType: SHOES });
    let entered = false;
    runUntil(
      sim,
      () => {
        entered ||= inZone(sim, e);
        return sim.world.tryGet(e, Equipment)?.boots?.goodType === SHOES;
      },
      CROSSING_TICKS,
    );
    expect(entered).toBe(true);
    sim.run(CROSSING_TICKS);
    expect(sim.world.has(e, EquipOrder)).toBe(false);
    expect(inZone(sim, e)).toBe(false);
  });

  it('eats the food inside when he is ordered to eat, and walks out after', () => {
    const sim = newSim();
    const store = houseInZone(sim, LARDER, true);
    setStockAmount(sim.world, store, FOOD, 1);
    const e = person(sim, CARRIER, WEST, MID_ROW);
    setNeeds(sim, e, { hunger: PECKISH });
    paintZone(sim);
    order(sim, { kind: 'orderNeed', entity: e, need: 'hunger' });
    const ate = () => needsOf(sim, e).hunger < PECKISH;
    runUntil(sim, ate, CROSSING_TICKS);
    expect(inZone(sim, e)).toBe(true);
    sim.run(CROSSING_TICKS);
    expect(sim.world.has(e, NeedOrder)).toBe(false);
    expect(inZone(sim, e)).toBe(false);
  });

  it.each([['before he is sent there'], ['halfway through his course']])(
    'makes a soldier of the recruit whose barracks it closes %s',
    (painted) => {
      const sim = newSim(barracksContent());
      const house = houseInZone(sim, BARRACKS, true);
      const recruit = person(sim, CIVILIST, WEST, MID_ROW);
      const drilling = (): boolean => sim.world.has(recruit, Resting);
      if (painted === 'before he is sent there') paintZone(sim);
      order(sim, { kind: 'trainSoldier', entity: recruit, house });
      sim.step();
      expect(sim.world.has(recruit, TrainingOrder)).toBe(true);
      runUntil(sim, drilling, CROSSING_TICKS);
      if (painted !== 'before he is sent there') {
        sim.run(HALF_COURSE);
        paintZone(sim);
      }
      runUntil(sim, () => !sim.world.has(recruit, TrainingOrder), COURSE_TICKS);
      expect(sim.world.get(recruit, Settler).jobType).toBe(soldierJob(sim));
    },
  );

  it('makes a soldier of the recruit sent to a barracks past it', () => {
    const sim = newSim(barracksContent());
    const house = houseAt(sim, BARRACKS, EAST, MID_ROW);
    const recruit = person(sim, CIVILIST, WEST, MID_ROW);
    paint(sim, wall(ZONE_TILE));
    order(sim, { kind: 'trainSoldier', entity: recruit, house });
    sim.step();
    runUntil(sim, () => !sim.world.has(recruit, TrainingOrder), COURSE_TICKS);
    expect(sim.world.get(recruit, Settler).jobType).toBe(soldierJob(sim));
  });

  it.each(['hunger', 'enjoyment'] as const)(
    'does not let a builder work inside while his order to answer %s waits for what nobody has',
    (need) => {
      const sim = newSim(constructionContent());
      const site = houseInZone(sim, HOUSE, false);
      const builder = person(sim, BUILDER, WEST, MID_ROW);
      sim.world.add(builder, SiteAssignment, { site, pinned: true });
      paintZone(sim);
      order(sim, { kind: 'orderNeed', entity: builder, need });
      let inside = 0;
      for (let t = 0; t < CROSSING_TICKS; t++) {
        sim.step();
        if (inZone(sim, builder)) inside++;
      }
      expect(sim.world.has(builder, NeedOrder)).toBe(true);
      expect(inside).toBe(0);
    },
  );
});
