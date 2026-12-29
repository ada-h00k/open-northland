import type { HudModel } from '@open-northland/render';
import { systems } from '@open-northland/sim';

/**
 * The top bar's stock: the seat's goods folded into groups, and the layouts that join groups while the bar
 * has too little room for all of them. Our grouping, keyed by the goods' stable string ids: none exists in
 * `goodtypes.ini`.
 */

export type StockGroupId =
  | 'food'
  | 'mead'
  | 'spice'
  | 'beer'
  | 'crops'
  | 'raw'
  | 'hides'
  | 'building'
  | 'weapons'
  | 'armour'
  | 'equipment'
  | 'coin'
  | 'holy_oil'
  | 'other';

/** The goods a group's breakdown lists, in reading order, one array per column. A listed good the nation
 *  makes shows with nothing on hand too, as a zero; one only others make shows while some is. */
type GoodColumns = readonly (readonly string[])[];

/**
 * Food lists the two edibles the larders slot (`food_simple`, `food_extra`) rather than the dishes: a dish
 * still in its bakery or farm is counted as the edible it leaves as (`EDIBLE_FORM_BY_DISH`), so bread never
 * shows beside the loaf it becomes, and candy never doubles the cake it shares a name with.
 */
const GROUP_GOODS: Readonly<Record<StockGroupId, GoodColumns>> = {
  food: [['food_simple', 'food_extra']],
  mead: [['mead']],
  spice: [['spice']],
  beer: [['beer']],
  crops: [['wheat', 'flour', 'herb']],
  raw: [['wood', 'stone', 'mud', 'iron', 'gold', 'mushroom']],
  hides: [['leather', 'wool']],
  building: [['pillar', 'brick', 'tile', 'ornament']],
  weapons: [
    [
      'sword_short',
      'sword_long',
      'bow_short',
      'bow_long',
      'crossbow',
      'spear_wooden',
      'spear_iron',
      'javelin',
      'throwing_axe',
    ],
  ],
  armour: [['armor_wool', 'armor_leather', 'armor_chain', 'armor_plate']],
  equipment: [['shoes', 'tool_wooden', 'tool_iron', 'parchment', 'crockery', 'furniture']],
  coin: [['coin']],
  holy_oil: [['holy_oil']],
  other: [
    ['potion_heal_big', 'potion_agility', 'potion_berserker', 'balm_heal', 'poison', 'greek_fire'],
    ['amulet_strength', 'amulet_defense', 'amulet_crithit', 'amulet_speed', 'amulet_wanderer'],
  ],
};

/** The group a stocked good outside every list joins, so nothing on hand goes unreported: a potion no longer
 *  brewed, a find from a chest. */
const UNLISTED_GROUP: StockGroupId = 'other';

/** The drinks and spices, each a counter of its own, in the order that picks a nation's one: the first it
 *  makes always shows, any other only while some is on hand. */
export const DRINK_GROUPS = ['mead', 'spice', 'beer'] as const satisfies readonly StockGroupId[];
export type DrinkGroup = (typeof DRINK_GROUPS)[number];

const isDrinkGroup = (id: string): id is DrinkGroup => DRINK_GROUPS.some((each) => each === id);

/** The groups of one good, which are called as the good is. */
type SoloGroup = DrinkGroup | 'coin' | 'holy_oil';
const SOLO_GROUPS: ReadonlySet<string> = new Set<SoloGroup>([...DRINK_GROUPS, 'coin', 'holy_oil']);
export const isSoloGroup = (id: string): id is SoloGroup => SOLO_GROUPS.has(id);

/** The groups whose goods are watched for a shortage: what people eat and what houses and workshops use up. */
export const WATCHED_GROUPS: readonly StockGroupId[] = ['crops', 'raw', 'hides', 'building'];

/** Working stock and live herds are shown by their buildings; honey runs from the hives without end, so its
 *  count says nothing. */
export const HIDDEN_GOODS: ReadonlySet<string> = new Set([
  'water',
  'honey',
  'game',
  'sheep',
  'cattle',
  'goats',
  'camels',
]);

export const groupGoods = (id: StockGroupId): readonly string[] => GROUP_GOODS[id].flat();

const GROUPS = Object.keys(GROUP_GOODS) as StockGroupId[];
export const LISTED_GOODS: ReadonlySet<string> = new Set(GROUPS.flatMap(groupGoods));

/** A counter's name: a key of the bar's own words, or the one good it counts. */
export type StockName =
  | 'food'
  | 'crops'
  | 'raw'
  | 'hides'
  | 'building'
  | 'materials'
  | 'weapons'
  | 'armour'
  | 'armament'
  | 'equipment'
  | 'other'
  | 'potions'
  | 'belongings'
  | SoloGroup;

/** One counter of the bar: a group, or several joined under the picture of the first. */
export interface StockCounter {
  readonly id: StockGroupId;
  readonly name: StockName;
  readonly members: readonly StockGroupId[];
}

const WIDEST: readonly StockCounter[] = (
  [
    'food',
    'mead',
    'spice',
    'beer',
    'crops',
    'raw',
    'building',
    'hides',
    'weapons',
    'armour',
    'equipment',
    'coin',
    'holy_oil',
    'other',
  ] as const
).map((id) => ({ id, name: id === 'other' ? 'potions' : id, members: [id] }));

