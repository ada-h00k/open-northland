import { BUILDING_KIND, type BuildingType } from '@open-northland/data';
import { Building, Stockpile, seatNation, Upgrading } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import {
  buildingTypeByContentId,
  goodTypeByContentId,
  tiersAtOrAbove,
} from '../../../ai-shared/content-lookup.js';
import { homeSettlers } from '../../../ai-shared/home-roster.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../../context.js';
import { isHome } from '../../../family/households.js';
import { typeAllowed } from '../../../progression/index.js';
import { soldierDrillLimitOf } from '../../../readviews/index.js';
import { isServedConstructionSite } from '../../../settlers/targets/index.js';
import { constructionBillOf } from '../../../stores/index.js';
import { femaleDemand } from '../../female-stock.js';
import { homeStockOf } from '../../home-stock.js';
import { flagFishers } from '../../workforce/fisher.js';
import { FOOD_SHORT_UNITS_PER_SETTLER, inFoodChain, storedFoodUnits } from '../../workforce/food.js';
import { BREWERY, DRYING_HOUSE } from '../order/drink-houses.js';
import type { BuildOrderEntry } from '../order/entries.js';
import { OWN_TOP_HOUSES } from '../order/nation-steps.js';
import { towerFocusSite } from '../towers/tower-focus.js';
import { HOUSING_WOMEN_PER_FOOD_SOURCE, housingStage } from './housing.js';

/**
 * Whether the seat's food production is missing (owner ruling: food production comes before the population,
 * the weapons and the joiner): no bakery stands and no fisher fishes, the housing lane's `opening` and
 * `herding` stages. Such a seat gives the first building of each food chain kind it lacks the free site
 * ahead of the towers, a barracks not yet due and the other crafts (`../turns.ts`). Stored food is no
 * signal here: a growing seat eats its store empty while its bakeries run.
 */
export function seatFoodFailing(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): boolean {
  const stage = housingStage(world, ctx, player, owned);
  return stage === 'opening' || stage === 'herding';
}

const FLOUR = 'flour';

/** The flour from which on a hungry seat lacks bakers and their porters rather than grain (authored): the one
 *  bakery's shelf of ten is full and the mill's fills up behind it. */
const UNBAKED_FLOUR_UNITS = 15;

/** Whether the seat goes hungry over flour nobody bakes: less than a meal a mouth in store beside
 *  {@link UNBAKED_FLOUR_UNITS}. Observed on wyspa_lupiezcow: 35 flour and 42 wheat lay beside 7 meals at game
 *  minute 60, one baker with one porter behind them. */
export function flourLiesUnbaked(world: World, ctx: SystemContext, player: number): boolean {
  const flour = goodTypeByContentId(ctx.content, FLOUR);
  if (flour === undefined) return false;
  const stock = homeStockOf(world, ctx, player);
  if (stock.units(flour.typeId) < UNBAKED_FLOUR_UNITS) return false;
  const mouths = homeSettlers(world, ctx, player).length;
  return storedFoodUnits(ctx.content, stock) < mouths * FOOD_SHORT_UNITS_PER_SETTLER;
}

/** Whether `entry` places or upgrades a food chain workplace: a maker of food, or of a good one takes
 *  (`../../workforce/food.ts`), as the farm, the mill, a well or the brewery. */
export function foodChainStep(ctx: SystemContext, entry: BuildOrderEntry): boolean {
  if (entry.kind !== 'place' && entry.kind !== 'upgrade') return false;
  const type = buildingTypeByContentId(ctx.content, entry.building);
  return type !== undefined && type.kind === BUILDING_KIND.workplace && inFoodChain(ctx, type);
}

/** The core workshops and the bread chain's first buildings by stable content id, in the order the
 *  seat's builders raise them (owner ruling: farm, then potter and mason, then mill, then bakery, then the
 *  rest). The pottery comes first because the school's bill takes its bricks and every later bill waits
 *  on them; the mason hut next because the school's and the bakery's bills take its pillar. The well goes
 *  before the bakery because the bakery bakes nothing without water. The mill opens the bread chain
 *  ({@link BREAD_CHAIN_OPENER}); the last id, the bakery, closes it. */
const FOCUS_CHAIN: readonly string[] = [
  'work_pottery_00',
  'work_mason_hut_00',
  'work_mill_00',
  'work_well_00',
  'work_bakery_00',
];

