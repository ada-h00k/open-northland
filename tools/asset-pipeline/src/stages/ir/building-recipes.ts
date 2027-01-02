import {
  BUILDING_KIND,
  BuildingType,
  DEFAULT_RECIPE_TICKS,
  type GoodQuantity,
  GoodRecord,
  hasFieldFarmAtomics,
  type TribeRecord,
} from '@open-northland/data';
import { vehicleHouseByGood } from '@open-northland/formats/ini';

/**
 * Stamps `vehicleHouse` onto each good whose `logicdefines.inc` partner is a `vehicle`-kind house in
 * the set, so the pairing only names a house the set carries. A good the pack adds, which those defines do
 * not know, pairs with the vehicle house of its own name. Every other good is returned as is.
 */
export function pairVehicleGoods(
  goods: readonly GoodRecord[],
  buildings: readonly BuildingType[],
): GoodRecord[] {
  const yards = buildings.filter((b) => b.kind === BUILDING_KIND.vehicle && b.vehicleType !== undefined);
  const vehicleHouses = new Set(yards.map((b) => b.typeId));
  const houseByGood = vehicleHouseByGood();
  return goods.map((g) => {
    const house = houseByGood.get(g.typeId) ?? yards.find((b) => b.id === g.id)?.typeId;
    if (house === undefined || !vehicleHouses.has(house)) return g;
    return GoodRecord.parse({ ...g, vehicleHouse: house });
  });
}

/**
 * Materializes each producing building's `recipes` from its `produces` list, taking each recipe's inputs
 * from the output good's own `productionInputs`, which is the only place the source carries them. Inputs
 * are sorted by `goodType` so the result never depends on source order. A building that already carries
 * recipes, that produces only field-farmed goods, or that refills its own stock, is returned unchanged.
 *
 * A building whose worker jobs enable goods (`tribetypes.ini` `jobEnablesGood`) makes only those: the
 * original offers a worker the house's production list restricted to what its job enables, which leaves
 * the animal farm breeding sheep and cattle while its wool, leather and meat come from the slaughter
 * clip. A house whose workers enable nothing keeps its whole list.
 *
 * A good with tribe inputs (`tribeProductionInputs`) gets a nation recipe per distinct input list beside
 * its shared one, naming the nations it serves.
 */
export function fillBuildingRecipes(
  buildings: readonly BuildingType[],
  goods: readonly GoodRecord[],
  tribes: readonly TribeRecord[],
): BuildingType[] {
  const goodById = new Map<number, GoodRecord>();
  for (const g of goods) goodById.set(g.typeId, g);
  const enabledByJob = goodsEnabledByJob(tribes);

  return buildings.map((b) => {
    if (b.recipes.length > 0 || b.produces.length === 0 || b.refillsOwnStock) return b;

    const enabled = new Set(b.workers.flatMap((w) => [...(enabledByJob.get(w.jobType) ?? [])]));
    const amounts = new Map<number, number>(); // distinct product → logicproduction multiplicity
    for (const outputGood of b.produces) {
      const good = goodById.get(outputGood);
      if (good !== undefined && hasFieldFarmAtomics(good)) continue;
      if (enabled.size > 0 && !enabled.has(outputGood)) continue;
      amounts.set(outputGood, (amounts.get(outputGood) ?? 0) + 1);
    }
    // Every declared output was field-grown or left to another job → not a recipe workplace.
    if (amounts.size === 0) return b;

    const recipe = (goodType: number, amount: number, inputs: readonly GoodQuantity[]) => ({
      inputs: [...inputs].sort((x, y) => x.goodType - y.goodType).map((i) => ({ ...i })),
      outputs: [{ goodType, amount }],
      ticks: DEFAULT_RECIPE_TICKS,
    });
    const recipes = [...amounts].map(([goodType, amount]) =>
      recipe(goodType, amount, goodById.get(goodType)?.productionInputs ?? []),
    );
    const nationRecipes = [...amounts].flatMap(([goodType, amount]) =>
      tribeRecipeInputs(goodById.get(goodType)).map(({ inputs, tribes }) => ({
        nations: [...tribes].sort((x, y) => x - y),
        recipe: recipe(goodType, amount, inputs),
      })),
    );
    return BuildingType.parse({
      ...b,
      recipes,
      ...(nationRecipes.length === 0 ? {} : { nationRecipes }),
    });
  });
}

/** A good's tribe inputs grouped by input list, in the order each list first appears. */
function tribeRecipeInputs(
  good: GoodRecord | undefined,
): { readonly inputs: readonly GoodQuantity[]; readonly tribes: readonly number[] }[] {
  const byInputs = new Map<string, { inputs: readonly GoodQuantity[]; tribes: number[] }>();
  for (const { tribe, inputs } of good?.tribeProductionInputs ?? []) {
    const key = JSON.stringify([...inputs].sort((x, y) => x.goodType - y.goodType));
    const entry = byInputs.get(key);
    if (entry === undefined) byInputs.set(key, { inputs, tribes: [tribe] });
    else entry.tribes.push(tribe);
  }
  return [...byInputs.values()];
}

/** Job type → the goods its `jobEnablesGood` edges unlock, unioned over every tribe. */
function goodsEnabledByJob(tribes: readonly TribeRecord[]): ReadonlyMap<number, ReadonlySet<number>> {
  const byJob = new Map<number, Set<number>>();
  for (const tribe of tribes) {
    for (const edge of tribe.jobEnables) {
      if (edge.kind !== 'good') continue;
      let goods = byJob.get(edge.jobType);
      if (goods === undefined) {
        goods = new Set<number>();
        byJob.set(edge.jobType, goods);
      }
      goods.add(edge.targetId);
    }
  }
  return byJob;
}
