import { z } from 'zod';
import { GroundClimate } from '../landscape/climate.js';
import { AtomicId, Provenance, TypeId } from '../record.js';
import { GoodQuantity } from './goods.js';

export const StockSlot = z.strictObject({
  goodType: TypeId,
  capacity: z.number().int().nonnegative(),
  /**
   * `logicstock`'s third value: the slot holds a good the building consumes (a recipe input, a home's
   * food, the barracks' coin), as opposed to one it stores or makes. The stocked-house paper fills only
   * these slots.
   */
  input: z.boolean().default(false),
});
export type StockSlot = z.infer<typeof StockSlot>;

/** A building's worker post: the profession it takes and its head count. A soldier's post (a tower's
 *  archers) also names a weapon good, whose class it takes with every class that shares its posts
 *  (`postingJobOf`). */
export const WorkerSlot = z.strictObject({
  jobType: TypeId,
  count: z.number().int().nonnegative(),
  weaponGood: TypeId.optional(),
});
export type WorkerSlot = z.infer<typeof WorkerSlot>;

/**
 * Game ticks for a production cycle no produce clip times: 15 s at 1× speed, at the sim's 12 ticks/s.
 * A staffed cycle lasts its operator's produce clip; this approximation paces an unstaffed-by-design
 * workplace and a product whose clip does not resolve.
 */
export const DEFAULT_RECIPE_TICKS = 180;

/** A workplace turning inputs into one product over time; one recipe per producible good. */
export const Recipe = z.strictObject({
  inputs: z.array(GoodQuantity).default([]),
  outputs: z.array(GoodQuantity).default([]),
  /** Game ticks of a cycle the operator's produce clip does not time. */
  ticks: z.number().int().positive().default(DEFAULT_RECIPE_TICKS),
});
export type Recipe = z.infer<typeof Recipe>;

/** A recipe some nations' houses run in place of the type's shared recipe for the same product (the
 *  Saracen and Egyptian mint's wanderer's amulet of spices). */
export const NationRecipe = z.strictObject({
  nations: z.array(TypeId).min(1),
  recipe: Recipe,
});
export type NationRecipe = z.infer<typeof NationRecipe>;

/** One good a {@link Market} trades, by the pack's `logicmarketgood` line. */
export const MarketGood = z.strictObject({
  goodType: TypeId,
  /** Trade value of a unit at rest, the points a sale brings before the player's own trade moves the price. */
  value: z.number().int().positive(),
  /** How many units sold past the balance halve the price: a deep market takes more before it is glutted. */
  depth: z.number().int().positive(),
  /** False for a good the merchants only bring in: the player may buy it and never sell it. */
  sellable: z.boolean(),
});
export type MarketGood = z.infer<typeof MarketGood>;

/** The hit points a {@link MarketSpoils} building line counts a house by. */
export const SPOILS_HITPOINTS = 10_000;

/**
 * What a market earns from its owner's war (`logicmarketspoils`): trade value for each enemy person killed and
 * each enemy house razed, at a rate that falls with the spoils taken lately and recovers as the prices do.
 */
export const MarketSpoils = z.strictObject({
  /** Trade value of a soldier and of a grown settler in any other trade at the full rate. */
  soldier: z.number().int().nonnegative(),
  civilian: z.number().int().nonnegative(),
  /** Trade value of a standing house at the full rate, for each {@link SPOILS_HITPOINTS} it has when whole. */
  building: z.number().int().nonnegative(),
  /** The spoils, counted at the full rate, that halve the rate. */
  depth: z.number().int().positive(),
});
export type MarketSpoils = z.infer<typeof MarketSpoils>;

/**
 * A house whose merchants sell the owner's goods for trade value and buy others for it (`logicmarket`). Our
 * rule; every number is the pack's. Percentages are of a good's value at rest.
 */
export const Market = z.strictObject({
  /** Trade value the house may hold whatever the settlement's size; its merchants stop selling at the whole
   *  limit, `purse` and {@link pursePerPerson} for each of the owner's people. */
  purse: z.number().int().positive(),
  pursePerPerson: z.number().int().nonnegative(),
  /** What a bought unit costs of its price, over 100: the merchants' cut, which no round trip earns back. */
  buyPct: z.number().int().min(100),
  /** The lowest price the merchants still sell at. */
  sellFloorPct: z.number().int().min(1).max(100),
  /** The highest price, before {@link buyPct}, they still buy at. */
  buyCeilingPct: z.number().int().min(100),
  /** Seconds in which a price moved by trade goes back about two thirds of the way. */
  recoverySeconds: z.number().int().positive(),
  /** Trade value every talk with a settler earns the house, whether it sells a unit or not. */
  talkValue: z.number().int().nonnegative(),
  /** Seconds a merchant works inside the house over each deal, a unit sold and a unit bought. */
  dealSeconds: z.number().int().positive(),
  /** Absent for a market no war pays. */
  spoils: MarketSpoils.optional(),
  goods: z.array(MarketGood).min(1),
});
export type Market = z.infer<typeof Market>;