/** The focus kind that opens the bread chain: the focus kinds after it count only once the seat owns
 *  one, site or standing, since a well rises for many lines; the ones before it count on their own. */
const BREAD_CHAIN_OPENER = 'work_mill_00';

/** Whether `type` is a workshop whose first post goes to a man who earned its trade while the school takes nobody,
 *  and with the food chain's first hands (owner ruling): the pottery, whose bricks the school
 *  waits on, the mason hut, the mill and the bakery, at any tier. */
export function earnedTradeWorkshop(ctx: SystemContext, type: BuildingType): boolean {
  return EARNED_TRADE_WORKSHOPS.some((id) => ofKind(ctx, id, type));
}

const EARNED_TRADE_WORKSHOPS: readonly string[] = [
  'work_pottery_00',
  'work_mason_hut_00',
  'work_mill_00',
  'work_bakery_00',
];

/** What a seat hurries a focus row for: always, where its soldiers drill further on coins, or where it may make
 *  crossbows. */
type HurryCause = 'always' | 'coinDrill' | 'crossbow';

/** One kind of house every builder goes to past {@link FOCUS_CHAIN}, until one of its tier or above stands. */
interface FocusRow {
  readonly id: string;
  /** The site it rises on: a new house's, or an upgrade to it. */
  readonly by: 'site' | 'upgrade';
  /** Skipped on a seat that does not hurry it ({@link hurriedKinds}), unless it is `lastGoodsOnly`. */
  readonly hurried?: HurryCause;
  /** While the seat does not hurry it, ahead of the other sites only for the last {@link LAST_GOODS_UNITS} of its
   *  bill. Coming first from the first unit on it holds the builders off the home upgrades (measured). */
  readonly lastGoodsOnly?: true;
  /** The towers a seat needs soon ({@link towerFocusSite}) and a hungry seat's food houses
   *  ({@link foodHouseSite}) take their turn behind it. */
  readonly thenTowers?: true;
}

/** The houses past the chain, in the order the builders go to them (authored; our rule: a seat's own brews and its
 *  temple come ahead of its other sites). The lastGoodsOnly rows make the seat's first drinks. */
const FOCUS_AFTER_CHAIN: readonly FocusRow[] = [
  { id: 'barracks', by: 'site', thenTowers: true },
  { id: 'work_herb_hut', by: 'site', lastGoodsOnly: true },
  { id: BREWERY, by: 'site', lastGoodsOnly: true },
  { id: 'work_hive_00', by: 'site', lastGoodsOnly: true },
  { id: DRYING_HOUSE, by: 'site', lastGoodsOnly: true, hurried: 'always' },
  { id: 'work_druid_00', by: 'site' },
  { id: 'work_armory_01', by: 'upgrade', hurried: 'crossbow' },
  { id: 'work_druid_01', by: 'upgrade', hurried: 'always' },
  { id: 'work_coin_mint', by: 'site', hurried: 'coinDrill' },
  { id: 'work_temple', by: 'site' },
  { id: 'work_pyramid', by: 'site' },
  ...OWN_TOP_HOUSES.map((id) => ({ id, by: 'upgrade', hurried: 'always' }) as const),
];

const FIRST_DRINK_KINDS: ReadonlySet<string> = new Set(
  FOCUS_AFTER_CHAIN.filter((row) => row.lastGoodsOnly === true).map((row) => row.id),
);

const NOTHING_HURRIED: ReadonlySet<string> = new Set();

/** The {@link FOCUS_AFTER_CHAIN} kinds the seat hurries for its nation's special goods (our rule: every seat is
 *  fond of its own). Nobody works in a house while it goes up a tier. */
export function hurriedKinds(world: World, ctx: SystemContext, player: number): ReadonlySet<string> {
  const nation = seatNation(world, player);
  if (nation === undefined) return NOTHING_HURRIED;
  const crossbow = goodTypeByContentId(ctx.content, 'crossbow')?.typeId;
  const holds: Readonly<Record<HurryCause, boolean>> = {
    always: true,
    coinDrill: soldierDrillLimitOf(ctx.content, nation) !== undefined,
    crossbow: crossbow !== undefined && typeAllowed(world, ctx, player, nation, 'good', crossbow),
  };
  return new Set(
    FOCUS_AFTER_CHAIN.filter(({ hurried }) => hurried !== undefined && holds[hurried]).map(({ id }) => id),
  );
}

