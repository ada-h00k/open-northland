import type { StockSlot, TempleRites as TempleRitesRule } from '@open-northland/data';
import {
  Building,
  CurrentAtomic,
  DivineCare,
  dropEndedRites,
  Health,
  isScriptedEconomySeat,
  ownerOf,
  Person,
  type PriestTask,
  PriestTasks,
  RITES,
  type Rite,
  recordGoods,
  runningRite,
  Settler,
  Stockpile,
  seatGraceOf,
  setSeatGrace,
  setStockAmount,
  startRite,
  TempleRites,
} from '../../../components/index.js';
import type { Command } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { ownedSettlers } from '../../ai-shared/seat-roster.js';
import type { ContentContext, System, SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { grantProfessionExperience, tradeExperiencePercent } from '../../progression/index.js';
import { houseNationOf, isMonster, isPriestJob, templeRitesOf } from '../../readviews/index.js';
import { assignedWorkers } from '../../stores/assigned-workers.js';
import type { SupplyTally } from '../../stores/index.js';
import { finishedTemples } from './finished.js';

// The rites of a nation's temples (owner ruling, not the original's). The priests burn a good inside for their
// owner's grace, one pool for all his temples, and he calls the rites down on his people all over the map for
// what each costs out of it.

/** People by whose number a rite's cost steps up (owner ruling). */
export const RITE_PEOPLE_STEP = 10;
/** Ticks a priest prays over one unit he burns. Authored: a craftsman's cycle, 15 seconds. */
export const RITE_BURN_TICKS = 15 * TICKS_PER_SECOND;
/** A cost is a multiple of this, for a figure that reads at a glance. */
const RITE_COST_STEP = 10;

/**
 * The grace a rite of `graceAtTen` costs a seat of `people`, never more than the pool's `max`. The cost grows
 * with the steps of {@link RITE_PEOPLE_STEP} people by the power of three quarters: a larger seat pays more,
 * but less than its size would ask (owner ruling; the power is authored). Found in whole numbers, as the least
 * multiple of {@link RITE_COST_STEP} with `cost^4 >= graceAtTen^4 * steps^3`.
 */
export function riteCost(graceAtTen: number, max: number, people: number): number {
  const steps = Math.max(1, Math.ceil(people / RITE_PEOPLE_STEP));
  const target = graceAtTen * graceAtTen * graceAtTen * graceAtTen * steps * steps * steps;
  let cost = RITE_COST_STEP;
  while (cost < max && cost * cost * cost * cost < target) cost += RITE_COST_STEP;
  return Math.min(cost, max);
}

function costsFor(rules: TempleRitesRule, people: number): Record<Rite, number> {
  return {
    divineCare: riteCost(rules.divineCare.graceAtTen, rules.graceMax, people),
    goldenAge: riteCost(rules.goldenAge.graceAtTen, rules.graceMax, people),
  };
}

/** Keep `temple`'s {@link TempleRites} and what the rites cost its owner now. A temple of a nation without
 *  rites, of nobody or of a map-scripted seat keeps none. */
export function tendTempleRites(world: World, ctx: SystemContext, temple: Entity): void {
  const owner = ownerOf(world, temple);
  const rules =
    owner === undefined || isScriptedEconomySeat(world, owner)
      ? undefined
      : templeRitesOf(ctx.content, world.get(temple, Building));
  const held = world.has(temple, TempleRites);
  if (owner === undefined || rules === undefined) {
    if (held) world.remove(temple, TempleRites);
    return;
  }
  if (!held) world.add(temple, TempleRites, {});
  const costs = costsFor(rules, ownedSettlers(world, owner).length);
  const grace = seatGraceOf(world, owner);
  if (grace !== undefined && RITES.every((rite) => grace.costs[rite] === costs[rite])) return;
  setSeatGrace(world, { player: owner, amount: grace?.amount ?? 0, costs });
}

/** The rules of `temple`'s rites, undefined for one without. */
function rulesOf(world: World, ctx: ContentContext, temple: Entity): TempleRitesRule | undefined {
  if (!world.has(temple, TempleRites)) return undefined;
  return templeRitesOf(ctx.content, world.get(temple, Building));
}

/** Whether `priest` does `task` in `temple`: in one with rites only what his owner set him to, in any other
 *  he blesses. */
export function doesPriestTask(world: World, priest: Entity, temple: Entity, task: PriestTask): boolean {
  if (!world.has(temple, TempleRites)) return task === 'bless';
  return world.tryGet(priest, PriestTasks)?.[task] ?? true;
}

/** Whether any priest of `temple` gathers grace. */
function gathersGrace(world: World, ctx: ContentContext, temple: Entity): boolean {
  return assignedWorkers(world, temple).some(
    (e) =>
      isPriestJob(ctx.content, world.get(e, Settler).jobType) && doesPriestTask(world, e, temple, 'grace'),
  );
}

/** The priests of `temple` who are burning a unit right now. */
function burnersAt(world: World, temple: Entity): number {
  let burning = 0;
  for (const e of assignedWorkers(world, temple)) {
    const effect = world.tryGet(e, CurrentAtomic)?.effect;
    if (effect?.kind === 'burnForGrace' && effect.temple === temple) burning++;
  }
  return burning;
}

/** The units that fill the pool of `player`. The last one may give less than its whole grace. */
function unitsToFill(world: World, rules: TempleRitesRule, player: number): number {
  const lacks = rules.graceMax - (seatGraceOf(world, player)?.amount ?? 0);
  return Math.ceil(lacks / rules.gracePerUnit);
}

/** The units `temple`'s priests may still set out to burn before the pool is full, those being burnt in any
 *  temple of its owner counted. */
function unitsToBurn(world: World, ctx: SystemContext, rules: TempleRitesRule, temple: Entity): number {
  const player = ownerOf(world, temple);
  if (player === undefined) return 0;
  let units = unitsToFill(world, rules, player);
  for (const other of riteTemplesOf(world, ctx, player)) units -= burnersAt(world, other);
  return units;
}

/** Whether a priest of `temple` has a unit to burn there now that no other is burning yet. */
export function burnsForGrace(world: World, ctx: SystemContext, temple: Entity): boolean {
  const rules = rulesOf(world, ctx, temple);
  if (rules === undefined || unitsToBurn(world, ctx, rules, temple) <= 0) return false;
  return (world.tryGet(temple, Stockpile)?.amounts.get(rules.goodType) ?? 0) > burnersAt(world, temple);
}

/** The good `temple`'s priests burn and the units it still wants of it: what the pool takes, as far as the
 *  shelf holds, less the units there and on their way. Null while it wants none, as while no priest of its
 *  gathers grace. The priests now burning in his other temples are left out: a dormant porter is not woken
 *  when one of them breaks off (`drives/economy/porter-dormancy.ts`). */
export function graceSupplyWanted(
  world: World,
  ctx: SystemContext,
  supply: SupplyTally,
  temple: Entity,
): { readonly goodType: number; readonly units: number } | null {
  const rules = rulesOf(world, ctx, temple);
  const player = ownerOf(world, temple);
  if (rules === undefined || player === undefined || !gathersGrace(world, ctx, temple)) return null;
  const { goodType } = rules;
  const type = contentIndex(ctx.content).buildings.get(world.get(temple, Building).buildingType);
  const slot: StockSlot | undefined = type?.stock.find((line) => line.goodType === goodType);
  const stored = world.tryGet(temple, Stockpile)?.amounts.get(goodType) ?? 0;
  const wanted = Math.min(slot?.capacity ?? 0, unitsToFill(world, rules, player));
  const units = wanted - stored - supply.inboundOf(temple, goodType);
  return units > 0 ? { goodType, units } : null;
}

/** What a priest of full experience adds to the grace of a unit he burns, in percent. Owner's ruling. */
export const SKILLED_GRACE_PCT = 50;
const PERCENT = 100;

/** The grace a unit burned by a priest of `percent` experience brings. */
export function graceOfUnitAt(rules: Pick<TempleRitesRule, 'gracePerUnit'>, percent: number): number {
  const raise = SKILLED_GRACE_PCT * percent;
  return rules.gracePerUnit + Math.trunc((rules.gracePerUnit * raise) / (PERCENT * PERCENT));
}

/** `priest` has prayed over a unit of `temple`'s: it goes off the shelf and its grace to the owner, who is
 *  told of each rite it has just come to cover, or, of one still at work, once that ends
 *  ({@link endRites}). */
export function finishBurning(world: World, ctx: SystemContext, priest: Entity, temple: Entity): void {
  if (!world.isAlive(temple)) return;
  const rules = rulesOf(world, ctx, temple);
  const player = ownerOf(world, temple);
  if (rules === undefined || player === undefined) return;
  const grace = seatGraceOf(world, player);
  const stored = world.tryGet(temple, Stockpile)?.amounts.get(rules.goodType) ?? 0;
  if (grace === undefined || stored <= 0 || grace.amount >= rules.graceMax) return;
  setStockAmount(world, temple, rules.goodType, stored - 1);
  recordGoods(world, player, 'goodsConsumed', rules.goodType, 1);
  const amount = Math.min(
    rules.graceMax,
    grace.amount + graceOfUnitAt(rules, tradeExperiencePercent(world, ctx, priest)),
  );
  setSeatGrace(world, { ...grace, amount });
  for (const rite of RITES) {
    const covers = grace.amount < grace.costs[rite] && amount >= grace.costs[rite];
    // One that ends at this tick is still its end's to tell.
    if (covers && runningRite(world, player, rite, ctx.tick - 1) === undefined)
      ctx.events.emit({ kind: 'riteReady', rite, temple });
  }
  grantProfessionExperience(world, ctx, priest);
}

/** What keeps a priest who only gathers grace at rest in `temple`: a pool that is full, or will be by the units
 *  now burning, or no unit to burn. */
export function graceHold(
  world: World,
  ctx: SystemContext,
  temple: Entity,
):
  | { readonly kind: 'graceFull' }
  | { readonly kind: 'noGraceOffering'; readonly goodType: number }
  | undefined {
  const rules = rulesOf(world, ctx, temple);
  if (rules === undefined) return undefined;
  if (unitsToBurn(world, ctx, rules, temple) <= 0) return { kind: 'graceFull' };
  return { kind: 'noGraceOffering', goodType: rules.goodType };
}

/** The finished temples of `player` that hold rites, ascending. */
function riteTemplesOf(world: World, ctx: SystemContext, player: number): readonly Entity[] {
  return finishedTemples(world, ctx).filter((e) => ownerOf(world, e) === player && world.has(e, TempleRites));
}

/** The grace that pays for both of `player`'s rites, or the whole pool where they cost more. Undefined for a
 *  seat with no temple to gather it. */
export function graceForBothRites(world: World, ctx: SystemContext, player: number): number | undefined {
  const grace = seatGraceOf(world, player);
  const [temple] = riteTemplesOf(world, ctx, player);
  const rules = temple === undefined ? undefined : rulesOf(world, ctx, temple);
  if (grace === undefined || rules === undefined) return undefined;
  return Math.min(rules.graceMax, grace.costs.divineCare + grace.costs.goldenAge);
}

/** Whether `player` could call `rite` down now. */
export function mayCallRite(world: World, ctx: SystemContext, player: number, rite: Rite): boolean {
  const grace = seatGraceOf(world, player);
  return (
    grace !== undefined &&
    grace.amount >= grace.costs[rite] &&
    runningRite(world, player, rite, ctx.tick) === undefined &&
    riteTemplesOf(world, ctx, player).length > 0
  );
}

/** The `callRite` command: take what the rite costs out of the player's grace and set it to work for him.
 *  Refused while the same rite still works for him, so nothing is spent on a second. */
export function callRite(
  world: World,
  ctx: SystemContext,
  { player, rite }: Extract<Command, { kind: 'callRite' }>,
): void {
  const grace = seatGraceOf(world, player);
  const temples = riteTemplesOf(world, ctx, player);
  const [temple] = temples;
  if (grace === undefined || temple === undefined || !mayCallRite(world, ctx, player, rite)) return;
  const nation = houseNationOf(ctx.content, world.get(temple, Building));
  const rules = rulesOf(world, ctx, temple);
  if (nation === undefined || rules === undefined) return;
  setSeatGrace(world, { ...grace, amount: grace.amount - grace.costs[rite] });
  const until = ctx.tick + rules[rite].seconds * TICKS_PER_SECOND;
  startRite(world, { player, rite, nation, until });
  if (rite === 'divineCare') careForSoldiers(world, ctx, player, until, rules.divineCare.leftPct);
  ctx.events.emit({ kind: 'riteCalled', player, rite, temples });
}

/** Every soldier and hero `player` has now, wherever he is. One trained later goes without. */
function careForSoldiers(
  world: World,
  ctx: ContentContext,
  player: number,
  until: number,
  leftPct: number,
): void {
  for (const e of ownedFightersOf(world, ctx.content, player)) {
    if (!world.has(e, Person) || isMonster(world, e)) continue;
    if ((world.tryGet(e, Health)?.hitpoints ?? 0) > 0) world.add(e, DivineCare, { until, leftPct });
  }
}

/** The output tenths a golden age of `player` adds to a finished workshop cycle of `goodType`. */
export function goldenAgeTenths(
  world: World,
  ctx: SystemContext,
  player: number | undefined,
  goodType: number,
): number {
  if (player === undefined) return 0;
  const run = runningRite(world, player, 'goldenAge', ctx.tick);
  const rites = run === undefined ? undefined : contentIndex(ctx.content).tribes.get(run.nation)?.templeRites;
  return rites === undefined || rites.goodType === goodType ? 0 : rites.goldenAge.bonusTenths;
}

/** End the rites whose time is up, and tell the owner of each his grace pays for again. */
function endRites(world: World, ctx: SystemContext): void {
  for (const { player, rite } of dropEndedRites(world, ctx.tick)) {
    const [temple] = riteTemplesOf(world, ctx, player);
    if (temple !== undefined && mayCallRite(world, ctx, player, rite))
      ctx.events.emit({ kind: 'riteReady', rite, temple });
  }
}

/** End the rites whose time is up, and once a game second the care. A blow past the end finds the care spent
 *  by its own tick (`equipment/draughts.ts`). */
export const templeRiteSystem: System = (world, ctx) => {
  endRites(world, ctx);
  if (ctx.tick % TICKS_PER_SECOND !== 0) return;
  for (const e of world.query(DivineCare))
    if (world.get(e, DivineCare).until <= ctx.tick) world.remove(e, DivineCare);
};
