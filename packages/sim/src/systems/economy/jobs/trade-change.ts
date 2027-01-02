import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  Armor,
  AssistantRecruit,
  AttackOrder,
  Carrying,
  ClaimAnimalOrder,
  Engagement,
  Equipment,
  type EquipmentSlot,
  EquipOrder,
  type EquipOrderIntent,
  ExploreOrder,
  Fleeing,
  GameBar,
  GameTrail,
  GraduateWait,
  HarvestFocus,
  HuntFocus,
  HuntRest,
  hasMissionBehaviour,
  NeedOrder,
  NoRegeneration,
  notePlayedJobChange,
  noteSettlerProgress,
  OpenChestOrder,
  Owner,
  ownerOf,
  PickupClaim,
  Position,
  PriestTasks,
  ProductionCounters,
  recordGearDiscarded,
  Settler,
  SettlerProgress,
  SiteAssignment,
  Stance,
  SupplyRun,
  setSettlerJob,
  TrainingOrder,
  Unloaded,
  unitsAt,
  writeEquipSlot,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId } from '../../../nav/terrain/index.js';
import type { MapContext, SystemContext } from '../../context.js';
import { outlastsBearer, packBag, unitCarriedOff } from '../../equipment/index.js';
// Deliberately the module, not `orders/index.js`: that barrel re-exports `orders/work/employment.js`, which
// imports this package's barrel, so a barrel import would close an import cycle.
import { anchorAtFeet, moveAnchor, stampDefaultStance } from '../../orders/combat.js';
import { isFighter, isFighterJob, isSoldier, isSoldierJob } from '../../readviews/index.js';
// Deliberately the leaves, not the goods barrel: that barrel re-exports the equip effect, which applies the
// good-to-class transform through this module, so a barrel import would close a cycle.
import { addCarry } from '../../settlers/atomics/effects/goods/carry.js';
import { setDownAtFeet } from '../../settlers/atomics/effects/goods/piles.js';
import { releaseHaulingCart, releaseTradeShip } from '../../vehicles/hauling-cart.js';
import { syncWorkFlagToJob } from '../work-flag.js';

/**
 * Take up `jobType`: retire what the old trade owned - its errands, its auto-combat state, and the gear the
 * new trade may not wear - and stamp the new trade's defaults. The single home of "this settler's trade
 * changed", so no caller can apply half of it. Cancelling the settler's action, route and player order, and
 * setting or dropping the workplace binding, stay the calling path's own steps.
 */
export function applyTradeChange(world: World, ctx: SystemContext, e: Entity, jobType: number): void {
  // A script may fix a unit's trade (`MISSIONS.md`, behaviour bit 6). It holds against every player order
  // and drill, but a soldier taking the soldier's trade again keeps it.
  const soldierAgain = isSoldier(world, ctx.content, e) && isSoldierJob(ctx.content, jobType);
  if (hasMissionBehaviour(world, e, MISSION_BEHAVIOUR.JOB_LOCKED) && !soldierAgain) return;
  const anchor = fighterAnchorOf(world, ctx, e);
  const tradeChanged = world.get(e, Settler).jobType !== jobType;
  if (tradeChanged) releaseTradeVehicles(world, ctx, e);
  rememberCurrentJob(world, e, jobType);
  setSettlerJob(world, e, jobType);
  retireTradeState(world, ctx, e, jobType, anchor, tradeChanged);
}

/**
 * A soldier played as another class than before, his trade unchanged: what the class he leaves owned
 * goes as on a trade change, and he takes the stance of his trade again where he stood. The weapon
 * itself is the caller's to set.
 */
export function applyRearm(world: World, ctx: SystemContext, e: Entity): void {
  const jobType = world.get(e, Settler).jobType;
  if (jobType === null) return;
  const anchor = fighterAnchorOf(world, ctx, e);
  releaseTradeVehicles(world, ctx, e);
  retireTradeState(world, ctx, e, jobType, anchor, true);
  notePlayedJobChange(world, e);
}

/** The anchor a fighter holds, which a fighter of the new trade keeps. */
function fighterAnchorOf(world: World, ctx: SystemContext, e: Entity): NodeId | null {
  return isFighter(world, ctx.content, e) ? (world.tryGet(e, Stance)?.anchorCell ?? null) : null;
}

