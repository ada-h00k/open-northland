import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  CurrentAtomic,
  Equipment,
  type EquipmentSlot,
  Health,
  MISC_EQUIP_SLOTS,
  MoveGoal,
  NeedOrder,
  NoRegeneration,
  Owner,
  PathFollow,
  Position,
  SettlerNeeds,
  Stockpile,
  WALK_DIRECTION,
  WalkFacing,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { cellAnchorNode, type Fixed, fx, ONE, Simulation } from '../../../../src/index.js';
import { BattleFront } from '../../../../src/systems/conflict/battle-alert.js';
import {
  atomicSystem,
  HUMAN_HITPOINTS,
  needsSystem,
  plannerSystem,
  STARVATION_HITPOINTS_PER_TICK,
  WHOLE_CLIP,
} from '../../../../src/systems/index.js';
import {
  DRAIN_RELIEF_DRINK_LEVEL,
  DRINK_IN_PLACE_LEVEL,
} from '../../../../src/systems/lifecycle/needs/index.js';
import { startDrainRelief } from '../../../../src/systems/lifecycle/needs/levels.js';
import { settlerIdentity } from '../../../../src/systems/readviews/index.js';
import { resolveAttackHit } from '../../../../src/systems/settlers/atomics/effects/combat/index.js';
import { EAT_ATOMIC_ID } from '../../../../src/systems/settlers/atomics/start.js';
import { answerNeedInPlace } from '../../../../src/systems/settlers/drives/needs.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { testContent } from '../../../fixtures/content.js';
import { fixtureTick, nextTickCtxOf } from '../../../fixtures/context.js';
import { ctxOf, grassMap, justAbove, NEED_DRIVE_THRESHOLD, needsSettlerAt } from '../../../fixtures/needs.js';
import { needsOf, setNeeds } from '../../../fixtures/settler.js';
import { fighterAt, P0, P1, WOODCUTTER } from '../../conflict/engagement/support.js';

/** The fixture's attack swing (`setatomic 1 81 "viking_attack"`, length 4) at its landing frame - the
 *  shape `resolveAttackHit` reads to decide whether the clip announces the swing itself. */
const ATTACK_SWING = { atomicId: 81, elapsed: 4, duration: 4 } as const;

/**
 * Carried potions are drunk on the spot with no clip: a pressing hunger or fatigue bar takes a sip before
 * anything else, and a blow or starvation bite that would leave a bearer under half its max hitpoints
 * is softened by healing sips first, even a lethal one. Mead `stopsToDrink`: it is drunk on the eat clip,
 * on a stop of the way, once a bar is half spent, and restores nothing: a sip starts a drain relief.
 * Fixture draughts (2 sips each): mead 13 (hunger and fatigue fall at half pace for 2160 ticks),
 * potion_food_small 14 (a whole hunger bar), potion_stamina_small 15 (a whole fatigue bar),
 * potion_heal_small 16 (40% of max hitpoints).
 */

const FOOD = 3;
const MEAD = 13;
/** The fixture's provisions, which pack a soldier's food and mead. */
const PROVISIONS = 30;
/** Spices, added by the test that carries them. */
const SPICE = 31;
/** What a unit of carried food restores: 40% of a bar. */
const PORTION: Fixed = fx.div(fx.fromInt(2), fx.fromInt(5));
/** The fixture's soldier trade (`soldier_unarmed`). */
const SOLDIER = 31;
const POTION_FOOD = 14;
const POTION_HEAL = 16;
/** The fixture's wanderer's amulet: it holds its bearer's hunger and fatigue still. */
const WANDERER_AMULET = 29;
/** A five-sip food potion added per test; the fixture carries only small bottles. */
const POTION_FOOD_BIG = 19;
const BIG_BOTTLE_USES = 5;
const HEADQUARTERS = 1;
const VIKING = 1;
const PRESSING: Fixed = justAbove(NEED_DRIVE_THRESHOLD);
const HALF: Fixed = fx.div(ONE, fx.fromInt(2));
/** The fixture mead's drain relief, in ticks. */
const MEAD_RELIEF_TICKS = 2160;
/** A relief short enough to run out within a test. */
const SHORT_RELIEF = { pct: 50, ticks: 5 } as const;
/** Enough ticks for a walker to cross the fixture's 12-cell row, with a drink on the way. */
const ARRIVE_TICKS = 1200;

