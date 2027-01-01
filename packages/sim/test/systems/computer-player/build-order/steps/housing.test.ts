import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  COMPUTER_MODULE_IDS,
  type ComputerDifficulty,
  HomeQuality,
  setStockAmount,
} from '../../../../../src/components/index.js';
import type { Command } from '../../../../../src/core/commands/index.js';
import type { Simulation } from '../../../../../src/index.js';
import type { BuildOrderEntry } from '../../../../../src/systems/computer-player/build-order/order/entries.js';
import {
  FOOD_RICH_UNITS_PER_SETTLER,
  HERDING_TOP_HOMES,
  HOUSING_PACE,
} from '../../../../../src/systems/computer-player/build-order/steps/housing.js';
import { AI_PROFILES, buildOrderModule } from '../../../../../src/systems/computer-player/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placedType, placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import { WOMAN_FIELDS } from '../../../../fixtures/settler.js';
import {
  ANIMAL_FARM_TYPE,
  aiSim,
  BAKERY_TOP_TYPE,
  BAKERY_TYPE,
  completeSites,
  ctxOf,
  entityOfBuilding,
  HOME_TOP_TYPE,
  HOME_TYPE,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  HUNTER,
  huntingContent,
  makeAiSeat,
  oneLine,
  placeHq,
  placeResources,
  RESOURCE_SPOTS,
  SEAT,
  spawnMen,
  VIKING,
  WOOD,
} from '../../support.js';

/** The fixture content, whose look rows every placement here names. */
const AI_CONTENT = aiContent();

/** Family slots of the fixture's base home tier. */
const BASE_SLOTS = 2;
const HOMES_CAP = 4;
/** The fixture's edible good. */
const FOOD_SIMPLE = 3;
/** A fixture good no building makes and nobody gathers. */
const TOOL_WOODEN = 6;
/** Wood in store, the fixture homes' only bill good: enough for every upgrade a test asks. */
const UPGRADE_WOOD = 20;

const HOUSING: BuildOrderEntry = { kind: 'housing', building: 'home_level_00', count: HOMES_CAP };
const housing = buildOrderModule(oneLine([HOUSING]));

/** The fixture with a bakery that bakes the edible good, so it counts as a food workshop. */
function bakingContent(): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: base.buildings.map((b) =>
        b.typeId === BAKERY_TYPE
          ? { ...b, recipes: [{ inputs: [], outputs: [{ goodType: FOOD_SIMPLE, amount: 1 }], ticks: 180 }] }
          : b,
      ),
    }),
  );
}

/** A computer seat whose modules a test runs itself. */
const NO_MODULES = Object.fromEntries(COMPUTER_MODULE_IDS.map((id) => [id, false]));

/** Extra families the fixture's base home takes while furnished. */
const FURNISHED_FAMILIES = 1;
/** A fixture good slot for the furniture, and one piece of it in lodging points. */
const FURNITURE = 13;
const FURNITURE_PIECE = 1000;

/** The fixture with furniture that lets the base home take {@link FURNISHED_FAMILIES} more families. */
function furnishedContent(): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      goods: [
        ...base.goods,
        {
          typeId: FURNITURE,
          id: 'furniture',
          weight: 1,
          homeQuality: {
            effect: 'lodging',
            deliveryValue: FURNITURE_PIECE,
            minimumHomeLevel: 0,
            wear: { child: 1, sleep: 1, meal: 1 },
          },
        },
      ],
      buildings: base.buildings.map((b) =>
        b.typeId === HOME_TYPE ? { ...b, furnishedFamilies: FURNISHED_FAMILIES } : b,
      ),
    }),
  );
}

/** The fixture with an animal farm that makes the edible good, so it counts as a food workshop. */
function herdingContent(): ContentSet {
  const base = aiContent();
  return parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          typeId: ANIMAL_FARM_TYPE,
          id: 'work_animal_farm',
          kind: 'workplace' as const,
          recipes: [{ inputs: [], outputs: [{ goodType: FOOD_SIMPLE, amount: 1 }], ticks: 180 }],
          construction: [{ goodType: WOOD, amount: 2 }],
        },
      ],
    }),
  );
}

