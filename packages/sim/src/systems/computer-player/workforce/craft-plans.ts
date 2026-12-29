import type { EconomicSide } from '../../../components/index.js';
import { TRADE_SHIP_ID } from '../colony/sea/trade-ship.js';
import { type HerdKept, LEATHER_SPECIES } from '../herd.js';
import { type JoineryRole, ROLE_JOINERY_ID } from '../joinery-role.js';
import {
  ARMY_RESERVE_UNITS,
  REST_SEAT,
  type StockCraftPlan,
  type StockTarget,
  type StockWant,
} from './craft-stock.js';

// The authored product plans of a computer seat's workshops, which `craft.ts` hands out to the operators.

/**
 * One operator seat's products, by stable content ids. Over every kind, a seat whose goods all lack their
 * inputs (`inputsInStock`) works the next seat's in the plan with one that has them,
 * {@link SeatCraftPlan.unfed} last, and its own while none has.
 */
export type CraftSeat =
  /** Worked as listed. */
  | readonly string[]
  | GlutSeat
  /** Works the good while the seat holds a unit of its `fedBy` good, or without one every input of the good's
   *  recipe (`inputsInStock`), and `unfed` meanwhile. */
  | { readonly good: string; readonly fedBy?: string; readonly unfed: CraftSeat }
  /** Works `works` until the seat has earned the good it names, with `each` until the operator himself may make
   *  it too, `otherwise` from then on or where the seat may never make it. */
  | {
      readonly until: string;
      readonly each?: true;
      readonly works: CraftSeat;
      readonly otherwise: CraftSeat;
    }
  /** Works `works` while a gatherer of the seat, at home or on a colony, is held to the good
   *  (`seatGathers`). */
  | { readonly whileGathered: string; readonly works: CraftSeat; readonly otherwise: CraftSeat }
  /** Works the household ware while its stock lies under one unit per `homesPerUnit` of the seat's built
   *  homes the ware serves, rounded up, and from inputs the sites can spare (`inputsSpare`). What the homes
   *  hold in their pools is not counted. */
  | { readonly homeWare: string; readonly homesPerUnit: number; readonly otherwise: CraftSeat }
  /** Stops every product of its operator. */
  | typeof REST_SEAT
  | FleetSeat;

/** A seat that stops making a good the seat has plenty of. A good with supply lines (`SeatSupply`) takes no
 *  glut here: {@link SeatCraftPlan.sink} covers it. */
interface GlutSeat {
  readonly goods: readonly string[];
  /** The units at which each good is dropped, counted as the summary bar does: stores, workshop shelves, hands
   *  and the heaps in reach. */
  readonly glut: Readonly<Record<string, number>>;
  /** How far under its glut a dropped good's stock falls before it is taken back, by default
   *  {@link CRAFT_GLUT_BAND_UNITS}. */
  readonly band?: number;
  /** Also drops, for an apprentice too, a good whose inputs the sites cannot spare (`inputsSpare`). */
  readonly spareOnly?: true;
  /** Worked while every capped good is dropped, the whole list without one. */
  readonly otherwise?: CraftSeat;
}

/**
 * A seat on a vehicle good (`fleet`, the seat's own of it by `seatVehicleGood`) with a cap on the
 * seat's fleet of it, counting the vehicles standing (`seatFleet`): the seat works `otherwise` from
 * `cap` on, or where the content has no such good, the seat has yet to earn it or cannot get its yard's
 * bill (`yardBillSupplied`), and takes the vehicle back once the fleet has fallen to
 * `resume`. In between it keeps its current selection, so no state beyond the live selection is kept.
 * A {@link LANDING_FLEET} cap is the seat's landing fleet (`landingFleetShips`), raised for a seat
 * whose rival lies over the sea to room for its sea scout (`SEA_SCOUT_SHIPS`), taken back as soon as
 * the fleet falls under it. While it builds the vehicle it works the goods `beside` it in rotation.
 */
export type FleetSeat = {
  readonly fleet: string;
  readonly beside?: readonly string[];
  /** Count only the vehicles standing free (`standsFree`). */
  readonly freeOnly?: true;
  readonly otherwise: CraftSeat;
} & (
  | { readonly cap: number; readonly resume: number }
  | { readonly cap: typeof LANDING_FLEET }
  | { readonly cap: typeof COLONY_TRADE_FLEET }
);

/** The cap of a {@link FleetSeat} sized to the army the seat would land. */
export const LANDING_FLEET = 'landingFleet';

/** The cap of a {@link FleetSeat} sized to the trade ships the seat's colonies owe (`colonyTradeShips`)
 *  beside the ones they already hold. */
export const COLONY_TRADE_FLEET = 'colonyTradeFleet';

/** A workplace type's product plan by fixed operator seats, by stable content ids (authored). */
export interface SeatCraftPlan {
  /** One seat per operator, counted across every building of the seat that works this plan and handed out
   *  in canonical settler order, wrapping when more operators work it than it lists. */
  readonly seats: readonly CraftSeat[];
  /** What the type's only operator works while it employs just one, instead of the first seat. */
  readonly alone?: readonly string[];
  /** What an operator works while no good of his seat nor of any other seat has its inputs in stock
   *  (`inputsInStock`), before he waits on his own seat's inputs. */
  readonly unfed?: CraftSeat;
  /** The goods a seat works only from inputs the sites can spare (`inputsSpare`), its other goods
   *  meanwhile. */
  readonly sparing?: readonly string[];
  /** The goods a seat listing only them keeps while a building material runs short: no short product
   *  takes its operator (`shortFirst`). */
  readonly firm?: readonly string[];
  /** What every operator works while each product of the type with supply lines (`SeatSupply`) lies
   *  at its glut line, until one falls under its comfort line. A type without a sink rests its crew
   *  instead (`staffing-plan.ts`). */
  readonly sink?: readonly string[];
}