/** Put draughts (fresh unless a slot spec says otherwise) on a settler's misc row, low slots first. */
function carryDraughts(sim: Simulation, e: Entity, slots: ReadonlyArray<EquipmentSlot | null>): void {
  const misc = [...slots, ...new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null)].slice(
    0,
    MISC_EQUIP_SLOTS,
  );
  sim.world.add(e, Equipment, { boots: null, tool: null, weapon: null, armor: null, misc });
}

const fresh = (goodType: number): EquipmentSlot => ({ goodType, degreeOfUse: fx.fromInt(0) });

function withBigFoodPotion() {
  const base = testContent();
  return parseContentSet({
    ...base,
    goods: [
      ...base.goods,
      {
        typeId: POTION_FOOD_BIG,
        id: 'potion_food_big',
        weight: 1,
        equip: { category: 'misc', wears: true, uses: BIG_BOTTLE_USES, restorePct: { hunger: 100 } },
      },
    ],
  });
}

function foodStoreAt(sim: Simulation, x: number, y: number, food: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(x), y: fx.fromInt(y) });
  sim.world.add(e, Building, { ...standingHouse(sim.content, HEADQUARTERS, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Stockpile, { amounts: new Map([[FOOD, food]]) });
  return e;
}

/** The misc slot of the mead `e` is drinking on the eat clip, or null when it runs no drink. */
function drinkingSlot(sim: Simulation, e: Entity): number | null {
  const atomic = sim.world.tryGet(e, CurrentAtomic);
  if (atomic === undefined || atomic.effect.kind !== 'drink') return null;
  expect(atomic.atomicId).toBe(EAT_ATOMIC_ID);
  return atomic.effect.slot;
}

/** Run the clip `e` is playing out to its end. */
function finishClip(sim: Simulation, e: Entity): void {
  const ticks = sim.world.get(e, CurrentAtomic).duration;
  for (let i = 0; i < ticks; i++) atomicSystem(sim.world, nextTickCtxOf(sim));
  expect(sim.world.has(e, CurrentAtomic)).toBe(false);
}

/** Send `e` walking to visual cell `(x, 0)`. */
function walkTo(sim: Simulation, e: Entity, x: number): void {
  const goal = cellAnchorNode(x, 0);
  const cell = sim.terrain?.nodeAt(goal.hx, goal.hy);
  if (cell === undefined) throw new Error('fixture map has no such cell');
  sim.world.add(e, MoveGoal, { cell });
}

describe('drink drive - hunger and fatigue draughts', () => {
  it('drinks a food potion on the spot instead of walking to the larder, and refills the whole bar', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
    const settler = needsSettlerAt(sim, 0, 0, { hunger: PRESSING });
    carryDraughts(sim, settler, [fresh(POTION_FOOD)]);
    foodStoreAt(sim, 5, 0, 5); // a stocked larder exists - the sip must still win

    plannerSystem(sim.world, ctxOf(sim));
    expect(sim.world.has(settler, MoveGoal)).toBe(false);
    expect(needsOf(sim, settler).hunger).toBe(fx.sub(PRESSING, ONE));
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual({ goodType: POTION_FOOD, degreeOfUse: HALF });
  });

  it('puts mead off for its next walk, then drinks it where it stands: nothing restored, a relief started', () => {
    const hungerAt = (level: Fixed) => {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger: level });
      carryDraughts(sim, settler, [fresh(MEAD)]);
      plannerSystem(sim.world, ctxOf(sim));
      return { sim, settler };
    };
    const early = hungerAt(DRAIN_RELIEF_DRINK_LEVEL);
    expect(drinkingSlot(early.sim, early.settler)).toBeNull();

    const { sim, settler } = hungerAt(DRINK_IN_PLACE_LEVEL);
    expect(drinkingSlot(sim, settler)).toBe(0);
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual(fresh(MEAD));
    finishClip(sim, settler);
    // Neither the sip nor the eat clip's own food event feeds it.
    expect(needsOf(sim, settler).hunger).toBe(DRINK_IN_PLACE_LEVEL);
    expect(sim.world.get(settler, SettlerNeeds).reliefUntil).toBe(fixtureTick(sim) + MEAD_RELIEF_TICKS);
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual({ goodType: MEAD, degreeOfUse: HALF });
  });

  it("leaves the mead alone on a bearer of the wanderer's amulet, whose bars it could not slow", () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
    const settler = needsSettlerAt(sim, 0, 0, { hunger: DRINK_IN_PLACE_LEVEL });
    carryDraughts(sim, settler, [fresh(MEAD), fresh(WANDERER_AMULET)]);
    plannerSystem(sim.world, ctxOf(sim));
    expect(drinkingSlot(sim, settler)).toBeNull();
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual(fresh(MEAD));
  });

  it('leaves the mead alone while a relief runs and drinks again once it has run out', () => {
    /** Whether a settler past the level, `passes` drain passes into a short relief, drinks as it plans. */
    const drinksAfter = (passes: number): boolean => {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger: DRINK_IN_PLACE_LEVEL });
      carryDraughts(sim, settler, [fresh(MEAD)]);
      startDrainRelief(sim.world, settler, fixtureTick(sim), SHORT_RELIEF);
      for (let i = 0; i < passes; i++) needsSystem(sim.world, nextTickCtxOf(sim));
      plannerSystem(sim.world, ctxOf(sim));
      return drinkingSlot(sim, settler) !== null;
    };
    expect(drinksAfter(SHORT_RELIEF.ticks)).toBe(false);
    expect(drinksAfter(SHORT_RELIEF.ticks + 1)).toBe(true);
  });

  it('a hungry settler under a relief still walks to food: mead answers no hunger', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
    const settler = needsSettlerAt(sim, 0, 0, { hunger: PRESSING });
    carryDraughts(sim, settler, [fresh(MEAD)]);
    startDrainRelief(sim.world, settler, fixtureTick(sim), { pct: 50, ticks: MEAD_RELIEF_TICKS });
    foodStoreAt(sim, 5, 0, 5);

    plannerSystem(sim.world, ctxOf(sim));
    expect(drinkingSlot(sim, settler)).toBeNull();
    expect(sim.world.has(settler, MoveGoal)).toBe(true);
  });

  it('a soldier at the drive level eats the food he carries where he stands, before any walk to food', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
    const soldier = needsSettlerAt(sim, 0, 0, { hunger: PRESSING }, SOLDIER);
    carryDraughts(sim, soldier, [fresh(FOOD)]);
    foodStoreAt(sim, 5, 0, 5);

    plannerSystem(sim.world, ctxOf(sim));
    expect(drinkingSlot(sim, soldier)).toBe(0);
    expect(sim.world.has(soldier, MoveGoal)).toBe(false);
    finishClip(sim, soldier);
    expect(needsOf(sim, soldier).hunger).toBe(fx.sub(PRESSING, PORTION));
    expect(sim.world.get(soldier, Equipment).misc[0]).toBeNull();
  });

  it('carried food waits for the drive level, and feeds nobody but a soldier', () => {
    const eats = (hunger: Fixed, jobType: number): boolean => {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger }, jobType);
      carryDraughts(sim, settler, [fresh(FOOD)]);
      plannerSystem(sim.world, ctxOf(sim));
      return drinkingSlot(sim, settler) !== null;
    };
    expect(eats(DRINK_IN_PLACE_LEVEL, SOLDIER)).toBe(false);
    expect(eats(PRESSING, SOLDIER)).toBe(true);
    expect(eats(PRESSING, WOODCUTTER)).toBe(false);
  });

  it('the food and the mead in provisions each serve as if loose: a sip at the mead level, a meal at the drive level', () => {
    const takes = (level: Fixed, goodType: number, left: readonly number[]): void => {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
      const soldier = needsSettlerAt(sim, 0, 0, { hunger: level, fatigue: level }, SOLDIER);
      const packed = { ...fresh(PROVISIONS), holds: [fresh(FOOD), fresh(MEAD)] };
      carryDraughts(sim, soldier, [null, packed]);
      if (goodType === FOOD)
        startDrainRelief(sim.world, soldier, fixtureTick(sim), { pct: 50, ticks: MEAD_RELIEF_TICKS });
      plannerSystem(sim.world, ctxOf(sim));
      expect(sim.world.get(soldier, CurrentAtomic).effect).toMatchObject({
        kind: 'drink',
        slot: 1,
        goodType,
      });
      finishClip(sim, soldier);
      const held = sim.world.get(soldier, Equipment).misc[1];
      expect(held?.holds?.map((unit) => unit.goodType)).toEqual(left);
      // The meal fills Energy alone; mead restores neither bar.
      const eaten = goodType === FOOD ? PORTION : fx.fromInt(0);
      expect(needsOf(sim, soldier)).toMatchObject({ hunger: fx.sub(level, eaten), fatigue: level });
    };
    takes(DRINK_IN_PLACE_LEVEL, MEAD, [FOOD, MEAD]);
    takes(PRESSING, FOOD, [MEAD]);
  });

  it('a meal out of the bag takes a pinch of the spices packed beside it', () => {
    const base = testContent();
    const equip = {
      category: 'misc',
      wears: true,
      uses: 5,
      mealBonusPct: { hunger: 15, fatigue: 15 },
    } as const;
    const content = parseContentSet({
      ...base,
      goods: [...base.goods, { typeId: SPICE, id: 'spice', weight: 1, equip }],
    });
    const sim = new Simulation({ seed: 1, content, map: grassMap(8, 1) });
    const soldier = needsSettlerAt(sim, 0, 0, { hunger: PRESSING, fatigue: HALF }, SOLDIER);
    carryDraughts(sim, soldier, [{ ...fresh(PROVISIONS), holds: [fresh(FOOD), fresh(SPICE)] }]);
    plannerSystem(sim.world, ctxOf(sim));
    finishClip(sim, soldier);

    const { hunger, fatigue } = needsOf(sim, soldier);
    expect(hunger).toBeLessThan(fx.sub(PRESSING, PORTION));
    expect(fatigue).toBeLessThan(HALF);
    const [spice, ...rest] = sim.world.get(soldier, Equipment).misc[0]?.holds ?? [];
    expect(rest).toEqual([]);
    expect(spice).toMatchObject({ goodType: SPICE });
    expect(spice?.degreeOfUse).toBeGreaterThan(fx.fromInt(0));
  });

  it('a walker half through a bar stops on the way to drink its mead, clear of both ends; a loaded one later', () => {
    /** Walk from cell 0 toward cell 10 at `hunger`, and where it stopped to drink, or null. */
    const stopOf = (hunger: Fixed, loaded: boolean): Fixed | null => {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(12, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger });
      carryDraughts(sim, settler, [fresh(MEAD)]);
      if (loaded) sim.world.add(settler, Carrying, { goodType: FOOD, amount: 1 });
      walkTo(sim, settler, 10);
      for (let i = 0; i < ARRIVE_TICKS && sim.world.has(settler, MoveGoal); i++) {
        sim.step();
        if (drinkingSlot(sim, settler) === null) continue;
        expect(sim.world.has(settler, PathFollow)).toBe(false); // it stands: the planner takes it up after
        return sim.world.get(settler, Position).x;
      }
      expect(sim.world.get(settler, Equipment).misc[0]).toEqual(fresh(MEAD));
      return null;
    };
    const stop = stopOf(DRAIN_RELIEF_DRINK_LEVEL, false);
    // Two legs, a cell, clear of either end of the walk from cell 0 to cell 10.
    expect(stop).toBeGreaterThanOrEqual(fx.fromInt(1));
    expect(stop).toBeLessThanOrEqual(fx.fromInt(9));
    expect(stopOf(fx.div(ONE, fx.fromInt(4)), false)).toBeNull();
    expect(stopOf(DRAIN_RELIEF_DRINK_LEVEL, true)).toBeNull();
    expect(stopOf(DRINK_IN_PLACE_LEVEL, true)).not.toBeNull();
  });

  it('a fighter forbidden to regenerate drinks its mead in place only with no enemy near; potions serve either way', () => {
    for (const { prohibited, enemyNear } of [
      { prohibited: false, enemyNear: true },
      { prohibited: true, enemyNear: false },
      { prohibited: true, enemyNear: true },
    ]) {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger: PRESSING, fatigue: PRESSING });
      sim.world.add(settler, Owner, { player: P0 });
      carryDraughts(sim, settler, [fresh(MEAD), fresh(POTION_FOOD)]);
      if (prohibited) sim.world.add(settler, NoRegeneration, { prohibited: true });
      if (enemyNear) fighterAt(sim, 3, 0, VIKING, WOODCUTTER, { owner: P1 });

      const ctx = ctxOf(sim);
      const front = new BattleFront(sim.world, ctx);
      const started = answerNeedInPlace(
        sim.world,
        ctx,
        front,
        settler,
        settlerIdentity(sim.world, sim.content, settler),
      );
      expect(needsOf(sim, settler).hunger).toBe(fx.sub(PRESSING, ONE)); // the potion, on the spot
      const drinks = !(prohibited && enemyNear);
      expect(started).toBe(drinks);
      expect(drinkingSlot(sim, settler)).toBe(drinks ? 0 : null); // mead, for its relief
    }
  });

  it('takes an opened bottle first, then a small one before a large one, then the lowest slot', () => {
    const content = withBigFoodPotion();
    const drunkSlot = (misc: ReadonlyArray<EquipmentSlot>): number => {
      const sim = new Simulation({ seed: 1, content, map: grassMap(4, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger: PRESSING });
      carryDraughts(sim, settler, misc);
      plannerSystem(sim.world, ctxOf(sim));
      const after = sim.world.get(settler, Equipment).misc;
      return misc.findIndex((held, slot) => after[slot]?.degreeOfUse !== held.degreeOfUse);
    };
    const opened = (goodType: number): EquipmentSlot => ({
      goodType,
      degreeOfUse: fx.div(ONE, fx.fromInt(BIG_BOTTLE_USES)),
    });

    expect(drunkSlot([fresh(POTION_FOOD), opened(POTION_FOOD_BIG)])).toBe(1);
    expect(drunkSlot([fresh(POTION_FOOD_BIG), fresh(POTION_FOOD)])).toBe(1);
    // Mead restores nothing, so a potion answers on the spot whatever the row order.
    expect(drunkSlot([fresh(MEAD), fresh(POTION_FOOD)])).toBe(1);
    expect(drunkSlot([fresh(POTION_FOOD), fresh(MEAD)])).toBe(0);
  });

  it("leaves the bottle to a player's need order, which walks to the larder instead", () => {
    for (const need of ['hunger', 'piety'] as const) {
      const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
      const settler = needsSettlerAt(sim, 0, 0, { hunger: PRESSING });
      carryDraughts(sim, settler, [fresh(POTION_FOOD)]);
      sim.world.add(settler, NeedOrder, { need });
      foodStoreAt(sim, 5, 0, 5);

      plannerSystem(sim.world, ctxOf(sim));
      expect(sim.world.get(settler, Equipment).misc[0]).toEqual(fresh(POTION_FOOD));
      expect(needsOf(sim, settler).hunger).toBe(PRESSING);
      if (need === 'hunger') expect(sim.world.has(settler, MoveGoal)).toBe(true);
    }
  });

  it("answers a soldier's hunger order from the food he carries when no store has any, and clears the order", () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
    const soldier = needsSettlerAt(sim, 0, 0, { hunger: HALF }, SOLDIER);
    carryDraughts(sim, soldier, [fresh(MEAD), fresh(FOOD)]);
    sim.world.add(soldier, NeedOrder, { need: 'hunger' });

    plannerSystem(sim.world, ctxOf(sim));
    expect(drinkingSlot(sim, soldier)).toBe(1);
    finishClip(sim, soldier);
    expect(needsOf(sim, soldier).hunger).toBe(fx.sub(HALF, PORTION));
    expect(sim.world.get(soldier, Equipment).misc).toEqual([fresh(MEAD), null, null, null]);
    expect(sim.world.has(soldier, NeedOrder)).toBe(false);
  });
});

