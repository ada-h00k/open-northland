import {
  Crop,
  Felling,
  HarvestedBy,
  KilledBy,
  MineDeposit,
  ownerOf,
  Position,
  Resource,
  ResourceLayers,
  recordGoods,
  recordWorkerOutput,
  Stump,
  seatBonusOf,
  spendProductionCount,
  WorkFlag,
} from '../../../../../components/index.js';
import type { AtomicEffect } from '../../../../../core/atomic-effect.js';
import { eventAt } from '../../../../../core/events.js';
import type { Fixed } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import { nodeOfPosition } from '../../../../../nav/halfcell.js';
import type { NodeId } from '../../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../../context.js';
import { stampCarcassFootprint } from '../../../../economy/carcasses.js';
import { landStrandedDrops } from '../../../../economy/goods-evict.js';
import { finishedHouseGame, hunterHouseOf, wholeBodyUnits } from '../../../../economy/house-game.js';
import { OUTPUT_TENTHS_PER_UNIT } from '../../../../economy/production/bonus-output.js';
import { isMushroom, scheduleMushroomRegrowth, scheduleTreeRegrowth } from '../../../../economy/regrowth.js';
import { slowedStrokes, strokeWearsTool } from '../../../../economy/work-slowdown.js';
import {
  strokeWorkFactorPct,
  toolWorkFactorPct,
  wearWornTool,
  wornToolBonusPct,
} from '../../../../equipment/index.js';
import { stampResourceFootprintOrFallback, unstampResourceFootprint } from '../../../../footprint/index.js';
import {
  CARRIED_UNIT_WORK_TICKS,
  creditOf,
  grantWorkExperience,
  jobExperiencePercent,
  jobExperienceSteps,
  keepCredit,
  NOVICE_EXPERIENCE_PCT,
  raisedToolPct,
  STROKE_HUNDREDTHS,
  strokesPerUnit,
  strokeWorkShare,
  takeExtraParts,
  takeExtraUnits,
  trackFor,
  unitStrokeHundredths,
  WHOLE_WORK,
  workRepeatsFor,
} from '../../../../progression/index.js';
import { atomicDuration } from '../../../../readviews/animations.js';
import { isStrokeCountedAtomic, trySettlerIdentity } from '../../../../readviews/index.js';
import { personJobOf } from '../../../../readviews/people/stage.js';
import { recordWorkPace, recordWorkUnits } from '../../../../statistics/experience.js';
import { addCarry } from './carry.js';
import { dropGroundPile } from './piles.js';

// Every mutation here conserves goods: what leaves a node is exactly what it drains, except what a worker's
// skill and tool add to a field or a mushroom (`extraYields`) and a computer seat's level to any node
// (`levelYields`).

/**
 * Units one completed `harvest` atomic yields. Approximation: a real per-good yield is not modeled yet.
 */
const HARVEST_YIELD = 1;

/** Strokes a pickup clip spends on a unit: it takes the unit outright. Original behavior. */
export const PICKUP_STROKES_PER_UNIT = 1;

/** What one unit costs a worker on a stroke-counted clip. */
export interface UnitCost {
  /** The strokes this unit takes him, what his last one left over counted off. */
  readonly strokes: number;
  /** What a unit costs him on average, in hundredths of a stroke. */
  readonly hundredths: number;
}

/**
 * What one unit of `goodType` costs `settler` on a stroke-counted clip: the trade's track count, cut by the
 * worker's experience and tool, and by a raise that works as one. Re-read at every stroke, so training or a tool
 * picked up mid-unit counts at once.
 */
export function harvestUnitCost(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  goodType: number,
): UnitCost {
  const hundredths = unitStrokeHundredths(
    workRepeatsFor(ctx, personJobOf(world, ctx.content, settler), goodType),
    jobExperiencePercent(world, ctx, settler, goodType),
    strokeWorkFactorPct(world, ctx, settler, goodType),
  );
  return { hundredths, strokes: strokesPerUnit(hundredths, creditOf(world, settler, 'strokes')) };
}

