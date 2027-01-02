// Worn-equipment effects and wear, for movement, production and the settler drives alike. What needs the combat
// layer stays out of this index (`fighter-arms.ts`).

export {
  displacedFrom,
  freshSlot,
  isBundleGood,
  packBag,
  packingPlaceIn,
  packUnit,
  replaceInBag,
  topUpWorn,
  unitCarriedOff,
  unitsPerPlace,
} from './bundle.js';
export { carriedGoodWith } from './carried-good.js';
export {
  type CarriedDraught,
  draughtFor,
  isCarriedMeal,
  mendedHitpoints,
  spendSip,
  startMending,
  woundBearer,
} from './draughts.js';
export {
  ambushOf,
  BARE_HANDS_WORK_FACTOR_PCT,
  boltStrikes,
  type Conductor,
  carriedStepPenaltyPct,
  carriedStepTicksSaved,
  type DealtBlow,
  damageDealtBy,
  damageTakenBy,
  fireOnHitOf,
  frostOnHitPctOf,
  hidesAfterSeconds,
  holdsBodyNeeds,
  isCraftingOperator,
  scaledTakenDamage,
  spendBurningShotUse,
  spendPoisonUse,
  strokeWorkFactorPct,
  toolProductionBonusPct,
  toolWorkFactorPct,
  wornToolBonusPct,
} from './effects.js';
export {
  applyEquipWear,
  isWornAtMost,
  liveUnitAt,
  outlastsBearer,
  wearStepOf,
  wearWornBoots,
  wearWornTool,
} from './wear.js';
