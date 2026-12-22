import type { EconomicSide } from '../../../components/index.js';
import { TRADE_SHIP_ID } from '../colony/sea/trade-ship.js';
import { TEMPLE_OIL_UNITS } from '../colony/settlement/industry.js';
import type { HerdKept } from '../herd.js';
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
 * One operator seat's products, by stable content ids. A plain list is worked as is. A `glut` seat drops
 * each of its `goods` while the seat holds at least that many units of it (the summary bar's figure:
 * stores, workshop shelves, hands and the heaps in reach), and takes it back once the stock has fallen its
 * `band` (default {@link CRAFT_GLUT_BAND_UNITS}) under the glut; while every capped good is dropped it
 * works `otherwise`, or the whole list when there is none. With `spareOnly` it also drops, for an
 * apprentice too, a good whose inputs the sites cannot spare (`inputsSpare`). A `firstFed` seat
 * works the first of its lines whose `input` the seat holds a unit of, and while it holds none of them its
 * `unfed` seat, or every line when it has none. A good with supply lines
 * (`SeatSupply`) takes no authored glut: {@link SeatCraftPlan.sink} covers it. A `firstEnabled` seat
 * works the first of its seats that names a good the seat may make right now, so a better product
 * replaces weaker ones once earned. An `until` seat works `works` until the seat has earned the good it
 * names and `otherwise` from then on. A `whileOwned` seat works `works` while the seat owns a building of
 * that type, standing or a site, and `otherwise` meanwhile. A `whileGathered` seat works `works` while a
 * gatherer of the seat, at home or on a colony, is held to the good it names (`seatGathers`), and
 * `otherwise` meanwhile. A `homeWare` seat works the household ware it names while its stock lies under one
 * unit per `homesPerUnit` of the seat's built homes the ware serves, rounded up, and from inputs the sites
 * can spare (`inputsSpare`), `otherwise` from then on. The stock is the seat's figure, so what the
 * homes hold in their pools is not counted. A `yardBill` seat works the goods of its workplace that the yard
 * of the seat's vehicle good it names (`seatVehicleGood`) takes, while the seat holds fewer than
 * that bill asks and a fleet seat of its plans builds that vehicle, and `otherwise` meanwhile. A `rest`
 * seat stops every product of its operator.
 * Over every kind, a seat whose goods all lack their inputs (`inputsInStock`) works the next seat's in
 * the plan with one that has them, {@link SeatCraftPlan.unfed} last, and its own while none has.
 */
export type CraftSeat =
  | readonly string[]
  | {
      readonly goods: readonly string[];
      readonly glut: Readonly<Record<string, number>>;
      readonly band?: number;
      readonly spareOnly?: true;
      readonly otherwise?: CraftSeat;
    }
  | {
      readonly firstFed: readonly { readonly good: string; readonly input: string }[];
      readonly unfed?: CraftSeat;
    }
  | { readonly firstEnabled: readonly CraftSeat[] }
  | { readonly until: string; readonly works: CraftSeat; readonly otherwise: CraftSeat }
  | { readonly whileOwned: string; readonly works: CraftSeat; readonly otherwise: CraftSeat }
  | { readonly whileGathered: string; readonly works: CraftSeat; readonly otherwise: CraftSeat }
  | { readonly homeWare: string; readonly homesPerUnit: number; readonly otherwise: CraftSeat }
  | { readonly yardBill: string; readonly otherwise: CraftSeat }
  | typeof REST_SEAT
  | FleetSeat;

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

/** Owner ruling: an input good is kept in a small buffer sized to what consumes it, one cycle's unit per
 *  operator of the seat's workshops that take it. */
export const INPUT_UNITS_PER_CONSUMER = 1;

/** Every armour a recruit may take: an army want for armour reads them all. */
const ARMOUR_GOOD_IDS: readonly string[] = ['armor_plate', 'armor_chain', 'armor_leather', 'armor_wool'];

const ARMY_ARMOUR: StockTarget = { kind: 'army', need: 'armour' };
const ARMY_SWORD: StockTarget = { kind: 'army', need: 'sword' };
const ARMY_SPEAR: StockTarget = { kind: 'army', need: 'spear' };
const ARMY_BOW: StockTarget = { kind: 'army', need: 'bow' };
const INPUT_BUFFER: StockTarget = { kind: 'consumers', perConsumer: INPUT_UNITS_PER_CONSUMER };

/** Owner ruling: the economy first, the army shortly before the deadline. An iron-rich seat stocks two
 *  waves of each iron arm from its barracks lead on, so the draft, which takes no more men into a class
 *  than the arms in stock, finds plate, chain and iron weapons rather than short bows and leather. Without
 *  it the upper smiths of a crowded diamentowa_dolina seat rested at a wave's reserve while its army fought
 *  in leather from game minute 60. */
