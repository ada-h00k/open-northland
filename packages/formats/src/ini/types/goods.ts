import {
  type GoodAtomics,
  type GoodClassification,
  type GoodGathering,
  GoodRecord,
} from '@open-northland/data';
import type { RuleSection } from '../grammar.js';
import { makeSource, requireTypeId, type SourceRef, slug, tallyIds } from '../ir-fields.js';
import { getInt, getIntRows, getIntValues, getStr } from '../props.js';

/** The good rows name none of this. Holy oil and crockery hold values observed in the original. Our balance:
 *  crockery's use on a child, and furniture, whose 1000 points house one extra family (`furnishedFamilies`)
 *  and wear out in about half an hour of its sleeps and meals. */
const HOME_QUALITY_BY_GOOD_ID = {
  holy_oil: {
    effect: 'piety',
    deliveryValue: 1000,
    capacity: 5000,
    useCost: 3,
    fetchBelow: 3000,
    minimumHomeLevel: 2,
  },
  crockery: {
    effect: 'cooking',
    deliveryValue: 100,
    capacity: 500,
    useCost: 10,
    fetchBelow: 100,
    minimumHomeLevel: 0,
  },
  furniture: {
    effect: 'lodging',
    deliveryValue: 1000,
    minimumHomeLevel: 0,
    wear: { child: 200, sleep: 100, meal: 100 },
  },
} as const;

export function extractGoods(sections: readonly RuleSection[], src: SourceRef): GoodRecord[] {
  const goods: GoodRecord[] = [];
  for (const sec of sections) {
    if (sec.name !== 'goodtype') continue;
    const typeId = requireTypeId(sec, 'goodtype', src);
    const name = getStr(sec, 'name');
    const id = name ? slug(name) : `good_${typeId}`;
    const gathering = extractGoodGathering(sec);
    goods.push(
      GoodRecord.parse({
        typeId,
        id,
        name,
        atomics: extractGoodAtomics(sec),
        productionInputs: extractProductionInputs(sec),
        ...tribeProductionInputsOf(sec),
        classification: extractGoodClassification(sec),
        homeQuality: HOME_QUALITY_BY_GOOD_ID[id as keyof typeof HOME_QUALITY_BY_GOOD_ID],
        landscapeType: getInt(sec, 'landscapetype'),
        ...(gathering ? { gathering } : {}),
        source: makeSource(src, 'goodtype'),
      }),
    );
  }
  return goods;
}

function extractProductionInputs(sec: RuleSection): { goodType: number; amount: number }[] {
  return tallyIds(getIntValues(sec, 'productionInputGoods'));
}

/** `tribeProductionInputGoods <tribe> <goods...>` rows, a tribe and at least one input each. */
function tribeProductionInputsOf(sec: RuleSection): Pick<GoodRecord, 'tribeProductionInputs'> {
  const rows = getIntRows(sec, 'tribeProductionInputGoods', (length) => length >= 2);
  if (rows.length === 0) return {};
  return {
    tribeProductionInputs: rows.flatMap(([tribe, ...goods]) =>
      tribe === undefined ? [] : [{ tribe, inputs: tallyIds(goods) }],
    ),
  };
}

function extractGoodClassification(sec: RuleSection): GoodClassification {
  return {
    producedOnMap: getInt(sec, 'isProducedOnMapFlag') === 1,
    producedInHouse: getInt(sec, 'isProducedInHouseFlag') === 1,
    inputGood: getInt(sec, 'isInputGoodFlag') === 1,
  };
}

function extractGoodAtomics(sec: RuleSection): GoodAtomics {
  const atomics: {
    harvest?: number;
    cultivate?: number;
    plant?: number;
    produce?: number;
  } = {};
  const harvest = getInt(sec, 'atomicForHarvesting');
  const cultivate = getInt(sec, 'atomicForCultivating');
  const plant = getInt(sec, 'atomicForPlanting');
  const produce = getInt(sec, 'atomicForProduction');
  if (harvest !== undefined) atomics.harvest = harvest;
  if (cultivate !== undefined) atomics.cultivate = cultivate;
  if (plant !== undefined) atomics.plant = plant;
  if (produce !== undefined) atomics.produce = produce;
  return atomics;
}

/** A partial chain is kept as-is: an absent lane is a faithful `undefined`, not a guessed default. */
function extractGoodGathering(sec: RuleSection): GoodGathering | undefined {
  const harvest = getInt(sec, 'landscapeToHarvest');
  const pickup = getInt(sec, 'landscapeToPickup');
  const store = getInt(sec, 'landscapeToStore');
  if (harvest === undefined && pickup === undefined && store === undefined) return undefined;
  const gathering: {
    harvest?: number;
    pickup?: number;
    store?: number;
    bioLandscape: boolean;
    yieldPerNode: number;
    depositSize: number;
    depositLevels: number;
  } = {
    bioLandscape: getInt(sec, 'isBioLandscapeFlag') === 1,
    // The `goodtype` record carries none of these three, so the spawn site supplies the real values.
    yieldPerNode: 0,
    depositSize: 0,
    depositLevels: 0,
  };
  if (harvest !== undefined) gathering.harvest = harvest;
  if (pickup !== undefined) gathering.pickup = pickup;
  if (store !== undefined) gathering.store = store;
  return gathering;
}
