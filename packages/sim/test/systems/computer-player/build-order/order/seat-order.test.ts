import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  ComputerStrategy,
  ECONOMIC_SIDES,
  type EconomicSide,
  type EconomicStrategyState,
  type MilitaryStrategyState,
} from '../../../../../src/components/index.js';
import type { Simulation } from '../../../../../src/index.js';
import { CATAPULT_JOINERY } from '../../../../../src/systems/computer-player/build-order/order/military-line.js';
import {
  BAZAAR,
  BYZANTINE_CATAPULT_JOINERY,
} from '../../../../../src/systems/computer-player/build-order/order/nation-steps.js';
import {
  type ComputerProfile,
  computerProfileOf,
} from '../../../../../src/systems/computer-player/difficulty.js';
import {
  AI_PROFILES,
  type BuildOrder,
  type BuildOrderEntry,
  buildOrderModule,
  DEFAULT_BUILD_ORDER,
  defenceFirst,
  EARLY_SECOND_TAILOR,
  linesByPriority,
  orderSteps,
  profileBuildOrder,
  SECOND_TOP_POTTERY,
  SPICE_LINE_STEPS,
  seatBuildOrder,
  shapeBuildOrder,
} from '../../../../../src/systems/computer-player/index.js';
import { TOWER_LEAD_TICKS } from '../../../../../src/systems/computer-player/military/deadline.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing, typedPlacement } from '../../../../fixtures/buildings.js';
import { singleTowerContent, towerContent } from '../../../../fixtures/single-tower.js';
import {
  aiSim,
  BAKERY_TYPE,
  BARRACKS_TYPE,
  completeSites,
  ctxOf,
  HOME_TYPE,
  HQ_X,
  HQ_Y,
  MILL_TYPE,
  makeAiSeat,
  placeHq,
  SEAT,
  VIKING,
  WELL_TYPE,
} from '../../support.js';

const BUILDING_UP: MilitaryStrategyState = {
  posture: 'prepare',
  evidence: ['noTarget', 'buildingUp'],
  ownPoints: 0,
  targetOwner: null,
  targetPoints: null,
  strongestPoints: null,
  threatInTicks: null,
  plan: 'balanced',
  decidedAt: 0,
  challenger: null,
};

const FORECAST: MilitaryStrategyState = {
  ...BUILDING_UP,
  evidence: ['forecastThreat', 'noTarget'],
  threatInTicks: 0,
};

const AI_CONTENT = aiContent();
/** A free building slot of the AI fixture. */
const DRYING_HOUSE_TYPE = 40;

/** A seat whose strategy step has run once, its record then overwritten with `economy` and `military`. */
function seatWith(
  economy: Partial<EconomicStrategyState>,
  military: Partial<MilitaryStrategyState> = {},
): Simulation {
  const sim = aiSim();
  placeHq(sim);
  makeAiSeat(sim, SEAT, { houseBuild: false });
  sim.step();
  const carrier = aiControlEntity(sim.world, SEAT);
  if (carrier === null || !sim.world.has(carrier, ComputerStrategy)) throw new Error('setup: no strategy');
  const held = sim.world.mut(carrier, ComputerStrategy);
  held.economy = { ...held.economy, ...economy };
  held.military = { ...BUILDING_UP, ...military };
  return sim;
}

/** The fixture with a drying house beside the brewery, drawn as the brewery is, and the viking seat let
 *  raise it and not the brewery when `spiceNation`. */