/** Settle a unit `settler` finished at `cost`: what its last stroke did past the unit counts toward his next,
 *  and the statistics set the unit against what it costs a novice holding the same tool. */
export function settleHarvestUnit(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  goodType: number,
  { strokes, hundredths }: UnitCost,
): void {
  const spare = creditOf(world, settler, 'strokes') + strokes * STROKE_HUNDREDTHS - hundredths;
  keepCredit(world, settler, 'strokes', Math.min(STROKE_HUNDREDTHS - 1, spare));
  const job = personJobOf(world, ctx.content, settler);
  const track = job === null ? undefined : trackFor(ctx, job, goodType);
  if (track === undefined) return;
  const novice = unitStrokeHundredths(
    workRepeatsFor(ctx, job, goodType),
    NOVICE_EXPERIENCE_PCT,
    toolWorkFactorPct(world, ctx, settler),
  );
  recordWorkPace(world, settler, track, novice, hundredths);
}

/**
 * Land a `harvest` clip on its node and answer the units it freed. Original behavior: a split-up or
 * transform clip is one stroke of the worker's per-unit count and wears the tool; a pickup clip takes a
 * unit outright. Each unit it frees spends one of the gatherer's own counter for the good, and the stroke
 * that frees them counts as one work toward the unlocks. The work slowdown multiplies the strokes and
 * wears the tool on one in N of them.
 */
export function landHarvestStroke(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  effect: Extract<AtomicEffect, { kind: 'harvest' }>,
  atomicId: number,
): number {
  const { resource, goodType } = effect;
  if (effect.whole === true) return liftWholeBody(world, ctx, settler, resource);
  const identity = trySettlerIdentity(world, ctx.content, settler);
  const strokeCounted = identity !== undefined && isStrokeCountedAtomic(ctx.content, identity, atomicId);
  const cost = strokeCounted ? harvestUnitCost(world, ctx, settler, goodType) : undefined;
  const strokes = cost?.strokes ?? PICKUP_STROKES_PER_UNIT;
  // Read before the stroke: the reap that completes a field removes it.
  const field = world.has(resource, Crop);
  const units = harvestFromNode(world, ctx, settler, resource, goodType, slowedStrokes(world, strokes));
  // Read before the wear: the stroke that breaks the tool was still struck with it.
  if (cost !== undefined && units > 0) settleHarvestUnit(world, ctx, settler, goodType, cost);
  if (strokeCounted && strokeWearsTool(world, strokesLanded(world, resource))) {
    wearWornTool(world, ctx, settler);
  }
  if (units > 0) {
    // A field's time goes to sowing and watering, so its reap trains whole.
    const share =
      strokeCounted && !field
        ? strokeWorkShare({
            strokes,
            baseStrokes: workRepeatsFor(ctx, personJobOf(world, ctx.content, settler), goodType),
            strokeTicks: atomicDuration(ctx.content, identity, atomicId),
            restTicks: units * CARRIED_UNIT_WORK_TICKS,
          })
        : WHOLE_WORK;
    grantWorkExperience(world, ctx, settler, goodType, 1, share, strokeCounted);
    spendProductionCount(world, settler, goodType, units);
    recordGoods(world, ownerOf(world, settler), 'goodsProduced', goodType, units);
    recordWorkerOutput(world, settler, ctx.tick, goodType, units);
  }
  return units;
}

/**
 * Take the whole body `body` onto the hunter's back as the game his house stores, answering its units. He
 * learns from it what plucking it would have taught, a work per good. A hunter his house let go meanwhile
 * lifts nothing.
 */