/**
 * The coarse building classes, mapped from the original `logichousetype` `logicmaintype`. Which specific
 * building (headquarters vs a stock, which workplace) is carried by `id`.
 */
export const BUILDING_KIND = {
  storage: 'storage',
  home: 'home',
  workplace: 'workplace',
  training: 'training',
  tower: 'tower',
  vehicle: 'vehicle',
  wonder: 'wonder',
} as const;
export type BuildingKind = (typeof BUILDING_KIND)[keyof typeof BUILDING_KIND];

/** The paces a sandstorm in full force leaves a fighter to walk and to strike at. */
const stormGrip = {
  walkPacePct: z.number().int().min(1).max(100),
  attackPacePct: z.number().int().min(1).max(100),
};
export const StormGrip = z.strictObject(stormGrip);
export type StormGrip = z.infer<typeof StormGrip>;

/**
 * The storm a charged house calls: full strength within `coreRadius` of its wandering centre, fading to
 * `radius`, on every fighter whatever his side. Fighters of the house's own nation, whoever they fight for,
 * keep the paces of `kin`. Our rule.
 */
export const SandstormPower = z.strictObject({
  /** The good a finished batch adds to the charge. It never lies on a shelf: one of the house's recipes
   *  makes it, and the call spends it. */
  chargeGood: TypeId,
  /** The units of a full charge, which one call spends whole. */
  chargeFull: z.number().int().positive(),
  /** Map points (hex distance), the fading edge included. */
  radius: z.number().int().positive(),
  /** Map points the storm holds in full. */
  coreRadius: z.number().int().nonnegative(),
  /** How near the chosen point a fighter of the caller's has to stand, in map points. */
  callRadius: z.number().int().nonnegative(),
  /** Game seconds from the call until it blows at full strength. */
  gatherSeconds: z.number().int().nonnegative(),
  /** Game seconds at full strength. */
  seconds: z.number().int().positive(),
  ...stormGrip,
  /** The share of the shots that leave from it, cross it or come down in it that miss their mark. */
  shotLossPct: z.number().int().min(0).max(100),
  kin: StormGrip,
  /** How far off the chosen point its centre may wander, in map points. */
  wanderRadius: z.number().int().nonnegative(),
  /** Map points its centre wanders in a game minute. */
  wanderPace: z.number().int().positive(),
});
export type SandstormPower = z.infer<typeof SandstormPower>;

/** The buildings where a settler prays without holy oil of its own: temples first, then the headquarters. */
export const PRAYER_SITE = {
  temple: 'temple',
  headquarters: 'headquarters',
} as const;
export type PrayerSite = (typeof PRAYER_SITE)[keyof typeof PRAYER_SITE];

/** A sign of game a hunter of a hunters' house leaves or finds on its ground (`logicgamesign <landscape type>
 *  <atomic> <times> <heading> ...`). */
export const GameSign = z.strictObject({
  /** The landscape type it lies on the map as, one of whose `[GfxLandscape]` records is drawn for each. */
  landscapeType: TypeId,
  /** The clip the hunter works it with, and how many times he plays it. */
  atomic: AtomicId,
  times: z.number().int().positive(),
  /** The map-point headings he turns to for them, one after another, 0 east and on clockwise to 5 north-east;
   *  from the end nearer to the way he came. The sign then lies a little off along the last one. With none he
   *  keeps the way he came and it lies at his feet. */
  headings: z.array(z.literal([0, 1, 2, 3, 4, 5])).default([]),
});
export type GameSign = z.infer<typeof GameSign>;

/**
 * The game the hunters of a hunters' house bring down on the ground round it (our rule, the `logicgame*`
 * keys of its `[logichousetype]`). Each sets his {@link signs} until they lead him to an animal, and carries
 * the kill home whole as {@link good}, which the house's one recipe works into its wares.
 */