function dryingHouseContent(spiceNation: boolean): ContentSet {
  const brewery = AI_CONTENT.buildings.find((b) => b.id === 'work_brewery');
  if (brewery === undefined) throw new Error('setup: no brewery');
  const dryingHouse = { ...brewery, typeId: DRYING_HOUSE_TYPE, id: 'work_drying_house' };
  const houses = [...AI_CONTENT.buildings, dryingHouse]
    .map((b) => b.typeId)
    .filter((id) => !spiceNation || id !== brewery.typeId);
  return parseContentSet({
    ...AI_CONTENT,
    buildings: [...AI_CONTENT.buildings, dryingHouse],
    buildingLooks: [
      ...AI_CONTENT.buildingLooks,
      ...AI_CONTENT.buildingLooks
        .filter((look) => look.typeId === brewery.typeId)
        .map((look) => ({ ...look, typeId: DRYING_HOUSE_TYPE })),
    ],
    buildingBobs: [
      ...AI_CONTENT.buildingBobs,
      ...AI_CONTENT.buildingBobs
        .filter((row) => row.typeId === brewery.typeId)
        .map((row) => ({ ...row, typeId: DRYING_HOUSE_TYPE })),
    ],
    tribes: AI_CONTENT.tribes.map((tribe) =>
      tribe.typeId === VIKING
        ? {
            ...tribe,
            permissions: {
              job: AI_CONTENT.jobs.map((j) => j.typeId),
              house: houses,
              good: AI_CONTENT.goods.map((g) => g.typeId),
            },
          }
        : tribe,
    ),
  });
}

function firstCommand(sim: Simulation, order: BuildOrder) {
  return [...buildOrderModule(order).run(sim.world, ctxOf(sim), SEAT)][0];
}