/** A workplace type's product plan: fixed seats, or seats shared out by stock each decision. */
export type CraftPlan = SeatCraftPlan | StockCraftPlan;

/** How far under its glut a good's stock falls before a seat takes the good back (authored), so a stock
 *  hovering at the line does not flip the seat with every unit made or taken. */
export const CRAFT_GLUT_BAND_UNITS = 8;

/** The iron tools in stock up to which the joiners make them (authored). Every worker wears one and no bill
 *  or shelf sizes them; past it the tools would eat the iron the smithies' plate and long swords want
 *  (seen at 50-146 tools on magiczny_las with 7 iron left). */
export const JOINERY_TOOL_GLUT_UNITS = 24;

/** The wooden tools in stock up to which joiners make them where iron does not serve (authored): half the
 *  iron tools' line, a stop-gap that keeps them earning their trade's experience, and over the band they
 *  take the line back at. An apprentice works past it. The stop-gap's wooden tools ({@link NO_IRON_SEAT})
 *  and those beside other goods ({@link SeatCraftPlan.sparing}) stand behind the sites' wood. */
export const WOODEN_TOOL_GLUT_UNITS = 12;

/** Owner ruling: the joiners keep one piece of furniture in store for every two of the seat's built homes,
 *  rounded up, so a home whose furniture wears out finds a piece to fetch and keeps its extra families. */
export const HOMES_PER_STORED_FURNITURE = 2;

/** A seat making furniture toward {@link HOMES_PER_STORED_FURNITURE}, from wood the sites can spare, and
 *  `then` past it. */
function furnishing(then: CraftSeat): CraftSeat {
  return { homeWare: 'furniture', homesPerUnit: HOMES_PER_STORED_FURNITURE, otherwise: then };
}

/** Owner ruling: a joiner makes furniture once his tools lie at their line, and rests past it. */
const FURNITURE_SEAT: CraftSeat = furnishing(REST_SEAT);

/** Owner ruling: a joiner never stalls for want of iron. With none in stock he works wooden tools, which
 *  need only wood and train the general track every joinery discovery reads, from wood the sites can
 *  spare, then the {@link FURNITURE_SEAT}; he rests while the sites are short of wood. */
const NO_IRON_SEAT: CraftSeat = {
  goods: ['tool_wooden'],
  glut: { tool_wooden: WOODEN_TOOL_GLUT_UNITS },
  spareOnly: true,
  otherwise: FURNITURE_SEAT,
};

/** The goods only spare wood goes into. */
const WOODEN_TOOLS: readonly string[] = ['tool_wooden'];

/** Owner ruling: a joiner turns to iron tools only while the seat gathers iron, at home or on a colony,
 *  and works {@link NO_IRON_SEAT} meanwhile: the iron a seat starts with is the smithy's, and a joiner
 *  waiting on iron no gatherer brings stands idle. */
const IRON_GOOD_ID = 'iron';

/** Owner ruling: a joiner makes wooden tools only to earn the iron tool, from then on iron tools while iron
 *  comes in ({@link IRON_GOOD_ID}), or {@link NO_IRON_SEAT} without; while the iron tools lie at
 *  {@link JOINERY_TOOL_GLUT_UNITS} he works the {@link FURNITURE_SEAT}. */
const JOINERY_SEAT: CraftSeat = {
  until: 'tool_iron',
  works: ['tool_wooden'],
  otherwise: {
    whileGathered: IRON_GOOD_ID,
    works: { goods: ['tool_iron'], glut: { tool_iron: JOINERY_TOOL_GLUT_UNITS }, otherwise: FURNITURE_SEAT },
    otherwise: NO_IRON_SEAT,
  },
};

/** The handcarts standing free at which the seat stops building more (authored): a
 *  spare one waits for the next carrier hired. */
export const AI_FREE_HANDCARTS = 2;

/** A joiner of the upgraded tools joinery: handcarts and iron tools in turn while fewer than
 *  {@link AI_FREE_HANDCARTS} carts stand free, a {@link JOINERY_SEAT} otherwise. */
const HANDCART_SEAT: CraftSeat = {
  fleet: 'handcart',
  beside: ['tool_iron'],
  freeOnly: true,
  cap: AI_FREE_HANDCARTS,
  resume: AI_FREE_HANDCARTS - 1,
  otherwise: JOINERY_SEAT,
};

/** A joiner of the ship joinery: small ships while the seat's fleet stands under its landing fleet,
 *  counting a sunk ship out, and the upgraded joinery's handcarts and tools between those runs. */
const SHIP_SEAT: CraftSeat = { fleet: 'ship_small', cap: LANDING_FLEET, otherwise: HANDCART_SEAT };

/** A joiner of the ship joinery while the seat's colony owes a trade ship, else a {@link SHIP_SEAT}. */
const TRADE_SHIP_SEAT: CraftSeat = { fleet: TRADE_SHIP_ID, cap: COLONY_TRADE_FLEET, otherwise: SHIP_SEAT };

