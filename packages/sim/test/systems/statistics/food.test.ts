import { describe, expect, it } from 'vitest';
import {
  ensureEquipment,
  Female,
  foodUseKey,
  foodUseOf,
  HUNGER_CAUSES,
  HUNGER_SAMPLE_PARTS,
  Owner,
  playerFood,
  playerHunger,
  playerLedger,
  recordFoodLanded,
  recordGoods,
  SettlerNeeds,
  writeEquipSlot,
} from '../../../src/components/index.js';
import { ONE, ZERO } from '../../../src/core/fixed.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import { applyEquipWear, formCarriedGoods } from '../../../src/systems/equipment/index.js';
import { consumeFoodUnits } from '../../../src/systems/family/households.js';
import { drinkSip, mutNeeds, needLevel } from '../../../src/systems/lifecycle/needs/index.js';
import { startDrainRelief } from '../../../src/systems/lifecycle/needs/levels.js';
import { takeMealUnit } from '../../../src/systems/settlers/atomics/effects/goods/consume.js';
import { playerSample } from '../../../src/systems/statistics/census.js';
import { foodMadeByDish, foodUsed } from '../../../src/systems/statistics/food.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { fixtureTick } from '../../fixtures/context.js';
import {
  BREAD,
  buildingAt,
  CARPENTER,
  ctxOf,
  FOOD_SIMPLE,
  grassMap,
  HEADQUARTERS,
  SAWMILL,
  settlerAt,
  WOOD,
} from '../economy/production/producer-supply/support.js';

const PLAYER = 1;
/** The fixture's trade-less man, its unarmed soldier, and its provisions of food and mead. */
const CIVILIAN = 6;
const SOLDIER = 31;
const PROVISIONS = 30;
const MEAD = 13;
const VIKING = 1;
const HALF_WALK_DRAIN_PCT = 50;
/** A dish of the test's own, landed as plain food. */
const FISH = 900;
const STOCK = 20;
/** Long enough to walk and saw, too short for anyone to grow hungry. */
const WORK_TICKS = 600;
const RELIEF_PCT = 50;
/** Short of the run, so part of it goes unrelieved. */
const RELIEF_TICKS = 500;
/** What rounding each step and leg may add up to over a run, in parts of a bar. */
const SAMPLE_SLACK_PARTS = 0.1;
/** What a portion of the fixture's provisions gives the food bar, in parts of it. */
const PORTION_PARTS = 40;

function owned(sim: Simulation, e: Entity): Entity {
  sim.world.add(e, Owner, { player: PLAYER });
  return e;
}

function newSim(): Simulation {
  return new Simulation({ seed: 5, content: testContent(), map: grassMap(24, 4) });
}

