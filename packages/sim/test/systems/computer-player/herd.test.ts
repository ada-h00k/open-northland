import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { type EconomicSide, Livestock, Owner } from '../../../src/components/index.js';
import type { Simulation } from '../../../src/index.js';
import { positionOfNode } from '../../../src/index.js';
import {
  ANIMAL_FARM,
  EARLY_SECOND_TAILOR,
} from '../../../src/systems/computer-player/build-order/order/default-order.js';
import { AI_PROFILES } from '../../../src/systems/computer-player/difficulty.js';
import { seatHerdKept } from '../../../src/systems/computer-player/herd.js';
import { type BuildOrderEntry, DEFAULT_BUILD_ORDER } from '../../../src/systems/computer-player/index.js';
import { seatCraftPlans } from '../../../src/systems/computer-player/workforce/craft.js';
import type { StockCraftPlan } from '../../../src/systems/computer-player/workforce/craft-stock.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { settlerAt } from '../../fixtures/settler.js';
import {
  ANIMAL_FARM_TYPE,
  aiSim,
  BUILDER,
  COW_TRIBE,
  ctxOf,
  husbandryContent,
  LEATHER,
  placeAnimal,
  placeHq,
  SEAT,
  seatEconomy,
  spawnMen,
  stepStatus,
  VIKING,
  WOOL,
} from './support.js';

/** The sheep's animal tribe this file adds beside the fixture's cow. */
const SHEEP_TRIBE = 14;

/** The husbandry fixture with a catchable sheep species beside its cattle. */
function herdContent(): ContentSet {
  const base = husbandryContent();
  return parseContentSet(
    withLooks({
      ...base,
      tribes: [...base.tribes, { typeId: SHEEP_TRIBE, id: 'sheep', kind: 'animal' }],
      animals: [
        ...base.animals,
        { id: 'sheep', tribeType: SHEEP_TRIBE, catchable: true, warrantable: true, hitpointsAdult: 1000 },
      ],
    }),
  );
}

function placeSheep(sim: Simulation, x: number, y: number, player: number): void {
  const sheep = settlerAt(sim, { jobType: null, tribe: SHEEP_TRIBE, position: positionOfNode(x, y) });
  sim.world.add(sheep, Livestock, {});
  sim.world.add(sheep, Owner, { player });
}

/** A seat on {@link herdContent} with an animal farm, its strategy dressing the army in tunics. */
function farmSeat(content = herdContent()): { sim: Simulation; content: ContentSet } {
  const sim = aiSim(1, content);
  placeHq(sim);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, ANIMAL_FARM_TYPE, VIKING),
    x: 44,
    y: 16,
    owner: SEAT,
  });
  spawnMen(sim, 6, BUILDER);
  sim.step();
  seatEconomy(sim, 'standard', ['naturalArms']);
  return { sim, content };
}

const ctxFor = (sim: Simulation, content: ContentSet) => ({ ...ctxOf(sim), content });

describe('the livestock a computer seat keeps', () => {
  it('holds the animal farm step while it keeps no pair, and raises it once a pair is claimed', () => {
    const { sim, content } = farmSeat();
    const clothing = DEFAULT_BUILD_ORDER.lines.find((line) => line.id === 'clothing');
    const farmStep = clothing?.steps.find((s) => s.kind === 'place' && s.building === 'work_animal_farm');
    if (farmStep === undefined || farmStep.kind !== 'place') throw new Error('setup: no animal farm step');
    // The farm already placed meets the step, so ask for a second copy.
    const step = { ...farmStep, count: 2 };
    const status = () => stepStatus(sim, step, ctxFor(sim, content));
    expect(status()).toBe('skip');
    placeAnimal(sim, 4, 4, SEAT);
    placeAnimal(sim, 5, 4, SEAT);
    expect(status()).toBe('unmet');
  });

  it('breeds and sews by the species it keeps, and switches as the herd grows', () => {
    const { sim, content } = farmSeat();
    const plans = () => seatCraftPlans(sim.world, ctxFor(sim, content), SEAT, AI_PROFILES.hard);
    const firstWant = () => (plans().work_tailor_01 as StockCraftPlan).wants[0]?.goods;

    placeAnimal(sim, 4, 4, SEAT);
    placeAnimal(sim, 5, 4, SEAT);
    // Cattle only: both breeders on cattle, and the tailors sew leather armour in the tunics' place.
    expect(plans().work_animal_farm).toEqual({ seats: [['cattle', 'goats', 'camels']] });
    expect(firstWant()).toEqual(['armor_leather']);

    placeSheep(sim, 6, 4, SEAT);
    placeSheep(sim, 7, 4, SEAT);
    // Both: one breeder of each, tunics for the army.
    expect(plans().work_animal_farm).toEqual({ seats: [['sheep'], ['cattle', 'goats', 'camels']] });
    expect(firstWant()).toEqual(['armor_wool']);
  });

  it('puts every breeder on every species, whatever the side and herd, and the tailors on both armours for a nation with a mixed herd', () => {
    const plain = herdContent();
    const content = {
      ...plain,
      tribes: plain.tribes.map((t) =>
        t.typeId === VIKING ? { ...t, mixedHerd: { alongPct: [100], limit: 20 } } : t,
      ),
    };
    const { sim } = farmSeat(content);
    const holds = () => {
      const plans = seatCraftPlans(sim.world, ctxFor(sim, content), SEAT, AI_PROFILES.hard);
      expect(plans.work_animal_farm).toEqual({ seats: [['sheep', 'cattle', 'goats', 'camels']] });
      expect((plans.work_tailor_01 as StockCraftPlan).wants[0]?.goods).toEqual([
        'armor_leather',
        'armor_wool',
      ]);
    };
    placeAnimal(sim, 4, 4, SEAT);
    placeAnimal(sim, 5, 4, SEAT);
    holds();
    seatEconomy(sim, 'standard', ['ironArms']);
    holds();
    placeSheep(sim, 6, 4, SEAT);
    placeSheep(sim, 7, 4, SEAT);
    holds();
  });
});

