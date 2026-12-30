import type { HumanJobExperienceType, Recipe } from '@open-northland/data';
import {
  Building,
  ownerOf,
  ProductionBonus,
  type ProductionCycle,
  recordBuildingOutput,
  recordGoods,
  Settler,
  Stockpile,
  setStockAmount,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { SystemContext } from '../../context.js';
import { isCraftingOperator, toolProductionBonusPct, wearWornTool } from '../../equipment/index.js';
import { goldenAgeTenths } from '../../lifecycle/temple/rites.js';
import { jobExperienceSteps, raisedPiecesPct } from '../../progression/index.js';
import { livestockTribeOfGood, slaughterYieldPctOf } from '../../readviews/index.js';
import { recordWorkUnits, type WorkBonus } from '../../statistics/experience.js';
import type { WorkplaceOperators } from '../../stores/index.js';
import { cycleOutputs } from './cycles.js';
import { addStormCharge, chargedBy } from './storm-charge.js';

/**
 * A completed cycle's extra output on top of its recipe outputs, in tenths of a unit: the operator's
 * experience percent buys {@link MASTERY_BONUS_TENTHS} at 100, its worn tool adds its own tenths, and the
 * two are summed, never multiplied. The workplace banks the tenths per good and shelves each whole unit
 * they add up to. The sum is original behavior; the tool's credit is its good's `productionBonusPct`.
 * Our rule: the house adds its own `productionBonus` on top, unscaled, and so do a golden age the owner's
 * temple called and an experience raise carried at full experience ({@link raisedPiecesPct}).
 */

/** Tenths of a unit in one whole unit, the granularity the bonus is banked in. */
export const OUTPUT_TENTHS_PER_UNIT = 10;

/** Tenths an operator at 100 percent adds per cycle: one and a half units on top of the base unit. */
export const MASTERY_BONUS_TENTHS = 15;

const PERCENT = 100;

/** The tenths `experiencePct` buys per cycle, truncated. */
export function experienceBonusTenths(experiencePct: number): number {
  return Math.trunc((experiencePct * MASTERY_BONUS_TENTHS) / PERCENT);
}

/** The tenths a carried good's whole-percent credit adds per cycle, truncated: a tool's or a raise's. */
export function toolBonusTenths(toolPct: number): number {
  return Math.trunc((toolPct * OUTPUT_TENTHS_PER_UNIT) / PERCENT);
}

/** What a raise adds to a worker who carries none, or is short of full experience. */
const NOT_RAISED_PCT = 0;

/** What the experience raise of each cycle's operator adds to its pieces ({@link raisedPiecesPct}), index for
 *  index with `done`. */
export function raisedPctOf(
  world: World,
  ctx: SystemContext,
  done: readonly ProductionCycle[],
  operators: WorkplaceOperators,
): readonly number[] {
  if (operators.kind !== 'staffed') return [];
  return done.map((cycle, i) => {
    const op = operators.operators[i];
    return op === undefined ? NOT_RAISED_PCT : raisedPiecesPct(world, ctx, op, cycle.goodType);
  });
}

/** What a worker's skill, tool, house and golden age add to one unit of his work, and the experience
 *  track the work reads, null for one that reads none. */
interface EarnedBonus {
  readonly track: HumanJobExperienceType | null;
  readonly bonus: WorkBonus;
}

/** The flat tenths `building` itself adds to each finished work on `goodType` in it. */
function houseBonusTenths(world: World, ctx: SystemContext, building: Entity, goodType: number): number {
  const type = contentIndex(ctx.content).buildings.get(world.get(building, Building).buildingType);
  const bonus = type?.productionBonus;
  if (bonus === undefined) return 0;
  return bonus.goodTypes.length === 0 || bonus.goodTypes.includes(goodType) ? bonus.tenths : 0;
}

/** The bonus of `worker` in a work on `goodType` in `building`, by the steps his experience percent builds
 *  up in. The `raisedPct` of his experience raise counts as his skill's. */
function workBonusOf(
  world: World,
  ctx: SystemContext,
  building: Entity,
  worker: Entity,
  goodType: number,
  raisedPct: number,
): EarnedBonus {
  const steps = jobExperienceSteps(world, ctx, worker, goodType);
  const skill = experienceBonusTenths(steps?.skill ?? 0);
  const withNation = experienceBonusTenths(steps?.withNation ?? 0);
  const bonus: WorkBonus = {
    skill: skill + toolBonusTenths(raisedPct),
    nationSkill: withNation - skill,
    practice: experienceBonusTenths(steps?.withPractice ?? 0) - withNation,
    tool: toolBonusTenths(toolProductionBonusPct(world, ctx, worker)),
    house: houseBonusTenths(world, ctx, building, goodType),
    goldenAge: goldenAgeTenths(world, ctx, ownerOf(world, worker), goodType),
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
  const tenths = totalTenths(bonus);
  if (tenths > 0) creditTenths(world, ctx, building, outputGood, tenths * bonuses);
}

function totalTenths(bonus: WorkBonus): number {
  return bonus.skill + bonus.nationSkill + bonus.practice + bonus.tool + bonus.house + bonus.goldenAge;
}

/**
 * The bonus-output half of a completed batch: each done cycle banks its operator's bonus tenths times its
 * recipe outputs into the workplace's {@link ProductionBonus} remainders, pairing cycles to operators index
 * for index. A crafting operator's tool wears one step per completed cycle, whether or not it rates a
 * credit. `raisedPct` is {@link raisedPctOf} read before the cycles' experience was granted.
 */
export function accrueBonusOutput(
  world: World,
  ctx: SystemContext,
  building: Entity,
  done: readonly ProductionCycle[],
  operators: WorkplaceOperators,
  recipes: ReadonlyMap<number, Recipe> | undefined,
  raisedPct: readonly number[] = [],
): void {
  if (operators.kind !== 'staffed') return;
  done.forEach((cycle, i) => {
    const op = operators.operators[i];
    if (op === undefined) return;
    // Credit before wearing: the cycle that breaks the tool is still a cycle the tool worked, so a tool
    // rated `uses: N` credits N cycles, not N - 1.
    const earned = workBonusOf(world, ctx, building, op, cycle.goodType, raisedPct[i] ?? NOT_RAISED_PCT);
    if (isCraftingOperator(world, ctx, op)) wearWornTool(world, ctx, op);
    for (const output of cycleOutputs(recipes, cycle.goodType)) {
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
 * Put one ware of a slaughter in `farm`, a frame of the slaughter clip rather than a production cycle. The
 * original pays it the same job efficiency a produced good earns, with the tenths past a whole unit kept as
 * the workplace's remainder. Only the ware is paid: the calf a breeding yields is one animal at any skill.
 * Our rule: a nation's `slaughterYieldPct` scales the ware and its bonus together, so a nation of poor
 * herders shelves whole units more seldom.
 */
export function shelveSlaughterWare(
  world: World,
  ctx: SystemContext,
  farm: Entity,
  breeder: Entity,
  goodType: number,
): void {
  const raisedPct = raisedPiecesPct(world, ctx, breeder, goodType);
  const { track, bonus } = workBonusOf(world, ctx, farm, breeder, goodType, raisedPct);
  const yieldPct = slaughterYieldPctOf(ctx.content, world.get(breeder, Settler).tribe);
  const yielded = (tenths: number): number => Math.trunc((tenths * yieldPct) / PERCENT);
  const tenths = yielded(OUTPUT_TENTHS_PER_UNIT + totalTenths(bonus));
  if (track !== null) {
    const earned: WorkBonus = {
      skill: yielded(bonus.skill),
      nationSkill: yielded(bonus.nationSkill),
      practice: yielded(bonus.practice),
      tool: yielded(bonus.tool),
      house: yielded(bonus.house),
      goldenAge: yielded(bonus.goldenAge),
    };
    recordWorkUnits(world, breeder, track, goodType, tenths - totalTenths(earned), 1, earned);
  }
  creditTenths(world, ctx, farm, goodType, tenths);
}

/** Put `units` of `goodType` in the workplace's sandstorm charge or on its shelf; returns those kept. */
function creditUnits(
  world: World,
  ctx: SystemContext,
  building: Entity,
  goodType: number,
  units: number,
): number {
  const charge = chargedBy(world, ctx, building, goodType);
  if (charge !== undefined) return addStormCharge(world, building, charge, units);
  const have = world.get(building, Stockpile).amounts.get(goodType) ?? 0;
  setStockAmount(world, building, goodType, have + units);
  return units;
}

/**
 * Add `tenths` of output of `goodType` to the workplace's remainder and shelve every whole unit it makes,
 * past the stock capacity if need be: the work that earned them was admitted under the capacity, so the
 * overflow is at most its bonus. Original behavior: the produced amount lands in the house's stock whole,
 * with no capacity check.
 */
function creditTenths(
  world: World,
  ctx: SystemContext,
  building: Entity,
  goodType: number,
  tenths: number,
): void {
  const banked = (world.tryGet(building, ProductionBonus)?.remainders.get(goodType) ?? 0) + tenths;
  const whole = Math.floor(banked / OUTPUT_TENTHS_PER_UNIT);
  const remainder = banked % OUTPUT_TENTHS_PER_UNIT;
  const made = whole > 0 ? creditUnits(world, ctx, building, goodType, whole) : 0;
  if (made > 0) {
    recordGoods(world, ownerOf(world, building), 'goodsProduced', goodType, made);
    recordBuildingOutput(world, building, ctx.tick, goodType, made);
    ctx.events.emit({ kind: 'goodProduced', building, goodType, amount: made });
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
