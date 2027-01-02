// The cross-system store and economy model: what a store can hold and prioritizes, what a workplace makes,
// and who staffs it. A leaf module, so every per-system file can import it without creating cycles.

export { markFinishedBarracksCoin, noteBarracksPriorityLifted } from './barracks-coin.js';
export {
  bankedSlot,
  isLoosePile,
  isYardHeap,
  lowestStockedGood,
  MAX_GROUND_STACK,
  slotCapacityFactor,
  slottedGoods,
  stockCapacity,
  UNLIMITED_STOCK_CAPACITY,
} from './capacity.js';
export {
  addUndeliveredConstructionGoods,
  constructionBillCovered,
  constructionBillOf,
  constructionMaterialsPresent,
  constructionTotalUnits,
  deliveredConstructionFraction,
  houseBillOf,
  nationBillsOf,
  neededConstructionGoods,
  razeSalvageOf,
  scaledBill,
  upgradeBillOf,
} from './construction.js';
export { CrewChanges } from './crew-changes.js';
export { accessibleStockAmounts, setAccessibleStockAmount } from './inventory.js';
export { DEAL_UNITS, dealtGoods, marketOf, marketRecipeOf } from './market-recipe.js';
export {
  isWorkplaceOperator,
  operatorCountOf,
  presentOperators,
  presentOperatorsInto,
  type StaffedScratch,
  type WorkplaceOperators,
} from './operators.js';
export { liftStorePriority, markStorePriority } from './priority.js';
export { recipeTablesOf } from './recipe-cost.js';
export { heapReach, type SeatStock } from './seat-stock.js';
export { catchUpSeatStock, openedUnitsHeld, seatStockOf, stockAtBuildings } from './seat-stock-ledger.js';
export { givesWithoutEnd, recordUnstaffedOutput, takeOffShelf } from './self-filled.js';
export {
  buildingRowIsShareableStore,
  canShareStoreWith,
  isShareableStoreType,
  setStoreShared,
  storeSharingSystem,
} from './sharing.js';
export { collectSupplyTally, type SupplyTally } from './supply-tally.js';
export { inputWantedBy, wantedInputsOf } from './wanted-inputs.js';
export {
  buildingProduces,
  buildingRowKeepsPriority,
  buildingWorkerJobs,
  homeTaxGoodOf,
  isCarrierJob,
  isStorageBuildingType,
  isStorehouseType,
  isWorkplaceOutput,
  keepsOwnStock,
  keepsStorePriority,
  mayFetchGoodFrom,
  mergedRecipeOf,
  nationMergedRecipe,
  recipeConsumes,
  recipesByProductOf,
  refillingGoodsOf,
  refillsOwnStock,
  shelvesOpened,
  takesPost,
  workerPostsOf,
  workplaceStocksGood,
  workplaceStoredGoods,
} from './workplace.js';