/** What only the old trade rode: the carrier's cart and a trader's pinned ship. */
function releaseTradeVehicles(world: World, ctx: SystemContext, e: Entity): void {
  releaseHaulingCart(world, ctx, e);
  releaseTradeShip(world, e);
}

/** Retire the errands and combat state of the trade `e` was played as, and stamp `jobType`'s defaults. */
function retireTradeState(
  world: World,
  ctx: SystemContext,
  e: Entity,
  jobType: number,
  fighterAnchor: NodeId | null,
  tradeChanged: boolean,
): void {
  world.remove(e, TrainingOrder); // a trade change calls off a drill errand
  world.remove(e, GraduateWait); // and a school wait: the trade it was trained for is gone
  world.remove(e, NeedOrder); // and any need the player ordered the old trade to answer
  world.remove(e, NoRegeneration); // regeneration goes back to allowed, as the original re-sets its flag
  world.remove(e, ExploreOrder); // a settler that is no longer a scout stops sweeping
  world.remove(e, OpenChestOrder); // and the new trade may not open the chest it was walking to
  world.remove(e, ClaimAnimalOrder); // nor claim the animal it was following
  if (isFighterJob(ctx.content, jobType)) shedToolOnEnlist(world, ctx, e);
  world.remove(e, SiteAssignment);
  // The site must stop counting the abandoned fetch as inbound; the planner's tally re-seeds from live
  // components each tick.
  world.remove(e, SupplyRun);
  world.remove(e, PickupClaim); // and its source stops holding a unit for the abandoned pickup
  world.remove(e, Engagement); // drop any auto-combat state; the new trade re-decides its stance
  world.remove(e, Unloaded);
  world.remove(e, AttackOrder);
  world.remove(e, Fleeing);
  world.remove(e, HuntRest);
  world.remove(e, HuntFocus);
  world.remove(e, GameTrail);
  world.remove(e, GameBar);
  world.remove(e, HarvestFocus); // the node being taken up belongs to the old trade's search
  // Owned-only, like the spawn stamp: an unowned settler keeps its content-relation combat behavior and
  // carries no Stance at all, so a neutral settler must not gain one here.
  if (world.has(e, Owner)) {
    stampDefaultStance(world, ctx.content, e);
    // A fighter taking up another class's weapon at a store keeps its place; a new fighter takes this one.
    if (fighterAnchor !== null && isFighterJob(ctx.content, jobType))
      moveAnchor(world, ctx.content, e, fighterAnchor);
    else anchorAtFeet(world, ctx, e);
  }
  // Leaving the fighter trades sheds the weapon and armour slots and the combat Armor tier: a man of
  // another trade fights with what his trade binds.
  if (!isFighterJob(ctx.content, jobType)) {
    world.remove(e, Armor);
    shedSlotGood(world, ctx, e, 'weapon', 'hands');
    shedSlotGood(world, ctx, e, 'armor', 'hands');
    callOffErrand(world, e, ({ group }) => group === 'weapon' || group === 'armor');
    world.remove(e, AssistantRecruit); // leaving the fighter band cancels the assistant's booking
  }
  if (!isSoldierJob(ctx.content, jobType)) shedSoldierGoods(world, ctx, e);
  else packBag(world, ctx, e); // a new soldier's bag packs what only a soldier's may
  syncWorkFlagToJob(world, ctx, e, jobType);
  // The counters name the old trade's goods; a re-order into the same trade keeps them.
  if (tradeChanged) {
    world.remove(e, ProductionCounters);
    world.remove(e, PriestTasks);
  }
}

/** A profession already practised by this settler remains available after retraining. */
function rememberCurrentJob(world: World, e: Entity, nextJob: number): void {
  const current = world.get(e, Settler).jobType;
  if (
    current === null ||
    current === nextJob ||
    world.get(e, SettlerProgress).learned?.job.includes(current) === true
  )
    return;
  const progress = world.mut(e, SettlerProgress);
  progress.learned ??= { job: [], good: [] };
  progress.learned.job.push(current);
  noteSettlerProgress(world, e);
}

