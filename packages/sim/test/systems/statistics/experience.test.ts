import type { ContentSet, HumanJobExperienceType } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Equipment,
  Owner,
  ProductionBonus,
  playerExperience,
  SettlerProgress,
  Stockpile,
  workGoodKey,
  workGoodOf,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { fx, playerHistory, Simulation, TICKS_PER_MINUTE } from '../../../src/index.js';
import {
  accrueBonusOutput,
  OUTPUT_TENTHS_PER_UNIT,
} from '../../../src/systems/economy/production/bonus-output.js';
import { experienceBonusTenths, recipesByProductOf } from '../../../src/systems/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  experiencePercent,
  grantPartialWork,
  grantWorkExperience,
  STROKE_HUNDREDTHS,
  trackFor,
} from '../../../src/systems/progression/index.js';
import { settleHarvestUnit } from '../../../src/systems/settlers/atomics/effects/goods/harvest.js';
import { playerBuildings } from '../../../src/systems/statistics/buildings.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import {
  CARPENTER,
  CYCLE_TICKS,
  ctxOf,
  PLANK,
  SAWMILL,
  sawmill,
} from '../economy/production/system/support.js';

const PLAYER = 1;
/** The tribe the sawmill fixture spawns its carpenter as, which reads more than the common most. */
const TRIBE = 1;
const COMMON_MAX_PCT = 100;
const RAISED_MAX_PCT = 125;
/** The flat tenths that tribe adds to a plank. */
const NATION_TENTHS = 5;
/** The flat tenths the sawmill itself adds to a cycle. */
const HOUSE_TENTHS = 3;
/** An experience raise this suite appends: works count double. */
const PARCHMENT = 64;
const RAISE_PCT = 200;
const RAISE_USES = 1000;
/** The fixture's wooden tool and the tenths it adds to a unit. */
const TOOL_WOODEN = 11;
const TOOL_TENTHS = 2;

function content(): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const parchment = {
    ...sample,
    typeId: PARCHMENT,
    id: 'parchment',
    equip: { category: 'misc' as const, wears: true, uses: RAISE_USES, experienceGainPct: RAISE_PCT },
  };
  const buildings = base.buildings.map((type) =>
    type.typeId === SAWMILL ? { ...type, productionBonus: { tenths: HOUSE_TENTHS, goodTypes: [] } } : type,
  );
  return withNationTraits({ ...base, goods: [...base.goods, parchment], buildings }, TRIBE, {
    experienceMaxPct: { [CARPENTER]: RAISED_MAX_PCT },
    productionBonusTenths: { [PLANK]: NATION_TENTHS },
  });
}

interface Shop {
  readonly sim: Simulation;
  readonly mill: Entity;
  readonly worker: Entity;
  readonly track: HumanJobExperienceType;
}

/** A player's sawmill with its carpenter, who has learned nothing yet. */
function shop(): Shop {
  const sim = new Simulation({ seed: 1, content: content() });
  const { mill, worker } = sawmill(sim, []);
  if (worker === null) throw new Error('staffed sawmill should have a worker');
  for (const e of [mill, worker]) sim.world.add(e, Owner, { player: PLAYER });
  const track = trackFor(ctxOf(sim), CARPENTER, PLANK);
  if (track === undefined) throw new Error('the carpenter should train a track with planks');
  return { sim, mill, worker, track };
}

/** Dress `worker` in `worn` alone. */
function carry(
  sim: Simulation,
  worker: Entity,
  worn: Partial<NonNullable<(typeof Equipment)['__value']>>,
): void {
  const none = { tool: null, weapon: null, armor: null, boots: null, misc: [] };
  sim.world.add(worker, Equipment, { ...none, ...worn });
}

const flows = (sim: Simulation) => playerExperience(sim.world, PLAYER).flows;