export const HouseGame = z.strictObject({
  /** The good a whole body is carried and stored as. */
  good: TypeId,
  /** The signs an animal takes a hunter with no experience, the only one of his player, on open ground. */
  signsPerAnimal: z.number().int().positive(),
  /** How much more each sign tells a hunter at full experience, in percent. */
  skillPct: z.number().int().nonnegative(),
  signs: z.array(GameSign).min(1),
  /** The animal tribes found on any ground {@link grounds} does not name, one of them drawn for each animal. */
  tribes: z.array(TypeId).min(1),
  /** The tribes found on a ground of its own (`logicgameground <climate> <tribe> ...`). */
  grounds: z.array(z.strictObject({ climate: GroundClimate, tribes: z.array(TypeId).min(1) })).default([]),
  /** What each further hunter of the player adds to the game all of them find, in percent of the first one's;
   *  the hunters past the list add nothing. */
  hunterSharePct: z.array(z.number().int().min(0).max(100)).min(1),
});
export type HouseGame = z.infer<typeof HouseGame>;

export const BuildingType = z.strictObject({
  typeId: TypeId,
  id: z.string(), // e.g. "headquarters"
  /** Coarse building class, or the extractor's `maintype_<...>` fallback so an unrecognized
   *  `logicmaintype` degrades one record instead of failing the whole set. */
  kind: z.union([z.enum(BUILDING_KIND), z.templateLiteral(['maintype_', z.string()])]),
  /** Population capacity tier from `logichomesize` - present only on `home` buildings (else 0). */
  homeSize: z.number().int().nonnegative().default(0),
  /** Extra families a home takes on top of {@link homeSize}, one per piece of furniture in use or whole
   *  in store while the owner allows it (0 for every other building). */
  furnishedFamilies: z.number().int().nonnegative().default(0),
  schoolSize: z.number().int().nonnegative().optional(),
  workers: z.array(WorkerSlot).default([]),
  stock: z.array(StockSlot).default([]),
  /**
   * Good type ids this workplace can produce (`logichousetype` `logicproduction`), in file order. The
   * output side only: the original house table names what a workplace makes, not what it consumes, so
   * the pipeline joins the inputs in through each good's `goodtypes.productionInputGoods`.
   */
  produces: z.array(TypeId).default([]),
  /**
   * One recipe per producible good, materialized by the pipeline from {@link produces} in file order:
   * `inputs` come from that good's `productionInputs`, `outputs` is that single good with its
   * `produces` multiplicity as the amount. Field-farmed goods form no recipe. A house whose record writes
   * its recipe out (`logicrecipeinput`, `logicrecipeoutput`, our keys) runs that one alone.
   */
  recipes: z.array(Recipe).default([]),
  /** Nations' own recipes, each for a product one of {@link recipes} makes, from the `[goodtype]` lines
   *  `tribeProductionInputGoods`. A house of one of those nations makes the product by it. */
  nationRecipes: z.array(NationRecipe).optional(),
  /**
   * Build-material cost, joined onto the logic record from the graphics table's `[GfxHouse]`
   * `LogicConstructionGoods` line (`DataCnmd/budynki12/houses/houses.ini`, keyed by the same `LogicType`
   * id), the lowest tribe's record. Empty for the pre-placed headquarters and for any type the graphics
   * table omits. Each level of a home's chain is a distinct `typeId` carrying its own cost, not a
   * cumulative total. A building look whose record costs otherwise states its own (`BuildingLook`).
   */
  construction: z.array(GoodQuantity).default([]),
  /**
   * The `typeId` this building upgrades into: the next size level of the same `[GfxHouse]` record
   * (`LogicType <sizeIdx> <typeId>` mapped at `sizeIdx + 1`), absent on a chain's top level and on
   * single-level buildings. Chains are not homes-only - the real data chains storages (7→8→9), several
   * workplaces, and a tower (40→41). The wonders map every size level to their own typeId, a self-link
   * the extractor skips.
   */
  upgradeTarget: TypeId.optional(),
  /**
   * Extracted `logichousetype` `logicbuildonbiopattern`: the building's walk-block body must stand on
   * ground carrying the vegetation regrow/plant flags. The source sets it for wells and hives.
   */
  buildOnBioPattern: z.boolean().default(false),
  /**
   * The action a settler plays lifting goods off this house's shelf; absent, the generic pick-up. Engine
   * behavior, not an `.ini` key: the original's carrier collect selects action 44 at the well (`logictype`
   * 10) and 45 at the hive (11), else 22.
   */
  collectAtomic: AtomicId.optional(),
  /**
   * The house keeps its shelf of each good it produces full with no worker, however much is taken: the
   * well's water and the hive's honey. Engine behavior keyed on `logictype` 10 and 11,
   * not an `.ini` key; such a house carries no recipe.
   */
  refillsOwnStock: z.boolean().default(false),
  /** The game this house draws; its hunters then work it as craftsmen do a workshop. */
  game: HouseGame.optional(),
  /**
   * The house is a prayer site whose holy fire burns, with no oil, once the house stands. Engine behavior
   * keyed on `logictype` 37 (temple) and 1 (headquarters), not an `.ini` key. Only a temple blesses the
   * people around it.
   */
  prayerSite: z.enum(PRAYER_SITE).optional(),
  /** `logicmaxperplayer <n>`: the most houses of the type a seat owns at once, its sites included. Our rule;
   *  absent, any number. */
  maxPerPlayer: z.number().int().positive().optional(),
  /** `logicstandsinfor <type>` lines: the types this one stands in for. A nation that may raise this one
   *  raises none of them, and this one counts where a map names one of them. It follows the map's permissions
   *  for the first. Our rule. */
  standsInFor: z.array(TypeId).min(1).optional(),
  /** `logicsandstorm <charge good> <full charge> <radius> <core radius> <call radius> <gather seconds>
   *  <seconds> <walk pct> <attack pct> <shot loss pct> <kin walk pct> <kin attack pct> <wander radius>
   *  <wander pace>`. */
  sandstorm: SandstormPower.optional(),
  /** The trade this house runs instead of a craft; absent for every other house. */
  market: Market.optional(),
  /** Extracted `houses.ini` `logicCanEnableDefenceMode`: whether the player may raise defence mode on it. */
  canEnableDefenceMode: z.boolean().default(false),
  /** `logicvehicletype` - the vehicle a finished site of this `vehicle`-kind house spawns. The good whose
   *  production opens the site is the {@link GoodType.vehicleHouse} pointing back here. */
  vehicleType: TypeId.optional(),
  /** `logicignorecontinentsflag` - the site is picked on a continent other than the worker's (the ship
   *  houses, whose site lands on the water beside the yard). */
  ignoreContinents: z.boolean().default(false),
  /**
   * How many civilians shelter inside during defence mode, `0` for a type that offers no mode. No readable
   * record carries a garrison size; the original's sizes are overlaid at the app boundary onto the types
   * the flag admits.
   */
  shelterCapacity: z.number().int().nonnegative().default(0),
  source: Provenance.optional(),
});
export type BuildingType = z.infer<typeof BuildingType>;