describe('food uses', () => {
  it('splits what was eaten by the eater and the reason, summing to the food consumed', () => {
    const sim = newSim();
    const { world } = sim;
    const ctx = ctxOf(sim);
    const store = owned(sim, buildingAt(sim, HEADQUARTERS, 1, 0, [[FOOD_SIMPLE, STOCK]]));
    const man = owned(sim, settlerAt(sim, 4, 0, CIVILIAN));
    const woman = owned(sim, settlerAt(sim, 5, 0, CIVILIAN));
    world.add(woman, Female, { female: true });
    const soldier = owned(sim, settlerAt(sim, 6, 0, SOLDIER));

    takeMealUnit(world, ctx, man, store, FOOD_SIMPLE);
    takeMealUnit(world, ctx, woman, store, FOOD_SIMPLE);
    takeMealUnit(world, ctx, woman, store, FOOD_SIMPLE);
    takeMealUnit(world, ctx, soldier, store, FOOD_SIMPLE);
    ensureEquipment(world, soldier);
    writeEquipSlot(world, soldier, 'misc', 0, { goodType: FOOD_SIMPLE, degreeOfUse: ZERO });
    writeEquipSlot(world, soldier, 'misc', 1, { goodType: MEAD, degreeOfUse: ZERO });
    formCarriedGoods(world, ctx, soldier);
    expect(playerLedger(world, PLAYER).goodsConsumed.get(MEAD)).toBe(1);
    applyEquipWear(world, soldier, 'misc', 0, ONE);
    consumeFoodUnits(world, ctx, store, 5);

    const ledger = playerLedger(world, PLAYER);
    const used = foodUsed(sim.content, ledger, playerFood(world, PLAYER));
    const byUse = Object.fromEntries([...used].map(([key, units]) => [foodUseOf(key).use, units]));
    expect(byUse).toEqual({ men: 1, women: 2, fighters: 1, bags: 1, births: 5 });
    expect(used.get(foodUseKey('births', FOOD_SIMPLE))).toBe(5);
    // The provisions count as the food and the mead they were formed from, never as a good of their own.
    const { consumed } = playerSample(world, ctx, PLAYER, 0);
    expect([...used.values()].reduce((sum, units) => sum + units, 0)).toBe(consumed.get(FOOD_SIMPLE));
    expect(consumed.get(MEAD)).toBe(1);
    expect(consumed.has(PROVISIONS)).toBe(false);
  });

  it('names food by the dish it was made as, a catch apart from the plain food it lands as', () => {
    const sim = newSim();
    const base = testContent();
    const plain = base.goods.find((good) => good.typeId === FOOD_SIMPLE);
    if (plain === undefined) throw new Error('the fixture has no plain food');
    const content = { ...base, goods: [...base.goods, { ...plain, typeId: FISH, id: 'fish' }] };
    recordGoods(sim.world, PLAYER, 'goodsProduced', BREAD, 4);
    recordGoods(sim.world, PLAYER, 'goodsProduced', WOOD, 9);
    recordGoods(sim.world, PLAYER, 'goodsProduced', FOOD_SIMPLE, 3);
    recordFoodLanded(sim.world, PLAYER, FISH, 2);

    const made = foodMadeByDish(content, playerLedger(sim.world, PLAYER), playerFood(sim.world, PLAYER));

    expect(made).toEqual(
      new Map([
        [BREAD, 4],
        [FOOD_SIMPLE, 1],
        [FISH, 2],
      ]),
    );
  });
});

/** A mill at work, a soldier on the march and one standing, `sip` giving each a relief first. */
function settlementAtWork(sip: boolean) {
  const content = withNationTraits(testContent(), VIKING, { soldierWalkDrainPct: HALF_WALK_DRAIN_PCT });
  const sim = new Simulation({ seed: 5, content, map: grassMap(24, 4) });
  const { world } = sim;
  owned(sim, buildingAt(sim, HEADQUARTERS, 1, 0, [[WOOD, STOCK]]));
  const mill = owned(sim, buildingAt(sim, SAWMILL, 12, 0));
  const carpenter = owned(sim, settlerAt(sim, 12, 0, CARPENTER, mill));
  const marching = owned(sim, settlerAt(sim, 6, 2, SOLDIER));
  const standing = owned(sim, settlerAt(sim, 8, 3, SOLDIER));
  const people = [carpenter, marching, standing];
  const hungerNow = (): number =>
    people.reduce((sum, e) => sum + needLevel(world.get(e, SettlerNeeds), 'hunger', sim.tick), 0);
  const before = hungerNow();
  if (sip) {
    const relief = { pct: RELIEF_PCT, ticks: RELIEF_TICKS };
    for (const e of people) startDrainRelief(world, e, fixtureTick(sim), relief, MEAD);
  }
  sim.enqueueSetup({ kind: 'moveUnit', entity: marching, x: 40, y: 4 });
  sim.run(WORK_TICKS);
  const lost = ((hungerNow() - before) / ONE) * HUNGER_SAMPLE_PARTS;
  return { sim, lost, sample: playerSample(world, ctxOf(sim), PLAYER, 0) };
}

describe('hunger causes', () => {
  it('sum to what the food bars of a working, marching settlement lost, unwritten time included', () => {
    const { sim, lost, sample } = settlementAtWork(false);
    const counted = playerHunger(sim.world, PLAYER).lost;
    expect(counted.walking).toBeGreaterThan(0);
    expect(counted.fighterWalking).toBeGreaterThan(0);
    expect(sample.totals.eatingSoldiers).toBe(2);
    const sampled = HUNGER_CAUSES.reduce((sum, _, i) => sum + (sample.hunger.get(i) ?? 0), 0);
    // Each cause is cut to a whole part.
    expect(sampled).toBeGreaterThan(lost - HUNGER_CAUSES.length);
    expect(sampled).toBeLessThanOrEqual(lost);
  });
});