describe('experience statistics', () => {
  it('names a work and its good and reads them back', () => {
    expect(workGoodOf(workGoodKey(CARPENTER, PLANK))).toEqual({ track: CARPENTER, goodType: PLANK });
  });

  it('splits earned skill by the work and the carried raise, and by building', () => {
    const { sim, mill, worker, track } = shop();
    const ctx = ctxOf(sim);
    grantWorkExperience(sim.world, ctx, worker, PLANK, 1);
    const whole = track.experienceFactor;
    expect(flows(sim).skillWorked.get(track.typeId)).toBe(whole);
    expect(flows(sim).skillRaised.size).toBe(0);

    carry(sim, worker, { misc: [{ goodType: PARCHMENT, degreeOfUse: fx.fromInt(0) }] });
    grantWorkExperience(sim.world, ctx, worker, PLANK, 1);
    expect(flows(sim).skillWorked.get(track.typeId)).toBe(2 * whole);
    expect(flows(sim).skillRaised.get(track.typeId)).toBe(whole);

    const report = playerBuildings(sim.world, ctx, PLAYER, sim.tick).buildings.find((b) => b.entity === mill);
    const counted = 3 * whole;
    expect(report?.skill).toEqual([
      { track: track.typeId, total: counted, recent: report?.skill[0]?.recent.map(() => counted) },
    ]);
  });

  it('teaches a stroke of a long ware by its share, which alone a carried raise adds to and wears by', () => {
    const { sim, worker, track } = shop();
    carry(sim, worker, { misc: [{ goodType: PARCHMENT, degreeOfUse: fx.fromInt(0) }] });
    grantPartialWork(sim.world, ctxOf(sim), worker, { numerator: 1, denominator: 4 });
    const share = track.experienceFactor / 4;
    const { experience, skill } = sim.world.get(worker, SettlerProgress);
    expect(experience.get(track.typeId)).toBe(track.experienceFactor); // one whole work to the unlocks
    expect(skill?.get(track.typeId)).toBe(2 * share);
    expect(flows(sim).skillRaised.get(track.typeId)).toBe(share);
    const worn = sim.world.get(worker, Equipment).misc[0]?.degreeOfUse;
    expect(worn).toBe(fx.divCeil(fx.fromInt(share), fx.fromInt(RAISE_USES)));
  });

  it('counts the bonus a batch banked by what gave it', () => {
    const { sim, mill, worker, track } = shop();
    const ctx = ctxOf(sim);
    const xp = Math.trunc(EXPERIENCE_MASTERY_XP / 2);
    sim.world.mut(worker, SettlerProgress).skill = new Map([[track.typeId, xp]]);
    carry(sim, worker, { tool: { goodType: TOOL_WOODEN, degreeOfUse: fx.fromInt(0) } });
    const cycle = [{ elapsed: CYCLE_TICKS, duration: CYCLE_TICKS, goodType: PLANK, operator: null }];
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipesByProductOf(sim.world, ctx, mill));

    const tenthsUpTo = (maxPct: number) => experienceBonusTenths(experiencePercent(xp, maxPct));
    const key = workGoodKey(track.typeId, PLANK);
    const { unitsBase, unitsSkill, unitsNationSkill, unitsPractice, unitsTool, unitsNation, unitsHouse } =
      flows(sim);
    expect(unitsBase.get(key)).toBe(OUTPUT_TENTHS_PER_UNIT);
    expect(unitsSkill.get(key)).toBe(tenthsUpTo(COMMON_MAX_PCT));
    expect(unitsNationSkill.get(key)).toBe(tenthsUpTo(RAISED_MAX_PCT) - tenthsUpTo(COMMON_MAX_PCT));
    expect(unitsPractice.size).toBe(0);
    expect(unitsTool.get(key)).toBe(TOOL_TENTHS);
    expect(unitsNation.get(key)).toBe(NATION_TENTHS);
    expect(unitsHouse.get(key)).toBe(HOUSE_TENTHS);
    const banked =
      OUTPUT_TENTHS_PER_UNIT * (sim.world.get(mill, Stockpile).amounts.get(PLANK) ?? 0) +
      (sim.world.tryGet(mill, ProductionBonus)?.remainders.get(PLANK) ?? 0);
    const parts = [unitsSkill, unitsNationSkill, unitsTool, unitsNation, unitsHouse].map(
      (flow) => flow.get(key) ?? 0,
    );
    expect(parts.reduce((sum, tenths) => sum + tenths, 0)).toBe(banked);
  });

  it('weighs a skilled worker’s strokes against a novice’s, and samples the counts into the history', () => {
    const { sim, worker, track } = shop();
    const strokes = 4;
    const spent = strokes * STROKE_HUNDREDTHS;
    settleHarvestUnit(sim.world, ctxOf(sim), worker, PLANK, { strokes, hundredths: spent });
    expect(flows(sim).paceSpent.get(track.typeId)).toBe(spent);
    expect(flows(sim).paceWorth.get(track.typeId)).toBe(track.baseRepeatCounter * STROKE_HUNDREDTHS);

    sim.run(TICKS_PER_MINUTE + 1);
    const view = playerHistory(sim.world, PLAYER);
    expect(view.paceSpent.get(track.typeId)?.at(-1)).toBe(spent);
  });
});