function liftWholeBody(world: World, ctx: SystemContext, hunter: Entity, body: Entity): number {
  const res = world.tryGet(body, Resource);
  const house = hunterHouseOf(world, ctx, hunter);
  const game = house === null ? undefined : finishedHouseGame(world, ctx, house);
  if (res === undefined || res.remaining <= 0 || house === null || game === undefined) return 0;
  let plucks = res.remaining;
  for (const layer of world.tryGet(body, ResourceLayers)?.layers ?? []) plucks += layer.amount;
  const units = wholeBodyUnits(world, ctx, house, plucks);
  addCarry(world, hunter, game.good, units);
  world.remove(body, ResourceLayers);
  depleteNode(world, ctx, hunter, body, res.goodType);
  // The raise he carries helps him dress the body, not lift it.
  grantWorkExperience(world, ctx, hunter, game.good, plucks, WHOLE_WORK, false);
  recordGoods(world, ownerOf(world, hunter), 'goodsProduced', game.good, units);
  recordWorkerOutput(world, hunter, ctx.tick, game.good, units);
  return units;
}

/**
 * Resolve one landed harvest stroke. The node's marker components decide the shape, never its goodType,
 * so the lifecycle stays content-declared: a `Crop` field is reaped whole to the ground, a `Felling` node
 * drops its whole yield as a trunk, a `MineDeposit` chips one ore pile until its last unit, and a bare node
 * goes straight onto the settler's back, a mushroom scheduling its regrowth and now and then leaving a second
 * one on the ground. A yield the level of the settler's seat adds lies with the first, or at the node of one
 * carried off, and is no drain on the node. Each completes on the stroke that brings the node's landed count to
 * `strokesNeeded`, the count then starting again for the next unit.
 *
 * Returns the units gathered, those his skill and seat added included; zero while the unit is still being worked.
 */
export function harvestFromNode(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  node: Entity,
  goodType: number,
  strokesNeeded: number,
): number {
  const res = world.tryGet(node, Resource);
  if (res === undefined) return 0;
  // A shared carcass can re-arm to its next layer while a second hunter's atomic is in flight; minting
  // the stale good while draining the new layer would transmute goods.
  if (res.goodType !== goodType) return 0;
  if (world.has(node, Crop)) {
    if (res.remaining <= 0) return 0; // unripe: stands, and banks no stroke
    return strokeCompletesUnit(world, node, res.strikes, strokesNeeded)
      ? reapField(world, ctx, settler, node, res)
      : 0;
  }
  const felling = world.tryGet(node, Felling);
  if (felling !== undefined) {
    if (felling.chops + 1 < strokesNeeded) {
      world.mut(node, Felling).chops = felling.chops + 1;
      return 0;
    }
    const felled = res.remaining * (1 + levelYields(world, settler));
    fellNode(world, ctx, node, res.goodType, felled, world.tryGet(settler, Position), settler);
    return felled;
  }
  // A competing collector took the last unit and its own drain already removed the node.
  if (res.remaining <= 0) return 0;
  const deposit = world.tryGet(node, MineDeposit);
  const took = Math.min(HARVEST_YIELD, res.remaining);
  let bonus = 0;
  if (deposit !== undefined) {
    if (deposit.strikes + 1 < strokesNeeded) {
      world.mut(node, MineDeposit).strikes = deposit.strikes + 1;
      return 0;
    }
    if (deposit.strikes !== 0) world.mut(node, MineDeposit).strikes = 0;
    bonus = took * levelYields(world, settler);
    dropAtNode(world, settler, node, res.goodType, took + bonus);
    if (deposit.infinite === true) return took + bonus;
  } else {
    if (!strokeCompletesUnit(world, node, res.strikes, strokesNeeded)) return 0;
    addCarry(world, settler, goodType, took);
    if (isMushroom(world, ctx, node)) {
      scheduleMushroomRegrowth(world, ctx, node);
      bonus = took * extraYields(world, ctx, settler, goodType, took, NO_TOOL_BONUS, NO_TOOL_BONUS);
    } else if (!world.has(node, KilledBy)) {
      // A hunter's kill has the level's share in its size (`hit/carcass.ts`).
      bonus = took * levelYields(world, settler);
    }
    if (bonus > 0) dropAtNode(world, settler, node, goodType, bonus);
  }
  // Decrement only after the unit is dropped or carried, so a rejecting `addCarry` cannot lose it.
  const remaining = res.remaining - took;
  world.mut(node, Resource).remaining = remaining;
  if (remaining <= 0) {
    depleteNode(world, ctx, settler, node, res.goodType);
  } else if (world.has(node, MineDeposit)) {
    // A shrunk deposit must move from the map view's static decor layer to its live sprite pool.
    const pos = world.get(node, Position);
    ctx.events.emit({ kind: 'resourceMined', node, goodType: res.goodType, at: eventAt(pos.x, pos.y) });
  }
  return took + bonus;
}

