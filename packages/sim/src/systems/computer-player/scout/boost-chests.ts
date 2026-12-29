import {
  aiControlEntity,
  Chest,
  ComputerOperations,
  computerModuleRuns,
  diplomacyStance,
  Engagement,
  type HoldOperation,
  isOperationOpen,
  isPlayerDead,
  mapBriefOf,
  missionRecords,
  missionStateExists,
  type Operation,
  Position,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { DeepReadonly, Entity, World } from '../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { wonByHolding } from '../../ai-shared/hold-ground.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../context.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { anyNeedPressing } from '../../settlers/drives/needs.js';
import { holdsAboveAll } from '../ground-play.js';
import { type ChestBoost, chestBoostsOf } from '../knowledge/map-intent/index.js';
import { militaryDeadlineTick } from '../military/deadline.js';
import { scoutDanger } from './danger.js';

// The chests a map's script watches to boost whole seats once, for a few minutes (owner ruling: used at the
// right moment, not at once). A speed boost is for the band setting out to take the area the map rewards
// holding, a needs boost for the band fighting there.

/** The fewest men of a band a boost is spent on, and the fewest once the seat stops waiting for the best use
 *  (authored): the area's guards stop a smaller one, boost or not. */
const BOOST_BAND_MEN = 12;
const BOOST_LATE_BAND_MEN = 6;
/** The fighters of a seat from which such a band may set out any minute (authored): the band, the few left at
 *  the door and the tower crews. The chest lies a scout's trip of a minute or two from most of his errands,
 *  about as long as the band's own walk, so he waits beside it from then on. */
const BOOST_READY_FIGHTERS = 20;
/** How long after a hold is sent into its area its band is still going in (measured on piramida_skarbow: a band
 *  too weak for the first guards turns back within that minute). */
const GOING_IN_TICKS = 60 * TICKS_PER_SECOND;
/** A needs boost is worth it while one man in {@link FIGHTING_ONE_IN} of a band fights and one in
 *  {@link PRESSED_ONE_IN} is due a meal or a rest (measured on piramida_skarbow: a band of 37 that kept the
 *  middle for half an hour had 6 such men in its hardest fight, and seldom more). */
const FIGHTING_ONE_IN = 4;
const PRESSED_ONE_IN = 8;

/** A chest whose moment may come any minute, so the scout waits beside it. */
export interface BoostErrand {
  readonly chest: Entity;
  readonly at: HalfCellNode;
  /** Its moment is now. */
  readonly now: boolean;
}

function watches(boost: ChestBoost, at: HalfCellNode): boolean {
  return hexDistance(at, boost.watch.point) <= boost.watch.range;
}

/** The closed wooden chest standing where `boost`'s mission looks, the lowest id; null once it is opened. */
function watchedChest(world: World, boost: ChestBoost): Pick<BoostErrand, 'chest' | 'at'> | null {
  for (const chest of world.canonicalQuery(Chest, Position)) {
    if (world.get(chest, Chest).kind !== 'wooden') continue;
    const at = anchorNodeOf(world, chest);
    if (at !== null && watches(boost, at)) return { chest, at };
  }
  return null;
}

/** The boosts of a map whose script runs. */
function boostsOf(world: World, ctx: SystemContext): readonly ChestBoost[] {
  const boosts = chestBoostsOf(ctx);
  return boosts.length > 0 && missionStateExists(world) ? boosts : [];
}

/** Whether the script watches the wooden chest at `at` to boost some seats, so `player`'s scout does not open
 *  it in passing, as one below hard does. A magical one the druid opens as he finds it (approximation: no map
 *  ties a boost to one). */
export function isBoostChest(world: World, ctx: SystemContext, player: number, at: HalfCellNode): boolean {
  return holdsAboveAll(world, player) && boostsOf(world, ctx).some((boost) => watches(boost, at));
}

/** The seats of `player`'s side `boost` helps: what an enemy it helps too is up to, the seat could not know. */
function sideOf(world: World, player: number, boost: ChestBoost): number[] {
  return boost.players.filter((seat) => seat === player || diplomacyStance(world, player, seat) === 'friend');
}

/** The one of the seats `side` that opens `boost`'s chest: of those whose computer player sends a scout, the one
 *  that started nearest the chest on its land, ties to the lower seat, so allies sharing it do not both walk. */
function openerOf(
  world: World,
  terrain: TerrainGraph,
  side: readonly number[],
  boost: ChestBoost,
): number | null {
  const landAt = ({ hx, hy }: HalfCellNode) => terrain.componentOf(terrain.nodeAtClamped(hx, hy));
  let best: number | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const seat of side) {
    if (isPlayerDead(world, seat) || !holdsAboveAll(world, seat)) continue;
    if (!computerModuleRuns(world, seat, 'guideBuild')) continue;
    const start = mapBriefOf(world)?.seats.find((s) => s.player === seat);
    if (start === undefined || landAt(start) !== landAt(boost.watch.point)) continue;
    const distance = hexDistance(start, boost.watch.point);
    if (distance >= bestDistance) continue;
    best = seat;
    bestDistance = distance;
  }
  return best;
}

