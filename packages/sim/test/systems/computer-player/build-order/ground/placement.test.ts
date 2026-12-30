import { type ContentSet, hexDistanceBetween, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import type { EconomicSide } from '../../../../../src/components/index.js';
import { Simulation } from '../../../../../src/index.js';
import { HALF_ROW_PX, NODE_STEP_PX } from '../../../../../src/nav/node-circle.js';
import {
  HUNTERS_GROUND_NODES,
  OUTSKIRTS_GAP_NODES,
} from '../../../../../src/systems/computer-player/build-order/ground/placement.js';
import { type BuildOrderEntry, buildOrderModule } from '../../../../../src/systems/computer-player/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import {
  BARRACKS_ZONE,
  contextOf,
  HQ,
  islandMap,
  LONG_END,
  stripContent,
} from '../../../../fixtures/island-strip.js';
import { grassCellMap } from '../../../../fixtures/terrain.js';
import {
  FARM_TYPE,
  HQ_TYPE,
  makeAiSeat,
  oneLine,
  SEAT,
  STOCK_TYPE,
  seatEconomy,
  VIKING,
} from '../../support.js';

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

describe('the shape of a town', () => {
  const MAP_CELLS = 100;
  const BASE = { x: 100, y: 100 };
  const HOMES = 9;
  /** The most times its height a town on open ground is as wide. */
  const ROUND = 1.5;

  it('is as wide as it is high on open ground, measured on the ground rather than in nodes', () => {
    const content = aiContent();
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(MAP_CELLS, MAP_CELLS) });
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, HQ_TYPE, VIKING), ...BASE, owner: SEAT });
    makeAiSeat(sim, SEAT, { houseBuild: false });
    seatEconomy(sim, 'standard', []);
    sim.step();
    const homes = buildOrderModule(oneLine([{ ...HOME, count: HOMES }]));
    const across: number[] = [];
    const down: number[] = [];
    for (let i = 0; i < HOMES; i++) {
      const command = homes.run(sim.world, contextOf(sim), SEAT)[0];
      if (command?.kind !== 'placeBuilding') throw new Error('no spot found');
      sim.enqueueSetup({ ...command, underConstruction: false });
      sim.step();
      across.push(command.x * NODE_STEP_PX);
      down.push(command.y * HALF_ROW_PX);
    }
    const span = (of: readonly number[]): number => Math.max(...of) - Math.min(...of);
    expect(span(across)).toBeLessThan(ROUND * span(down));
    expect(span(down)).toBeLessThan(ROUND * span(across));
  });
});

describe('a building that asks for the outskirts', () => {
  const MAP_CELLS = 100;
  const BASE = { x: 100, y: 100 };
  /** How far the town runs from the base, and its houses from each other. */
  const TOWN_REACH = 60;
  const HOUSE_STEP = 14;

  /** Which side of the base a seat raises a mill on, its town grown toward `side` alone: 1 the town's. */
  function sideTaken(side: 1 | -1, outskirts: boolean): number {
    const content = aiContent();
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(MAP_CELLS, MAP_CELLS) });
    const placeAt = (type: number, x: number, y: number): void =>
      sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, type, VIKING), x, y, owner: SEAT });
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    placeAt(HQ_TYPE, BASE.x, BASE.y);
    for (let out = 2 * HOUSE_STEP; out <= TOWN_REACH; out += HOUSE_STEP)
      for (let along = -TOWN_REACH; along <= TOWN_REACH; along += HOUSE_STEP)
        placeAt(STOCK_TYPE, BASE.x + along, BASE.y + side * out);
    makeAiSeat(sim, SEAT, { houseBuild: false });
    seatEconomy(sim, 'standard', []);
    sim.step();
    const mill: BuildOrderEntry = { kind: 'place', building: 'work_mill_00', count: 1 };
    const order = oneLine([outskirts ? { ...mill, outskirts } : mill]);
    const command = buildOrderModule(order).run(sim.world, contextOf(sim), SEAT)[0];
    if (command?.kind !== 'placeBuilding') throw new Error('no spot found');
    return Math.sign(command.y - BASE.y) * side;
  }

  it('keeps off the side the town stands on', () => {
    const sides = [1, -1] as const;
    expect(sides.map((side) => sideTaken(side, false))).toContain(1);
    expect(sides.map((side) => sideTaken(side, true))).not.toContain(1);
  });
});