/** Land one stroke on a field's or bare node's `Resource.strikes`, reporting whether it completes the unit;
 *  the completing stroke clears the count. */
function strokeCompletesUnit(
  world: World,
  node: Entity,
  landed: number | undefined,
  needed: number,
): boolean {
  const next = (landed ?? 0) + 1;
  if (next < needed) {
    world.mut(node, Resource).strikes = next;
    return false;
  }
  if (landed !== undefined) world.mut(node, Resource).strikes = undefined;
  return true;
}

/** The strokes landed on the unit `node` is part-way through; zero on a fresh unit or a node gone. */
function strokesLanded(world: World, node: Entity): number {
  const res = world.tryGet(node, Resource);
  if (res === undefined) return 0;
  const felling = world.tryGet(node, Felling);
  if (felling !== undefined) return felling.chops;
  const deposit = world.tryGet(node, MineDeposit);
  if (deposit !== undefined) return deposit.strikes;
  return res.strikes ?? 0;
}

/**
 * Whether the stroke that just resolved left the node's unit part-worked. The executor then decides how
 * the gatherer takes the node up again (`atomics/stroke-cadence.ts`).
 */
export function continuesHarvest(world: World, node: Entity): boolean {
  return strokesLanded(world, node) > 0;
}

/** Remove an exhausted resource node, unstamping its footprint through the incremental cache rather
 *  than a full overlay rebuild. */
function removeResourceNode(world: World, node: Entity): void {
  unstampResourceFootprint(world, node);
  world.destroy(node);
}

/** {@link removeResourceNode} for a worked-out node, carrying the drops its neighbours leave covered on
 *  its cell over to `stance`, where the harvester worked it from. Approximation: where the original leaves
 *  them is unconfirmed; left in place, no settler could ever fetch them. */
function removeWorkedNode(
  world: World,
  ctx: SystemContext,
  node: Entity,
  stance: { readonly x: Fixed; readonly y: Fixed } | undefined,
): void {
  const cell = world.get(node, Position);
  removeResourceNode(world, node);
  const terrain = ctx.terrain;
  if (terrain === undefined || stance === undefined) return;
  const at = nodeOfPosition(cell.x, cell.y);
  const landing = nodeOfPosition(stance.x, stance.y);
  landStrandedDrops(
    world,
    ctx,
    terrain,
    terrain.nodeAtClamped(at.hx, at.hy),
    terrain.nodeAtClamped(landing.hx, landing.hy),
  );
}

const PERCENT = 100;
/** What a tool, or a raise that works as one, adds to a picking no tool speeds up. */
const NO_TOOL_BONUS = 0;

/** What the level of `worker`'s seat adds to a yield, in percent of it. */
function levelYieldPct(world: World, worker: Entity): number {
  return seatBonusOf(world, ownerOf(world, worker)).outputPct;
}

/** How many times over the level of `worker`'s seat adds what he won off a node no skill makes yield more. The
 *  experience statistics leave such a work out, its plain units too. */
function levelYields(world: World, worker: Entity): number {
  return takeExtraUnits(world, worker, levelYieldPct(world, worker));
}

/**
 * How many times over `worker`'s skill and tool add the `units` of the field he reaped or the mushroom he
 * picked, counted for the statistics either way. Our rule: his experience percent, and beside it `raisedPct` of
 * his experience raise, counted as his skill's, `toolPct` and what his seat's level gives, add up from one work to
 * the next until they make a whole yield, which counts as the part's that completed it (`credit.ts`).
 */