describe('healing draught - below half of max hitpoints', () => {
  const HP_MAX = HUMAN_HITPOINTS;
  /** 40% of HP_MAX, one healing sip. */
  const SIP_HP = 2000;

  function woundedBearer(
    sim: Simulation,
    hitpoints: number,
    misc: ReadonlyArray<EquipmentSlot | null>,
    max = HP_MAX,
  ) {
    const settler = needsSettlerAt(sim, 0, 0, {});
    sim.world.add(settler, Health, { hitpoints, max });
    // Facing its striker to the east, so every blow lands head-on at x1.
    sim.world.add(settler, WalkFacing, { direction: WALK_DIRECTION.E, target: WALK_DIRECTION.E });
    carryDraughts(sim, settler, misc);
    return settler;
  }

  function strike(sim: Simulation, attacker: Entity, target: Entity, damage: number): void {
    resolveAttackHit(
      sim.world,
      ctxOf(sim),
      attacker,
      ATTACK_SWING,
      { kind: 'attack', target, damage },
      [],
      WHOLE_CLIP,
    );
  }

  it('a blow that leaves the bearer under half its max takes one sip', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const settler = woundedBearer(sim, HP_MAX, [fresh(POTION_HEAL)]);
    const attacker = needsSettlerAt(sim, 1, 0, {});

    const blow = (HP_MAX * 3) / 5; // leaves two fifths of the pool, under half
    strike(sim, attacker, settler, blow);
    expect(sim.world.get(settler, Health).hitpoints).toBe(HP_MAX - blow + SIP_HP);
    expect(sim.events.current().find((event) => event.kind === 'combatHit')).toMatchObject({
      damage: blow,
      targetMaxHealth: HP_MAX,
    });
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual({ goodType: POTION_HEAL, degreeOfUse: HALF });
  });

  it('a blow that stays at or above half leaves the bottle corked', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const settler = woundedBearer(sim, HP_MAX, [fresh(POTION_HEAL)]);
    const attacker = needsSettlerAt(sim, 1, 0, {});
    strike(sim, attacker, settler, HP_MAX / 2);
    expect(sim.world.get(settler, Health).hitpoints).toBe(HP_MAX / 2);
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual(fresh(POTION_HEAL));
  });

  it('a blow that would kill is survived when the sips cover it', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const settler = woundedBearer(sim, HP_MAX, [fresh(POTION_HEAL)]);
    const attacker = needsSettlerAt(sim, 1, 0, {});
    strike(sim, attacker, settler, HP_MAX + 50);
    expect(sim.world.get(settler, Health).hitpoints).toBe(2 * SIP_HP - 50);
    expect(sim.events.current().find((event) => event.kind === 'combatHit')).toMatchObject({
      damage: HP_MAX,
      targetMaxHealth: HP_MAX,
    });
    expect(sim.world.get(settler, Equipment).misc[0]).toBeNull();
  });

  it('a blow on hitpoints a temple raised above the max takes only the damage off', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const blessed = HP_MAX + HP_MAX / 2;
    const settler = woundedBearer(sim, blessed, [fresh(POTION_HEAL)]);
    const attacker = needsSettlerAt(sim, 1, 0, {});
    strike(sim, attacker, settler, 10);
    expect(sim.world.get(settler, Health).hitpoints).toBe(blessed - 10);
  });

  it('a starvation bite that drops the bearer under half takes a sip', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(4, 1) });
    const half = HP_MAX / 2;
    const settler = woundedBearer(sim, half, [fresh(POTION_HEAL)]);
    setNeeds(sim, settler, { hunger: ONE }); // starving: this tick bites
    needsSystem(sim.world, ctxOf(sim));
    expect(sim.world.get(settler, Health).hitpoints).toBe(half - STARVATION_HITPOINTS_PER_TICK + SIP_HP);
    expect(sim.world.get(settler, Equipment).misc[0]).toEqual({ goodType: POTION_HEAL, degreeOfUse: HALF });
  });
});
