import type { HumanJobExperienceType, Recipe } from '@open-northland/data';
import {
  ownerOf,
  ProductionBonus,
  type ProductionCycle,
  recordBuildingOutput,
  recordGoods,
  Settler,
  Stockpile,
  setStockAmount,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isCraftingOperator, toolProductionBonusPct, wearWornTool } from '../../equipment/index.js';
import { jobExperienceSteps } from '../../progression/index.js';
import { livestockTribeOfGood, productionBonusTenthsOf } from '../../readviews/index.js';
import { recordWorkUnits, type WorkBonus } from '../../statistics/experience.js';
import type { WorkplaceOperators } from '../../stores/index.js';

/**
 * A completed cycle's extra output on top of its recipe outputs, in tenths of a unit: the operator's
 * experience percent buys up to {@link MASTERY_BONUS_TENTHS}, its worn tool adds its own tenths, and the
 * two are summed, never multiplied. The workplace banks the tenths per good and shelves each whole unit
 * they add up to. The sum is original behavior; the tool's credit is its good's `productionBonusPct`.
 * Our rule: the operator's nation adds its `productionBonusTenths` for the good on top, unscaled.
 */

/** Tenths of a unit in one whole unit, the granularity the bonus is banked in. */
export const OUTPUT_TENTHS_PER_UNIT = 10;

/** Tenths a fully experienced operator adds per cycle: one and a half units on top of the base unit. */
export const MASTERY_BONUS_TENTHS = 15;

const PERCENT = 100;

/** The tenths `experiencePct` buys per cycle, truncated. */
export function experienceBonusTenths(experiencePct: number): number {
  return Math.trunc((experiencePct * MASTERY_BONUS_TENTHS) / PERCENT);
}

/** The tenths a tool's whole-percent credit adds per cycle, truncated. */
export function toolBonusTenths(toolPct: number): number {
  return Math.trunc((toolPct * OUTPUT_TENTHS_PER_UNIT) / PERCENT);
}

/** What a worker's skill, tool and nation add to one unit of his work, and the experience track the work reads,
 *  null for one that reads none. */
interface EarnedBonus {
  readonly track: HumanJobExperienceType | null;
  readonly bonus: WorkBonus;
}

/** The bonus of `worker` in a work on `goodType`, by the steps his experience percent builds up in. */
function workBonusOf(world: World, ctx: SystemContext, worker: Entity, goodType: number): EarnedBonus {
  const steps = jobExperienceSteps(world, ctx, worker, goodType);
  const skill = experienceBonusTenths(steps?.skill ?? 0);
  const withCurve = experienceBonusTenths(steps?.withCurve ?? 0);
  const bonus: WorkBonus = {
    skill,
    curve: withCurve - skill,
    practice: experienceBonusTenths(steps?.withPractice ?? 0) - withCurve,
    tool: toolBonusTenths(toolProductionBonusPct(world, ctx, worker)),
    nation: productionBonusTenthsOf(ctx.content, world.get(worker, Settler).tribe, goodType),
  };
  return { track: steps?.track ?? null, bonus };
}

/** A finished work: the good it `made` units of, and how many times it earns its worker's bonus. */
interface FinishedWork {
  readonly outputGood: number;
  readonly made: number;
  readonly bonuses: number;
}

/** Bank the bonus `worker` earned with `work` into `building`, and count the units for the statistics. */
function bankWorkBonus(
  world: World,
  ctx: SystemContext,
  building: Entity,
  worker: Entity,
  work: FinishedWork,
  { track, bonus }: EarnedBonus,
): void {
  const { outputGood, bonuses } = work;
  if (track !== null) {
    recordWorkUnits(world, worker, track, outputGood, work.made * OUTPUT_TENTHS_PER_UNIT, bonuses, bonus);
  }
  const tenths = bonus.skill + bonus.curve + bonus.practice + bonus.tool + bonus.nation;
  if (tenths > 0) creditBonus(world, ctx, building, outputGood, tenths * bonuses);
}

