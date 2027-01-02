import type { BuildingType } from '@open-northland/data';
import {
  AssistantCounters,
  type AssistantCounterValues,
  assistantCountersEntity,
  Building,
  CompletedCycles,
  JobAssignment,
  ProductionCounters,
  productionCountOf,
  Settler,
  seatNation,
  UnderConstruction,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { goodTypeByContentId, tierRow } from '../../ai-shared/content-lookup.js';
import { everySettlerOf, homeBuildings } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { mixedHerdOf } from '../../livestock/index.js';
import { settlerMeetsNeed, typeAllowed } from '../../progression/index.js';
import { needSubjectOf } from '../../progression/need-subject.js';
import { soldierDrillLimitOf } from '../../readviews/index.js';
import { houseBillOf } from '../../stores/index.js';
import { militaryWaits, seatArchetype } from '../build-order/order/seat-order.js';
import type { ComputerProfile } from '../difficulty.js';
import { type GamePhase, gamePhase } from '../game-phase.js';
import { seatClothSource, seatLivesOffHuts } from '../herd.js';
import { type JoineryRole, joineryRoles } from '../joinery-role.js';
import { believedEnemyArmy } from '../knowledge/intel/index.js';
import { BARRACKS_LEAD_TICKS } from '../military/deadline.js';
import { bareSoldiersOf } from '../military/fit.js';
import { seatNeedsShips } from '../sea-route.js';
import { seatHasSide } from '../seat-side.js';
import { seatRaisesStormHouse } from '../storm-house.js';
import { type NationLean, seatNationLean } from '../strategy/nation-lean.js';
import { type BagUse, bagUseOf } from './bag-users.js';
import { fleetReserve, type ShipsWanted, shipsWanted } from './craft-fleet.js';
import {
  enabledProducts,
  goodsOf,
  heldBack,
  type InputStock,
  inputsInStock,
  inputsSpare,
  recipeAt,
  recipeProductsOf,
  resting,
  sameGoods,
  selectedGoods,
} from './craft-goods.js';
import type { CraftPlan, CraftSeat, SeatCraftPlan } from './craft-plan-types.js';
import {
  COLONY_JOINERY_PLAN,
  COLONY_SHIP_JOINERY_PLAN,
  CRAFT_OPENING_RUN_BY_BUILDING_ID,
  CRAFT_PLANS_BY_BUILDING_ID,
  HERD_CRAFT_PLANS,
  ISLAND_CRAFT_PLANS,
  type NationCraftTrait,
  NO_CATAPULT_ROLE_PLANS,
  nationCraftPlans,
  SIDE_CRAFT_PLANS,
  TUNIC_HERD_CRAFT_PLANS,
} from './craft-plans.js';
import {
  REST,
  type SeatChoice,
  type SeatReads,
  seatProducts,
  seatReads,
  yardBillUnits,
} from './craft-seats.js';
import {
  needCounters,
  type StockCraftPlan,
  type StockReads,
  type StockSeats,
  stockSeats,
} from './craft-stock.js';
import { abandonedYardOrders, type YardHand } from './craft-yards.js';
import { isOperatorSlot } from './operator-slot.js';
import type { SeatSupply, SupplyLine } from './supply.js';

/** The most plentiful seats a short product takes at once ({@link shortFirst}) (authored), so the type's
 *  other lines keep a hand. */
const SHORT_PRODUCT_SEATS = 2;

/** The craft plans with a side's, a herd's and a nation's rows over them, by what the seat holds. */
const sidePlans = new Map<string, Readonly<Record<string, CraftPlan>>>();

/** The craft plans `player`'s seat works: {@link CRAFT_PLANS_BY_BUILDING_ID} under the rows of its sides, of
 *  the livestock it keeps ({@link seatClothSource}) and of its nation, a later one over an earlier. */
export function seatCraftPlans(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): Readonly<Record<string, CraftPlan>> {
  const held = SIDE_CRAFT_PLANS.find(([side]) => seatHasSide(world, player, side));
  const herd = seatClothSource(world, ctx, player);
  const island = seatArchetype(world, player) === 'islands';
  const traits = nationCraftTraits(world, ctx, player, profile);
  if (held === undefined && !island && traits.length === 0 && (herd === 'both' || herd === 'none'))
    return CRAFT_PLANS_BY_BUILDING_ID;
  const key = `${held?.[0] ?? ''}|${herd}|${island}|${traits.join()}`;
  let plans = sidePlans.get(key);
  if (plans === undefined) {
    const herdRows = (held === undefined ? HERD_CRAFT_PLANS : TUNIC_HERD_CRAFT_PLANS)[herd];
    plans = {
      ...CRAFT_PLANS_BY_BUILDING_ID,
      ...held?.[1],
      ...herdRows,
      ...nationCraftPlans(traits),
      ...(island ? ISLAND_CRAFT_PLANS : undefined),
    };
    sidePlans.set(key, plans);
  }
  return plans;
}

/** What the seat's nation does that its plans follow, in a fixed order. */
function nationCraftTraits(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): readonly NationCraftTrait[] {
  const nation = seatNation(world, player);
  if (nation === undefined) return [];
  const { content } = ctx;
  const makes = (id: string): boolean => {
    const good = goodTypeByContentId(content, id)?.typeId;
    return good !== undefined && typeAllowed(world, ctx, player, nation, 'good', good);
  };
  const traits: NationCraftTrait[] = [];
  if (mixedHerdOf(ctx, nation) !== undefined) traits.push('mixedHerd');
  if (soldierDrillLimitOf(content, nation) !== undefined) traits.push('coins');
  if (makes('beer')) traits.push('beer');
  if (makes('crossbow')) traits.push('crossbow');
  if (seatRaisesStormHouse(world, ctx, player, profile)) traits.push('storm');
  if (makes('balm_heal')) traits.push('twoBrews');
  if (seatLivesOffHuts(world, ctx, player)) traits.push('hunterHuts');
  return traits;
}

/** The operators of one restricted type working one plan. */
interface RestrictedCrew {
  readonly type: BuildingType;
  readonly plan: CraftPlan;
  readonly crew: Entity[];
  /** Each crew member's workplace, index for index. */
  readonly workplaces: Entity[];
}

/**
 * Keep every operator of a restricted workplace on its plan's product list for his seat: the type's plan in
 * `profile`, or for a type whose buildings take roles, the plan of his building's role. An operator of an
 * unplanned workplace is released to every product.
 * `ProductionCounters` is per worker, not per building, and most employment changes reset it (`bindEmployment`),
 * so the check runs every decision and issues a command only when the live counters differ from "these
 * products unlimited, every other one stopped". An empty result issues nothing, because
 * `setProductionGoods []` would mean "every product", the opposite of a restriction.
 *
 * Over the lists, the plan's sink takes the whole crew while the type's products with supply lines lie at
 * glut ({@link sinkHolds}), and otherwise a short product takes one or two seats whose own goods are
 * plentiful ({@link shortFirst}). A crew member on an opening run keeps it. An apprentice
 * (`technology/apprentices.ts`) on a fixed seat works past its glut and its earned `until` rest, since a
 * resting man earns no repeats toward his discovery; one on a stock plan takes its surplus goods like the
 * rest of the crew. No good takes an input the landing fleet's missing ships hold back
 * ({@link fleetReserve}).
 */
export function tuneCraftCounters(
  world: World,
  ctx: SystemContext,
  player: number,
  supply: SeatSupply,
  profile: ComputerProfile,
  apprentices: ReadonlySet<Entity> = NO_APPRENTICES,
): PlayerCommand[] {
  const plans = seatCraftPlans(world, ctx, player, profile);
  const rolePlans = seatHasSide(world, player, 'noRoom') ? NO_CATAPULT_ROLE_PLANS : profile.joineryRolePlans;
  const { needsShips, roleOf, ships, reserve } = shipReads(world, ctx, player, supply, profile);
  const planOf = workplacePlans(world, ctx, player, plans, rolePlans, roleOf, needsShips);
  const crews = seatCrews(world, ctx, player, planOf);
  const brewing = new Map<number, boolean>();
  const brews = (good: number): boolean => {
    let known = brewing.get(good);
    if (known === undefined) {
      brewing.set(good, false); // a seat reading its own good back finds nobody
      known = operatorMakes(decision, crews, good);
      brewing.set(good, known);
    }
    return known;
  };
  const everyPlan = [...Object.values(plans), ...Object.values(rolePlans).flatMap((r) => Object.values(r))];
  const reads = seatReads(world, ctx, player, supply, everyPlan, ships, brews);
  const decision: CraftDecision = {
    world,
    ctx,
    player,
    tribe: seatNation(world, player),
    supply,
    reserve: reserve(),
    apprentices,
    reads,
    stockReads: stockReads(world, ctx, player, reads),
  };
  const commands: PlayerCommand[] = [];
  for (const entity of crews.released) commands.push({ kind: 'setProductionGoods', entity, goods: [] });
  const yardHands: YardHand[] = [];
  for (const crew of crews.restricted) {
    const work = crewWork(decision, crew);
    const listed = crewLists(decision, work);
    issueLists(commands, decision, work, listed);
    yardHands.push(...yardHandsOf(decision, work, listed));
  }
  commands.push(...abandonedYardOrders(world, ctx, player, yardHands));
  return commands;
}

/** What the seat's crafts and its market read of its ships, each computed when first asked. */
interface ShipReads {
  readonly needsShips: () => boolean;
  readonly roleOf: (joinery: Entity) => JoineryRole;
  readonly ships: ShipsWanted;
  /** The {@link fleetReserve}. */
  readonly reserve: () => ReadonlyMap<number, number>;
}

/** Each decision reads one {@link SeatSupply}, so its ship reads are taken once. */
const shipReadsBySupply = new WeakMap<SeatSupply, ShipReads>();

function shipReads(
  world: World,
  ctx: SystemContext,
  player: number,
  supply: SeatSupply,
  profile: ComputerProfile,
): ShipReads {
  const known = shipReadsBySupply.get(supply);
  if (known !== undefined) return known;
  let shipsNeeded: boolean | undefined;
  const needsShips = (): boolean => (shipsNeeded ??= seatNeedsShips(world, ctx, player));
  const roleOf = joineryRoles(world, ctx, player, needsShips);
  const ships = shipsWanted(world, ctx, player, profile, needsShips);
  let reserve: ReadonlyMap<number, number> | undefined;
  const reads: ShipReads = {
    needsShips,
    roleOf,
    ships,
    reserve: () => (reserve ??= fleetReserve(world, ctx, player, roleOf, ships)),
  };
  shipReadsBySupply.set(supply, reads);
  return reads;
}

/** The units of each good the seat leaves in stock for the ships it lacks ({@link fleetReserve}). */
export function seatFleetReserve(
  world: World,
  ctx: SystemContext,
  player: number,
  supply: SeatSupply,
  profile: ComputerProfile,
): ReadonlyMap<number, number> {
  return shipReads(world, ctx, player, supply, profile).reserve();
}

/** What every crew of the seat reads this decision. */
interface CraftDecision extends InputStock {
  readonly player: number;
  readonly apprentices: ReadonlySet<Entity>;
  readonly reads: SeatReads;
  readonly stockReads: StockReads;
}

/** The plan each workplace of the seat works, by its type and for a role type by its building's role. */
function workplacePlans(
  world: World,
  ctx: SystemContext,
  player: number,
  plans: Readonly<Record<string, CraftPlan>>,
  rolePlans: ComputerProfile['joineryRolePlans'],
  roleOf: (joinery: Entity) => JoineryRole,
  needsShips: () => boolean,
): (workplace: Entity, type: BuildingType) => CraftPlan | undefined {
  const index = contentIndex(ctx.content);
  let atHome: ReadonlySet<Entity> | undefined;
  return (workplace, type) => {
    const roles = rolePlans[type.id];
    if (roles === undefined) return tierRow(index, plans, type);
    atHome ??= new Set(homeBuildings(world, ctx, player));
    if (atHome.has(workplace)) return roles[roleOf(workplace)];
    // A role joinery off home is a colony's.
    return needsShips() ? COLONY_SHIP_JOINERY_PLAN : COLONY_JOINERY_PLAN;
  };
}

/** The seat's craft operators by the plan they work. */
interface SeatCrews {
  readonly restricted: readonly RestrictedCrew[];
  /** The workplace type of each operator without a plan. */
  readonly unplanned: readonly BuildingType[];
  /** The operators without a plan still held to a list. */
  readonly released: readonly Entity[];
}

/**
 * The operators of each plan and type across the seat, gathered first because a seat's share depends on how
 * many men the plan employs. A plan shared by tiers splits per tier, since a command naming a good the tier
 * does not make is ignored. Insertion follows the canonical settler walk, so the seats and the emitted
 * command order are both deterministic. A colony's workshop crews work the seat's plans with home's, which
 * no other reader of the home roster sees: the army they arm is home's.
 */
function seatCrews(
  world: World,
  ctx: SystemContext,
  player: number,
  planOf: (workplace: Entity, type: BuildingType) => CraftPlan | undefined,
): SeatCrews {
  const index = contentIndex(ctx.content);
  const byPlan = new Map<CraftPlan, Map<number, RestrictedCrew>>();
  const unplanned: BuildingType[] = [];
  const released: Entity[] = [];
  const everySettler = everySettlerOf(world, player);
  for (let i = 0; i < everySettler.length; i++) {
    const e = everySettler[i] as Entity;
    const assignment = world.tryGet(e, JobAssignment);
    if (assignment === undefined) continue;
    const job = world.get(e, Settler).jobType;
    if (job === null) continue;
    const { workplace } = assignment;
    const building = world.tryGet(workplace, Building);
    const type = building === undefined ? undefined : index.buildings.get(building.buildingType);
    if (type === undefined || !isOperatorSlot(ctx, type, job)) continue;
    const plan = planOf(workplace, type);
    if (plan === undefined) {
      unplanned.push(type);
      // An unplanned workshop's crew works every product, while a fresh hire starts on the first alone.
      if ((world.tryGet(e, ProductionCounters)?.counters.length ?? 0) > 0) released.push(e);
      continue;
    }
    let byType = byPlan.get(plan);
    if (byType === undefined) {
      byType = new Map();
      byPlan.set(plan, byType);
    }
    const seated = byType.get(type.typeId);
    if (seated !== undefined) {
      seated.crew.push(e);
      seated.workplaces.push(workplace);
    } else byType.set(type.typeId, { type, plan, crew: [e], workplaces: [workplace] });
  }
  return { restricted: [...byPlan.values()].flatMap((crews) => [...crews.values()]), unplanned, released };
}

/** Whether an operator of the seat works `good` this decision from inputs in stock: one of an unplanned
 *  workshop, a stock plan's, or one whose own seat lists it. */
function operatorMakes(decision: CraftDecision, { unplanned, restricted }: SeatCrews, good: number): boolean {
  const { world, ctx, player, tribe } = decision;
  const id = contentIndex(ctx.content).goods.get(good)?.id;
  const able = (type: BuildingType): boolean =>
    recipeProductsOf(ctx, type).includes(good) &&
    enabledProducts(world, ctx, player, tribe, type).includes(good) &&
    inputsInStock(decision, type, good, false);
  return (
    unplanned.some(able) ||
    restricted.some(({ type, plan, crew }) => {
      if (!able(type)) return false;
      if ('wants' in plan) return true;
      const choice = choiceOf(decision, type, plan);
      const recipeProducts = recipeProductsOf(ctx, type);
      return crew.some((e, seat) => {
        const held = selectedGoods(world.tryGet(e, ProductionCounters), recipeProducts);
        const work = seatProducts(choice, held, plan.seats[seat % Math.max(1, plan.seats.length)] ?? []);
        return work !== REST && id !== undefined && work.includes(id);
      });
    })
  );
}

const NO_HOMES = (): number => 0;

function choiceOf(decision: CraftDecision, type: BuildingType, plan: CraftPlan): SeatChoice {
  const { world, ctx, player, tribe, reads } = decision;
  return {
    ...reads,
    // A colony's crew furnishes no homes: its wares stay over the sea.
    homes: plan === COLONY_JOINERY_PLAN || plan === COLONY_SHIP_JOINERY_PLAN ? NO_HOMES : reads.homes,
    recipe: (good) => recipeAt(decision, type, good),
    fed: (good, selected) => inputsInStock(decision, type, good, selected),
    products: enabledProducts(world, ctx, player, tribe, type),
  };
}

/** What the crew's operator at `seat` chooses by, his own experience included. */
function operatorChoice({ world, ctx }: CraftDecision, { choice, crew }: CrewWork, seat: number): SeatChoice {
  const subject = needSubjectOf(world, crew[seat] as Entity);
  const learned = (id: string): boolean => {
    const good = goodTypeByContentId(ctx.content, id)?.typeId;
    return good !== undefined && settlerMeetsNeed(world, ctx, subject, 'good', good);
  };
  return { ...choice, learned };
}

/** One restricted crew with the lists it works now and the seats its plan hands out. */
interface CrewWork extends RestrictedCrew {
  readonly choice: SeatChoice;
  /** Each operator's live list, index for index with `crew`. */
  readonly current: readonly (readonly number[])[];
  /** The plan's fixed seats, or null for a plan shared out by stock. */
  readonly seatPlan: SeatCraftPlan | null;
  readonly stock: StockSeats | null;
  readonly seats: readonly CraftSeat[];
}

function crewWork(decision: CraftDecision, restricted: RestrictedCrew): CrewWork {
  const { world, ctx } = decision;
  const { type, plan, crew } = restricted;
  const choice = choiceOf(decision, type, plan);
  const recipeProducts = recipeProductsOf(ctx, type);
  const current = crew.map((e) => selectedGoods(world.tryGet(e, ProductionCounters), recipeProducts));
  const stock =
    'wants' in plan
      ? stockSeats(plan, decision.stockReads, sparedProducts(ctx, plan, choice, current), current)
      : null;
  const seatPlan = 'wants' in plan ? null : plan;
  return {
    ...restricted,
    choice,
    current,
    seatPlan,
    stock,
    seats: stock?.seats ?? seatPlan?.seats ?? [],
  };
}

/** The type's products without those `plan` makes only from spare inputs while there are none, or none in reach:
 *  a side that keeps no line on an input reads it as spare at zero. */
function sparedProducts(
  ctx: SystemContext,
  plan: StockCraftPlan,
  choice: SeatChoice,
  current: readonly (readonly number[])[],
): readonly number[] {
  const sparing = goodsOf(ctx, choice.products, plan.sparing ?? []);
  if (sparing.length === 0) return choice.products;
  const made = (good: number): boolean => current.some((goods) => goods.includes(good));
  const spare = (good: number): boolean =>
    inputsSpare(choice, good, made(good)) && choice.fed(good, made(good));
  return choice.products.filter((good) => !sparing.includes(good) || spare(good));
}

/** Each crew member's goods, or null while he rests. */
type CrewLists = (readonly number[] | null)[];

function crewLists(decision: CraftDecision, work: CrewWork): CrewLists {
  const { world, ctx, supply, reserve } = decision;
  const { type, workplaces, current, seatPlan, stock } = work;
  const { products, fed } = work.choice;
  const listed: CrewLists = [];
  const free: number[] = []; // the crew members off any opening run, at work
  let surplusTurn = 0; // the surplus wants rotate over the operators past every want
  for (let seat = 0; seat < workplaces.length; seat++) {
    const workplace = workplaces[seat] as Entity;
    const opening = openingRun(world, ctx, workplace, type);
    if (opening !== null) {
      countCycles(world, workplace);
      listed.push(goodsOf(ctx, products, [opening]));
      continue;
    }
    let own = ownGoods(decision, work, seat);
    if (own === null && stock !== null) own = surplusGoods(decision, work, stock, seat, surplusTurn++);
    if (own !== null) free.push(seat);
    listed.push(own === null ? null : workedGoods(decision, work, seat, own));
  }
  const sinkGoods = goodsOf(ctx, products, seatPlan?.sink ?? []);
  // The whole crew, since a seat of its own may work the sink's goods, as the top pottery's first does.
  const sinking = free.length > 0 && free.every((seat) => sameGoods(current[seat] ?? [], sinkGoods));
  // A sink none of whose goods has its inputs takes nobody.
  if (sinkGoods.some((good) => fed(good, sinking)) && sinkHolds(supply, products, sinking))
    for (const seat of free) listed[seat] = sinkGoods;
  else shortFirst(decision, work, free, listed);
  if (reserve.size > 0)
    for (const seat of free) {
      const kept = listed[seat]?.filter((good) => !heldBack(decision, type, good)) ?? [];
      listed[seat] = kept.length === 0 ? null : kept;
    }
  return listed;
}

/** The goods `option` resolves to for an operator on `held`, or null for a rest. */
function seatGoods(
  choice: SeatChoice,
  held: readonly number[],
  option: CraftSeat | undefined,
): readonly number[] | null {
  const work = seatProducts(choice, held, option ?? []);
  return work === REST ? null : goodsOf(choice.ctx, choice.products, work);
}

/** What the operator at `seat` works by his own seat, or null while it rests him. An apprentice on a fixed
 *  seat works past its glut. */
function ownGoods(decision: CraftDecision, work: CrewWork, seat: number): readonly number[] | null {
  const { crew, current, seats, seatPlan } = work;
  const choice = operatorChoice(decision, work, seat);
  const held = current[seat] ?? [];
  const option = seats[seat % Math.max(1, seats.length)];
  const own = seatGoods(choice, held, option);
  if (own !== null || seatPlan === null || !decision.apprentices.has(crew[seat] as Entity)) return own;
  return seatGoods({ ...choice, pastGlut: true }, held, option);
}

/** What a stock plan's operator past every want makes: a surplus good with its inputs in stock, by `turn`,
 *  and only from inputs the sites can spare. Null while no surplus want has any. */
function surplusGoods(
  { ctx }: CraftDecision,
  { choice, current }: CrewWork,
  stock: StockSeats,
  seat: number,
  turn: number,
): readonly number[] | null {
  const held = current[seat] ?? [];
  const spare = (good: number): boolean =>
    inputsSpare(choice, good, held.includes(good)) && choice.fed(good, held.includes(good));
  const sourced = stock.surplus
    .map((ids) => goodsOf(ctx, choice.products, ids).filter(spare))
    .filter((goods) => goods.length > 0);
  return sourced[turn % Math.max(1, sourced.length)] ?? null;
}

/**
 * What the operator at `seat`, `own` by his seat, works: a seat whose goods the seat may not make yet hands
 * over to the next seat in the plan that has some, and one whose goods all lack their inputs to the next
 * with a good that has them, then to the plan's `unfed`; a stock plan's operator hands over to its wants by
 * rank and then its overflow.
 */
function workedGoods(
  decision: CraftDecision,
  work: CrewWork,
  seat: number,
  own: readonly number[],
): readonly number[] {
  const { ctx, apprentices } = decision;
  const { crew, current, seats, seatPlan, stock } = work;
  const choice = operatorChoice(decision, work, seat);
  const { products, fed } = choice;
  const held = current[seat] ?? [];
  const others = stock?.fallbacks ?? seats.map((_, step) => seats[(seat + step + 1) % seats.length]);
  // A list keeps a good of its own that lacks its inputs while another has them: the worker's rotation
  // passes over an unsourced recipe by itself.
  const anyFed = (goods: readonly number[]): boolean => goods.some((good) => fed(good, held.includes(good)));
  const alone =
    crew.length === 1 && seatPlan?.alone !== undefined ? goodsOf(ctx, products, seatPlan.alone) : [];
  let goods = alone.length > 0 ? alone : own;
  for (let step = 0; goods.length === 0 && step < others.length; step++)
    goods = seatGoods(choice, held, others[step]) ?? [];
  let stocked = anyFed(goods) ? goods : [];
  for (let step = 0; stocked.length === 0 && step < others.length; step++) {
    const next = seatGoods(choice, held, others[step]) ?? [];
    if (anyFed(next)) stocked = next;
  }
  if (stocked.length === 0 && seatPlan?.unfed !== undefined) {
    // An apprentice works past the fallback's glut too: resting earns him no repeats.
    const apprentice = apprentices.has(crew[seat] as Entity);
    const unfed = seatGoods(apprentice ? { ...choice, pastGlut: true } : choice, held, seatPlan.unfed) ?? [];
    if (anyFed(unfed)) stocked = unfed;
  }
  const sparing = goodsOf(ctx, products, seatPlan?.sparing ?? []);
  const spared = (stocked.length > 0 ? stocked : goods).filter(
    (good) => !sparing.includes(good) || inputsSpare(choice, good, held.includes(good)),
  );
  return spared.length > 0 ? spared : own;
}

/** Command each crew member onto his list unless he works it already. */
function issueLists(
  commands: PlayerCommand[],
  { world, ctx }: CraftDecision,
  { type, crew, current }: CrewWork,
  listed: CrewLists,
): void {
  const recipeProducts = recipeProductsOf(ctx, type);
  for (let seat = 0; seat < crew.length; seat++) {
    const entity = crew[seat] as Entity;
    const goods = listed[seat];
    if (goods === null) {
      const [first] = recipeProducts;
      if (first === undefined || resting(world.tryGet(entity, ProductionCounters), recipeProducts)) continue;
      // Only this good, then not even it: every product stopped.
      commands.push({ kind: 'setProductionGoods', entity, goods: [first] });
      commands.push({ kind: 'setProductionCount', entity, goodType: first, count: 0 });
      continue;
    }
    if (goods === undefined || goods.length === 0 || sameGoods(current[seat] ?? [], goods)) continue;
    commands.push({ kind: 'setProductionGoods', entity, goods });
  }
}

/** The crew as the vehicle yards see it. A man the plan has no goods for keeps what his counters allow. */
function yardHandsOf(
  { world, ctx }: CraftDecision,
  { type, crew, workplaces }: CrewWork,
  listed: CrewLists,
): YardHand[] {
  const makes = recipeProductsOf(ctx, type);
  return crew.map((entity, seat) => {
    const goods = listed[seat];
    const counters = world.tryGet(entity, ProductionCounters);
    const allowed = goods?.length ? goods : makes.filter((good) => productionCountOf(counters, good) !== 0);
    return { workplace: workplaces[seat] as Entity, makes, works: goods === null ? [] : allowed };
  });
}

const NO_APPRENTICES: ReadonlySet<Entity> = new Set();

/** Whether the type's products with supply lines all lie at their glut lines, or while the whole crew
 *  already works the sink (`sinking`), all at or above their comfort lines. False for a type with none. */
function sinkHolds(supply: SeatSupply, products: readonly number[], sinking: boolean): boolean {
  const managed = products.filter((good) => supply.lines(good) !== undefined);
  return (
    managed.length > 0 &&
    managed.every((good) => (sinking ? !supply.isShort(good, true) : supply.atGlut(good)))
  );
}

/** The line under which a short product takes seats, and the line it holds them to, per game phase
 *  (authored): the opening hires under the short line and holds to comfort, and from the mid game on it
 *  hires under comfort and holds to the glut, like the product-gated crews (`staffing-plan.ts`). */
const SHORT_PRODUCT_LINES: Readonly<
  Record<GamePhase, { readonly hire: SupplyLine; readonly hold: SupplyLine }>
> = {
  opening: { hire: 'short', hold: 'comfort' },
  mid: { hire: 'comfort', hold: 'glut' },
  late: { hire: 'comfort', hold: 'glut' },
};

/**
 * Put each short product, ascending, on seats of its own: one per supply unit it lacks to its hold line
 * ({@link SHORT_PRODUCT_LINES}), at most {@link SHORT_PRODUCT_SEATS}, taken from the free seats whose listed
 * goods all lie at or above their comfort lines and are not all {@link SeatCraftPlan.firm}, those
 * already working the product alone first, then the last. A seat the plan itself lists on the product alone
 * is neither counted nor taken: the seats here come on top of it. While a seat works it the product holds
 * to the hold line, otherwise it reads the hire line. Selection changes cost nothing, so the two lines are
 * the whole hysteresis. A product whose inputs are out (`fed`) takes no seat.
 */
function shortFirst(
  { ctx, supply }: CraftDecision,
  { plan, choice, current, seatPlan }: CrewWork,
  free: readonly number[],
  listed: CrewLists,
): void {
  const { hire, hold } = SHORT_PRODUCT_LINES[gamePhase(ctx.tick)];
  const firm = goodsOf(ctx, choice.products, seatPlan?.firm ?? []);
  const plentiful = free.filter((seat) => {
    const goods = listed[seat] ?? [];
    const fixed = goods.length > 0 && goods.every((good) => firm.includes(good));
    return !fixed && goods.every((good) => !supply.isShort(good, true));
  });
  // A good a stock plan wants is held to its own target alone: the temple's oil is a bill's good too, and
  // toward the bills' lines the druids would boil it without end, as the homes burn it.
  const wanted =
    'wants' in plan ? plan.wants.flatMap((want) => goodsOf(ctx, choice.products, want.goods)) : [];
  for (const good of choice.products) {
    if (wanted.includes(good)) continue;
    if (plentiful.length === 0) return;
    const lines = supply.lines(good);
    const surplus = supply.surplus(good);
    if (lines === undefined || surplus === undefined) continue;
    const extra = plentiful.filter((seat) => !onlyGood(listed[seat], good));
    const holders = extra.filter((seat) => onlyGood(current[seat], good));
    if (!supply.isUnder(good, holders.length > 0 ? hold : hire) || !choice.fed(good, holders.length > 0))
      continue;
    const seats = Math.min(Math.ceil((lines[hold] - surplus) / lines.unit), SHORT_PRODUCT_SEATS);
    const others = extra.filter((seat) => !holders.includes(seat)).reverse();
    for (const seat of [...holders, ...others].slice(0, seats)) {
      plentiful.splice(plentiful.indexOf(seat), 1);
      listed[seat] = [good];
    }
  }
}

/** Whether `goods` lists `good` alone. */
function onlyGood(goods: readonly number[] | null | undefined, good: number): boolean {
  return goods !== undefined && goods !== null && goods.length === 1 && goods[0] === good;
}

/** The percent of short weapons a class is made in while its long one is unearned. */
const ALL_SHORT_PCT = 100;

/** From what percent of archers among the enemies' known fighters a blur potion does more for a man than the
 *  big healing one (measured: 30 mixed men hold a fifth more rivals under it against an army half of archers and
 *  two thirds more under the healing one, about as many against three quarters of archers). The arrow that
 *  starts the blur potion still landed then, so it is worth somewhat more now. */
const ARCHER_ARMY_PCT = 70;

/** The fewest archers that make an army of them (authored): fewer are a scouting band or a tower's crew. */
const ARCHER_ARMY_MEN = 10;

/** Whether the enemies `player`'s seat remembers are mostly archers. */
function facesArchers(world: World, ctx: SystemContext, player: number): boolean {
  const { men, archers } = believedEnemyArmy(world, player, ctx.tick);
  return archers >= ARCHER_ARMY_MEN && archers * 100 >= men * ARCHER_ARMY_PCT;
}

/** The seat's {@link StockReads} this decision, those that walk its people made once on first use. */
function stockReads(world: World, ctx: SystemContext, player: number, reads: SeatReads): StockReads {
  const { supply, earned } = reads;
  let counters: AssistantCounterValues | null | undefined;
  let lean: NationLean | undefined;
  let bare: number | undefined;
  let archers: boolean | undefined;
  const bags = new Map<number, BagUse>();
  return {
    typeOf: (id) => goodTypeByContentId(ctx.content, id)?.typeId,
    units: (good) => supply.units(good),
    wholeUnits: (good) => supply.wholeUnits(good),
    consumers: (good) => supply.plannedConsumers(good),
    earned,
    readying: () => !militaryWaits(world, ctx, player, BARRACKS_LEAD_TICKS),
    shortPct(need) {
      lean ??= seatNationLean(world, ctx, player);
      if (need === 'sword') return earned('sword_long') ? lean.shortSwordPct : ALL_SHORT_PCT;
      if (need === 'bow') return earned('bow_long') ? lean.shortBowPct : ALL_SHORT_PCT;
      return 0;
    },
    facesArchers() {
      archers ??= facesArchers(world, ctx, player);
      return archers;
    },
    bag(good) {
      let use = bags.get(good);
      if (use === undefined) {
        use = bagUseOf(world, ctx, player, good);
        bags.set(good, use);
      }
      return use;
    },
    fuel: (building, good) => fuelUnits(world, ctx, player, building, good),
    yardBill: (vehicle, good) => yardBillUnits(reads, vehicle, good),
    recruits(need) {
      if (counters === undefined) {
        const carrier = assistantCountersEntity(world, player);
        counters = carrier === null ? null : world.get(carrier, AssistantCounters).counters;
      }
      let recruits = 0;
      for (const kind of needCounters(need)) recruits += counters?.[kind].value ?? 0;
      return recruits;
    },
    bareSoldiers() {
      bare ??= bareSoldiersOf(world, ctx, player);
      return bare;
    },
  };
}

/** The units of `good` that `player`'s buildings of the type with stable content id `buildingId` shelve: a
 *  finished one's declared shelf, whatever a map lifts it to, a site's bill line. */
function fuelUnits(
  world: World,
  ctx: SystemContext,
  player: number,
  buildingId: string,
  good: number,
): number {
  const type = contentIndex(ctx.content).buildingTypeBySlug.get(buildingId);
  if (type === undefined) return 0;
  let units = 0;
  for (const e of homeBuildings(world, ctx, player)) {
    if (world.get(e, Building).buildingType !== type) continue;
    units += isBuilt(world, e)
      ? (contentIndex(ctx.content).stockSlotCapacityByBuilding.get(type)?.get(good) ?? 0)
      : (houseBillOf(world, ctx, e).find((line) => line.goodType === good)?.amount ?? 0);
  }
  return units;
}

/** Whether `workplace`'s opening run is still unfinished; false for a type without one. */
export function openingRunPending(
  world: World,
  ctx: SystemContext,
  workplace: Entity,
  type: BuildingType,
): boolean {
  const run = CRAFT_OPENING_RUN_BY_BUILDING_ID[type.id];
  const good = run === undefined ? undefined : goodTypeByContentId(ctx.content, run.good);
  if (run === undefined || good === undefined) return false;
  return (world.tryGet(workplace, CompletedCycles)?.byGood.get(good.typeId) ?? 0) < run.cycles;
}

/** The good built `workplace`'s opening run still wants, or null once the run is done or its type has
 *  none. */
function openingRun(world: World, ctx: SystemContext, workplace: Entity, type: BuildingType): string | null {
  if (world.has(workplace, UnderConstruction) || !openingRunPending(world, ctx, workplace, type)) return null;
  return CRAFT_OPENING_RUN_BY_BUILDING_ID[type.id]?.good ?? null;
}

/** Opt `workplace` into {@link CompletedCycles} so its opening run's count starts with the crew's first
 *  cycle. */
function countCycles(world: World, workplace: Entity): void {
  if (!world.has(workplace, CompletedCycles)) world.add(workplace, CompletedCycles, { byGood: new Map() });
}
