// Worn-equipment effects and wear - a leaf module (imports only components/core/stores/readviews) so movement,
// production, and the settler drives can all read worn bonuses and spend items without an import cycle.

export {
  type CarriedDraught,
  draughtFor,
  spendSip,
  startMending,
  woundBearer,
} from './draughts.js';
export {
  BARE_HANDS_WORK_FACTOR_PCT,
  carriedGoodWith,
  carriedStepPenaltyPct,
  carriedStepTicksSaved,
  type DealtBlow,
  damageDealtBy,
  damageTakenBy,
  frostOnHitPctOf,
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
  foldFormedGoods,
  formCarriedGoods,
  formingPlaceIn,
  formsInBag,
  formWithHeldPart,
  isCarriedOff,
  unitSetDownFrom,
} from './forming.js';
export { applyEquipWear, isWornAtMost, wearStepOf, wearWornBoots, wearWornTool } from './wear.js';