const IRON_ARMS_READY_UNITS = 2 * ARMY_RESERVE_UNITS;
const READY_ARMOUR: StockTarget = { ...ARMY_ARMOUR, readyStock: IRON_ARMS_READY_UNITS };
const READY_SWORD: StockTarget = { ...ARMY_SWORD, readyStock: IRON_ARMS_READY_UNITS };
const READY_SPEAR: StockTarget = { ...ARMY_SPEAR, readyStock: IRON_ARMS_READY_UNITS };

/** Owner ruling: short swords only as the strength amulet's input and, until the long sword is earned, to
 *  arm the swordsmen and earn it. */
const SHORT_SWORD_WANTS: readonly StockWant[] = [
  { goods: ['sword_short'], target: ARMY_SWORD, until: 'sword_long' },
  { goods: ['sword_short'], target: INPUT_BUFFER },
];

/** Owner ruling: the smiths focus on long swords and iron spears. */
const WEAPON_WANTS: readonly StockWant[] = [
  { goods: ['sword_long'], target: ARMY_SWORD },
  { goods: ['spear_iron'], target: ARMY_SPEAR },
  ...SHORT_SWORD_WANTS,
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

/** Owner ruling: on a seat rich in iron the army wears plate and chain mail, forged beside the weapons. The
 *  armour want reads the iron armour alone: the leather the tailors sewed before plate was earned would
 *  otherwise stand in for it. */
const IRON_ARMS_SMITHY: StockCraftPlan = {
  wants: [
    { goods: ['armor_plate', 'armor_chain'], target: READY_ARMOUR },
    { goods: ['sword_long'], target: READY_SWORD },
    { goods: ['spear_iron'], target: READY_SPEAR },
    ...SHORT_SWORD_WANTS,
  ],
  overflow: IRON_ARMS_SMITH_OVERFLOW,
};

/** Owner ruling: a seat with little iron forges weapons alone and dresses its army in tunics. */
const IRON_WEAPONS_SMITHY: StockCraftPlan = { wants: WEAPON_WANTS, overflow: SMITH_OVERFLOW };

/** Owner ruling: short bows only to arm the archers and earn the long bow, then long bows alone, for the
 *  archers and as the precision amulet's input; wooden spears as the iron spear's input and, until the
 *  iron spear is earned or where no smith forges one, for the spearmen. Past every want an armourer makes
 *  both earners while the long bow is still to earn, and from then on the wanted goods for stock. */
const ARMORY: StockCraftPlan = {
  wants: [
    { goods: ['bow_long'], target: ARMY_BOW },
    { goods: ['bow_short'], target: ARMY_BOW, until: 'bow_long' },
    { goods: ['spear_wooden'], target: ARMY_SPEAR, until: 'spear_iron' },
    { goods: ['spear_wooden'], target: INPUT_BUFFER },
    { goods: ['bow_long'], target: INPUT_BUFFER },
  ],
  overflow: [{ until: 'bow_long', works: ['bow_short', 'spear_wooden'], otherwise: REST_SEAT }],
};

/** Owner ruling: on a seat rich in iron leather armour is only the defence amulet's input and the army's
 *  armour until plate is earned; the tailors keep shoes in stock and sew the wanted goods for stock past
 *  their wants. Tunics stand in for the leather armour until plate is earned. */
const IRON_ARMS_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_leather'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS, until: 'armor_plate' },
    { goods: ['armor_wool'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS, until: 'armor_plate' },
    { goods: ['shoes'], target: { kind: 'units', units: SHOES_STOCK_UNITS } },
    { goods: ['armor_leather'], target: INPUT_BUFFER },
  ],
  overflow: [],
};

/** Owner ruling: a seat with little or no iron sews no leather armour, only tunics for the army and shoes,
 *  past their stock lines too. */
const TUNIC_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_wool'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS },
    { goods: ['shoes'], target: { kind: 'units', units: SHOES_STOCK_UNITS } },
  ],
  overflow: [],
};

/** Owner ruling: a tunic seat that keeps cattle but no pair of sheep sews leather armour for the army in
 *  the tunics' place, and shoes. */
const LEATHER_TAILOR: StockCraftPlan = {
  wants: [
    { goods: ['armor_leather'], target: ARMY_ARMOUR, counts: ARMOUR_GOOD_IDS },
    { goods: ['shoes'], target: { kind: 'units', units: SHOES_STOCK_UNITS } },
  ],
  overflow: [],
};

const STRENGTH_AMULET_LINE = { good: 'amulet_strength', input: 'sword_short' } as const;
const DEFENCE_AMULET_LINE = { good: 'amulet_defense', input: 'armor_leather' } as const;
const PRECISION_AMULET_LINE = { good: 'amulet_crithit', input: 'bow_long' } as const;
const AMULET_LINES = [STRENGTH_AMULET_LINE, DEFENCE_AMULET_LINE, PRECISION_AMULET_LINE] as const;

/** The coins a mint seat strikes. */
const COIN_SEAT: CraftSeat = ['coin'];

/** An amulet seat, coins until the amulet is earned. Owner ruling: a coiner keeps to his own amulet, so
 *  its inputs and experience pile up, and strikes coins, with no cap, as the barracks coin drill spends
 *  them, only while its input is out of store. */