/**
 * Authored: a fighter keeps no tool, since a tool aids only production work. Entering a soldier or hero
 * trade empties the slot and calls off a tool-slot equip errand in flight. The freed unit goes straight to
 * the ground - a recruit marches off rather than running the tool to a store first.
 */
function shedToolOnEnlist(world: World, ctx: MapContext, e: Entity): void {
  const order = world.tryGet(e, EquipOrder);
  if (order !== undefined && order.group === 'tool') world.remove(e, EquipOrder);
  shedSlotGood(world, ctx, e, 'tool', 'ground');
}

/**
 * Empty one equipment slot the settler's new trade may not use, without swallowing the good. A nearly spent
 * unit is destroyed, as is one on a positionless settler. Any other lands per `into`, the two halves of
 * the authored rule "a store if the economy can manage it, the ground otherwise":
 *
 *  - `hands`: free or same-good hands take it and the delivery drive banks it; anything the hands cannot
 *    take falls to the tile for a porter;
 *  - `ground`: straight to the tile, whatever the hands hold.
 */
function shedSlotGood(
  world: World,
  ctx: MapContext,
  e: Entity,
  group: 'tool' | 'weapon' | 'armor',
  into: 'hands' | 'ground',
): void {
  const equipment = world.tryGet(e, Equipment);
  const worn = equipment?.[group];
  if (equipment === undefined || worn == null) return;
  const eq = world.mut(e, Equipment);
  eq[group] = null;
  const held = world.tryGet(e, Carrying);
  const handsTake = into === 'hands' && (held === undefined || held.goodType === worn.goodType);
  if (handsTake && unitCarriedOff(ctx.content, worn) !== null) {
    addCarry(world, e, worn.goodType, 1, worn.degreeOfUse);
    return;
  }
  setDownOrDiscard(world, ctx, e, worn);
}

/** Call off an errand the assistant sent `e` on for gear his new trade may not hold (`forbidden`). A player's
 *  errand stays: the drive checks its trade again as each queued intent comes up. */
function callOffErrand(
  world: World,
  e: Entity,
  forbidden: (order: Pick<EquipOrderIntent, 'group' | 'goodType'>) => boolean,
): void {
  const order = world.tryGet(e, EquipOrder);
  if (order !== undefined && order.issuer !== 'player' && forbidden(order)) world.remove(e, EquipOrder);
}

/** Set each unit a slot carried down at `e`'s feet; one nearly spent, or any without a position to lie at, is
 *  lost and counted consumed. */
function setDownOrDiscard(world: World, ctx: MapContext, e: Entity, slot: EquipmentSlot): void {
  for (const unit of unitsAt(slot)) {
    if (outlastsBearer(ctx.content, unit) && world.has(e, Position)) setDownAtFeet(world, e, unit);
    else recordGearDiscarded(world, ownerOf(world, e), unit.goodType);
  }
}

/**
 * Our rule: a man leaving the soldier's trade sets down every carried good kept to soldiers (the food, loose or
 * in his provisions) and calls off an errand fetching one. The mead and spices of his provisions stay in his
 * bag, a place each while it has one. A unit set down goes to the ground where he stands, and a nearly spent
 * one is destroyed, as with any gear the new trade may not hold.
 */
function shedSoldierGoods(world: World, ctx: SystemContext, e: Entity): void {
  const goods = contentIndex(ctx.content).goods;
  const soldierOnly = (goodType: number | null): boolean =>
    goodType !== null && goods.get(goodType)?.equip?.soldierOnly === true;
  callOffErrand(world, e, ({ goodType }) => soldierOnly(goodType));
  const misc = world.tryGet(e, Equipment)?.misc;
  if (misc === undefined) return;
  for (let slot = 0; slot < misc.length; slot++) {
    const held = misc[slot];
    if (held == null || !soldierOnly(held.goodType)) continue;
    writeEquipSlot(world, e, 'misc', slot, null);
    for (const unit of unitsAt(held)) {
      const place = soldierOnly(unit.goodType) ? -1 : world.get(e, Equipment).misc.indexOf(null);
      if (place >= 0) writeEquipSlot(world, e, 'misc', place, unit);
      else setDownOrDiscard(world, ctx, e, unit);
    }
  }
}
