import type { JoineryRole } from '../joinery-role.js';
import type { REST_SEAT, StockCraftPlan } from './craft-stock.js';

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
   *  and the heaps in reach; it is taken back {@link CRAFT_GLUT_BAND_UNITS} under. */
  readonly glut: Readonly<Record<string, number>>;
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

/** The plans per role of a workplace type whose buildings each take a role by where they stand
 *  (`joineryRoles`), by stable content id. */
export type JoineryRolePlans = Readonly<Record<string, Readonly<Record<JoineryRole, CraftPlan>>>>;
