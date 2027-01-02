import { describe, expect, it } from 'vitest';
import {
  Equipment,
  type EquipmentSlot,
  MISC_EQUIP_SLOTS,
  ProductionBonus,
  Stockpile,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { fx, Simulation } from '../../../../../src/index.js';
import {
  accrueBonusOutput,
  OUTPUT_TENTHS_PER_UNIT,
  shelveSlaughterWare,
} from '../../../../../src/systems/economy/production/bonus-output.js';
import { wearStepOf } from '../../../../../src/systems/equipment/index.js';
import {
  EXPERIENCE_MASTERY_WORKS,
  EXPERIENCE_MASTERY_XP,
  EXPERIENCE_XP_PER_WORK,
  experienceBonusTenths,
  experiencePercent,
  percentToTenths,
  productionSystem,
  recipesByProductOf,
} from '../../../../../src/systems/index.js';
import { carryParchment, withParchment } from '../../../../fixtures/content/parchment.js';
import { testContent } from '../../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../../fixtures/context.js';
import { setTrackXp } from '../../../../fixtures/skill.js';
import { CYCLE_TICKS, ctxOf, PLANK, SKILL_PER_BATCH, sawmill, WOOD } from './support.js';

// The worn tool's ADDITIVE per-cycle credit (a sum with the experience tenths, never a product) + its
// one wear step per completed cycle. Fixture: tool_wooden 11 (+20%, 2 tenths), tool_iron 12 (+70%,
// 7 tenths), both rated 100 cycles; carrier job 24.

const TOOL_WOODEN = 11;
const TOOL_IRON = 12;
const CARPENTER_GENERAL_TRACK = 3;
/** Raw XP the seeded worker stands on: an eighth of mastery, so the curve's tenths and a tool's read as a
 *  sum, not a product. */
const TRAINED_XP = Math.trunc(EXPERIENCE_MASTERY_WORKS / 8) * EXPERIENCE_XP_PER_WORK;
const TRAINED_TENTHS = experienceBonusTenths(experiencePercent(TRAINED_XP));

const WOODEN_TENTHS = percentToTenths(20);
const IRON_TENTHS = percentToTenths(70);

function wearTool(sim: Simulation, e: Entity, goodType: number): void {
  sim.world.add(e, Equipment, {
    boots: null,
    tool: { goodType, degreeOfUse: fx.fromInt(0) },
    weapon: null,
    armor: null,
    misc: new Array<EquipmentSlot | null>(MISC_EQUIP_SLOTS).fill(null),
  });
}

/** One retired cycle, for driving accrueBonusOutput directly (the shape productionSystem passes). */
const doneCycle = () => [{ elapsed: CYCLE_TICKS, duration: CYCLE_TICKS, goodType: PLANK, operator: null }];

describe('productionSystem credits a worn tool additively and wears it per cycle', () => {
  it('a fresh carpenter with an iron tool banks the tool credit on top of what his first batch taught', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    wearTool(sim, worker, TOOL_IRON);
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1); // the base plank landed
    // The batch's own skill lands first, then the credit: the tool's 7 tenths and what that skill reads.
    const firstBatch = experienceBonusTenths(experiencePercent(SKILL_PER_BATCH));
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(IRON_TENTHS + firstBatch);
    // And the tool wore one cycle's step.
    expect(sim.world.get(worker, Equipment).tool?.degreeOfUse).toBe(wearStepOf(ctxOf(sim), TOOL_IRON));
  });

  it('a trained carpenter with a wooden tool: the curve plus the tool, a SUM', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, [[WOOD, 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, TRAINED_XP - SKILL_PER_BATCH);
    wearTool(sim, worker, TOOL_WOODEN);
    for (let t = 0; t <= CYCLE_TICKS; t++) productionSystem(sim.world, nextTickCtxOf(sim));
    const credit = TRAINED_TENTHS + WOODEN_TENTHS;
    expect(TRAINED_TENTHS).toBeGreaterThan(0);
    expect(credit).toBeLessThan(OUTPUT_TENTHS_PER_UNIT); // all of it stays banked
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1);
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(credit);
  });

  it('two iron-tool cycles flush one whole bonus plank, keeping the four tenths', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const ctx = ctxOf(sim);
    wearTool(sim, worker, TOOL_IRON);
    const recipes = recipesByProductOf(sim.world, ctx, mill);
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    accrueBonusOutput(sim.world, ctx, mill, doneCycle(), staffed, recipes);
    accrueBonusOutput(sim.world, ctx, mill, doneCycle(), staffed, recipes);
    // A fresh worker earns no XP through the direct call (the grant is productionSystem's), so the
    // credit is purely the tool's: 7 + 7 tenths = one whole plank + 4 tenths.
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(1);
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(4);
  });

  it('the 100th cycle breaks the tool: the slot clears and later cycles credit nothing', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const ctx = ctxOf(sim);
    wearTool(sim, worker, TOOL_WOODEN);
    const recipes = recipesByProductOf(sim.world, ctx, mill);
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    for (let i = 0; i < 99; i++) accrueBonusOutput(sim.world, ctx, mill, doneCycle(), staffed, recipes);
    expect(sim.world.get(worker, Equipment).tool).not.toBeNull(); // one rated cycle left
    // 99 credits of 2 tenths: 19 planks shelved, 8 tenths banked.
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(19);
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(8);
    accrueBonusOutput(sim.world, ctx, mill, doneCycle(), staffed, recipes);
    expect(sim.world.get(worker, Equipment).tool).toBeNull(); // broke on its 100th cycle
    // The breaking cycle is still a cycle the tool worked: a tool rated for 100 uses credits 100 of
    // them, not 99 (crediting after the wear step would read the already-cleared slot and bank
    // nothing). Its 2 tenths complete the twentieth plank.
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(20);
    expect(sim.world.has(mill, ProductionBonus)).toBe(false);
    accrueBonusOutput(sim.world, ctx, mill, doneCycle(), staffed, recipes);
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(20); // no tool, no credit
    expect(sim.world.has(mill, ProductionBonus)).toBe(false);
  });

  it('a ware of a slaughter earns the same tenths as a cycle, without wearing the tool', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    const ctx = ctxOf(sim);
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, TRAINED_XP);
    wearTool(sim, worker, TOOL_IRON);
    shelveSlaughterWare(sim.world, ctx, mill, worker, PLANK);
    // The ware itself, then the curve's tenths and the iron tool's: whole planks are shelved, the rest banked.
    const credit = OUTPUT_TENTHS_PER_UNIT + TRAINED_TENTHS + IRON_TENTHS;
    expect(sim.world.get(mill, Stockpile).amounts.get(PLANK)).toBe(
      Math.trunc(credit / OUTPUT_TENTHS_PER_UNIT),
    );
    expect(sim.world.get(mill, ProductionBonus).remainders.get(PLANK)).toBe(credit % OUTPUT_TENTHS_PER_UNIT);
    expect(sim.world.get(worker, Equipment).tool?.degreeOfUse).toBe(fx.fromInt(0)); // no wear
  });
});