/** The shoes a tailor keeps in stock (authored): every settler wears a pair out, and no bill or shelf sizes
 *  them. */
export const SHOES_STOCK_UNITS = 24;

/** The shoes under which a second tailor sews them ahead of anything but the army's clothing (authored):
 *  parchment takes the same leather. */
const SHOES_FLOOR_UNITS = 8;

/** The parchments made ahead of the men waiting for one (authored): the trades take them as fast as they are
 *  made, so this sizes the tailors' share of the work, not the parchments the seat ends up with. */
const PARCHMENTS_AHEAD = 2;

/** {@link PARCHMENTS_AHEAD} of a nation whose herds yield the most leather. Owner ruling: the Saracens make
 *  more parchment. */
const HUSBANDRY_PARCHMENTS_AHEAD = 8;

/** Owner ruling: an input good is kept in a small buffer sized to what consumes it, one cycle's unit per
 *  operator of the seat's workshops that take it. */
export const INPUT_UNITS_PER_CONSUMER = 1;

/** Every armour a recruit may take: an army want for armour reads them all. */
const ARMOUR_GOOD_IDS: readonly string[] = ['armor_plate', 'armor_chain', 'armor_leather', 'armor_wool'];

const ARMY_ARMOUR: StockTarget = { kind: 'army', need: 'armour' };
const ARMY_LONG_SWORD: StockTarget = { kind: 'army', need: 'sword', weapon: 'long' };
const ARMY_SHORT_SWORD: StockTarget = { kind: 'army', need: 'sword', weapon: 'short' };
const ARMY_SPEAR: StockTarget = { kind: 'army', need: 'spear' };
const ARMY_LONG_BOW: StockTarget = { kind: 'army', need: 'bow', weapon: 'long' };
const ARMY_SHORT_BOW: StockTarget = { kind: 'army', need: 'bow', weapon: 'short' };
const INPUT_BUFFER: StockTarget = { kind: 'consumers', perConsumer: INPUT_UNITS_PER_CONSUMER };

/** Owner ruling: the economy first, the army shortly before the deadline. An iron-rich seat stocks two
 *  waves of each iron arm from its barracks lead on, so the draft, which takes no more men into a class
 *  than the arms in stock, finds plate, chain and iron weapons rather than short bows and leather. Without
 *  it the upper smiths of a crowded diamentowa_dolina seat rested at a wave's reserve while its army fought
 *  in leather from game minute 60. */
const IRON_ARMS_READY_UNITS = 2 * ARMY_RESERVE_UNITS;
const READY_ARMOUR: StockTarget = { ...ARMY_ARMOUR, readyStock: IRON_ARMS_READY_UNITS };
const READY_LONG_SWORD: StockTarget = { ...ARMY_LONG_SWORD, readyStock: IRON_ARMS_READY_UNITS };
const READY_SHORT_SWORD: StockTarget = { ...ARMY_SHORT_SWORD, readyStock: IRON_ARMS_READY_UNITS };
const READY_SPEAR: StockTarget = { ...ARMY_SPEAR, readyStock: IRON_ARMS_READY_UNITS };

/** The units of a battle good made beyond the soldiers waiting for one (authored), for the next draft. */
const BATTLE_GOOD_SPARE_UNITS = 3;

/** The soldiers without a thrown weapon the smiths' want counts at once (authored), so arming a large army
 *  with it never outweighs the arms themselves in the crew's spare hands. */
const THROWN_WEAPONS_AT_ONCE = 8;

/** The nation's own weapon to throw, for every soldier who fights with a sword or a spear. Owner ruling: a
 *  strong focus on it; the smiths' share is authored, about a man's part of the weapon, armour and thrown
 *  weapon each soldier takes. */
const THROWN_WEAPONS: StockWant = {
  goods: ['throwing_axe', 'javelin'],
  target: { kind: 'bagged', most: THROWN_WEAPONS_AT_ONCE, spare: BATTLE_GOOD_SPARE_UNITS },
  oneIn: 3,
};

/** Short swords as the strength amulet's input. */
const SHORT_SWORD_INPUT: StockWant = { goods: ['sword_short'], target: INPUT_BUFFER };

/** The smiths' weapons for the army. Owner ruling: long swords and iron spears first, short swords for the
 *  nation's share of the swordsmen, for all of them until the long sword is earned. */
const WEAPON_WANTS: readonly StockWant[] = [
  { goods: ['sword_long'], target: ARMY_LONG_SWORD },
  { goods: ['spear_iron'], target: ARMY_SPEAR },
  { goods: ['sword_short'], target: ARMY_SHORT_SWORD },
  THROWN_WEAPONS,
  SHORT_SWORD_INPUT,
];

/** Past every want a smith forges short swords while the long sword is still to earn, and from then on the
 *  army's arms for stock (the surplus wants, `./craft-stock.ts`). */
const SMITH_OVERFLOW: readonly CraftSeat[] = [
  { until: 'sword_long', works: ['sword_short'], otherwise: REST_SEAT },
];

/** On a seat rich in iron the smith past every want keeps forging long swords until he has earned chain
 *  mail, whose discovery opens the upper smithy: resting there left a lone lower smith short of it at game
 *  minute 90 on a crowded diamentowa_dolina seat. Short swords only while the long sword is still to earn,
 *  the army's arms for stock once chain mail is earned. */
