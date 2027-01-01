import {
  Carrying,
  type CurrentAtomic,
  clearNeedOrder,
  DeferredOrder,
  ErectSignpostOrder,
  FROST_AFTER_THAW,
  Frost,
  OpenChestOrder,
  ownerOf,
  Palisade,
} from '../../../../components/index.js';
import { assertNever } from '../../../../core/brand.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { openChest } from '../../../chests/index.js';
import type { SystemContext } from '../../../context.js';
import { advanceConstructionLabor, trainBySwing } from '../../../economy/construction.js';
import { applySow, applyWater } from '../../../economy/fields.js';
import { repairStructure } from '../../../economy/repair.js';
import { wearWornTool } from '../../../equipment/index.js';
import { drinkSip, seasonMeal } from '../../../lifecycle/needs/index.js';
import { finishBlessing, finishBurning, learnFromOil } from '../../../lifecycle/temple/index.js';
import { strikeMarketDeal } from '../../../market/index.js';
import {
  grantCarryExperience,
  grantProfessionExperience,
  grantWorkExperience,
  learnFromSignpost,
  settleHands,
} from '../../../progression/index.js';
import { isTrader } from '../../../readviews/jobs.js';
import { erectSignpost } from '../../../signposts/index.js';
import {
  fetchFromTradeShip,
  loadTraderHold,
  stowIntoTradeShip,
  tradeHandsUnits,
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
import { workGameSign } from '../../../wildlife/house-game.js';
import { serveCoinDrillRepetition } from '../../drives/coin-drill-coins.js';
import { serveDrillRepetition } from '../../drives/training.js';
import {
  dropCarriedLoad,
  equipFromStore,
  landHarvestStroke,
  loadVehicleHold,
  pickupBend,
  pileupIntoStore,
  unequipWornGood,
  unloadVehicleHold,
} from './goods/index.js';

type CompletedAtomic = Pick<
  NonNullable<(typeof CurrentAtomic)['__value']>,
  'atomicId' | 'duration' | 'clipTicks' | 'effect'
>;

/** Apply a completed atomic's effect. Returns the units a `harvest` swing extracted or a `pickup` has still
 *  to lift, or the clips a `track` has still to play, undefined otherwise. */
export function applyEffect(
  world: World,
  ctx: SystemContext,
  settler: Entity,
  atomic: CompletedAtomic,
): number | undefined {
  const effect = atomic.effect;
  switch (effect.kind) {
    case 'harvest':
      return landHarvestStroke(world, ctx, settler, effect, atomic.atomicId);
    case 'track':
      return workGameSign(world, ctx, settler);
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
        effect.opened,
      );
    case 'pileup': {
      const load = world.tryGet(settler, Carrying);
      const held = load?.amount ?? 0;
      const goodType = load?.goodType;
      if (pileupIntoStore(world, ctx, settler, effect.store) <= 0 || goodType === undefined) return;
      settleHands(world, ctx, settler, held);
      grantCarryExperience(world, ctx, settler);
      learnFromOil(world, ctx, settler, effect.store, goodType);
      return;
    }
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
    // A carrier's trip to his cart was settled as he lifted the load ({@link loadHaulingCart}).
    case 'cartStow': {
      const held = world.tryGet(settler, Carrying)?.amount ?? 0;
      stowIntoHaulingCart(world, ctx.content, settler, effect.vehicle);
      if (isTrader(world, ctx.content, settler)) settleHands(world, ctx, settler, held);
      return;
    }
    case 'cartFetch': {
      const hands = tradeHandsUnits(world, ctx, settler);
      fetchFromHaulingCart(world, ctx.content, settler, effect.vehicle, effect.goodType, hands);
      return;
    }
    case 'vehicleLoad': {
      const held = world.tryGet(settler, Carrying)?.amount ?? 0;
      if (!loadVehicleHold(world, ctx, settler, effect.vehicle)) return;
      settleHands(world, ctx, settler, held);
      grantCarryExperience(world, ctx, settler);
      return;
    }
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
      serveDrillRepetition(world, settler, atomic.duration);
      return;
    case 'coinDrill':
      serveCoinDrillRepetition(world, ctx, settler, atomic.duration);
      return;
    case 'marketDeal':
      strikeMarketDeal(world, ctx, settler, 'alone');
      return;
    case 'erectSignpost': {
      world.remove(settler, ErectSignpostOrder);
      const terrain = ctx.terrain;
      const player = ownerOf(world, settler);
      if (terrain === undefined || player === undefined) return;
      const post = erectSignpost(world, ctx, terrain, terrain.nodeAt(effect.x, effect.y), player);
      if (post !== null) learnFromSignpost(world, ctx, settler);
      return;
    }
    case 'openChest':
      world.remove(settler, OpenChestOrder);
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
      // A wall mends by its own amount a strike, whatever the builder holds.
      if (repaired) grantProfessionExperience(world, ctx, settler, !world.has(effect.site, Palisade));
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
    case 'bless':
      finishBlessing(world, ctx, settler);
      return;
    case 'burnForGrace':
      finishBurning(world, ctx, settler, effect.temple);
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
    case 'shocked':
    case 'attack':
    case 'produce':
      return;
    default:
      assertNever(effect);
  }
}