describe('a computer seat living off hunters’ huts', () => {
  const HUT_TYPE = 61;
  const TAILOR_TYPE = 62;
  const SNARE = 106;
  const GAME = {
    good: LEATHER,
    tribes: [COW_TRIBE],
    signsPerAnimal: 12,
    skillPct: 50,
    signs: [{ landscapeType: SNARE, atomic: 33, times: 1 }],
    hunterSharePct: [100],
  };

  function hutSeat(side: EconomicSide) {
    const base = herdContent();
    const hut = {
      typeId: HUT_TYPE,
      id: 'work_hunter_hut',
      kind: 'workplace',
      game: GAME,
      stock: [{ goodType: LEATHER, capacity: 5 }],
      recipes: [
        { inputs: [{ goodType: LEATHER, amount: 1 }], outputs: [{ goodType: WOOL, amount: 1 }], ticks: 100 },
      ],
    };
    const tailor = { typeId: TAILOR_TYPE, id: 'work_tailor_00', kind: 'workplace' };
    const content = parseContentSet(
      withLooks({
        ...base,
        buildings: [...base.buildings, hut, tailor],
        landscape: [...base.landscape, { typeId: SNARE, id: 'snare' }],
        landscapeGfx: [...base.landscapeGfx, { index: SNARE, editName: 'snare', logicType: SNARE }],
      }),
    );
    const sim = farmSeat(content).sim;
    seatEconomy(sim, 'standard', [side]);
    const ctx = ctxFor(sim, content);
    const skips = (step: BuildOrderEntry) => stepStatus(sim, step, ctx) === 'skip';
    return {
      sim,
      herd: () => seatHerdKept(sim.world, ctx, SEAT),
      raisesFarm: () => !skips({ ...ANIMAL_FARM, count: 2 }),
      raisesTailor: () => !skips(EARLY_SECOND_TAILOR),
      plans: () => seatCraftPlans(sim.world, ctx, SEAT, AI_PROFILES.hard),
    };
  }

  const claimBoth = (sim: Simulation): void => {
    placeAnimal(sim, 4, 4, SEAT);
    placeAnimal(sim, 5, 4, SEAT);
    placeSheep(sim, 6, 4, SEAT);
    placeSheep(sim, 7, 4, SEAT);
  };

  it('raises no animal farm where it has iron, whatever stock it owns, and sews leather', () => {
    const { sim, herd, raisesFarm, raisesTailor } = hutSeat('ironArms');
    claimBoth(sim);
    expect(herd()).toBe('none');
    expect(raisesFarm()).toBe(false);
    expect(raisesTailor()).toBe(true);
  });

  it('keeps sheep alone, for the wool of its tunics, where it lacks iron', () => {
    const { sim, herd, raisesFarm, raisesTailor, plans } = hutSeat('naturalArms');
    placeAnimal(sim, 4, 4, SEAT);
    placeAnimal(sim, 5, 4, SEAT);
    expect(herd()).toBe('none');
    expect(raisesFarm()).toBe(false);
    expect(raisesTailor()).toBe(true);
    expect((plans().work_tailor_01 as StockCraftPlan).wants[0]?.goods).toEqual(['armor_leather']);
    placeSheep(sim, 6, 4, SEAT);
    placeSheep(sim, 7, 4, SEAT);
    expect(raisesFarm()).toBe(true);
    expect(plans().work_animal_farm).toEqual({ seats: [['sheep']] });
    expect((plans().work_tailor_01 as StockCraftPlan).wants[0]?.goods).toEqual(['armor_wool']);
  });
});