const IRON_ARMS_SMITH_OVERFLOW: readonly CraftSeat[] = [
  {
    until: 'sword_long',
    works: ['sword_short'],
    otherwise: { until: 'armor_chain', works: ['sword_long'], otherwise: REST_SEAT },
  },
];

/** Owner ruling: on a seat rich in iron the army of every nation wears plate and chain mail, forged beside
 *  the weapons, the iron of a thrown weapon taken out of the same stock. The
 *  armour want reads the iron armour alone: the leather the tailors sewed before plate was earned would
 *  otherwise stand in for it. */
const IRON_ARMS_SMITHY: StockCraftPlan = {
  wants: [
    { goods: ['armor_plate', 'armor_chain'], target: READY_ARMOUR },
    { goods: ['sword_long'], target: READY_LONG_SWORD },
    { goods: ['spear_iron'], target: READY_SPEAR },
    { goods: ['sword_short'], target: READY_SHORT_SWORD },
    THROWN_WEAPONS,
    SHORT_SWORD_INPUT,
  ],
  overflow: IRON_ARMS_SMITH_OVERFLOW,
};

/** Owner ruling: a seat with little iron forges weapons alone and dresses its army in tunics. */
const IRON_WEAPONS_SMITHY: StockCraftPlan = { wants: WEAPON_WANTS, overflow: SMITH_OVERFLOW };

/** Owner ruling: long and short bows for the archers, the short ones for the nation's share of them and for
 *  all until the long bow is earned, and long bows as the precision amulet's input; wooden spears as the
 *  iron spear's input and, until the iron spear is earned or where no smith forges one, for the spearmen.
 *  Past every want an armourer makes both earners while the long bow is still to earn, and from then on the
 *  wanted goods for stock. The smiths' input has a man of its own, as the archers' two bows would keep both
 *  armourers of the one armoury most seats raise. */
const ARMORY: StockCraftPlan = {
  wants: [
    { goods: ['bow_long'], target: ARMY_LONG_BOW },
    { goods: ['bow_short'], target: ARMY_SHORT_BOW },
    { goods: ['spear_wooden'], target: ARMY_SPEAR, until: 'spear_iron' },
    { goods: ['spear_wooden'], target: INPUT_BUFFER, oneIn: 2 },
    { goods: ['bow_long'], target: INPUT_BUFFER },
  ],
  overflow: [{ until: 'bow_long', works: ['bow_short', 'spear_wooden'], otherwise: REST_SEAT }],
};

/** Our rule: where the nation makes the crossbow, it takes the long bow's place among the archers once
 *  earned, from iron the smiths can spare; without spare iron long bows fill in for the crossbows lacking. */
const CROSSBOW_ARMORY: StockCraftPlan = {
  ...ARMORY,
  wants: [
    { goods: ['crossbow'], target: ARMY_LONG_BOW },
    ...ARMORY.wants.map(
      (want): StockWant =>
        want.target === ARMY_LONG_BOW
          ? { ...want, counts: ['bow_long', 'crossbow'], insteadOf: 'crossbow' }
          : want,
    ),
  ],
  sparing: ['crossbow'],
};

/** Shoes toward their stock, and under {@link SHOES_FLOOR_UNITS} a second tailor on them. */
const SHOES_WANTS: readonly StockWant[] = [
  { goods: ['shoes'], target: { kind: 'units', units: SHOES_FLOOR_UNITS } },
  { goods: ['shoes'], target: { kind: 'units', units: SHOES_STOCK_UNITS } },
];

/** Parchments for the men whose trade learns from one, `ahead` at once. */
function parchments(ahead: number): StockWant {
  return { goods: ['parchment'], target: { kind: 'bagged', most: ahead } };
}

const PARCHMENT_WANT: StockWant = parchments(PARCHMENTS_AHEAD);

/** Owner ruling: on a seat rich in iron leather armour is only the defence amulet's input and the army's
 *  armour until plate is earned; the tailors keep shoes in stock and sew the wanted goods for stock past
 *  their wants. Tunics stand in for the leather armour until plate is earned. From then on leather armour
 *  still dresses the soldiers the smiths have left without any (authored). */
const IRON_ARMS_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_leather'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS, until: 'armor_plate' },
    { goods: ['armor_wool'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS, until: 'armor_plate' },
    { goods: ['armor_leather'], target: { kind: 'bareSoldiers' }, counts: ARMOUR_GOOD_IDS },
    ...SHOES_WANTS,
    { goods: ['armor_leather'], target: INPUT_BUFFER },
    PARCHMENT_WANT,
  ],
  overflow: [],
};

/** Owner ruling: a seat with little or no iron sews no leather armour, only tunics for the army and shoes,
 *  past their stock lines too. */
const TUNIC_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_wool'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS },
    ...SHOES_WANTS,
    PARCHMENT_WANT,
  ],
  overflow: [],
};

/** Owner ruling: a tunic seat that keeps cattle but no pair of sheep sews leather armour for the army in
 *  the tunics' place, and shoes. */
const LEATHER_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_leather'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS },
    ...SHOES_WANTS,
    PARCHMENT_WANT,
  ],
  overflow: [],
};

/** The armour the tailors sew. */
const SEWN_ARMOUR_GOOD_IDS: readonly string[] = ['armor_leather', 'armor_wool'];

/** Owner ruling: a nation with a mixed herd sews tunics and leather armour for the army whatever
 *  its side and herd, beside the smiths' plate, which the draft still takes first, and more parchment. */