function extraYields(
  world: World,
  ctx: SystemContext,
  worker: Entity,
  goodType: number,
  units: number,
  raisedPct: number,
  toolPct: number,
): number {
  const steps = jobExperienceSteps(world, ctx, worker, goodType);
  if (steps === null) return levelYields(world, worker);
  const [skill = 0, nationSkill = 0, raised = 0, tool = 0, level = 0] = takeExtraParts(world, worker, [
    steps.skill,
    steps.withNation - steps.skill,
    raisedPct,
    toolPct,
    levelYieldPct(world, worker),
  ]);
  const tenths = units * OUTPUT_TENTHS_PER_UNIT;
  recordWorkUnits(world, worker, steps.track, goodType, tenths, 1, {
    skill: (skill + raised) * tenths,
    nationSkill: nationSkill * tenths,
    tool: tool * tenths,
    goldenAge: 0,
    level: level * tenths,
  });
  return skill + nationSkill + raised + tool + level;
}

/** A field a novice reaps in this many strokes or fewer leaves a tool next to nothing to speed up. */
const QUICK_REAP_STROKES = 2;
/** The part of its workshop bonus a tool adds to such a field's yield, in percent. Owner's ruling: half. */
export const REAP_TOOL_BONUS_SHARE_PCT = 50;

/** What a workshop bonus of `bonusPct` that `reaper`'s tool or raise gives adds to a field of `goodType`, in percent
 *  of its yield. */
function reapBonusPct(
  world: World,
  ctx: SystemContext,
  reaper: Entity,
  goodType: number,
  bonusPct: number,
): number {
  const base = workRepeatsFor(ctx, personJobOf(world, ctx.content, reaper), goodType);
  if (base > QUICK_REAP_STROKES) return NO_TOOL_BONUS;
  return Math.trunc((bonusPct * REAP_TOOL_BONUS_SHARE_PCT) / PERCENT);
}

/**
 * Reap a ripe {@link Crop} field: drop its yield as one ground pile and remove the field, freeing the tile
 * to sow again. The field leaves no stump. What the reaper's skill, tool and seat add lies in the same pile
 * ({@link extraYields}), and he carries it home like any other, so the store's limit holds.
 */
function reapField(
  world: World,
  ctx: SystemContext,
  reaper: Entity,
  node: Entity,
  res: { goodType: number; remaining: number },
): number {
  const { x, y } = world.get(node, Position);
  const { goodType, remaining } = res;
  const toolPct = reapBonusPct(world, ctx, reaper, goodType, wornToolBonusPct(world, ctx, reaper));
  const raisedPct = reapBonusPct(world, ctx, reaper, goodType, raisedToolPct(world, ctx, reaper, goodType));
  const units = remaining * (1 + extraYields(world, ctx, reaper, goodType, remaining, raisedPct, toolPct));
  dropGroundPile(world, x, y, res.goodType, units);
  removeResourceNode(world, node);
  return units;
}

/**
 * Fell a {@link Felling} node struck by a siege shot, as a woodcutter's last stroke would, and return the
 * node it stood on, or null when `node` is no standing tree. Original behavior: the shot topples a tree
 * old enough to fell outright, and a younger one vanishes without a trunk or a regrowth. The caller lands
 * the drops the fall leaves stranded.
 */
export function fellStruckTree(world: World, ctx: SystemContext, node: Entity): NodeId | null {
  const res = world.tryGet(node, Resource);
  const terrain = ctx.terrain;
  if (res === undefined || terrain === undefined || !world.has(node, Felling)) return null;
  const pos = world.get(node, Position);
  const at = nodeOfPosition(pos.x, pos.y);
  if (res.remaining > 0) {
    fellNode(world, ctx, node, res.goodType, res.remaining, undefined);
  } else {
    const goodType = res.goodType;
    removeResourceNode(world, node);
    ctx.events.emit({ kind: 'resourceDepleted', node, goodType, at: eventAt(pos.x, pos.y) });
  }
  return terrain.nodeAtClamped(at.hx, at.hy);
}