const LAST_GOODS_UNITS = 2;

/** The units of its bill `site` does not hold yet. */
function unitsMissing(world: World, ctx: SystemContext, site: Entity): number {
  const held = world.tryGet(site, Stockpile)?.amounts;
  let missing = 0;
  for (const line of constructionBillOf(world, ctx, site)) {
    missing += Math.max(0, line.amount - Math.max(0, held?.get(line.goodType) ?? 0));
  }
  return missing;
}

/** The bread chain's supplier ({@link FOCUS_CHAIN}): the workshop making a good the bakery's bill
 *  takes and no food. */
const BREAD_CHAIN_SUPPLIER = 'work_mason_hut_00';

/** Whether `type` is the bread chain's supplier ({@link BREAD_CHAIN_SUPPLIER}) at any tier. */
export function breadChainSupplier(ctx: SystemContext, type: BuildingType): boolean {
  return ofKind(ctx, BREAD_CHAIN_SUPPLIER, type);
}

function ofKind(ctx: SystemContext, id: string, type: BuildingType): boolean {
  const base = buildingTypeByContentId(ctx.content, id);
  return base !== undefined && tiersAtOrAbove(contentIndex(ctx.content), base).has(type.typeId);
}

/** Whether the seat's bread chain is open and unfinished: it owns a building of the chain's opener
 *  ({@link BREAD_CHAIN_OPENER}), site or standing, and no building of its last kind stands. */
export function breadChainUnfinished(world: World, ctx: SystemContext, owned: readonly Entity[]): boolean {
  const last = FOCUS_CHAIN[FOCUS_CHAIN.length - 1];
  if (last === undefined) return false;
  let opened = false;
  for (const e of owned) {
    const type = contentIndex(ctx.content).buildings.get(world.get(e, Building).buildingType);
    if (type === undefined) continue;
    if (ofKind(ctx, last, type) && isBuilt(world, e)) return false;
    if (ofKind(ctx, BREAD_CHAIN_OPENER, type)) opened = true;
  }
  return opened;
}

/**
 * Whether the seat's flag fishers feed its women and the daughters booked for them, each carrying
 * {@link HOUSING_WOMEN_PER_FOOD_SOURCE}: then the catch already is the steady food bread would bring, and a
 * workshop's focus site pins only its floor of builders (`../../workforce/index.ts`). Authored: on
 * arabskie_wyspy_wolna_gra_mieszana and ciezka_wspolpraca, where seats fish from the start, pinning every
 * builder to the focus site held the pottery and the home upgrades back about ten minutes.
 */
export function fishFeedsWomen(world: World, ctx: SystemContext, player: number): boolean {
  return femaleDemand(world, ctx, player) < flagFishers(world, ctx, player) * HOUSING_WOMEN_PER_FOOD_SOURCE;
}

/**
 * The construction site every builder of the seat works ahead of its other sites (owner ruling: when the
 * pottery, the mason hut, the mill and then the bakery is earned, all builders go to it): the open site of
 * the first {@link FOCUS_CHAIN} kind the seat has none standing of at that tier or above, the lowest
 * entity id among several of one kind. The kinds past the mill count only once the seat owns a mill, site
 * or standing. Null once each counted kind stands or while none has a site open; an upgrade site counts for
 * none of these. Past the chain the {@link FOCUS_AFTER_CHAIN} kinds take their turn, the towers a hard
 * seat needs soon ({@link towerFocusSite}) behind the barracks. While no home of the seat stands, its
 * first home site comes ahead of them all ({@link firstHomeSite}). `hurried` are its {@link hurriedKinds}. While
 * the seat is `hungry` its food houses take their turn right behind the barracks ({@link foodHouseSite}).
 */