describe('meal energy', () => {
  it('counts what a meal off a store gave its eater', () => {
    const sim = newSim();
    const { world } = sim;
    owned(sim, buildingAt(sim, HEADQUARTERS, 1, 0, [[FOOD_SIMPLE, STOCK]]));
    const man = owned(sim, settlerAt(sim, 4, 0, CIVILIAN));
    mutNeeds(world, man, sim.tick).hunger = ONE;
    const eaten = (): number => playerLedger(world, PLAYER).goodsConsumed.get(FOOD_SIMPLE) ?? 0;
    let level: number = ONE;
    let given = 0;
    for (let i = 0; i < WORK_TICKS; i++) {
      sim.step();
      const now = needLevel(world.get(man, SettlerNeeds), 'hunger', sim.tick);
      given += Math.max(0, level - now);
      level = now;
    }
    expect(eaten()).toBeGreaterThan(0);
    const counted = playerSample(world, ctxOf(sim), PLAYER, 0).totals.mealEnergy;
    // A pulse lands within a tick whose drain takes a sliver back.
    expect(Math.abs(counted - (given / ONE) * HUNGER_SAMPLE_PARTS)).toBeLessThanOrEqual(1);
    expect(counted).toBeGreaterThan(1);
  });
});

describe('energy aids', () => {
  it('count under a drink what its relief kept the same settlement from losing', () => {
    const sober = settlementAtWork(false);
    const sipped = settlementAtWork(true);
    expect(sober.sample.aidEnergy.size).toBe(0);
    const spared = sipped.sample.aidEnergy.get(MEAD) ?? 0;
    // The relief ends within the run, so its last stretch spares nothing. Cut to a whole part.
    expect(sober.lost - sipped.lost - spared).toBeGreaterThanOrEqual(-SAMPLE_SLACK_PARTS);
    expect(sober.lost - sipped.lost - spared).toBeLessThanOrEqual(1 + SAMPLE_SLACK_PARTS);
    expect(spared).toBeGreaterThan(1);
  });

  it('count what provisions give beyond the food formed into them, none of it as a meal', () => {
    const sim = newSim();
    const { world } = sim;
    const ctx = ctxOf(sim);
    const soldier = owned(sim, settlerAt(sim, 6, 0, SOLDIER));
    mutNeeds(world, soldier, sim.tick).hunger = ONE;
    ensureEquipment(world, soldier);
    writeEquipSlot(world, soldier, 'misc', 0, { goodType: FOOD_SIMPLE, degreeOfUse: ZERO });
    writeEquipSlot(world, soldier, 'misc', 1, { goodType: MEAD, degreeOfUse: ZERO });
    formCarriedGoods(world, ctx, soldier);

    drinkSip(world, ctx, soldier, 0, PROVISIONS);
    // One portion of two, less half the meal the food would have been; the bag still holds the food.
    const opened = playerSample(world, ctx, PLAYER, 0);
    expect(opened.aidEnergy.get(PROVISIONS)).toBeGreaterThanOrEqual(PORTION_PARTS / 2 - 1);
    expect(opened.aidEnergy.get(PROVISIONS)).toBeLessThanOrEqual(PORTION_PARTS / 2);
    expect(opened.worn).toEqual(new Map([[FOOD_SIMPLE, 1]]));
    drinkSip(world, ctx, soldier, 0, PROVISIONS);

    const { aidUses, aidEnergy, totals } = playerSample(world, ctx, PLAYER, 0);
    expect(aidUses).toEqual(new Map([[PROVISIONS, 2]]));
    // Two portions less the one the food alone would have given, cut to a whole part.
    expect(aidEnergy.get(PROVISIONS)).toBeGreaterThanOrEqual(PORTION_PARTS - 1);
    expect(aidEnergy.get(PROVISIONS)).toBeLessThanOrEqual(PORTION_PARTS);
    expect(totals.mealEnergy).toBe(0);
  });
});
