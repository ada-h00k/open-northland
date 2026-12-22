import {
  Crop,
  type CurrentAtomic,
  clearNeedOrder,
  DeferredOrder,
  ErectSignpostOrder,
  FROST_AFTER_THAW,
  Frost,
  ownerOf,
  recordGoods,
  recordWorkerOutput,
  spendProductionCount,
} from '../../../../components/index.js';
import { assertNever } from '../../../../core/brand.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { openChest } from '../../../chests/index.js';
import type { SystemContext } from '../../../context.js';
import { advanceConstructionLabor, trainBySwing } from '../../../economy/construction.js';
import { applySow, applyWater } from '../../../economy/fields.js';
import { repairStructure } from '../../../economy/repair.js';
import { slowedStrokes, strokeWearsTool } from '../../../economy/work-slowdown.js';
import { wearWornTool } from '../../../equipment/index.js';
import { drinkSip, seasonMeal } from '../../../lifecycle/needs/index.js';
import {
  grantCarryExperience,
  grantProfessionExperience,
  grantWorkExperience,
  WHOLE_WORK,
} from '../../../progression/index.js';
import { isStrokeCountedAtomic, trySettlerIdentity } from '../../../readviews/index.js';
import { erectSignpost } from '../../../signposts/index.js';
import {
  fetchFromTradeShip,
  loadTraderHold,
  stowIntoTradeShip,
  unloadTraderHold,
} from '../../../trade/index.js';
import {
  beginCartLift,
  fetchFromHaulingCart,
  loadHaulingCart,
  parkHaulingCart,
  stowIntoHaulingCart,
  unloadHaulingCart,
} from '../../../vehicles/hauling-cart.js';
import { serveCoinDrillRepetition } from '../../drives/coin-drill-coins.js';
import { serveDrillRepetition } from '../../drives/training.js';
import {
  dropCarriedLoad,
  equipFromStore,
  harvestFromNode,
  harvestStrokesPerUnit,
  harvestWorkShare,
  loadVehicleHold,
  PICKUP_STROKES_PER_UNIT,
  pickupBend,
  pileupIntoStore,
  recordHarvestPace,
  strokesLanded,
  unequipWornGood,
  unloadVehicleHold,
} from './goods/index.js';

type CompletedAtomic = Pick<
  NonNullable<(typeof CurrentAtomic)['__value']>,
  'atomicId' | 'duration' | 'clipTicks' | 'effect'
>;

/** Apply a completed atomic's effect. Returns the units a `harvest` swing extracted or a `pickup` has still
 *  to lift, undefined otherwise. */