describe('the seat nation shapes the build order', () => {
  const IRON_RICH = ['ironArms', 'goldLine', 'healingLine'] as const;
  const ordered = (
    nation: string,
    sides: readonly EconomicSide[] = IRON_RICH,
    stormHouse = false,
  ): BuildOrder =>
    shapeBuildOrder(DEFAULT_BUILD_ORDER, {
      archetype: 'standard',
      sides,
      phase: 'opening',
      defenceFirst: false,
      nation,
      stormHouse,
    });

  it('raises the Byzantine catapult joinery in place of the default one, dropped with no room or on easy', () => {
    const byzantine = ordered('byzantine');
    const catapults = (order: BuildOrder) =>
      orderSteps(order).filter((e) => e.kind === 'place' && e.role === 'catapult');
    expect(catapults(byzantine)).toEqual([BYZANTINE_CATAPULT_JOINERY]);
    expect(catapults(ordered('viking'))).toEqual([CATAPULT_JOINERY]);
    expect(catapults(ordered('byzantine', [...IRON_RICH, 'noRoom']))).toEqual([]);
    expect(catapults(profileBuildOrder(byzantine, AI_PROFILES.medium))).toEqual([BYZANTINE_CATAPULT_JOINERY]);
    expect(catapults(profileBuildOrder(byzantine, AI_PROFILES.easy))).toEqual([]);
  });

  it.each(['viking', 'saracen'])('raises no herb hut for a drink maker its caps leave out, %s', (nation) => {
    const served = (order: BuildOrder) =>
      orderSteps(order).flatMap((e) => (e.kind === 'place' && e.serves !== undefined ? [e.serves] : []));
    const { buildingCaps } = AI_PROFILES.medium;
    const all = served(ordered(nation));
    const left = served(profileBuildOrder(ordered(nation), AI_PROFILES.medium));
    expect(left).toEqual(all.filter(({ building, count }) => count <= (buildingCaps[building] ?? count)));
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(all.length);
  });

  it('raises the pyramid last and a second mason hut for its blocks, only where a storm house may stand', () => {
    const lineOf = (order: BuildOrder, building: string) =>
      order.lines.findIndex((line) =>
        line.steps.some(
          (e) =>
            e.kind === 'place' && e.building === building && (e.count > 1 || building === 'work_pyramid'),
        ),
      );
    const raising = ordered('egypt', IRON_RICH, true);
    expect(linesByPriority(raising).at(-1)?.id).toBe('pyramid');
    expect(lineOf(raising, 'work_pyramid')).toBe(raising.lines.length - 1);
    expect(lineOf(raising, 'work_mason_hut_01')).toBe(raising.lines.findIndex((l) => l.id === 'materials'));
    for (const order of [ordered('egypt'), ordered('viking', IRON_RICH, true)]) {
      expect(lineOf(order, 'work_pyramid')).toBe(-1);
      expect(lineOf(order, 'work_mason_hut_01')).toBe(-1);
    }
  });

  it('gives the Saracens alone a line for their bazaar, last in the priority', () => {
    const bazaars = (order: BuildOrder) =>
      orderSteps(order).filter((e) => e.kind === 'place' && e.building === 'work_bazaar');
    const saracen = ordered('saracen');
    expect(bazaars(saracen)).toEqual([BAZAAR]);
    expect(linesByPriority(saracen).at(-1)?.steps).toEqual([BAZAAR]);
    expect(bazaars(profileBuildOrder(saracen, AI_PROFILES.easy))).toEqual([BAZAAR]);
    expect(bazaars(ordered('viking'))).toEqual([]);
    expect(bazaars(DEFAULT_BUILD_ORDER)).toEqual([]);
  });

  it('raises the first upper druid hut and the houses one nation has beside its other lines on hard alone', () => {
    // A step behind a rising site of its line gives up its turn, so nothing stands before these.
    const special = (order: BuildOrder) =>
      order.lines
        .filter((line) => ['brews', 'ownHouse', 'ownBrewery'].includes(line.id))
        .map((line) => line.steps.map((e) => (e.kind === 'upgrade' ? e.building : e.kind)));
    const brews = ['work_druid_01'];
    expect(special(ordered('viking'))).toEqual([brews]);
    expect(special(ordered('saracen'))).toEqual([brews, ['work_tailor_02', 'work_tailor_02']]);
    // A further copy holds its line until the first stands, so each house has a line of its own.
    expect(special(ordered('frank'))).toEqual([
      brews,
      ['work_armory_01', 'work_smithy_02', 'work_smithy_02'],
      ['work_brewery_01', 'work_brewery_01'],
    ]);
    for (const level of [AI_PROFILES.medium, AI_PROFILES.easy])
      expect(special(profileBuildOrder(ordered('frank'), level))).toEqual([]);
  });

  it('raises no top house of a line the seat lacks the ore, the gold or the mushrooms for', () => {
    const houses = (nation: string, sides: readonly EconomicSide[]) =>
      orderSteps(ordered(nation, sides)).flatMap((e) => (e.kind === 'upgrade' ? [e.building] : []));
    expect(houses('frank', IRON_RICH)).toContain('work_smithy_02');
    expect(houses('frank', ['naturalArms', 'healingLine'])).not.toContain('work_smithy_02');
    expect(houses('frank', ['ironArms', 'goldLine'])).not.toContain('work_brewery_01');
    expect(houses('byzantine', ['ironArms', 'healingLine'])).not.toContain('work_coin_mint_01');
    expect(houses('egypt', ['ironArms', 'goldLine'])).not.toContain('work_druid_02');
  });

  it('gives a Frankish seat below hard one hunters’ hut, in its line’s own turn', () => {
    const huts = (order: BuildOrder) =>
      orderSteps(order).flatMap((e) => (e.kind === 'place' && e.building === 'work_hunter_hut' ? [e] : []));
    const frank = ordered('frank');
    expect(huts(frank).map((e) => e.atUnlock === true)).toEqual([true, false, false]);
    for (const level of [AI_PROFILES.medium, AI_PROFILES.easy])
      expect(huts(profileBuildOrder(frank, level)).map((e) => [e.count, e.atUnlock])).toEqual([
        [1, undefined],
      ]);
  });

  it.each(['ironArms', 'naturalArms'] as const)(
    'lives a Frankish seat off its hunters’ huts and one animal farm at most, %s',
    (side) => {
      const counts = (nation: string, building: string) =>
        orderSteps(ordered(nation, [side])).flatMap((e) =>
          e.kind === 'place' && e.building === building ? [e.count] : [],
        );
      expect(counts('frank', 'work_hunter_hut')).toEqual([1, 2, 3]);
      expect(counts('frank', 'work_animal_farm')).toEqual([1]);
      expect(counts('viking', 'work_hunter_hut')).toEqual([]);
      expect(counts('viking', 'work_animal_farm').length).toBe(side === 'ironArms' ? 1 : 2);
    },
  );

  it("drops a nation's own steps where its map lacks what they need", () => {
    const mushroomless = orderSteps(ordered('egypt', ['ironArms', 'goldLine']));
    expect(mushroomless.some((e) => e.kind === 'place' && e.building === 'work_druid_01')).toBe(false);
    const goldless = orderSteps(ordered('byzantine', ['ironArms', 'healingLine']));
    expect(goldless.some((e) => e.kind === 'collector' && e.good === 'gold')).toBe(false);
  });
});

