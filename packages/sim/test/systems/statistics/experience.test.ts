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
import { accrueBonusOutput } from '../../../src/systems/economy/production/bonus-output.js';
import { recipesByProductOf } from '../../../src/systems/index.js';
import {
  EXPERIENCE_MASTERY_XP,
  experiencePercent,
  grantStrokeOfWare,
  grantWorkExperience,
  trackFor,
} from '../../../src/systems/progression/index.js';
import { recordHarvestPace } from '../../../src/systems/settlers/atomics/effects/goods/index.js';
import { playerBuildings } from '../../../src/systems/statistics/buildings.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { CARPENTER, CYCLE_TICKS, ctxOf, PLANK, sawmill } from '../economy/production/system/support.js';

const PLAYER = 1;
/** The tribe the sawmill fixture spawns its carpenter as, on a curve that reads his skill twice. */
const TRIBE = 1;
const DOUBLE_CURVE = 200;
/** The flat tenths that tribe adds to a plank. */
const NATION_TENTHS = 5;
/** An experience raise this suite appends: works count double. */
const PARCHMENT = 64;
const RAISE_PCT = 200;
const RAISE_USES = 1000;
/** The fixture's wooden tool and the tenths it adds to a unit. */
const TOOL_WOODEN = 11;
const TOOL_TENTHS = 2;
/** Tenths of a unit a worker at full experience adds to one unit. */
const MASTERY_TENTHS = 15;
const PERCENT = 100;

function content(): ContentSet {
  const base = testContent();
  const sample = base.goods[0];
  if (sample === undefined) throw new Error('expected at least one good in testContent');
  const parchment = {
    ...sample,
    typeId: PARCHMENT,
    id: 'parchment',
    equip: { category: 'misc' as const, wears: true, uses: RAISE_USES, workExperiencePct: RAISE_PCT },
  };
  return withNationTraits({ ...base, goods: [...base.goods, parchment] }, TRIBE, {
    experienceCurvePct: { [CARPENTER]: DOUBLE_CURVE },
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

  it('splits earned skill by the work, the carried raise and the nation curve, and by building', () => {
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
    expect(flows(sim).skillCurve.get(track.typeId)).toBe(3 * whole);

    const report = playerBuildings(sim.world, ctx, PLAYER, sim.tick).buildings.find((b) => b.entity === mill);
    const counted = 6 * whole; // the building reads as the nation counts it
    expect(report?.skill).toEqual([
      { track: track.typeId, total: counted, recent: report?.skill[0]?.recent.map(() => counted) },
    ]);
  });

  it('teaches a stroke of a long ware by its share, which alone a carried raise adds to and wears by', () => {
    const { sim, worker, track } = shop();
    carry(sim, worker, { misc: [{ goodType: PARCHMENT, degreeOfUse: fx.fromInt(0) }] });
    grantStrokeOfWare(sim.world, ctxOf(sim), worker, { numerator: 1, denominator: 4 });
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
    const xp = Math.trunc(EXPERIENCE_MASTERY_XP / 4);
    sim.world.mut(worker, SettlerProgress).skill = new Map([[track.typeId, xp]]);
    carry(sim, worker, { tool: { goodType: TOOL_WOODEN, degreeOfUse: fx.fromInt(0) } });
    const cycle = [{ elapsed: CYCLE_TICKS, duration: CYCLE_TICKS, goodType: PLANK, operator: null }];
    const staffed = { kind: 'staffed', operators: [worker] } as const;
    accrueBonusOutput(sim.world, ctx, mill, cycle, staffed, recipesByProductOf(sim.world, ctx, mill));

    const tenthsAt = (raw: number) => Math.trunc((experiencePercent(raw) * MASTERY_TENTHS) / PERCENT);
    const key = workGoodKey(track.typeId, PLANK);
    const { unitsBase, unitsSkill, unitsCurve, unitsPractice, unitsTool, unitsNation } = flows(sim);
    expect(unitsBase.get(key)).toBe(10);
    expect(unitsSkill.get(key)).toBe(tenthsAt(xp));
    expect(unitsCurve.get(key)).toBe(tenthsAt(2 * xp) - tenthsAt(xp));
    expect(unitsPractice.size).toBe(0);
    expect(unitsTool.get(key)).toBe(TOOL_TENTHS);
    expect(unitsNation.get(key)).toBe(NATION_TENTHS);
    const banked =
      10 * (sim.world.get(mill, Stockpile).amounts.get(PLANK) ?? 0) +
      (sim.world.tryGet(mill, ProductionBonus)?.remainders.get(PLANK) ?? 0);
    const parts = [unitsSkill, unitsCurve, unitsTool, unitsNation].map((flow) => flow.get(key) ?? 0);
    expect(parts.reduce((sum, tenths) => sum + tenths, 0)).toBe(banked);
  });

  it('weighs a skilled worker’s strokes against a novice’s, and samples the counts into the history', () => {
    const { sim, worker, track } = shop();
    const strokes = 4;
    recordHarvestPace(sim.world, ctxOf(sim), worker, PLANK, strokes);
    expect(flows(sim).paceSpent.get(track.typeId)).toBe(strokes);
    expect(flows(sim).paceWorth.get(track.typeId)).toBe(track.baseRepeatCounter);

    sim.run(TICKS_PER_MINUTE + 1);
    const view = playerHistory(sim.world, PLAYER);
    expect(view.paceSpent.get(track.typeId)?.at(-1)).toBe(strokes);
  });
});