const HUSBANDRY_TAILOR: StockCraftPlan = {
  wants: [
    { goods: SEWN_ARMOUR_GOOD_IDS, target: ARMY_ARMOUR },
    ...SHOES_WANTS,
    { goods: ['armor_leather'], target: INPUT_BUFFER },
    parchments(HUSBANDRY_PARCHMENTS_AHEAD),
  ],
  overflow: [],
};

/** The coins a mint seat strikes. */
const COIN_SEAT: CraftSeat = ['coin'];

/** The seat of `amulet`, coins until it is earned. Owner ruling: a coiner keeps to his own amulet, so
 *  its inputs and experience pile up, and strikes coins, with no cap, as the barracks coin drill spends
 *  them, only while its input is out of store: its `fedBy` good, or without one any of its recipe's, which
 *  differs by nation for the wanderer's. */
function amuletSeat(amulet: string, fedBy?: string): CraftSeat {
  const works = { good: amulet, ...(fedBy === undefined ? {} : { fedBy }), unfed: COIN_SEAT };
  return { until: amulet, works: COIN_SEAT, otherwise: works };
}

const STRENGTH_SEAT = amuletSeat('amulet_strength', 'sword_short');
const DEFENCE_SEAT = amuletSeat('amulet_defense', 'armor_leather');
const PRECISION_SEAT = amuletSeat('amulet_crithit', 'bow_long');
const SPEED_SEAT = amuletSeat('amulet_speed', 'shoes');
const WANDERER_SEAT = amuletSeat('amulet_wanderer');

/** Owner ruling: the seat's coiners, over all its mints, take the strength, defence and precision amulets
 *  and the coins in turn, so a lone mint strikes strength and defence, the second adds precision and
 *  coins. The third adds speed and the wanderer's (authored). */
const MINT: StockCraftPlan = {
  wants: [],
  overflow: [STRENGTH_SEAT, DEFENCE_SEAT, PRECISION_SEAT, COIN_SEAT, SPEED_SEAT, WANDERER_SEAT],
};

/** A mint of a nation that drills its soldiers further on coins: every second coiner strikes them
 *  (authored). */
const COIN_MINT: StockCraftPlan = {
  wants: [],
  overflow: [STRENGTH_SEAT, DEFENCE_SEAT, PRECISION_SEAT, SPEED_SEAT, WANDERER_SEAT].flatMap((amulet) => [
    amulet,
    COIN_SEAT,
  ]),
};

/** The percent of the men who are no fighters that are to carry a beer (authored). A mug's three sips hold
 *  the company bar for half an hour, so a third of them always served takes about a quarter of the brew. */
const BEER_DRINKERS_PCT = 33;

/** The drinks brewed beyond the men waiting for one (authored). */
const DRINK_SPARE_UNITS = 2;

/** Of a nation that brews beer beside its mead: a brewer on each while both are short and every other on
 *  mead, then all of them on mead once enough men carry a beer. */
const TWO_DRINK_BREWERY: StockCraftPlan = {
  wants: [
    { goods: ['mead'], target: { kind: 'bagged', spare: DRINK_SPARE_UNITS } },
    { goods: ['beer'], target: { kind: 'bagged', pct: BEER_DRINKERS_PCT, spare: DRINK_SPARE_UNITS } },
  ],
  overflow: [],
};

/** The bows and wooden spears in stock at which the easy seat's first armourer drops that line (authored). */
const ARMOURY_GLUT_UNITS = 20;

/** Owner ruling: a druid boils holy oil, the cheapest brew, only to learn the potions: every brew trains
 *  his general track, which their discovery and his own right to brew them read. */
const LEARNING_DRUID: CraftSeat = {
  until: 'potion_heal_big',
  each: true,
  works: ['holy_oil'],
  otherwise: REST_SEAT,
};

/** Owner ruling: the temple's bill takes a unit of holy oil and its priests bless with more. Its want ends at the
 *  shelf the temple declares: past it the want would never end, as the homes burn every unit left outside. */
const TEMPLE_OIL: StockWant = {
  goods: ['holy_oil'],
  target: { kind: 'fuel', building: 'work_temple' },
  oneIn: 2,
};

/** The holy oil a seat keeps that may raise the pyramid (authored): the 20 units of one storm, and ten
 *  for the temple and the next. Boiled from the first druid on, it brings him to the forty works the pyramid opens at, which the
 *  slower draughts took past game minute 100 on half of eight maps, and the first storm is charged soon
 *  after the house stands. */
const STORM_OIL_UNITS = 30;

const STORM_OIL: StockWant = {
  goods: ['holy_oil'],
  target: { kind: 'units', units: STORM_OIL_UNITS },
  oneIn: 2,
};

/** The coins the pyramid's priests offer beside the oil, up to the shelf it declares (authored): struck by every
 *  second coiner, and none before it stands, as they take the gold its bill waits for. */
const STORM_COINS: StockWant = {
  goods: ['coin'],
  target: { kind: 'fuel', building: 'work_pyramid' },
  oneIn: 2,
};

/** The Greek fire a Byzantine catapult's yard takes, up to one yard's bill (authored). */
const CATAPULT_FIRE: StockWant = {
  goods: ['greek_fire'],
  target: { kind: 'yardBill', vehicle: 'catapult' },
  oneIn: 2,
};