describe('a hunters’ house on the outskirts', () => {
  const MAP_CELLS = 100;
  const BASE = { x: 100, y: 100 };
  const MILL = 'work_mill_00';
  const GAME = 21;
  /** Nearer the base than the gap, so the spots beside the base lie on the house's ground. */
  const HOUSE_OFF_BASE = 12;

  /** The shared content whose mill draws game, as a hunters' house does. */
  function millDrawsGame(): ContentSet {
    const content = aiContent();
    const game = {
      good: GAME,
      tribes: [VIKING],
      signsPerAnimal: 1,
      skillPct: 0,
      signs: [],
      grounds: [],
      hunterSharePct: [100],
    };
    // Not parsed again: the placement alone is asked for, and a mill keeps no game.
    return { ...content, buildings: content.buildings.map((b) => (b.id === MILL ? { ...b, game } : b)) };
  }

  /** Where the seat raises `entry` next, with `placed` standing beside its base. */
  function next(
    content: ContentSet,
    entry: BuildOrderEntry,
    placed: readonly { type: number; x: number; y: number }[] = [],
    later?: { type: number; x: number; y: number; owner: number },
  ): { x: number; y: number } {
    const sim = new Simulation({ seed: 1, content, map: grassCellMap(MAP_CELLS, MAP_CELLS) });
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    for (const { type, x, y } of [{ type: HQ_TYPE, ...BASE }, ...placed])
      sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, type, VIKING), x, y, owner: SEAT });
    makeAiSeat(sim, SEAT, { houseBuild: false });
    seatEconomy(sim, 'standard', []);
    sim.step();
    if (later !== undefined) {
      const { type, ...at } = later;
      sim.enqueueSetup({ kind: 'placeBuilding', ...placing(content, type, VIKING), ...at });
      sim.step();
    }
    const ctx = { ...contextOf(sim), content };
    const command = buildOrderModule(oneLine([entry])).run(sim.world, ctx, SEAT)[0];
    if (command?.kind !== 'placeBuilding') throw new Error('no spot found');
    return { x: command.x, y: command.y };
  }

  const gap = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
    hexDistanceBetween(a.x, a.y, b.x, b.y);

  it('stands a gap away from every building, where any other goes up beside the base', () => {
    const content = millDrawsGame();
    const mill: BuildOrderEntry = { kind: 'place', building: MILL, count: 1 };
    expect(gap(next(content, mill), BASE)).toBeLessThan(OUTSKIRTS_GAP_NODES);
    expect(gap(next(content, { ...mill, outskirts: true }), BASE)).toBeGreaterThanOrEqual(
      OUTSKIRTS_GAP_NODES,
    );
  });

  it('stands where it would without the houses of a rival the seat has not seen', () => {
    const RIVAL = 1;
    const content = millDrawsGame();
    const mill: BuildOrderEntry = { kind: 'place', building: MILL, count: 1, outskirts: true };
    const alone = next(content, mill);
    const beside = { type: STOCK_TYPE, x: alone.x + OUTSKIRTS_GAP_NODES / 2, y: alone.y };
    // Raised after the map's start, which every seat knows.
    expect(next(content, mill, [], { ...beside, owner: RIVAL })).toEqual(alone);
    expect(next(content, mill, [], { ...beside, owner: SEAT })).not.toEqual(alone);
  });

  it('keeps the seat’s later buildings off its ground', () => {
    const drawsGame = millDrawsGame();
    const millType = drawsGame.buildings.find((b) => b.id === MILL)?.typeId;
    if (millType === undefined) throw new Error('the content has no mill');
    const house = { type: millType, x: BASE.x - HOUSE_OFF_BASE, y: BASE.y };
    expect(gap(next(aiContent(), HOME, [house]), house)).toBeLessThan(HUNTERS_GROUND_NODES);
    expect(gap(next(drawsGame, HOME, [house]), house)).toBeGreaterThanOrEqual(HUNTERS_GROUND_NODES);
  });
});