/**
 * The slot of the oil a temple's priests bless with: its first input, past which stands what a nation's rites
 * burn. Our rule. Undefined for every other type and for a temple that takes nothing in.
 */
export function templeOilSlotOf(type: Pick<BuildingType, 'prayerSite' | 'stock'>): StockSlot | undefined {
  return type.prayerSite === PRAYER_SITE.temple ? type.stock.find((slot) => slot.input) : undefined;
}

/** The recipes a house of `nation` runs at a type: the shared ones, each nation recipe of `nation` in place
 *  of the shared recipe for its product. A nation of no recipe of its own, or none, runs the shared ones. */
export function recipesForNation(
  type: Pick<BuildingType, 'recipes' | 'nationRecipes'>,
  nation: number | undefined,
): readonly Recipe[] {
  if (type.nationRecipes === undefined || nation === undefined) return type.recipes;
  const own = new Map<number, Recipe>();
  for (const entry of type.nationRecipes) {
    const product = entry.recipe.outputs[0]?.goodType;
    if (product !== undefined && entry.nations.includes(nation) && !own.has(product))
      own.set(product, entry.recipe);
  }
  if (own.size === 0) return type.recipes;
  return type.recipes.map((recipe) => {
    const product = recipe.outputs[0]?.goodType;
    return (product === undefined ? undefined : own.get(product)) ?? recipe;
  });
}

/** The nations a type has recipes of their own for, ascending. */
export function recipeNationsOf(type: Pick<BuildingType, 'nationRecipes'>): readonly number[] {
  const nations = new Set<number>();
  for (const entry of type.nationRecipes ?? []) for (const nation of entry.nations) nations.add(nation);
  return [...nations].sort((a, b) => a - b);
}