describe('productionSystem credits a parchment carried at full experience', () => {
  it('adds its tenths to a ware of a slaughter', () => {
    const sim = new Simulation({ seed: 1, content: withParchment(testContent(), 1000, 20) });
    const { mill, worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP);
    const shelved = (): number => {
      shelveSlaughterWare(sim.world, ctxOf(sim), mill, worker, PLANK);
      const whole = sim.world.get(mill, Stockpile).amounts.get(PLANK) ?? 0;
      return (
        whole * OUTPUT_TENTHS_PER_UNIT + (sim.world.tryGet(mill, ProductionBonus)?.remainders.get(PLANK) ?? 0)
      );
    };
    const bare = shelved();
    carryParchment(sim, worker);
    expect(shelved() - bare).toBe(bare + 2);
  });

  it('adds its tenths to every batch it wears by, the one that spends it included', () => {
    const BATCHES = 2;
    const sim = new Simulation({
      seed: 1,
      content: withParchment(testContent(), BATCHES * SKILL_PER_BATCH, 20),
    });
    const { mill, worker } = sawmill(sim, [[WOOD, BATCHES + 1]]);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP);
    carryParchment(sim, worker);
    const MASTER_TENTHS = OUTPUT_TENTHS_PER_UNIT + experienceBonusTenths(100);
    const PARCHMENT_TENTHS = 2;
    const made = (): number =>
      (sim.world.get(mill, Stockpile).amounts.get(PLANK) ?? 0) * OUTPUT_TENTHS_PER_UNIT +
      (sim.world.tryGet(mill, ProductionBonus)?.remainders.get(PLANK) ?? 0);
    const seen = new Set<number>();
    for (let t = 0; t <= (BATCHES + 1) * (CYCLE_TICKS + 1); t++) {
      productionSystem(sim.world, nextTickCtxOf(sim));
      seen.add(made());
    }
    const paid = MASTER_TENTHS + PARCHMENT_TENTHS;
    expect([...seen]).toEqual([0, paid, 2 * paid, 2 * paid + MASTER_TENTHS]);
    expect(sim.world.get(worker, Equipment).misc[0]).toBeNull();
  });
});