export function focusChainSite(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  hurried: ReadonlySet<string> = NOTHING_HURRIED,
  hungry = false,
): Entity | null {
  const home = firstHomeSite(world, ctx, owned);
  if (home !== null) return home;
  for (const id of FOCUS_CHAIN) {
    const kind = siteOfKind(world, ctx, owned, id);
    if (kind === null) continue;
    if (id === BREAD_CHAIN_OPENER && !kind.owns) break;
    if (!kind.stands && kind.site !== null) return kind.site;
  }
  for (const { id, by, hurried: cause, lastGoodsOnly, thenTowers } of FOCUS_AFTER_CHAIN) {
    const inHurry = hurried.has(id);
    if (cause !== undefined && !inHurry && lastGoodsOnly !== true) continue;
    if (by === 'upgrade') {
      const upgrade = firstUpgradeSite(world, ctx, owned, id);
      if (upgrade !== null) return upgrade;
      continue;
    }
    const kind = siteOfKind(world, ctx, owned, id);
    if (thenTowers === true) {
      const food = hungry && kind?.site == null ? foodHouseSite(world, ctx, owned) : null;
      if (food !== null) return food;
      const tower = kind?.stands === true ? towerFocusSite(world, ctx, owned) : null;
      if (tower !== null) return tower;
    }
    if (kind === null || kind.stands || kind.site === null) continue;
    if (lastGoodsOnly === true && !inHurry && unitsMissing(world, ctx, kind.site) > LAST_GOODS_UNITS)
      continue;
    return kind.site;
  }
  return null;
}

/** The open site of a food or drink house, new or rising a tier, with the fewest units of its bill to come: a town of
 *  diamentowa_dolina starved from game minute 80 with its brewery, wells and hive open for ten minutes, each a
 *  stone or two short while the stone went to smithies and towers. */
function foodHouseSite(world: World, ctx: SystemContext, owned: readonly Entity[]): Entity | null {
  const { buildings } = contentIndex(ctx.content);
  let site: Entity | null = null;
  let fewest = Number.POSITIVE_INFINITY;
  for (const e of owned) {
    if (!isServedConstructionSite(world, ctx.content, e)) continue;
    const type = buildings.get(world.get(e, Building).buildingType);
    if (type === undefined || !(inFoodChain(ctx, type) || FIRST_DRINK_KINDS.has(type.id))) continue;
    const missing = unitsMissing(world, ctx, e);
    if (missing >= fewest) continue;
    site = e;
    fewest = missing;
  }
  return site;
}

/** The seat's first open home site while none of its homes stands. Authored: observed on
 *  battle_for_the_four_hills_multiplayer, a seat of one builder left its home short of one wood for half an
 *  hour as each workshop of the chain went ahead of it, so its four women bore nobody. */
function firstHomeSite(world: World, ctx: SystemContext, owned: readonly Entity[]): Entity | null {
  let site: Entity | null = null;
  for (const e of owned) {
    if (!isHome(world, ctx, e)) continue;
    if (isBuilt(world, e) || world.has(e, Upgrading)) return null;
    if (site === null && isServedConstructionSite(world, ctx.content, e)) site = e;
  }
  return site;
}

/** The seat's open site upgrading a building to the tier `id` or above while none of them stands. */
function firstUpgradeSite(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  id: string,
): Entity | null {
  const type = buildingTypeByContentId(ctx.content, id);
  if (type === undefined) return null;
  const tiers = tiersAtOrAbove(contentIndex(ctx.content), type);
  let site: Entity | null = null;
  for (const e of owned) {
    if (tiers.has(world.get(e, Building).buildingType) && isBuilt(world, e)) return null;
    const target = world.tryGet(e, Upgrading)?.target;
    if (
      site === null &&
      target !== undefined &&
      tiers.has(target) &&
      isServedConstructionSite(world, ctx.content, e)
    )
      site = e;
  }
  return site;
}

/** What the seat owns of the kind `id` at its tier or above: its first open site, whether one stands, and
 *  whether it owns any; null for a kind the content lacks. */
function siteOfKind(
  world: World,
  ctx: SystemContext,
  owned: readonly Entity[],
  id: string,
): { readonly site: Entity | null; readonly stands: boolean; readonly owns: boolean } | null {
  const type = buildingTypeByContentId(ctx.content, id);
  if (type === undefined) return null;
  const tiers = tiersAtOrAbove(contentIndex(ctx.content), type);
  let site: Entity | null = null;
  let owns = false;
  for (const e of owned) {
    if (!tiers.has(world.get(e, Building).buildingType)) continue;
    owns = true;
    if (isBuilt(world, e)) return { site: null, stands: true, owns };
    if (site === null && !world.has(e, Upgrading) && isServedConstructionSite(world, ctx.content, e))
      site = e;
  }
  return { site, stands: false, owns };
}