/** The brews only some nations know, a man's worth of battle in each. */
const BATTLE_BREWS: readonly string[] = ['potion_berserker', 'poison', 'greek_fire'];

const NATIONAL_BREWS: readonly string[] = [...BATTLE_BREWS, 'balm_heal'];

/** A nation's draught and its balm each in its own druids' hands, a man each in a crew of two, so that the third
 *  of a full hut is left to the big healing potion: with half the crew on the draught 28 seats made none by game
 *  minute 100. */
const DRAUGHT_AND_BALM: readonly Pick<StockWant, 'goods' | 'oneIn'>[] = [
  { goods: BATTLE_BREWS, oneIn: 3 },
  { goods: ['balm_heal'], oneIn: 4 },
];

/** The upper hut's brews for `pct` percent of the soldiers each serves, or for all. Owner ruling: the
 *  nation's own come first and in volume, which is half the druids and the lone one, in turn where it has
 *  two or as `brews` lists them, then the big healing potion and the agility potion. Its `oil` goes ahead of
 *  them all. */
function druidHut(
  pct?: number,
  oil: StockWant = TEMPLE_OIL,
  brews: readonly Pick<StockWant, 'goods' | 'oneIn'>[] = [{ goods: NATIONAL_BREWS, oneIn: 2 }],
): StockCraftPlan {
  const target: StockTarget = {
    kind: 'bagged',
    ...(pct === undefined ? {} : { pct }),
    spare: BATTLE_GOOD_SPARE_UNITS,
  };
  return {
    wants: [
      oil,
      CATAPULT_FIRE,
      ...brews.map((brew): StockWant => ({ ...brew, target })),
      { goods: ['potion_heal_big'], target },
      { goods: ['potion_agility'], target },
    ],
    overflow: [LEARNING_DRUID],
  };
}

/**
 * The product plans per workplace type (authored). Smithies, armouries, tailors, mints and druids pick from
 * stock each decision (owner ruling, {@link StockCraftPlan}); the rest keep fixed seats whose lists
 * interleave so a partly staffed type already runs its main lines. Whatever the lists say, a product the
 * build order runs short of comes first (`tuneCraftCounters`); over the lists, a type's sink takes the whole
 * crew while its stocked products lie at glut (`sinkHolds`). The reason for each row stands beside it.
 */
export const CRAFT_PLANS_BY_BUILDING_ID: Readonly<Record<string, CraftPlan>> = {
  // The lower joinery makes wooden tools alone, so its joiner rests once the iron tool is earned.
  work_joinery_00: { seats: [{ until: 'tool_iron', works: ['tool_wooden'], otherwise: REST_SEAT }] },
  // The second joiner of the tools joinery makes furniture first while it lies under its line, the first
  // keeps his tools first: the tools seldom lie at their line, so furniture behind them is rarely made.
  work_joinery_01: {
    seats: [JOINERY_SEAT, furnishing(JOINERY_SEAT)],
    unfed: NO_IRON_SEAT,
    sparing: WOODEN_TOOLS,
  },
  // The upgraded joinery's joiners build the carriers' handcarts in turn with iron tools while few stand
  // spare. Owner ruling: its three joiners weigh furniture higher, so the second and the third make it
  // first.
  work_joinery_02: {
    seats: [HANDCART_SEAT, furnishing(HANDCART_SEAT), furnishing(HANDCART_SEAT)],
    unfed: NO_IRON_SEAT,
    sparing: WOODEN_TOOLS,
  },
  // The middle pottery's two potters work bricks and tiles. Owner ruling: at the top tier the first potter
  // always works crockery, which stocked homes and the druids' potions take, and no short building
  // material takes him; the second and third work bricks and tiles and turn to crockery only while both
  // lie at their glut lines. A lone potter works the building materials.
  work_pottery_01: { seats: [['brick', 'tile']] },
  work_pottery_02: {
    seats: [['crockery'], ['brick', 'tile'], ['brick', 'tile']],
    alone: ['brick', 'tile'],
    firm: ['crockery'],
    sink: ['crockery'],
  },
  work_mason_hut_01: { seats: [['pillar', 'ornament']] },
  // Both breeders raise cattle for the leather of shoes and leather armour (owner ruling, iron arms), and the
  // other leather species of a nation that keeps them.
  work_animal_farm: { seats: [LEATHER_SPECIES] },
  work_tailor_00: IRON_ARMS_TAILOR,
  work_tailor_01: IRON_ARMS_TAILOR,
  work_bakery_01: { seats: [['bread']] },
  work_smithy_00: IRON_ARMS_SMITHY,
  work_smithy_01: IRON_ARMS_SMITHY,
  work_armory_00: ARMORY,
  work_armory_01: ARMORY,
  // The lower hut boils only holy oil, for the temple once its druid has learned the potions.
  work_druid_00: { wants: [TEMPLE_OIL], overflow: [LEARNING_DRUID] },
  work_druid_01: druidHut(),
  work_coin_mint: MINT,
};

/** The catapults a hard seat keeps at most (authored): at this many standing, the catapult
 *  joinery's crew turns to iron tools. */
export const AI_CATAPULT_CAP = 15;

/** The catapults a hard seat has fallen back to when the catapult joinery's crew takes catapults up again
 *  (authored), a band under {@link AI_CATAPULT_CAP} so one loss does not flip the crew. */
export const AI_CATAPULT_RESUME = 12;