/** The fixture's fisher trade, spelled `fisher` since the role is read off the id. */
const FISHER = 22;

/** `content` with the fisher trade. */
function withFisher(content: ContentSet): ContentSet {
  return parseContentSet({ ...content, jobs: [...content.jobs, { typeId: FISHER, id: 'fisher' }] });
}

/** One man of the seat set to fishing, as the workforce posts him. */
function hireFisher(sim: Simulation): void {
  spawnMen(sim, 1, FISHER);
  sim.step();
}

function decide(sim: Simulation, order = housing, content: ContentSet = aiContent()): Command | undefined {
  return [...order.run(sim.world, { ...ctxOf(sim), content }, SEAT)][0];
}

function homePlaced(command: Command | undefined): boolean {
  return command?.kind === 'placeBuilding' && placedType(AI_CONTENT, command) === HOME_TYPE;
}

/** What a child costs a settlement as small as the test seats. */
const CHILD_FOOD = 1;
/** What it costs from {@link TOWN_PEOPLE} on. */
const TOWN_CHILD_FOOD = 2;
const TOWN_PEOPLE = 40;

/** A seat of `women` with `perSettler` edible units a settler in its HQ. */
function seatWithWomen(women: number, perSettler: number, content: ContentSet = aiContent()): Simulation {
  const sim = aiSim(1, content);
  placeHq(sim);
  spawnMen(sim, women, WOMAN_FIELDS);
  sim.step();
  setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), FOOD_SIMPLE, women * perSettler);
  return sim;
}