function operationsOf(world: World, seat: number): readonly DeepReadonly<Operation>[] {
  const carrier = aiControlEntity(world, seat);
  const state = carrier === null ? undefined : world.tryGet(carrier, ComputerOperations);
  return state?.operations.filter((op) => isOperationOpen(op) && op.state !== 'withdrawing') ?? [];
}

/** The least time a win by holding takes, in ticks, for the first seat of the map that can win so; zero on a
 *  map that pays nobody again and again. */
function raceTicksOf(world: World, ctx: SystemContext): number {
  for (const { player } of mapBriefOf(world)?.seats ?? []) {
    const reward = wonByHolding(ctx, player)?.reward;
    if (reward) return reward.checks * reward.everyTicks;
  }
  return 0;
}

/** Whether a hold's band is on its way into its area: walking there, not to a gathering point short of it, or
 *  sent in lately. */
function goesIn(ctx: SystemContext, op: DeepReadonly<HoldOperation>): boolean {
  if (op.state === 'moving') return hexDistance(op.post, op.target) <= op.range;
  return op.state === 'acting' && ctx.tick - op.since < GOING_IN_TICKS;
}

/** Whether a hold's band fights in its area and, unless the seat stopped waiting for the best use, is past
 *  {@link GOING_IN_TICKS} with enough of its men about to leave the fight for a meal or a rest. */
function fightsOn(world: World, ctx: SystemContext, op: DeepReadonly<HoldOperation>, late: boolean): boolean {
  if (op.state !== 'acting' || (!late && ctx.tick - op.since < GOING_IN_TICKS)) return false;
  let fighting = 0;
  let pressed = 0;
  for (const e of op.members) {
    if (world.has(e, Engagement)) fighting++;
    if (anyNeedPressing(world, ctx, e)) pressed++;
  }
  const men = op.members.length;
  return fighting * FIGHTING_ONE_IN >= men && (late || pressed * PRESSED_ONE_IN >= men);
}

/** Whether `boost` serves `op` now: a wave as it marches, a hold as {@link BoostUse} says. */
function serves(
  world: World,
  ctx: SystemContext,
  boost: ChestBoost,
  op: DeepReadonly<Operation>,
  late: boolean,
): boolean {
  if (op.members.length < (late ? BOOST_LATE_BAND_MEN : BOOST_BAND_MEN)) return false;
  if (op.kind !== 'hold') return op.state === 'moving' || late;
  if (boost.use === 'stand') return fightsOn(world, ctx, op, late);
  return goesIn(ctx, op) || (late && op.state === 'acting');
}

/**
 * How near the moment of `boost` is: `soon` while a band it is for is out or, for a boost used as a band sets
 * out, a seat is strong enough to send one. The band is the seat's hold where the map rewards it for holding an
 * area, else also the wave it sends out, which gets any boost as it leaves (approximation). The operations of
 * every seat of `side` count alike, since the boost is theirs too. The moment waits for the best use until
 * the race is due: the time a rival who went in as the peace ended needs to win. From then on the next band
 * gets it (owner ruling: a boost is never left unused).
 */
function momentOf(
  world: World,
  ctx: SystemContext,
  side: readonly number[],
  boost: ChestBoost,
): 'far' | 'soon' | 'now' {
  let soon = false;
  const raceTicks = raceTicksOf(world, ctx);
  for (const seat of side) {
    const hold = wonByHolding(ctx, seat);
    const late = ctx.tick >= militaryDeadlineTick(world, ctx, seat) + raceTicks;
    if (boost.use === 'march' || hold === null)
      soon ||= ownedFightersOf(world, ctx.content, seat).length >= BOOST_READY_FIGHTERS;
    for (const op of operationsOf(world, seat)) {
      const wave = op.kind === 'assault' || op.kind === 'landing';
      if (op.kind !== 'hold' && !(wave && hold === null)) continue;
      soon = true;
      if (serves(world, ctx, boost, op, late)) return 'now';
    }
  }
  return soon ? 'soon' : 'far';
}

/**
 * The boost chest `player`'s scout attends to, null for none: the map ties none to its people, a nearer friend
 * opens it ({@link openerOf}), it is open, its moment is far, or it lies in {@link scoutDanger}. The moment waits
 * for the script to watch the chest: before that an opening would start the boost whenever the script next looks.
 * A map without such a chest pays one lookup.
 */
export function boostErrandOf(world: World, ctx: SystemContext, player: number): BoostErrand | null {
  const { terrain } = ctx;
  if (terrain === undefined) return null;
  for (const boost of boostsOf(world, ctx)) {
    const side = sideOf(world, player, boost);
    if (openerOf(world, terrain, side, boost) !== player) continue;
    const found = watchedChest(world, boost);
    const moment = found === null ? 'far' : momentOf(world, ctx, side, boost);
    if (found === null || moment === 'far') continue;
    if (scoutDanger(world, ctx, player).covers(found.at.hx, found.at.hy)) continue;
    const watching = missionRecords(world)[boost.mission]?.active === true;
    return { ...found, now: moment === 'now' && watching };
  }
  return null;
}