/**
 * The bonus-output half of a completed batch: each done cycle banks its operator's bonus tenths times its
 * recipe outputs into the workplace's {@link ProductionBonus} remainders, pairing cycles to operators index
 * for index. A crafting operator's tool wears one step per completed cycle, whether or not it rates a
 * credit.
 */
export function accrueBonusOutput(
  world: World,
  ctx: SystemContext,
  building: Entity,
  done: readonly ProductionCycle[],
  operators: WorkplaceOperators,
  recipes: ReadonlyMap<number, Recipe> | undefined,
): void {
  if (operators.kind !== 'staffed') return;
  done.forEach((cycle, i) => {
    const op = operators.operators[i];
    if (op === undefined) return;
    // Credit before wearing: the cycle that breaks the tool is still a cycle the tool worked, so a tool
    // rated `uses: N` credits N cycles, not N - 1.
    const earned = workBonusOf(world, ctx, op, cycle.goodType);
    if (isCraftingOperator(world, ctx, op)) wearWornTool(world, ctx, op);
    const outputs = recipes?.get(cycle.goodType)?.outputs ?? [{ goodType: cycle.goodType, amount: 1 }];
    for (const output of outputs) {
      // A species good is not a ware on a shelf but the calf the herd bears, so there is no fraction
      // of one to bank; the wares its slaughter yields carry the bonus instead.
      if (livestockTribeOfGood(ctx.content, output.goodType) !== null) continue;
      const { amount } = output;
      const work = { outputGood: output.goodType, made: amount, bonuses: amount };
      bankWorkBonus(world, ctx, building, op, work, earned);
    }
  });
}

/**
 * Bank the worker's share of a ware banked outside a production cycle: the frames of the slaughter clip,
 * which put their goods straight on the shelf. The original pays these the same job efficiency a produced
 * good earns, with the tenths past a whole unit kept as the workplace's remainder. Only the deposit is
 * paid: the calf a breeding yields is one animal at any skill.
 */
export function accrueDepositBonus(
  world: World,
  ctx: SystemContext,
  building: Entity,
  operator: Entity,
  goodType: number,
): void {
  const earned = workBonusOf(world, ctx, operator, goodType);
  const work = { outputGood: goodType, made: 1, bonuses: 1 };
  bankWorkBonus(world, ctx, building, operator, work, earned);
}

/**
 * Add `tenths` of bonus output of `goodType` to the workplace's remainder and shelve every whole unit it
 * makes, past the stock capacity if need be: the cycles that earned it were admitted under the capacity,
 * so the overflow is at most their bonus. Original behavior: the produced amount lands in the house's
 * stock whole, with no capacity check.
 */
function creditBonus(
  world: World,
  ctx: SystemContext,
  building: Entity,
  goodType: number,
  tenths: number,
): void {
  const banked = (world.tryGet(building, ProductionBonus)?.remainders.get(goodType) ?? 0) + tenths;
  const whole = Math.floor(banked / OUTPUT_TENTHS_PER_UNIT);
  const remainder = banked % OUTPUT_TENTHS_PER_UNIT;
  if (whole > 0) {
    const have = world.get(building, Stockpile).amounts.get(goodType) ?? 0;
    setStockAmount(world, building, goodType, have + whole);
    recordGoods(world, ownerOf(world, building), 'goodsProduced', goodType, whole);
    recordBuildingOutput(world, building, ctx.tick, goodType, whole);
    ctx.events.emit({ kind: 'goodProduced', building, goodType, amount: whole });
  }
  const bonus = world.tryMut(building, ProductionBonus);
  if (remainder > 0) {
    if (bonus === undefined)
      world.add(building, ProductionBonus, { remainders: new Map([[goodType, remainder]]) });
    else bonus.remainders.set(goodType, remainder);
  } else if (bonus !== undefined) {
    bonus.remainders.delete(goodType);
    if (bonus.remainders.size === 0) world.remove(building, ProductionBonus);
  }
}
