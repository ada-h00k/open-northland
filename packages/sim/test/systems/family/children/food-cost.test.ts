import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { Building, HomeQuality, Owner, Person, Stockpile } from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { ONE, Simulation } from '../../../../src/index.js';
import {
  CHILD_FOOD_TIERS,
  childFoodCost,
  childFoodCostAt,
  payChildFood,
} from '../../../../src/systems/family/children/food-cost.js';
import { setHouseholdGoodUse } from '../../../../src/systems/family/home-quality.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { withLooks } from '../../../fixtures/content/looks.js';
import { TEST_MANIFEST } from '../../../fixtures/content.js';
import { ctxOf } from '../../../fixtures/context.js';

const PLAYER = 0;
const NEIGHBOUR = 1;
const VIKING = 1;
const FOOD = 1;
const CROCKERY = 2;
const HOME = 1;
const LARDER = 5;
const USE_COST = 10;

const CONTENT = parseContentSet(
  withLooks({
    manifest: TEST_MANIFEST,
    goods: [
      { typeId: FOOD, id: 'food_simple' },
      {
        typeId: CROCKERY,
        id: 'crockery',
        homeQuality: {
          effect: 'cooking',
          deliveryValue: 80,
          capacity: 400,
          useCost: USE_COST,
          fetchBelow: 80,
          minimumHomeLevel: 0,
        },
      },
    ],
    jobs: [{ typeId: 0, id: 'idle' }],
    buildings: [
      { typeId: HOME, id: 'home', kind: 'home', homeSize: 1, stock: [{ goodType: FOOD, capacity: LARDER }] },
    ],
    tribes: [{ typeId: VIKING, id: 'viking', kind: 'civilization' }],
  }),
);

function addPeople(sim: Simulation, player: number, count: number): void {
  for (let i = 0; i < count; i++) {
    const e = sim.world.create();
    sim.world.add(e, Person, { person: true });
    sim.world.add(e, Owner, { player });
  }
}

/** A home of {@link PLAYER} with a full larder and `crockery` quality points. */
function homeWith(sim: Simulation, crockery: number): Entity {
  const home = sim.world.create();
  sim.world.add(home, Building, { ...standingHouse(sim.content, HOME, VIKING), built: ONE, level: 0 });
  sim.world.add(home, Stockpile, { amounts: new Map([[FOOD, LARDER]]) });
  sim.world.add(home, Owner, { player: PLAYER });
  sim.world.add(home, HomeQuality, { cooking: crockery, lodging: 0, piety: 0 });
  return home;
}

const larderOf = (sim: Simulation, home: Entity): number | undefined =>
  sim.world.get(home, Stockpile).amounts.get(FOOD);

describe("a child's food", () => {
  it("rises as the player's own people reach each settlement size, whatever a neighbour holds", () => {
    const sim = new Simulation({ seed: 1, content: CONTENT });
    addPeople(sim, NEIGHBOUR, 60);
    let people = 0;
    let before = childFoodCost(sim.world, PLAYER);
    for (const tier of CHILD_FOOD_TIERS.slice(1)) {
      addPeople(sim, PLAYER, tier.people - 1 - people);
      expect(childFoodCost(sim.world, PLAYER)).toBe(before);
      addPeople(sim, PLAYER, 1);
      expect(childFoodCost(sim.world, PLAYER)).toBe(tier.food);
      people = tier.people;
      before = tier.food;
    }
  });

  it('is one less for a use of the crockery, so a small settlement pays with the crockery alone', () => {
    const sim = new Simulation({ seed: 1, content: CONTENT });
    const home = homeWith(sim, USE_COST);
    expect(childFoodCostAt(sim.world, ctxOf(sim), PLAYER, home)).toBe(0);
    payChildFood(sim.world, ctxOf(sim), PLAYER, home);
    expect(larderOf(sim, home)).toBe(LARDER);
    expect(sim.world.get(home, HomeQuality).cooking).toBe(0);

    // The crockery is used up, so the next child takes the food.
    expect(childFoodCostAt(sim.world, ctxOf(sim), PLAYER, home)).toBe(1);
    payChildFood(sim.world, ctxOf(sim), PLAYER, home);
    expect(larderOf(sim, home)).toBe(LARDER - 1);
  });

  it('is taken whole while the player forbids crockery, which stays unused', () => {
    const sim = new Simulation({ seed: 1, content: CONTENT });
    const home = homeWith(sim, USE_COST);
    setHouseholdGoodUse(sim.world, ctxOf(sim), { player: PLAYER, effect: 'cooking', allowed: false });
    payChildFood(sim.world, ctxOf(sim), PLAYER, home);
    expect(larderOf(sim, home)).toBe(LARDER - 1);
    expect(sim.world.get(home, HomeQuality).cooking).toBe(USE_COST);
  });
});