describe('the housing lane', () => {
  it('keeps the family slots ahead of the women: new homes up to the cap, then upgrades', () => {
    // One woman more than the capped base homes hold with the lane's free slots, so one upgrade follows.
    const women = HOMES_CAP * BASE_SLOTS - HOUSING_PACE.opening.freeSlots + 1;
    const sim = seatWithWomen(women, FOOD_RICH_UNITS_PER_SETTLER);
    const walk: string[] = [];
    for (let decision = 0; decision < HOMES_CAP + 2; decision++) {
      const next = decide(sim);
      if (next === undefined) break;
      if (next.kind === 'placeBuilding') walk.push(`place ${placedType(sim.content, next)}`);
      else if (next.kind === 'upgradeBuilding') walk.push(`upgrade ${next.target}`);
      else throw new Error(`unexpected ${next.kind}`);
      sim.enqueueSetup(next);
      sim.step();
      // One home site at a time: the lane waits while its site rises.
      expect(decide(sim)).toBeUndefined();
      completeSites(sim);
    }
    // A new base home costs the fewest bill units per slot in this content; with the cap reached, the
    // upgrade straight to the top tier adds the slot still missing.
    expect(walk).toEqual([
      ...Array.from({ length: HOMES_CAP }, () => `place ${HOME_TYPE}`),
      `upgrade ${HOME_TOP_TYPE}`,
    ]);
    // The homes now hold every woman with the free slots to spare.
    expect(decide(sim)).toBeUndefined();
  });

  it("counts a standing home's furnished slots, and drops them once its furniture is gone", () => {
    const content = furnishedContent();
    const women = BASE_SLOTS + FURNISHED_FAMILIES - HOUSING_PACE.opening.freeSlots;
    const sim = seatWithWomen(women, FOOD_RICH_UNITS_PER_SETTLER, content);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HOME_TYPE, VIKING),
      x: HQ_X - 6,
      y: HQ_Y - 6,
      owner: SEAT,
    });
    sim.step();
    const home = entityOfBuilding(sim, HOME_TYPE);
    sim.world.add(home, HomeQuality, { cooking: 0, lodging: FURNITURE_PIECE, piety: 0 });
    expect(decide(sim, housing, content)).toBeUndefined();
    sim.world.mut(home, HomeQuality).lodging = 0;
    expect(homePlaced(decide(sim, housing, content))).toBe(true);
  });

  it('opens no home site while the store runs short of food and no staple source works', () => {
    const content = withFisher(huntingContent());
    const sim = seatWithWomen(BASE_SLOTS, CHILD_FOOD - 1, content);
    // The opening hunter alone does not feed the women past a short store.
    spawnMen(sim, 1, HUNTER);
    sim.step();
    expect(decide(sim, housing, content)).toBeUndefined();
    hireFisher(sim);
    expect(homePlaced(decide(sim, housing, content))).toBe(true);
  });

  it('asks the store for the dearer children of a larger settlement', () => {
    const content = bakingContent();
    const sim = seatWithWomen(BASE_SLOTS, CHILD_FOOD, content);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BAKERY_TYPE, VIKING),
      x: HQ_X + 6,
      y: HQ_Y,
      owner: SEAT,
    });
    sim.step();
    expect(homePlaced(decide(sim, housing, content))).toBe(true);

    spawnMen(sim, TOWN_PEOPLE);
    sim.step();
    expect(decide(sim, housing, content)).toBeUndefined();
    setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), FOOD_SIMPLE, BASE_SLOTS * TOWN_CHILD_FOOD);
    expect(homePlaced(decide(sim, housing, content))).toBe(true);
  });

  it('opens behind an unmet gatherer step: the workforce fills it, not the build order', () => {
    // A live iron node keeps the collector step before the lane unmet, as no man digs it.
    const order = buildOrderModule(oneLine([{ kind: 'collector', good: 'iron' }, HOUSING]));
    const content = bakingContent();
    const sim = seatWithWomen(BASE_SLOTS, CHILD_FOOD, content);
    placeResources(sim, [RESOURCE_SPOTS.iron]);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BAKERY_TYPE, VIKING),
      x: HQ_X + 6,
      y: HQ_Y,
      owner: SEAT,
    });
    sim.step();
    expect(homePlaced(decide(sim, order, content))).toBe(true);
  });

  it('takes the one site of an easy seat from no workshop, nor its turn', () => {
    const { freeSitePauseTicks } = AI_PROFILES.easy;
    const bakery: BuildOrderEntry = { kind: 'place', building: 'work_bakery_00', count: 1 };
    const order = buildOrderModule(oneLine([HOUSING, bakery]));
    const sim = seatWithWomen(HOMES_CAP * BASE_SLOTS, FOOD_RICH_UNITS_PER_SETTLER);
    makeAiSeat(sim, SEAT, NO_MODULES, 'easy');
    const decideAt = (tick: number) =>
      [...order.run(sim.world, { ...ctxOf(sim, tick), content: aiContent() }, SEAT)][0];
    const placed: (number | undefined)[] = [];
    // The first look finds the site free and starts the wait for it.
    const due = sim.tick + freeSitePauseTicks;
    expect(decideAt(sim.tick)).toBeUndefined();
    for (let i = 0; i < 3; i++) {
      const next = decideAt(due);
      if (next?.kind !== 'placeBuilding') continue;
      placed.push(placedType(sim.content, next));
      sim.enqueueSetup(next);
      sim.step();
    }
    expect(placed).toEqual([HOME_TYPE, BAKERY_TOP_TYPE]);
  });

  it('raises the homes of an easy seat beside the workshops its line still waits for', () => {
    const held: BuildOrderEntry = {
      kind: 'place',
      building: 'work_joinery_00',
      count: 1,
      holdUntil: { kind: 'tick', tick: Number.MAX_SAFE_INTEGER },
    };
    const order = buildOrderModule(oneLine([held, HOUSING]));
    const content = bakingContent();
    const homeFor = (difficulty: ComputerDifficulty) => {
      const sim = seatWithWomen(BASE_SLOTS, CHILD_FOOD, content);
      makeAiSeat(sim, SEAT, NO_MODULES, difficulty);
      sim.enqueueSetup({
        kind: 'placeBuilding',
        ...placing(sim.content, BAKERY_TYPE, VIKING),
        x: HQ_X + 6,
        y: HQ_Y,
        owner: SEAT,
      });
      sim.step();
      // The first look may find the site free and start the wait for it.
      const looks = [sim.tick, sim.tick + AI_PROFILES[difficulty].freeSitePauseTicks];
      return looks.some((tick) =>
        homePlaced([...order.run(sim.world, { ...ctxOf(sim, tick), content }, SEAT)][0]),
      );
    };
    expect(homeFor('hard')).toBe(false);
    expect(homeFor('easy')).toBe(true);
  });

  describe('once a workshop makes food', () => {
    const content = bakingContent();

    it('lifts a home through no tier whose bill nothing the seat owns makes and the store lacks', () => {
      // The top tier asks for wooden tools, which no building of the fixture makes.
      const toolTop = parseContentSet(
        withLooks({
          ...content,
          buildings: content.buildings.map((b) =>
            b.typeId === HOME_TOP_TYPE ? { ...b, construction: [{ goodType: TOOL_WOODEN, amount: 1 }] } : b,
          ),
        }),
      );
      const sim = seatWithWomen(BASE_SLOTS, CHILD_FOOD, toolTop);
      const place = (buildingType: number, x: number, y: number) =>
        sim.enqueueSetup({
          kind: 'placeBuilding',
          ...placing(sim.content, buildingType, VIKING),
          x,
          y,
          owner: SEAT,
        });
      place(BAKERY_TYPE, HQ_X + 6, HQ_Y);
      place(HOME_TYPE, HQ_X - 6, HQ_Y - 6);
      sim.step();
      setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), WOOD, UPGRADE_WOOD);
      // The middle tier adds no slot, so with the top one unsourced a new home is the only way.
      expect(homePlaced(decide(sim, housing, toolTop))).toBe(true);
      setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), TOOL_WOODEN, 1);
      expect(decide(sim, housing, toolTop)).toMatchObject({ kind: 'upgradeBuilding', target: HOME_TOP_TYPE });
    });
  });

  describe('while only the animal farm makes food', () => {
    const content = withFisher(herdingContent());

    /** A seat of one woman with its animal farm, wood for every upgrade in store, and `homes` built base
     *  homes, which hold her with the opening's free slots to spare. */
    function herdingSeat(homes: number, seatContent: ContentSet = content): Simulation {
      const sim = seatWithWomen(1, CHILD_FOOD, seatContent);
      const place = (buildingType: number, x: number, y: number) =>
        sim.enqueueSetup({
          kind: 'placeBuilding',
          ...placing(sim.content, buildingType, VIKING),
          x,
          y,
          owner: SEAT,
        });
      place(ANIMAL_FARM_TYPE, HQ_X + 6, HQ_Y);
      for (let i = 0; i < homes; i++) place(HOME_TYPE, HQ_X - 6, HQ_Y - 6 + 6 * i);
      sim.step();
      setStockAmount(sim.world, entityOfBuilding(sim, HQ_TYPE), WOOD, UPGRADE_WOOD);
      return sim;
    }

    function upgradeOnce(sim: Simulation): void {
      const next = decide(sim, housing, content);
      expect(next).toMatchObject({ kind: 'upgradeBuilding', target: HOME_TOP_TYPE });
      if (next === undefined) throw new Error('expected the upgrade');
      sim.enqueueSetup(next);
      sim.step();
      // One home site at a time, as in the opening.
      expect(decide(sim, housing, content)).toBeUndefined();
      completeSites(sim);
    }

    it("keeps the opening's pace and raises one home to the capped tier on a lean seat", () => {
      expect(HOUSING_PACE.herding).toEqual(HOUSING_PACE.opening);
      expect(HERDING_TOP_HOMES.lean).toBe(1);
      const sim = herdingSeat(3);
      upgradeOnce(sim);
      // The ceiling is reached: the other homes stand at the base tier.
      expect(decide(sim, housing, content)).toBeUndefined();
    });
  });
});