/** Owner ruling: on the island plan the carpenter earns the small ship first. Until then he turns wood into
 *  tools beside the iron ones, as any finished product trains the general track and iron came in at a tool
 *  every four game minutes on arabskie_wyspy_wolna_gra_mieszana; his worker rotation passes over the recipe
 *  his shelves cannot feed. The discovery's thirty cycles bound the wood he takes, and the sites' lack and
 *  the stock lines take it from him first. */
export const ISLAND_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  work_joinery_01: {
    seats: [
      {
        until: 'ship_small',
        works: {
          whileGathered: IRON_GOOD_ID,
          works: {
            goods: ['tool_iron', 'tool_wooden'],
            glut: { tool_iron: JOINERY_TOOL_GLUT_UNITS, tool_wooden: WOODEN_TOOL_GLUT_UNITS },
          },
          otherwise: NO_IRON_SEAT,
        },
        otherwise: JOINERY_SEAT,
      },
    ],
    unfed: NO_IRON_SEAT,
    sparing: WOODEN_TOOLS,
  },
};

/** The plans per role of a workplace type whose buildings each take a role by where they stand
 *  (`joineryRoles`), by stable content id. */
export type JoineryRolePlans = Readonly<Record<string, Readonly<Record<JoineryRole, CraftPlan>>>>;

/** The role plans of a seat keeping `cap` catapults and building again from `resume` (authored): the
 *  top-tier joinery's whole crew builds catapults up to the cap and a {@link JOINERY_SEAT}'s goods past
 *  it, or a {@link SHIP_SEAT}'s ships and carts.
 *  Such a type takes no {@link CRAFT_PLANS_BY_BUILDING_ID} row. */
export function joineryRolePlans(cap: number, resume: number): JoineryRolePlans {
  // A seat that keeps no catapults works tools alone: a fleet seat capped at none would take catapults
  // up again at every decision its fleet lies at the resume line.
  const catapultSeat: CraftSeat =
    cap === 0 ? JOINERY_SEAT : { fleet: 'catapult', cap, resume, otherwise: JOINERY_SEAT };
  return {
    [ROLE_JOINERY_ID]: {
      catapult: { seats: [catapultSeat], unfed: NO_IRON_SEAT, sparing: WOODEN_TOOLS },
      ship: { seats: [TRADE_SHIP_SEAT], unfed: NO_IRON_SEAT, sparing: WOODEN_TOOLS },
    },
  };
}

/** Owner ruling: a colony's level-4 joinery builds carts, ships and iron tools, whose tools alone go home.
 *  Its first joiner builds the seat's ships while it needs them over the sea, by the fleet caps home's ship
 *  joinery works to, and handcarts otherwise; it takes no catapults, which are home's, and no furniture,
 *  which home's homes would never get (its crew reads no homes, `SeatChoice.homes`) (authored). */
const colonyJoineryPlan = (ships: boolean): CraftPlan => ({
  seats: [ships ? TRADE_SHIP_SEAT : HANDCART_SEAT, JOINERY_SEAT, JOINERY_SEAT],
  unfed: NO_IRON_SEAT,
  sparing: WOODEN_TOOLS,
});
export const COLONY_JOINERY_PLAN = colonyJoineryPlan(false);
export const COLONY_SHIP_JOINERY_PLAN = colonyJoineryPlan(true);

/** The role plans of a seat keeping no catapults (owner ruling: a seat with no room to grow builds none). */
export const NO_CATAPULT_ROLE_PLANS: JoineryRolePlans = joineryRolePlans(0, 0);

/** The hard seat's role plans. */
export const CRAFT_PLANS_BY_JOINERY_ROLE: JoineryRolePlans = joineryRolePlans(
  AI_CATAPULT_CAP,
  AI_CATAPULT_RESUME,
);

const EASY_BREWS_PCT = 33;

/**
 * The easy seat's plans over {@link CRAFT_PLANS_BY_BUILDING_ID} (authored): its one mint strikes coins
 * only, and its smithies and armoury make each class's weaker weapon beside the best, since it arms its
 * recruits with either: the short sword takes less iron than the long one, the wooden spear and the short
 * bow only wood. Its nation's goods come in small numbers: the thrown weapon in turn with one smith's short
 * swords, the crossbow in turn with one armourer's long bows while iron can be spared, the druids' brews for
 * a third of the soldiers each serves.
 */
export const EASY_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  work_coin_mint: { seats: [['coin']] },
  work_druid_01: druidHut(EASY_BREWS_PCT),
  work_smithy_01: {
    seats: [['sword_short', ...THROWN_WEAPONS.goods], ['armor_chain'], ['sword_long'], ['spear_iron']],
  },
  work_armory_01: {
    seats: [
      {
        goods: ['bow_short', 'spear_wooden'],
        glut: { bow_short: ARMOURY_GLUT_UNITS, spear_wooden: ARMOURY_GLUT_UNITS },
        otherwise: ['bow_long'],
      },
      ['bow_long', 'crossbow'],
    ],
    sparing: ['crossbow'],
  },
};

/**
 * The plans of a seat dressing its army in tunics over its difficulty's (owner ruling): one breeder of each
 * farm raises sheep for the tunics' wool and the other cattle for the shoes' leather, and the tailors sew
 * tunics and shoes, never leather armour.
 */