describe('the seat strategy shapes the build order', () => {
  it("keeps a custom order's priority on an archetype with the default one", () => {
    const steps = [{ kind: 'place', building: 'home_level_00', count: 1 }] as const;
    const order: BuildOrder = {
      lines: [
        { id: 'opening', steps },
        { id: 'bread', steps },
      ],
      priority: ['bread', 'opening'],
    };
    for (const archetype of ['standard', 'rich'] as const) {
      const shape = { archetype, sides: [], phase: 'opening', defenceFirst: false } as const;
      expect(shapeBuildOrder(order, shape).priority).toEqual(order.priority);
    }
  });

  it('raises the army line over a later economy step while a scripted attack is forecast', () => {
    expect(defenceFirst(BUILDING_UP, true)).toBe(false);
    expect(defenceFirst(FORECAST, false)).toBe(true);
    const shape = { archetype: 'standard', sides: ECONOMIC_SIDES, phase: 'opening' } as const;
    const rank = (order: BuildOrder, id: string) =>
      linesByPriority(order).findIndex((line) => line.id === id);
    const calm = shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, defenceFirst: false });
    const braced = shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, defenceFirst: true });
    expect(rank(calm, 'military')).toBeGreaterThan(rank(calm, 'bread'));
    expect(rank(braced, 'military')).toBeLessThan(rank(braced, 'bread'));
    expect(rank(braced, 'weapons')).toBeLessThan(rank(braced, 'bread'));

    // With one free site the executor gives it to the barracks only while the attack is forecast.
    const order: BuildOrder = {
      lines: [
        {
          id: 'bread',
          steps: [{ kind: 'place', building: 'home_level_00', count: 1, belowTier: 'home_level_01' }],
        },
        { id: 'military', steps: [{ kind: 'place', building: 'barracks', count: 1 }] },
      ],
      priority: DEFAULT_BUILD_ORDER.priority,
    };
    expect(
      typedPlacement(AI_CONTENT, firstCommand(seatWith({ archetype: 'standard' }), order)),
    ).toMatchObject({
      buildingType: HOME_TYPE,
    });
    expect(
      typedPlacement(AI_CONTENT, firstCommand(seatWith({ archetype: 'standard' }, FORECAST), order)),
    ).toMatchObject({
      buildingType: BARRACKS_TYPE,
    });
  });

  it('drops the smithies and the iron gatherer from a seat arming without iron', () => {
    const shape = { archetype: 'standard', phase: 'opening', defenceFirst: false } as const;
    const ironFree = (order: BuildOrder) =>
      orderSteps(order).every(
        (entry) =>
          !(entry.kind === 'collector' && entry.good === 'iron') &&
          !((entry.kind === 'place' || entry.kind === 'upgrade') && entry.building.startsWith('work_smithy')),
      );
    expect(ironFree(shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, sides: ['ironArms'] }))).toBe(false);
    const natural = shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, sides: ['naturalArms'] });
    expect(ironFree(natural)).toBe(true);
    expect(orderSteps(natural).some((e) => e.kind === 'place' && e.building === 'work_armory_00')).toBe(true);
    // The tunics come before the joinery and the armory's weapons, from both tailors at once, which only the
    // iron-poor seat raises; an iron-rich seat raises its joinery ahead of its tailor.
    const ids = linesByPriority(natural).map((line) => line.id);
    expect(ids.indexOf('clothing')).toBeLessThan(ids.indexOf('tools'));
    expect(ids.indexOf('clothing')).toBeLessThan(ids.indexOf('weapons'));
    expect(orderSteps(natural)).toContain(EARLY_SECOND_TAILOR);
    const ironRich = shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, sides: ['ironArms'] });
    expect(orderSteps(ironRich)).not.toContain(EARLY_SECOND_TAILOR);
    const richIds = linesByPriority(ironRich).map((line) => line.id);
    expect(richIds.indexOf('tools')).toBeLessThan(richIds.indexOf('clothing'));
  });

  it('raises the druids and the brewery where mushrooms lie and the mints where gold lies, each alone', () => {
    const shape = { archetype: 'standard', phase: 'opening', defenceFirst: false } as const;
    const raises = (sides: readonly EconomicSide[], building: string): boolean =>
      orderSteps(shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, sides })).some(
        (e) => (e.kind === 'place' || e.kind === 'upgrade') && e.building === building,
      );
    expect(raises(['ironArms', 'healingLine'], 'work_druid_01')).toBe(true);
    expect(raises(['ironArms', 'healingLine'], 'work_brewery')).toBe(true);
    expect(raises(['ironArms', 'healingLine'], 'work_coin_mint')).toBe(false);
    expect(raises(['ironArms', 'goldLine'], 'work_druid_01')).toBe(false);
    expect(raises(['ironArms', 'goldLine'], 'work_brewery')).toBe(false);
    expect(raises(['ironArms', 'goldLine'], 'work_coin_mint')).toBe(true);
    // The hive still goes up for the upper bakery's candy.
    expect(raises(['ironArms', 'goldLine'], 'work_hive_00')).toBe(true);
    // Without the druids no second top pottery follows them.
    const steps = (sides: readonly EconomicSide[]) =>
      orderSteps(shapeBuildOrder(DEFAULT_BUILD_ORDER, { ...shape, sides }));
    expect(steps(['ironArms', 'healingLine'])).toContain(SECOND_TOP_POTTERY);
    expect(steps(['ironArms', 'goldLine'])).not.toContain(SECOND_TOP_POTTERY);
  });

  it('raises the first tailor beside the rising animal farm on the hard level alone, ahead of the farm well', () => {
    const clothing = (profile: ComputerProfile) =>
      profileBuildOrder(DEFAULT_BUILD_ORDER, profile)
        .lines.find((line) => line.id === 'clothing')
        ?.steps.filter((entry) => entry.kind === 'place') ?? [];
    for (const profile of Object.values(AI_PROFILES)) {
      const steps = clothing(profile);
      const at = (building: string) => steps.findIndex((entry) => entry.building === building);
      expect(at('work_tailor_00')).toBe(at('work_animal_farm') + 1);
      expect(at('work_well_00')).toBeGreaterThan(at('work_tailor_00'));
      const beside = steps[at('work_tailor_00')]?.firstRank === true;
      expect(beside).toBe(profile.difficulty === 'hard');
    }
  });

  it("raises an island seat's farm well while its tailor waits for the ship joinery", () => {
    const shape = {
      archetype: 'islands',
      sides: ECONOMIC_SIDES,
      phase: 'opening',
      defenceFirst: false,
    } as const;
    const steps = shapeBuildOrder(DEFAULT_BUILD_ORDER, shape)
      .lines.find((line) => line.id === 'clothing')
      ?.steps.filter((entry) => entry.kind === 'place');
    const at = (building: string) => steps?.findIndex((entry) => entry.building === building) ?? -1;
    expect(steps?.[at('work_tailor_00')]?.holdUntil).toBeDefined();
    expect(at('work_well_00')).toBeGreaterThan(at('work_animal_farm'));
    expect(at('work_well_00')).toBeLessThan(at('work_tailor_00'));
  });

  it('puts the rings of a nation with a single tower on that one and changes no other step or order', () => {
    const orderOn = (content: ContentSet): BuildOrder => {
      const sim = aiSim(1, content);
      sim.step();
      const ctx = { ...ctxOf(sim), content };
      const run = () =>
        seatBuildOrder(sim.world, ctx, SEAT, DEFAULT_BUILD_ORDER, computerProfileOf(sim.world, SEAT));
      // The same object every decision, so the caches keyed on it hold.
      expect(run()).toBe(run());
      return run();
    };
    const original = orderOn(towerContent());
    expect(original).toBe(orderOn(aiContent()));
    const rings = orderSteps(original).filter((entry) => entry.kind === 'towerCoverage');
    expect(rings.length).toBeGreaterThan(0);
    expect(orderSteps(orderOn(singleTowerContent()))).toEqual(
      orderSteps(original).map((entry) =>
        entry.kind === 'towerCoverage' ? { ...entry, building: 'tower' } : entry,
      ),
    );
  });

  it('dries spices in the brewery line of a nation with a drying house and no brewery', () => {
    const breweryLine = (spiceNation: boolean) => {
      const content = dryingHouseContent(spiceNation);
      const sim = aiSim(1, content);
      sim.step();
      const order = seatBuildOrder(
        sim.world,
        { ...ctxOf(sim), content },
        SEAT,
        DEFAULT_BUILD_ORDER,
        computerProfileOf(sim.world, SEAT),
      );
      return order.lines.find((line) => line.id === 'brewery')?.steps;
    };
    expect(breweryLine(true)).toBe(SPICE_LINE_STEPS);
    expect(breweryLine(false)).not.toBe(SPICE_LINE_STEPS);
  });

  it("gives a firstRank step a site beside its own line's rising one, ahead of another line's new kind", () => {
    const sim = seatWith({ archetype: 'standard' });
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, WELL_TYPE, VIKING),
      x: HQ_X + 8,
      y: HQ_Y,
      owner: SEAT,
      underConstruction: true,
    });
    sim.step();
    const order = (mill: BuildOrderEntry): BuildOrder => ({
      lines: [
        { id: 'brewery', steps: [{ kind: 'place', building: 'work_well_00', count: 1 }, mill] },
        { id: 'opening', steps: [{ kind: 'place', building: 'home_level_00', count: 1 }] },
      ],
      priority: ['brewery', 'opening'],
    });
    const mill = { kind: 'place', building: 'work_mill_00', count: 1 } as const;
    const placed = (entry: BuildOrderEntry) => typedPlacement(AI_CONTENT, firstCommand(sim, order(entry)));
    expect(placed(mill)).toMatchObject({ buildingType: HOME_TYPE });
    expect(placed({ ...mill, firstRank: true })).toMatchObject({ buildingType: MILL_TYPE });
  });

  it('holds a step until the building it waits on stands, and passes a hold it can never meet', () => {
    // The bakery's own step waits for the military deadline, so only the held home could act at first.
    const bakeryLater: BuildOrderEntry = {
      kind: 'place',
      building: 'work_bakery_00',
      count: 1,
      holdUntil: { kind: 'deadline', leadTicks: TOWER_LEAD_TICKS },
    };
    const waits = (building: string): BuildOrder => ({
      lines: [
        {
          id: 'opening',
          steps: [
            {
              kind: 'place',
              building: 'home_level_00',
              count: 1,
              belowTier: 'home_level_01',
              holdUntil: { kind: 'built', building },
            },
          ],
        },
        { id: 'bread', steps: [bakeryLater] },
      ],
      priority: ['opening', 'bread'],
    });
    const sim = seatWith({ archetype: 'standard' });
    expect(firstCommand(sim, waits('work_bakery_00'))).toBeUndefined();
    // A rising site does not count.
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, BAKERY_TYPE, VIKING),
      x: HQ_X + 8,
      y: HQ_Y,
      owner: SEAT,
      underConstruction: true,
    });
    sim.step();
    expect(firstCommand(sim, waits('work_bakery_00'))).toBeUndefined();
    completeSites(sim);
    expect(typedPlacement(sim.content, firstCommand(sim, waits('work_bakery_00')))).toMatchObject({
      buildingType: HOME_TYPE,
    });
    expect(typedPlacement(AI_CONTENT, firstCommand(seatWith({}), waits('no_such_building')))).toMatchObject({
      buildingType: HOME_TYPE,
    });
  });
});