export function applyEffect(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  atomic: CompletedAtomic,
): number | undefined {
  const effect = atomic.effect;
  switch (effect.kind) {
    // Original behavior: a split-up or transform clip is one stroke of the worker's per-unit count and
    // wears the tool; a pickup clip takes a unit outright. Each unit it frees spends one of the gatherer's
    // own counter for the good, and the stroke that frees them counts as one work toward the unlocks. The
    // work slowdown multiplies the strokes and wears the tool on one in N of them.
    case 'harvest': {
      const identity = trySettlerIdentity(world, ctx.content, settler);
      const strokeCounted =
        identity !== undefined && isStrokeCountedAtomic(ctx.content, identity, atomic.atomicId);
      const strokes = strokeCounted
        ? harvestStrokesPerUnit(world, ctx, settler, effect.goodType)
        : PICKUP_STROKES_PER_UNIT;
      // Read before the stroke: the reap that completes a field removes it.
      const field = world.has(effect.resource, Crop);
      const units = harvestFromNode(
        world,
        ctx,
        settler,
        effect.resource,
        effect.goodType,
        slowedStrokes(world, strokes),
      );
      // Read before the wear: the stroke that breaks the tool was still struck with it.
      if (strokeCounted && units > 0) recordHarvestPace(world, ctx, settler, effect.goodType, strokes);
      if (strokeCounted && strokeWearsTool(world, strokesLanded(world, effect.resource))) {
        wearWornTool(world, ctx, settler);
      }
      if (units > 0) {
        // A field's time goes to sowing and watering, so its reap trains whole; other strokes train each.
        const share =
          strokeCounted && !field
            ? harvestWorkShare(world, ctx, settler, effect.goodType, strokes)
            : WHOLE_WORK;
        grantWorkExperience(world, ctx, settler, effect.goodType, 1, share);
        spendProductionCount(world, settler, effect.goodType, units);
        recordGoods(world, ownerOf(world, settler), 'goodsProduced', effect.goodType, units);
        recordWorkerOutput(world, settler, ctx.tick, effect.goodType, units);
      }
      return units;
    }
    // Fishing owns its multi-clip state machine in the executor; it never reaches the generic applier.
    case 'fish':
      return;
    // The clip plays for its own sake: nothing lands, nothing wears (`stroke-cadence.ts`).
    case 'harvestFollowThrough':
      return;
    // A parked order takes the settler at the bend's end, so only an unparked one bends again.
    case 'pickup':
      return pickupBend(
        world,
        ctx,
        settler,
        effect.from,
        effect.goodType,
        effect.amount,
        !world.has(settler, DeferredOrder),
      );
    case 'pileup':
      if (pileupIntoStore(world, ctx, settler, effect.store) > 0) grantCarryExperience(world, ctx, settler);
      return;
    case 'tradeLoad':
      loadTraderHold(world, ctx, settler, effect.from, effect.goodType);
      return;
    case 'tradeUnload':
      unloadTraderHold(world, ctx, settler, effect.store, effect.goodType);
      return;
    case 'tradeShipStow':
      stowIntoTradeShip(world, ctx, settler, effect.vehicle, effect.goodType);
      return;
    case 'tradeShipFetch':
      fetchFromTradeShip(world, ctx, settler, effect.vehicle, effect.goodType);
      return;
    case 'haulLoad':
      loadHaulingCart(world, ctx, settler, effect.from, effect.goodType);
      return;
    case 'haulUnload':
      if (unloadHaulingCart(world, ctx, settler, effect.store, effect.goodType))
        grantCarryExperience(world, ctx, settler);
      return;
    case 'cartHalt':
      if (effect.lift === null) parkHaulingCart(world, ctx, settler);
      else beginCartLift(world, ctx, settler, { ...effect.lift });
      return;
    case 'cartStow':
      stowIntoHaulingCart(world, ctx.content, settler, effect.vehicle);
      return;
    case 'cartFetch':
      fetchFromHaulingCart(world, ctx.content, settler, effect.vehicle, effect.goodType);
      return;
    case 'vehicleLoad':
      if (loadVehicleHold(world, ctx, settler, effect.vehicle)) grantCarryExperience(world, ctx, settler);
      return;
    case 'vehicleUnload':
      unloadVehicleHold(world, ctx, settler, effect.vehicle, effect.goodType);
      return;
    // The serving left its source as the clip began, and the clip's own event frames fed the eater; every
    // meal takes a pinch of carried spices.
    case 'eat':
    case 'forage':
      seasonMeal(world, ctx, settler);
      clearNeedOrder(world, settler, 'hunger');
      return;
    case 'drink':
      drinkSip(world, ctx, settler, effect.slot, effect.goodType);
      return;
    case 'exercise':
      serveDrillRepetition(world, ctx, settler, atomic.duration);
      return;
    case 'coinDrill':
      serveCoinDrillRepetition(world, ctx, settler, atomic.duration);
      return;
    case 'erectSignpost': {
      world.remove(settler, ErectSignpostOrder);
      const terrain = ctx.terrain;
      const player = ownerOf(world, settler);
      if (terrain === undefined || player === undefined) return;
      erectSignpost(world, ctx, terrain, terrain.nodeAt(effect.x, effect.y), player);
      return;
    }
    case 'openChest':
      openChest(world, ctx, settler, effect.chest);
      return;
    // A swing wears the tool whether or not it installed anything, after the tool counted for it; only an
    // installing swing trains.
    case 'construct': {
      const steps = advanceConstructionLabor(world, ctx, effect.site, settler);
      wearWornTool(world, ctx, settler);
      // At the clip's own length: a stroke teaches the same at any pace of work.
      const swingTicks = atomic.clipTicks ?? atomic.duration;
      if (steps > 0) trainBySwing(world, ctx, settler, effect.site, steps, swingTicks);
      return;
    }
    case 'repair': {
      const repaired = repairStructure(world, ctx, effect.site, settler);
      wearWornTool(world, ctx, settler);
      if (repaired) grantProfessionExperience(world, ctx, settler);
      return;
    }
    case 'sow':
      applySow(world, ctx, effect);
      return;
    // Watering wears the tool and trains nothing; sowing does neither.
    case 'water':
      wearWornTool(world, ctx, settler);
      applyWater(world, effect.crop);
      return;
    // The wares were already banked at the clip's own frames; what lands here is the breeder's
    // experience, the clip's `GET_EXPERIENCE` frame.
    case 'slay':
      grantWorkExperience(world, ctx, settler, effect.species, 1);
      return;
    case 'drop':
      dropCarriedLoad(world, ctx, settler);
      return;
    case 'equip':
      equipFromStore(world, ctx, settler, effect.from, effect.goodType, effect.group, effect.slot);
      return;
    case 'unequip':
      unequipWornGood(world, ctx, settler, effect.group, effect.slot, effect.sink);
      return;
    // The bars these serve were paid out frame by frame from the clip's own events; finishing the clip is
    // what answers a player's need order.
    case 'sleep':
      clearNeedOrder(world, settler, 'fatigue');
      return;
    case 'pray':
      clearNeedOrder(world, settler, 'piety');
      return;
    case 'frozen':
      world.add(settler, Frost, { amount: FROST_AFTER_THAW, tick: ctx.tick });
      return;
    // Nothing lands on completion: movement belongs to the navigation layer, an `attack` already landed at
    // its hit frame, and crafting cycles advance from the workplace, never from a worker's atomic.
    case 'move':
    case 'idle':
    case 'stunned':
    case 'attack':
    case 'produce':
      return;
    default:
      assertNever(effect);
  }
}