export const NATURAL_ARMS_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  work_animal_farm: { seats: [['sheep'], LEATHER_SPECIES] },
  work_tailor_00: TUNIC_TAILOR,
  work_tailor_01: TUNIC_TAILOR,
};

/**
 * The plans of a seat with little iron over its difficulty's (owner ruling on krwawa_rzeka): the tunic
 * seat's breeders and tailors, and smiths on weapons alone, since plate for the army is out of reach.
 */
export const IRON_WEAPONS_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  ...NATURAL_ARMS_CRAFT_PLANS,
  work_smithy_00: IRON_WEAPONS_SMITHY,
  work_smithy_01: IRON_WEAPONS_SMITHY,
};

/** The rows over a seat's side plans by the livestock it keeps (owner ruling, `../herd.ts`): its breeders
 *  raise only the species it keeps a pair of, and a seat keeping only sheep sews tunics, whatever its side.
 *  A tunic seat keeping only cattle sews leather armour ({@link TUNIC_HERD_CRAFT_PLANS}). */
export const HERD_CRAFT_PLANS: Readonly<Record<HerdKept, Readonly<Record<string, CraftPlan>>>> = {
  both: {},
  none: {},
  cattle: { work_animal_farm: { seats: [LEATHER_SPECIES] } },
  sheep: {
    work_animal_farm: { seats: [['sheep']] },
    work_tailor_00: TUNIC_TAILOR,
    work_tailor_01: TUNIC_TAILOR,
  },
};

/** {@link HERD_CRAFT_PLANS} for a seat dressing its army in tunics. */
export const TUNIC_HERD_CRAFT_PLANS: Readonly<Record<HerdKept, Readonly<Record<string, CraftPlan>>>> = {
  ...HERD_CRAFT_PLANS,
  cattle: {
    ...HERD_CRAFT_PLANS.cattle,
    work_tailor_00: LEATHER_TAILOR,
    work_tailor_01: LEATHER_TAILOR,
  },
};

/** What a seat's nation does that its plans follow. */
export type NationCraftTrait =
  /** Its breeders breed several species in one feeding (`mixedHerd`). */
  | 'mixedHerd'
  /** It drills its soldiers further on coins. */
  | 'coins'
  /** It may brew beer. */
  | 'beer'
  /** It may make crossbows. */
  | 'crossbow'
  /** It may raise the pyramid (`seatRaisesStormHouse`). */
  | 'storm'
  /** It brews a battle draught and a healing balm, on a seat fond of its special goods (`nationGoods`,
   *  `../difficulty.ts`). */
  | 'twoBrews'
  /** Both of the last two. */
  | 'stormAndTwoBrews'
  /** It lives off hunters' houses (`../herd.ts`). */
  | 'hunterHuts';

/** The rows over a seat's plans by each {@link NationCraftTrait} of its nation. A row its difficulty plans
 *  for itself stays. */
export const NATION_CRAFT_PLANS: Readonly<Record<NationCraftTrait, Readonly<Record<string, CraftPlan>>>> = {
  // Every species it may keep, whatever its side and herd: a species without a pair costs the feeding
  // nothing, and a stray of it is taken in only while a breeder tends it.
  mixedHerd: {
    work_animal_farm: { seats: [['sheep', ...LEATHER_SPECIES]] },
    work_tailor_00: HUSBANDRY_TAILOR,
    work_tailor_01: HUSBANDRY_TAILOR,
  },
  coins: { work_coin_mint: COIN_MINT },
  beer: { work_brewery: TWO_DRINK_BREWERY },
  crossbow: { work_armory_01: CROSSBOW_ARMORY },
  storm: {
    work_druid_00: { wants: [STORM_OIL], overflow: [LEARNING_DRUID] },
    work_druid_01: druidHut(undefined, STORM_OIL),
    work_coin_mint: { ...MINT, wants: [STORM_COINS] },
  },
  // The poison has druids of its own: in turn with the balm, which takes water and herbs alone, seven balms
  // were made for a poison, as the turn passes over the brew whose crockery the hut still waits for.
  twoBrews: { work_druid_01: druidHut(undefined, TEMPLE_OIL, DRAUGHT_AND_BALM) },
  stormAndTwoBrews: {
    work_druid_00: { wants: [STORM_OIL], overflow: [LEARNING_DRUID] },
    work_druid_01: druidHut(undefined, STORM_OIL, DRAUGHT_AND_BALM),
  },
  // Its leather comes from the huts, so its breeders raise sheep alone.
  hunterHuts: { work_animal_farm: { seats: [['sheep']] } },
};

/** The sides whose rows lie over a seat's difficulty plans, and those rows. */
export const SIDE_CRAFT_PLANS: readonly (readonly [EconomicSide, Readonly<Record<string, CraftPlan>>])[] = [
  ['naturalArms', NATURAL_ARMS_CRAFT_PLANS],
  ['ironWeapons', IRON_WEAPONS_CRAFT_PLANS],
];

/** The run a workshop opens with once built, by stable content ids (authored): its whole crew works only
 *  `good` until that building has finished `cycles` of it, then the seat lists apply. Tiles and marble come
 *  only from these tiers and the next bills wait on both. */
export const CRAFT_OPENING_RUN_BY_BUILDING_ID: Readonly<
  Record<string, { readonly good: string; readonly cycles: number }>
> = {
  work_pottery_01: { good: 'tile', cycles: 5 },
  work_mason_hut_01: { good: 'ornament', cycles: 5 },
};