/**
 * Fell a {@link Felling} node: drop its whole yield as a ground trunk pile, leave a {@link Stump} where it
 * stood, schedule the sapling it may seed, and remove the node, carrying the drops it leaves stranded to
 * `stance`. `goodType` and `yieldAmount` are passed in because `world.destroy` drops the component object
 * from its store.
 */
function fellNode(
  world: World,
  ctx: SystemContext,
  node: Entity,
  goodType: number,
  yieldAmount: number,
  stance: { readonly x: Fixed; readonly y: Fixed } | undefined,
  feller?: Entity,
): void {
  const pos = world.get(node, Position);
  const { x, y } = pos;
  const gfxIndex = world.tryGet(node, Resource)?.gfxIndex;
  const trunk = dropGroundPile(world, x, y, goodType, yieldAmount);
  if (feller !== undefined) markHarvestedBy(world, trunk, feller);
  // The stump is pure decor: non-blocking and not harvestable.
  const stump = world.create();
  world.add(stump, Position, { x, y });
  world.add(stump, Stump, { goodType });
  scheduleTreeRegrowth(world, ctx, node);
  removeWorkedNode(world, ctx, node, stance);
  ctx.events.emit({
    kind: 'resourceFelled',
    node,
    trunk,
    stump,
    goodType,
    amount: yieldAmount,
    at: eventAt(x, y),
    ...(gfxIndex !== undefined ? { gfxIndex } : {}),
  });
}

/** Drop units worked off a node as a ground pile at its cell, whether or not the node stands on. */
function dropAtNode(world: World, harvester: Entity, node: Entity, goodType: number, amount: number): void {
  const { x, y } = world.get(node, Position);
  const pile = dropGroundPile(world, x, y, goodType, amount);
  markHarvestedBy(world, pile, harvester);
}

/**
 * Name the gatherer behind a fresh ground drop, but only when it carries a {@link WorkFlag}: that is what
 * lets a flag-bound gatherer later reclaim its own drop and leave every other pile alone.
 */
function markHarvestedBy(world: World, drop: Entity, harvester: Entity): void {
  if (world.has(harvester, WorkFlag)) world.add(drop, HarvestedBy, { by: harvester });
}

/**
 * Remove an exhausted {@link Resource} node and announce it. Unlike {@link fellNode} it leaves nothing
 * behind: the yield already dropped as piles or went onto a settler's back.
 *
 * A node with buried {@link ResourceLayers} is not spent: the drained good re-arms as the head layer on
 * the same body and cell, and only the last layer's drain removes the node. Decals differ per good, so
 * each stage re-stamps the footprint.
 */
function depleteNode(
  world: World,
  ctx: SystemContext,
  harvester: Entity,
  node: Entity,
  goodType: number,
): void {
  const buried = world.tryGet(node, ResourceLayers);
  const layer = buried?.layers[0];
  if (buried !== undefined && layer !== undefined) {
    unstampResourceFootprint(world, node);
    const r = world.mut(node, Resource);
    const indexedChanged = r.harvestAtomic !== layer.harvestAtomic || r.goodType !== layer.goodType;
    r.goodType = layer.goodType;
    r.remaining = layer.amount;
    r.harvestAtomic = layer.harvestAtomic;
    r.gfxIndex = layer.gfxIndex;
    r.strikes = undefined;
    // The resource region index captures a node's harvest atomic and good on membership changes only; a
    // re-add journals the new ones.
    if (indexedChanged) world.add(node, Resource, { ...r });
    if (buried.layers.length === 1) world.remove(node, ResourceLayers);
    else world.mut(node, ResourceLayers).layers.shift();
    if (world.has(node, KilledBy)) stampCarcassFootprint(world, ctx.content, node, layer.goodType);
    else stampResourceFootprintOrFallback(world, ctx.content, node, layer.goodType);
    return;
  }
  const pos = world.get(node, Position);
  const at = eventAt(pos.x, pos.y);
  removeWorkedNode(world, ctx, node, world.tryGet(harvester, Position));
  ctx.events.emit({ kind: 'resourceDepleted', node, goodType, at });
}