interface Join {
  readonly into: StockGroupId;
  readonly takes: readonly StockGroupId[];
  readonly name: StockName;
}

/** What gives way as the room shrinks, each join on top of the ones before it. Food, what a settlement
 *  fails by first, keeps a counter of its own the longest. */
const JOINS: readonly Join[] = [
  { into: 'other', takes: ['coin', 'holy_oil'], name: 'other' },
  { into: 'weapons', takes: ['armour'], name: 'armament' },
  { into: 'raw', takes: ['hides'], name: 'raw' },
  { into: 'equipment', takes: ['other'], name: 'belongings' },
  { into: 'raw', takes: ['building'], name: 'materials' },
  { into: 'food', takes: ['mead', 'spice', 'beer', 'crops'], name: 'food' },
];

function joined(layout: readonly StockCounter[], { into, takes, name }: Join): readonly StockCounter[] {
  const taken = layout.filter(({ id }) => takes.includes(id)).flatMap(({ members }) => members);
  return layout
    .filter(({ id }) => !takes.includes(id))
    .map((counter) =>
      counter.id === into ? { ...counter, name, members: [...counter.members, ...taken] } : counter,
    );
}

function layoutsFrom(widest: readonly StockCounter[]): readonly (readonly StockCounter[])[] {
  const layouts = [widest];
  let layout = widest;
  for (const join of JOINS) {
    layout = joined(layout, join);
    layouts.push(layout);
  }
  return layouts;
}

/** The bar's layouts, from every group on its own to the fewest counters. */
export const STOCK_LAYOUTS = layoutsFrom(WIDEST);

/** What the seat holds, by good id. */
export interface StockTally {
  readonly amounts: ReadonlyMap<string, number>;
  /** The goods on hand no group lists, in the model's ascending-type order. */
  readonly unlisted: readonly string[];
}

/** `goodIdOf` names a stock entry's good; an entry it cannot name is not a good the catalog knows and is
 *  left out. A dish is tallied under the edible it becomes. */
export function tallyStock(
  model: Pick<HudModel, 'stocks'>,
  goodIdOf: (goodType: number) => string | undefined,
): StockTally {
  const amounts = new Map<string, number>();
  for (const { goodType, amount } of model.stocks) {
    const dishId = goodIdOf(goodType);
    if (dishId === undefined) continue;
    const goodId = systems.EDIBLE_FORM_BY_DISH.get(dishId) ?? dishId;
    amounts.set(goodId, (amounts.get(goodId) ?? 0) + amount);
  }
  const unlisted = [...amounts]
    .filter(([goodId, amount]) => !LISTED_GOODS.has(goodId) && !HIDDEN_GOODS.has(goodId) && amount > 0)
    .map(([goodId]) => goodId);
  return { amounts, unlisted };
}

/** The most rows two groups' columns share before a joined counter's breakdown opens another. */
const COLUMN_ROWS = 12;

/** The goods the seat's nations make, by id. */
export type MadeGoods = ReadonlySet<string>;

/** The goods a counter's breakdown lists by column; the unlisted ones go to the shorter column of theirs. */
export function counterColumns(
  { members }: Pick<StockCounter, 'members'>,
  tally: StockTally,
  made: MadeGoods,
): readonly (readonly string[])[] {
  const columns: string[][] = [];
  for (const member of members) {
    const own = GROUP_GOODS[member].map((column) =>
      column.filter((goodId) => made.has(goodId) || amountOf(tally, goodId) > 0),
    );
    if (member === UNLISTED_GROUP) {
      own.reduce((best, column) => (column.length < best.length ? column : best)).push(...tally.unlisted);
    }
    for (const column of own) {
      const last = columns.at(-1);
      if (last !== undefined && last.length + column.length <= COLUMN_ROWS) last.push(...column);
      else columns.push(column);
    }
  }
  return columns;
}

export const amountOf = ({ amounts }: Pick<StockTally, 'amounts'>, goodId: string): number =>
  amounts.get(goodId) ?? 0;

/** What each group holds in all, the unlisted goods within theirs. */
export function groupTotals(tally: StockTally): ReadonlyMap<StockGroupId, number> {
  const sum = (goodIds: readonly string[]): number =>
    goodIds.reduce((total, goodId) => total + amountOf(tally, goodId), 0);
  return new Map(
    GROUPS.map((id) => [id, sum(groupGoods(id)) + (id === UNLISTED_GROUP ? sum(tally.unlisted) : 0)]),
  );
}

/** Whether a counter shows: every one but a drink that is neither the nation's first nor on hand. */
export function counterShown(
  { members }: Pick<StockCounter, 'members'>,
  tally: Pick<StockTally, 'amounts'>,
  made: MadeGoods,
): boolean {
  const [only] = members;
  if (members.length > 1 || only === undefined || !isDrinkGroup(only)) return true;
  return only === DRINK_GROUPS.find((drink) => made.has(drink)) || amountOf(tally, only) > 0;
}