function amuletSeat(line: (typeof AMULET_LINES)[number]): CraftSeat {
  return { until: line.good, works: COIN_SEAT, otherwise: { firstFed: [line], unfed: COIN_SEAT } };
}

/** Owner ruling: the seat's coiners, over all its mints, take the strength, defence and precision amulets
 *  and the coins in turn, so a lone mint strikes strength and defence, the second adds precision and
 *  coins. */
const MINT: StockCraftPlan = {
  wants: [],
  overflow: [...AMULET_LINES.map(amuletSeat), COIN_SEAT],
};

/** The bows and wooden spears in stock at which the easy seat's first armourer drops that line (authored). */
const ARMOURY_GLUT_UNITS = 20;

/** How many druids a seat's six huts employ. */
const DRUID_SEATS = 12;

/** Owner ruling: a druid boils holy oil, the cheapest brew, only to earn the big healing potion, and from
 *  then on brews the big potion alone. Every brew trains the druid's general track, which the potion's
 *  discovery reads, so the oil's one herb buys the same experience as a potion's eight inputs. */
const POTION_SEAT: CraftSeat = { firstEnabled: [['potion_heal_big'], ['holy_oil']] };

/** The band under {@link TEMPLE_OIL_UNITS}, which the seat's stock counts the temple's store in, at which
 *  the temple's druid takes the oil back (authored). */
const TEMPLE_OIL_BAND_UNITS = 1;

/** The first druid keeps the temple in holy oil while the seat owns one, a site or standing: its bill
 *  takes a unit and its blessing burns them (owner ruling). */
const TEMPLE_SEAT: CraftSeat = {
  whileOwned: 'work_temple',
  works: {
    goods: ['holy_oil'],
    glut: { holy_oil: TEMPLE_OIL_UNITS },
    band: TEMPLE_OIL_BAND_UNITS,
    otherwise: POTION_SEAT,
  },
  otherwise: POTION_SEAT,
};

/** Authored: the second druid brews what the seat's catapult yard takes of his hut's goods, such as
 *  the Byzantine catapult's Greek fire, up to one yard's bill. */
const CATAPULT_YARD_SEAT: CraftSeat = { yardBill: 'catapult', otherwise: POTION_SEAT };

/**
 * The product plans per workplace type (authored). Smithies, armouries, tailors and mints pick from stock
 * each decision (owner ruling, {@link StockCraftPlan}); the rest keep fixed seats whose lists interleave so
 * a partly staffed type already runs its main lines. Whatever the lists say, a product the build order runs
 * short of comes first (`tuneCraftCounters`); over the lists, a type's sink takes the whole crew while
 * its stocked products lie at glut (`sinkHolds`). The reason for each row stands beside it.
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
  // goats of a nation that keeps them, which give what an ox gives.
  work_animal_farm: { seats: [['cattle', 'goats']] },
  work_tailor_00: IRON_ARMS_TAILOR,
  work_tailor_01: IRON_ARMS_TAILOR,
  work_bakery_01: { seats: [['bread']] },
  work_smithy_00: IRON_ARMS_SMITHY,
  work_smithy_01: IRON_ARMS_SMITHY,
  work_armory_00: ARMORY,
  work_armory_01: ARMORY,
  // The druids boil holy oil until the big healing potion is earned and brew only it from then on; the
  // first keeps the temple in oil. The lower hut boils only holy oil.
  work_druid_00: { seats: [['holy_oil']] },
  work_druid_01: {
    seats: [
      TEMPLE_SEAT,
      CATAPULT_YARD_SEAT,
      ...Array.from({ length: DRUID_SEATS - 2 }, (): CraftSeat => POTION_SEAT),
    ],
  },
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

/**
 * The easy seat's plans over {@link CRAFT_PLANS_BY_BUILDING_ID} (authored): its one mint strikes coins
 * only, and its smithies and armoury make each class's weaker weapon beside the best, since it arms its
 * recruits with either: the short sword takes less iron than the long one, the wooden spear and the short
 * bow only wood.
 */
export const EASY_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  work_coin_mint: { seats: [['coin']] },
  work_smithy_01: { seats: [['sword_short'], ['armor_chain'], ['sword_long'], ['spear_iron']] },
  work_armory_01: {
    seats: [
      {
        goods: ['bow_short', 'spear_wooden'],
        glut: { bow_short: ARMOURY_GLUT_UNITS, spear_wooden: ARMOURY_GLUT_UNITS },
        otherwise: ['bow_long'],
      },
      ['bow_long'],
    ],
  },
};

/**
 * The plans of a seat dressing its army in tunics over its difficulty's (owner ruling): one breeder of each
 * farm raises sheep for the tunics' wool and the other cattle for the shoes' leather, and the tailors sew
 * tunics and shoes, never leather armour.
 */
export const NATURAL_ARMS_CRAFT_PLANS: Readonly<Record<string, CraftPlan>> = {
  work_animal_farm: { seats: [['sheep'], ['cattle', 'goats']] },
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
  cattle: { work_animal_farm: { seats: [['cattle', 'goats']] } },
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
