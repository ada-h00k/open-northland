import type { ContentSet } from '@open-northland/data';
import {
  AssistantRecruit,
  type AssistantRecruitIntent,
  AssistantWeaponVetoes,
  aiControlEntity,
  Building,
  Carrying,
  ComputerStrategy,
  computerModuleRuns,
  Equipment,
  Female,
  ownerOf,
  playerGoodList,
  Settler,
  TrainingOrder,
} from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import { CIVILIST_JOB } from '../../../core/content-index/jobs.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { goodTypeByContentId } from '../../ai-shared/content-lookup.js';
import { homeBuildings, homeSettlers } from '../../ai-shared/home-roster.js';
import { fighterWeaponClass, isRangedFighter } from '../../ai-shared/military/census.js';
import { keepsMobileGarrison } from '../../ai-shared/military/defence/mobile-garrison.js';
import { builtTowers, TOWER_GARRISON_ARCHERS } from '../../ai-shared/military/defence/posts.js';
import { towersOnTheWay } from '../../ai-shared/military/defence/tower-watch.js';
import { seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import { greenestFirst } from '../../ai-shared/workforce/experience.js';
import type { SpareForce } from '../../ai-shared/workforce/pool.js';
import { isBareSoldier } from '../../assistant/index.js';
import { towerPostFor } from '../../conflict/tower-post.js';
import type { SystemContext } from '../../context.js';
import { isMarried, mayMarry } from '../../family/eligibility.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { hasNoTrade, isFighter, isSoldier, soldierProfession } from '../../readviews/index.js';
import { INTENT_WEAPON_CLASS } from '../../settlers/atomics/effects/goods/weapon-class.js';
import { armableIntents, armingGoodPreference } from '../../settlers/planner/recruit-arming.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { networkLimitAt } from '../../signposts/index.js';
import { assistantCounterCommand } from '../assistant-counters.js';
import { seatBarracksOf } from '../base.js';
import { type ComputerProfile, type Share, shareOf } from '../difficulty.js';
import { minutesToTicks } from '../game-phase.js';
import { homeStockOf } from '../home-stock.js';
import { BARRACKS_STANDS_BEFORE_TICKS, beforeDeadlineLead, peaceDeadlineTick } from '../military/deadline.js';
import { ownArmyPoints, strongestBelievedEnemy } from '../military/enemy-strength.js';
import { isFitSoldier, NO_ARMOUR_WAIT } from '../military/fit.js';
import { WAVE_MIN_SOLDIERS } from '../military/muster.js';
import { type ReachableStockUnits, seatArmsStock } from '../military/outfit.js';
import { isLiveFighter } from '../military/points.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { type FieldClass, type NationLean, seatNationLean } from '../strategy/nation-lean.js';
import { COLLECTED_GOOD_IDS, fedAhead } from './collectors/index.js';
import { productsOf } from './craft-goods.js';
import {
  GARRISON_WEAPON_INTENTS,
  isMixedClass,
  isWeaponIntent,
  SHOP_INPUT_RESERVE,
  type WeaponOrderChange,
  type WeaponVetoChange,
  weaponOrderChanges,
  weaponsShopsTake,
  weaponTribes,
  weaponVetoChanges,
} from './recruit-weapons.js';
import type { SeatSupply } from './supply.js';

/** Every counter this rung owns: the armed classes plus `trainSoldiers`, the weaponless base class
 *  the drill enlists into - the fallback for a seat that can arm nobody and has no weapon shop yet. */
const GARRISON_INTENTS: readonly AssistantRecruitIntent[] = ['trainSoldiers', ...GARRISON_WEAPON_INTENTS];

/** The army floor's smallest size (authored): twice the smallest wave the campaign sends, so one band
 *  can march while another still holds the door. */
export const ARMY_FLOOR_MIN = 2 * WAVE_MIN_SOLDIERS;

/** The most men a seat that plays for ground, with no weapon to give and no shop to make one, keeps under
 *  arms bare-handed (authored): one floor's worth guards the doors, and every man past it is a worker the
 *  seat never gets back. The guard of the ground sets such a seat's floor high, and seats without a smithy
 *  turned 40 men into idle fists against it. */
const BARE_ARMY_MAX = ARMY_FLOOR_MIN;

/** The settlers at home per soldier of the {@link claimArmyCore}, up to {@link ARMY_FLOOR_MIN} soldiers
 *  (authored): seats of up to 150 settlers were seen without one soldier half an hour past the peace, tens of
 *  swords in store, as every grown man went to a workshop's crew or a site. */
const CIVILIANS_PER_CORE_SOLDIER = 10;

/** How long before the seat's military deadline the army floor starts drafting: from when its barracks
 *  stands (owner ruling: the army ready by the deadline). */
export const ARMY_FLOOR_LEAD_TICKS = BARRACKS_STANDS_BEFORE_TICKS;

/** How long before the end of its peace a seat calls up its opening army (authored): time to drill, arm and form
 *  up, while the hour before goes into the economy. A scripted attack forecast sooner is the towers' and the
 *  army floor's to meet. */
const CALL_UP_LEAD_TICKS = minutesToTicks(6);

/** The soldiers a seat calls up more per hundred civilians every ten minutes past its peace, and the most of them
 *  (authored on what was measured: half an hour past it a seat had 57 of 100 grown men under arms, with half as many
 *  weapons again in store). */
const CALLED_PCT_PER_TEN_MINUTES = 8;
const MOST_CALLED_PCT = 60;
const PERCENT = 100;

/** The soldiers a seat of `civilians` calls up from {@link CALL_UP_LEAD_TICKS} before the end of its peace on,
 *  by its military plan (`callUpPct`); 0 before that, and while no shop of its makes weapons: such a seat would
 *  drill its people to fight with their fists. */
function calledArmy(world: World, ctx: SystemContext, player: number, civilians: number): number {
  const { callUpPct } = militaryOrdersOf(world, player);
  if (callUpPct === null || !callsUp(world, ctx, player) || !weaponShopStands(world, ctx, player)) return 0;
  const past = Math.max(0, ctx.tick - peaceDeadlineTick(world, player));
  const grown = Math.floor((CALLED_PCT_PER_TEN_MINUTES * past) / minutesToTicks(10));
  return Math.floor((civilians * Math.min(MOST_CALLED_PCT, callUpPct + grown)) / PERCENT);
}

function callsUp(world: World, ctx: SystemContext, player: number): boolean {
  if (militaryOrdersOf(world, player).callUpPct === null) return false;
  return ctx.tick >= peaceDeadlineTick(world, player) - CALL_UP_LEAD_TICKS;
}

/**
 * Whether the draft may take gatherers and the builders of open sites. On a profile of steady posts it does until the
 * peace ends, and past it only while the settlement is raided or an attack is forecast: called for the whole war, they
 * cost the seat a twentieth of its wood and iron and a tenth of its weapons by game minute 90, and it had as many
 * soldiers without them.
 */
export function callsWorkers(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): boolean {
  if (!profile.steadyPosts || ctx.tick < peaceDeadlineTick(world, player)) return true;
  return underAttack(world, player) || militaryOrdersOf(world, player).callsGatherers;
}

/** Whether the army floor still waits: the clock lies more than {@link ARMY_FLOOR_LEAD_TICKS} before the
 *  seat's military deadline, which counts a forecast scripted attack, and no raid is on the settlement. A
 *  defence put first by a forecast attack or a stronger enemy alone does not open the floor earlier (owner
 *  ruling: until then the seat defends through its towers, hunters and the defensive mode, so start
 *  soldiers turned builders are not drafted straight back). */
function floorWaits(world: World, ctx: SystemContext, player: number): boolean {
  return !underAttack(world, player) && beforeDeadlineLead(world, ctx, player, ARMY_FLOOR_LEAD_TICKS);
}

/** Whether the seat's last posture review found a raid on its settlement. */
export function underAttack(world: World, player: number): boolean {
  const carrier = aiControlEntity(world, player);
  const military = carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.military;
  return military?.posture === 'defend' && military.evidence.includes('underAttack');
}

const NO_INPUTS: ReadonlySet<number> = new Set();

/** This decision's arming judgement, shared by the army floor and the draft so both read one answer. */
export interface GarrisonArms {
  /** The weapon veto changes the seat still needs ({@link weaponVetoChanges}); the draft publishes them. */
  readonly vetoChanges: readonly WeaponVetoChange[];
  /** The {@link weaponOrderChanges} the seat still needs, judged when asked. */
  orderChanges(): readonly WeaponOrderChange[];
  /** The classes a draft splits over ({@link draftingClasses}), judged once, for the first man asked about. */
  classesFor(barracks: Entity, next: Entity): readonly AssistantRecruitIntent[];
  /** The seat's {@link bachelorSurplus}, counted once for the floor and the draft. */
  surplus(): number;
  /** The seat's {@link armyOnHand}, counted once for the floor and the draft. */
  onHand(): number;
  /** The seat's bare soldiers ({@link isBareSoldier}), listed once for the floor and the draft. */
  bare(): readonly Entity[];
  /** The {@link weaponRoom} for `next`'s tribe, judged once, for the first man asked about. */
  roomFor(next: Entity): ReadonlyMap<FieldClass, number>;
  /** The seat's {@link fieldFighters}, listed once for the class split and the weapon orders. */
  field(): readonly Entity[];
  /** The seat's {@link unpaidBookings}, listed once for every count that reads them. */
  bookings(): readonly Entity[];
}

export function garrisonArms(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): GarrisonArms {
  const vetoed = playerGoodList(world, AssistantWeaponVetoes, player);
  const stock = armsStockOf(world, ctx, player);
  let unpaid: readonly Entity[] | undefined;
  const bookings = (): readonly Entity[] => {
    unpaid ??= unpaidBookings(world, ctx, player);
    return unpaid;
  };
  const vetoChanges = weaponVetoChanges(world, ctx, player, vetoed, profile, stock, () =>
    bookedByIntent(world, bookings()),
  );
  // The changes land a tick later, so this decision's draft already judges the arms as they will stand.
  const judged = [
    ...vetoed.filter((good) => !vetoChanges.some((c) => c.goodType === good && !c.vetoed)),
    ...vetoChanges.filter((c) => c.vetoed).map((c) => c.goodType),
  ];
  let classes: readonly AssistantRecruitIntent[] | undefined;
  let surplus: number | undefined;
  let onHand: number | undefined;
  let bare: readonly Entity[] | undefined;
  let room: ReadonlyMap<FieldClass, number> | undefined;
  let fighters: readonly Entity[] | undefined;
  const field = (): readonly Entity[] => {
    fighters ??= fieldFighters(world, ctx, player);
    return fighters;
  };
  let inputs: ReadonlySet<number> | undefined;
  const bareSoldiers = (): readonly Entity[] => {
    bare ??= homeSettlers(world, ctx, player).filter((e) => isBareSoldier(world, ctx, e, player));
    return bare;
  };
  // A workshop is left its input only while the seat can spare the weapon: not from a man with none, not in
  // a raid, and not where no weapon shop stands to make another, whose last weapons would arm nobody.
  const shopInputs = (): ReadonlySet<number> => {
    inputs ??=
      underAttack(world, player) || bareSoldiers().length > 0 || !weaponShopStands(world, ctx, player)
        ? NO_INPUTS
        : weaponsShopsTake(world, ctx, player, profile);
    return inputs;
  };
  return {
    vetoChanges,
    orderChanges: () => weaponOrderChanges(world, ctx, player, profile, stock, shopInputs, field),
    field,
    classesFor: (barracks, next) => {
      classes ??= draftingClasses(world, ctx, player, barracks, next, judged);
      return classes;
    },
    surplus: () => {
      surplus ??= bachelorSurplus(world, ctx, player);
      return surplus;
    },
    onHand: () => {
      onHand ??= armyOnHand(world, ctx, player, bookings());
      return onHand;
    },
    bare: bareSoldiers,
    roomFor: (next) => {
      room ??= weaponRoom(
        world,
        ctx,
        world.get(next, Settler).tribe,
        judged,
        stock,
        shopInputs(),
        bookings(),
      );
      return room;
    },
    bookings,
  };
}

/** The arms the seat's recruits can fetch ({@link seatArmsStock}); its seat stock ({@link homeStockOf})
 *  without a barracks or a map. */
function armsStockOf(world: World, ctx: SystemContext, player: number): ReachableStockUnits {
  return seatArmsStock(world, ctx, player) ?? homeStockOf(world, ctx, player);
}

/**
 * Per armed class, the weapons the seat's recruits can fetch ({@link armsStockOf}) that its arming would hand
 * out ({@link armingGoodPreference} past the `vetoed` goods), less {@link SHOP_INPUT_RESERVE} of a mixed
 * class's weapon among `shopInputs` and less the class's recruits already booked and waiting for one. The
 * draft takes no more men into a class than this: a recruit drilled past the arms in stock waits unarmed at
 * the barracks and fights bare when the settlement is raided.
 */
function weaponRoom(
  world: World,
  ctx: SystemContext,
  tribe: number,
  vetoed: readonly number[],
  stock: ReachableStockUnits,
  shopInputs: ReadonlySet<number>,
  bookings: readonly Entity[],
): ReadonlyMap<FieldClass, number> {
  const waiting = bookedByIntent(world, bookings);
  const room = new Map<FieldClass, number>();
  for (const intent of GARRISON_WEAPON_INTENTS) {
    let units = 0;
    for (const good of armingGoodPreference(ctx.content, tribe, intent, vetoed)) {
      const kept = isMixedClass(intent) && shopInputs.has(good) ? SHOP_INPUT_RESERVE : 0;
      units += Math.max(0, stock.units(good) - kept);
    }
    room.set(intent, Math.max(0, units - (waiting.get(intent) ?? 0)));
  }
  return room;
}

/** The part of the builder reserve the army floor never reclaims (authored, from skirmish observation): a
 *  third, so the seat's sites keep a crew while the spare men past it drill; with half kept a small seat
 *  never drafted. */
const ARMY_FLOOR_BUILDER_CORE: Share = { num: 1, den: 3 };

/** The builder reserve's men past its core of `cap`, the last claimed first: the fresh men it was about to
 *  turn builders ahead of the builders it kept. The core is {@link ARMY_FLOOR_BUILDER_CORE} of the cap, or
 *  the `siteNeed` builders the open sites call for when that is more. */
export function upperReserve(reserved: readonly Entity[], cap: number, siteNeed: number): readonly Entity[] {
  return reserved.slice(Math.max(shareOf(cap, ARMY_FLOOR_BUILDER_CORE), siteNeed)).reverse();
}

/** The builders past the reserve's core the army floor may reclaim, and the builder trade they hold, and
 *  the gatherers it may call to arms ({@link calledGatherers}). */
export interface ReclaimableReserve {
  readonly men: readonly Entity[];
  readonly builderJob: number | null;
  readonly gatherers?: readonly Entity[];
}

const NO_RESERVE: ReclaimableReserve = { men: [], builderJob: null };

/** The army floor's claim: the men it drafts, and the commands turning a reclaimed builder back into a
 *  civilian the drill takes. */
export interface ArmyFloorClaim {
  readonly men: readonly Entity[];
  readonly commands: readonly PlayerCommand[];
}

const NO_CLAIM: ArmyFloorClaim = { men: [], commands: [] };

/**
 * The army floor: once the seat's military deadline (`military/deadline.ts`) is within {@link
 * ARMY_FLOOR_LEAD_TICKS}, or a raid is on its settlement ({@link floorWaits}), the seat keeps its
 * profile's share of the fighters its strongest enemy fields ({@link enemyInOwnMen}), scaled by its military plan and posture
 * (`strategy/military.ts`), never fewer than {@link ARMY_FLOOR_MIN} and never past a cap it drafts to. Its
 * fighters and the recruits already in drill count toward it, so only the missing men are claimed out of
 * `force`, which the ladder calls after the target-tier posts and ahead of the surplus ones: a seat staffs
 * what it built, and the trades that could absorb every man still leave an army. While the draft can arm a
 * class, the floor also reclaims the called gatherers and the builder reserve past its core (`reserve`,
 * {@link upperReserve}), the least experienced first: the reserve takes every spare man of a small seat,
 * which would otherwise never drill. Capped by the {@link bachelorSurplus}, by the men draftable at all and, for the armed classes, by
 * the weapons in stock past the bare soldiers ({@link armsToSpare}); nobody is claimed while the draft has
 * no class to put him in.
 * The men of the {@link claimArmyCore} (`core`) are part of it.
 * Returns the claimed men for {@link trainGarrison} to publish and the reclaimed builders' retrades.
 */
export function claimArmyFloor(
  world: World,
  ctx: SystemContext,
  player: number,
  force: SpareForce,
  arms: GarrisonArms,
  profile: ComputerProfile,
  reserve: ReclaimableReserve = NO_RESERVE,
  core: ArmyFloorClaim = NO_CLAIM,
): ArmyFloorClaim {
  const floor = (): number =>
    Math.max(
      ARMY_FLOOR_MIN,
      shareOf(
        shareOf(enemyInOwnMen(world, ctx, player), profile.army.floorShare),
        militaryOrdersOf(world, player).floorShare,
      ),
    );
  return claimSoldiers(world, ctx, player, force, arms, profile, floor, reserve, core.men.length);
}

/**
 * The first soldiers of the army floor, one per {@link CIVILIANS_PER_CORE_SOLDIER} of the seat's `civilians`
 * up to {@link ARMY_FLOOR_MIN}, and the {@link calledArmy} once its peace runs out. Called ahead of the
 * target-tier posts, which take every man of a seat that grows slowly, so the army is there when the peace
 * ends (owner ruling: ready by the deadline). It opens with the floor and claims under the same limits.
 */
export function claimArmyCore(
  world: World,
  ctx: SystemContext,
  player: number,
  force: SpareForce,
  arms: GarrisonArms,
  profile: ComputerProfile,
  civilians: number,
  reserve: ReclaimableReserve,
): ArmyFloorClaim {
  const size = Math.max(
    Math.min(ARMY_FLOOR_MIN, Math.trunc(civilians / CIVILIANS_PER_CORE_SOLDIER)),
    calledArmy(world, ctx, player, civilians),
  );
  return claimSoldiers(world, ctx, player, force, arms, profile, () => size, reserve, 0);
}

/** The men missing to an army of `size`, `claimed` of them claimed already this decision. */
function claimSoldiers(
  world: World,
  ctx: SystemContext,
  player: number,
  force: SpareForce,
  arms: GarrisonArms,
  profile: ComputerProfile,
  size: () => number,
  reserve: ReclaimableReserve,
  claimed: number,
): ArmyFloorClaim {
  const barracks = drillFloorOf(world, ctx, player);
  if (barracks === null) return NO_CLAIM;
  if (floorWaits(world, ctx, player)) return NO_CLAIM;
  // The seat's own roster settles the draftable count before the enemies' rosters are walked.
  const surplus = arms.surplus() - claimed;
  if (surplus <= 0) return NO_CLAIM;
  const { draftCapShare } = militaryOrdersOf(world, player);
  const missing = draftCeiling(profile, draftCapShare, size()) - arms.onHand() - claimed;
  const wanted = Math.min(missing, surplus);
  if (wanted <= 0) return NO_CLAIM;
  // A man the floor retrades waits until he sets his load down, since the trade change would drop it.
  const unloaded = (e: Entity): boolean => isDraftable(world, e) || !world.has(e, Carrying);
  // Neither is missed at his work, so the greenest of the called gatherers and the builders goes first.
  const reclaimable = greenestFirst(world, ctx, [
    ...(reserve.gatherers ?? []).filter((e) => isUnarmedBachelor(world, e)),
    ...reserve.men.filter((e) => isReclaimable(world, e, reserve.builderJob)),
  ]).filter(unloaded);
  const next = force.remaining().find((e) => isDraftable(world, e)) ?? reclaimable[0];
  if (next === undefined) return NO_CLAIM;
  const classes = arms.classesFor(barracks, next);
  if (classes.length === 0) return NO_CLAIM;
  const armed = classes.some(isWeaponIntent);
  const claim = Math.min(
    wanted,
    (armed ? armsToSpare(arms, next, classes) : bareRoom(world, arms, player)) - claimed,
  );
  if (claim <= 0) return NO_CLAIM;
  const men: Entity[] = [];
  while (men.length < claim) {
    const recruit = force.take((e) => isDraftable(world, e));
    if (recruit === null) break;
    men.push(recruit);
  }
  if (!armed) return { men, commands: [] };
  const commands: PlayerCommand[] = [];
  for (const e of reclaimable) {
    if (men.length >= claim) break;
    men.push(e);
    if (!isDraftable(world, e)) commands.push({ kind: 'setJob', entity: e, jobType: CIVILIST_JOB });
  }
  return { men, commands };
}

/**
 * The gatherers the army floor may call to arms while the seat prepares against a forecast attack within
 * its lead (`callsGatherers`, {@link militaryOrdersOf}), or once it calls up its {@link calledArmy}: holders
 * of a good whose stock lies at or above its comfort line ({@link SeatSupply.lines}), the least practised first, never an apprentice, never a
 * building good's last gatherer ({@link COLLECTED_GOOD_IDS}) and never a holder of a good the seat feeds
 * ahead ({@link fedAhead}): an iron-arms seat's iron stock is mostly its smithies' shelves. Owner ruling:
 * a seat whose every man holds a post still raises an army before a forecast attack. A soldier never turns
 * back, so the posts are refilled by the seat's next civilians once the call ends with the threat.
 * `collectorsByGood` lists each good's holders most practised first, as the workforce classifies them.
 */
export function calledGatherers(
  world: World,
  ctx: SystemContext,
  player: number,
  collectorsByGood: ReadonlyMap<number, readonly Entity[]>,
  supply: SeatSupply,
  apprentices: ReadonlySet<Entity>,
): readonly Entity[] {
  if (!militaryOrdersOf(world, player).callsGatherers && !callsUp(world, ctx, player)) return [];
  const called: Entity[] = [];
  const index = contentIndex(ctx.content);
  for (const [goodType, holders] of [...collectorsByGood].sort(([a], [b]) => a - b)) {
    const id = index.goods.get(goodType)?.id;
    if (id !== undefined && fedAhead(world, player, id)) continue;
    const lines = supply.lines(goodType);
    const surplus = supply.surplus(goodType);
    if (lines === undefined || surplus === undefined || surplus < lines.comfort) continue;
    const kept = buildingGoods(ctx.content).has(goodType) ? 1 : 0;
    const callable = holders.filter((e) => !apprentices.has(e) && isUnarmedBachelor(world, e));
    const spared = Math.min(callable.length, holders.length - kept);
    called.push(...callable.slice(callable.length - spared).reverse());
  }
  return called;
}

const buildingGoodsByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

function buildingGoods(content: ContentSet): ReadonlySet<number> {
  const known = buildingGoodsByContent.get(content);
  if (known !== undefined) return known;
  const goods = new Set<number>();
  for (const id of COLLECTED_GOOD_IDS) {
    const good = goodTypeByContentId(content, id);
    if (good !== undefined) goods.add(good.typeId);
  }
  buildingGoodsByContent.set(content, goods);
  return goods;
}

/**
 * The garrison sizing: this rung only holds the assistant's training counters at the number of men the
 * settlement can spare, and the dispatcher (`systems/assistant/`) drafts, walks and drills them. Only a
 * lower difficulty caps the army ({@link ComputerProfile.army}); otherwise its real bound is breeding: a fighter
 * neither marries nor fathers children and the conversion is one-way, so the allowance counts only
 * unmarried spare men beyond the seat's waiting brides ({@link bachelorSurplus}). Runs last in the
 * workforce ladder, so it sees the men the army floor claimed (`floorMen`, {@link claimArmyFloor}) and
 * the men left unclaimed by every post, reserve and flag.
 */
export function trainGarrison(
  world: World,
  ctx: SystemContext,
  player: number,
  force: SpareForce,
  floorMen: readonly Entity[],
  arms: GarrisonArms,
  profile: ComputerProfile,
): PlayerCommand[] {
  const wants = standingOrder(
    world,
    ctx,
    player,
    [...floorMen, ...draftableSpare(world, force)],
    arms,
    profile,
  );
  const counters = GARRISON_INTENTS.flatMap((intent) => {
    const command = assistantCounterCommand(world, player, intent, wants.get(intent) ?? 0, false);
    return command === null ? [] : [command];
  });
  const vetoes = arms.vetoChanges.map(
    ({ goodType, vetoed }): PlayerCommand => ({ kind: 'setAssistantWeaponVeto', player, goodType, vetoed }),
  );
  const orders = arms
    .orderChanges()
    .map(({ intent, order }): PlayerCommand => ({ kind: 'setAssistantWeaponOrder', player, intent, order }));
  return [...vetoes, ...orders, ...counters];
}

/** The weapons the armed `classes` still hold for new recruits once the bare soldiers, armed first, have
 *  taken theirs ({@link weaponRoom}). */
function armsToSpare(arms: GarrisonArms, next: Entity, classes: readonly AssistantRecruitIntent[]): number {
  const room = arms.roomFor(next);
  let units = 0;
  for (const intent of classes) if (isWeaponIntent(intent)) units += room.get(intent) ?? 0;
  return Math.max(0, units - arms.bare().length);
}

/** How many more men a seat that arms nobody may drill: on a map won by holding ground {@link BARE_ARMY_MAX}
 *  less its bare soldiers and the recruits still in drill, elsewhere as many as it can spare. */
function bareRoom(world: World, arms: GarrisonArms, player: number): number {
  if (!seatPlaysForGround(world, player)) return Number.POSITIVE_INFINITY;
  const drilling = bookedByIntent(world, arms.bookings()).get('trainSoldiers') ?? 0;
  return Math.max(0, BARE_ARMY_MAX - arms.bare().length - drilling);
}

/** The seat's barracks when it may drill at all: the military module runs, the content has a soldier
 *  trade, and a barracks stands, since the drill is the seat's only route to a soldier. */
function drillFloorOf(world: World, ctx: SystemContext, player: number): Entity | null {
  if (!computerModuleRuns(world, player, 'military')) return null;
  if (soldierProfession(ctx.content) === null) return null;
  return seatBarracksOf(world, ctx, player);
}

/** The most fighters `profile`'s seat drafts toward: `wanted`, or where it drafts to its army cap, the
 *  `capShare` of that cap its plan drafts to. */
function draftCeiling(profile: ComputerProfile, capShare: Share, wanted: number): number {
  return profile.army.draftToCap ? Math.min(wanted, shareOf(profile.army.cap, capShare)) : wanted;
}

/** The strongest believed enemy's army ({@link strongestBelievedEnemy}) in men of the seat's own average
 *  points, so a better-armed seat needs fewer; his head count while the seat has no army or knows no
 *  points. */
function enemyInOwnMen(world: World, ctx: SystemContext, player: number): number {
  // Staying guardians count here, unlike in the posture: a hold on their area needs men past their army.
  const enemy = strongestBelievedEnemy(world, ctx, player);
  if (enemy.points === null) return enemy.men;
  const own = ownArmyPoints(world, ctx, player);
  if (own.men === 0 || own.points === 0) return enemy.men;
  return Math.ceil((enemy.points * own.men) / own.points);
}

/** The seat's army as the floor counts it: its live armed fighters plus the booked recruits still in drill,
 *  who are no fighters yet. A bare soldier is no army (owner ruling, {@link isFitSoldier}); the draft arms
 *  him first and claims a man past him only for a weapon past his ({@link armsToSpare}). Armour is not
 *  asked here: drafting men past the armour made would only add more waiting for it. */
function armyOnHand(world: World, ctx: SystemContext, player: number, bookings: readonly Entity[]): number {
  const drilling = bookings.filter((e) => !isFighter(world, ctx.content, e));
  let armed = 0;
  for (const e of ownedFightersOf(world, ctx.content, player)) {
    if (isLiveFighter(world, e) && isFitSoldier(world, ctx, e, NO_ARMOUR_WAIT)) armed++;
  }
  return armed + drilling.length;
}

/**
 * The wanted value per counter: its own unpaid bookings ({@link bookedByIntent}) plus a share of the seat's
 * bare-handed soldiers, whom the dispatcher arms before it drafts anyone ({@link isBareSoldier}), and of
 * the `draftable` men (the army floor's first, then the spare), so the headroom the dispatcher sees
 * (`counter - bookings`) sums to exactly that number. Each man goes to the armable class furthest below
 * its nation's part of the field ({@link fieldedByIntent}, `strategy/nation-lean.ts`), the earlier class on
 * a tie, and no class takes more men than its {@link weaponRoom}. A seat that can arm none of them leaves its
 * bare soldiers as they stand and drafts by {@link draftingClasses}' fallback: `trainSoldiers`, up to
 * {@link bareRoom} of them, or nobody.
 */
function standingOrder(
  world: World,
  ctx: SystemContext,
  player: number,
  draftable: readonly Entity[],
  arms: GarrisonArms,
  profile: ComputerProfile,
): Map<AssistantRecruitIntent, number> {
  const wants = new Map<AssistantRecruitIntent, number>();
  const barracks = drillFloorOf(world, ctx, player);
  if (barracks === null) return wants;

  const booked = bookedByIntent(world, arms.bookings());
  for (const intent of GARRISON_INTENTS) wants.set(intent, booked.get(intent) ?? 0);

  const bare = arms.bare();
  const { draftCapShare } = militaryOrdersOf(world, player);
  const headroom = draftCeiling(profile, draftCapShare, Number.POSITIVE_INFINITY) - arms.onHand();
  const allowance = Math.max(0, Math.min(draftable.length, arms.surplus(), headroom));
  const waiting = waitingRecruits(world, arms.bookings());
  const judged = bare[0] ?? (allowance > 0 ? draftable[0] : waiting[0]);
  if (judged === undefined) return wants; // nobody to arm or draft: the classes need no probe
  const classes = arms.classesFor(barracks, judged);
  // A class the seat can no longer arm keeps only its men still in drill: the men waiting out of it are
  // released, stand as bare soldiers, and the share below arms them for a class it can.
  for (const intent of GARRISON_WEAPON_INTENTS) {
    if (classes.includes(intent)) continue;
    const out = waiting.filter((e) => world.get(e, AssistantRecruit).intent === intent).length;
    wants.set(intent, (wants.get(intent) ?? 0) - out);
  }
  if (classes.length === 0) return wants;
  const fielded = fieldedByIntent(world, ctx, arms.field(), booked);
  const parts = seatNationLean(world, ctx, player).field;
  const room = new Map(arms.roomFor(judged));
  shareOut(bare.length, classes.filter(isWeaponIntent), parts, fielded, wants, room);
  // The empty towers take their first archer ahead of the field share. The field split below counts none of
  // the archers its towers need ({@link fieldFighters}).
  const towerBows = classes.includes('trainBow')
    ? Math.min(
        allowance,
        room.get('trainBow') ?? 0,
        emptyTowers(world, ctx, player) - (fielded.get('trainBow') ?? 0),
      )
    : 0;
  if (towerBows > 0) {
    wants.set('trainBow', (wants.get('trainBow') ?? 0) + towerBows);
    room.set('trainBow', (room.get('trainBow') ?? 0) - towerBows);
  }
  const armless = classes.every((intent) => !isWeaponIntent(intent));
  const drafted = armless
    ? Math.min(allowance, bareRoom(world, arms, player))
    : allowance - Math.max(0, towerBows);
  shareOut(drafted, classes, parts, fielded, wants, room);
  return wants;
}

/**
 * The seat's standing towers no archer holds yet, each owed one bowman ahead of the field army; with a mobile
 * garrison, whose archers come and go, as many as its archers are too few to hold where an enemy is likely to
 * come by ({@link towersOnTheWay}). Owner ruling: until the army floor opens the seat defends through its towers,
 * hunters and the defensive mode, so the few men it drafts meanwhile man the walls first.
 */
function emptyTowers(world: World, ctx: SystemContext, player: number): number {
  const towers = builtTowers(world, ctx, homeBuildings(world, ctx, player));
  if (towers.length === 0) return 0;
  const settlers = homeSettlers(world, ctx, player);
  if (ctx.terrain !== undefined && keepsMobileGarrison(world, player)) {
    const met = towersOnTheWay(world, ctx, ctx.terrain, player, towers).length;
    let archers = 0;
    for (let i = 0; i < settlers.length && archers < met; i++) {
      const e = settlers[i] as Entity;
      if (isFighter(world, ctx.content, e) && isRangedFighter(world, ctx, e)) archers++;
    }
    return met - archers;
  }
  const held = new Set<Entity>();
  for (let i = 0; i < settlers.length; i++) {
    const e = settlers[i] as Entity;
    const post = towerPostFor(world, ctx, e);
    if (post !== null) held.add(post);
  }
  return towers.filter((t) => !held.has(t)).length;
}

/** Add `count` men to `wants`, each to the class of `classes` furthest below its part of the field (`parts`)
 *  in `fielded`, which counts him there, while the class keeps `room` ({@link weaponRoom}), which he spends.
 *  Classes the seat cannot arm leave the others their proportion. Men past every armed class's room are not
 *  added. */
function shareOut(
  count: number,
  classes: readonly AssistantRecruitIntent[],
  parts: NationLean['field'],
  fielded: Map<AssistantRecruitIntent, number>,
  wants: Map<AssistantRecruitIntent, number>,
  room: Map<FieldClass, number>,
): void {
  if (count === 0 || classes.length === 0) return;
  const shares = classes.map((intent) => (isWeaponIntent(intent) ? parts[intent] : 1));
  const standing = classes.map((intent) => fielded.get(intent) ?? 0);
  // standing / share compared by cross-multiplication, so the pick stays in integers.
  const behind = (i: number, j: number): boolean =>
    (standing[i] ?? 0) * (shares[j] ?? 1) < (standing[j] ?? 0) * (shares[i] ?? 1);
  const open = (i: number): boolean => {
    const intent = classes[i];
    return intent !== undefined && (!isWeaponIntent(intent) || (room.get(intent) ?? 0) > 0);
  };
  for (let added = 0; added < count; added++) {
    let rank = -1;
    for (let i = 0; i < classes.length; i++) if (open(i) && (rank < 0 || behind(i, rank))) rank = i;
    const intent = classes[rank];
    if (intent === undefined) break;
    if (isWeaponIntent(intent)) room.set(intent, (room.get(intent) ?? 0) - 1);
    standing[rank] = (standing[rank] ?? 0) + 1;
    fielded.set(intent, standing[rank] ?? 0);
    wants.set(intent, (wants.get(intent) ?? 0) + 1);
  }
}

/**
 * The seat's fighters, less the booked men still waiting for a weapon and the archers its towers need, whom the
 * field's mix of weapons is not to miss: those who stand on them, and with a mobile garrison, whose archers come
 * and go, {@link TOWER_GARRISON_ARCHERS} a standing tower wherever they are.
 */
function fieldFighters(world: World, ctx: SystemContext, player: number): readonly Entity[] {
  const field: Entity[] = [];
  const settlers = homeSettlers(world, ctx, player);
  const mobile = keepsMobileGarrison(world, player);
  let forTowers = mobile
    ? builtTowers(world, ctx, homeBuildings(world, ctx, player)).length * TOWER_GARRISON_ARCHERS
    : 0;
  for (let j = 0; j < settlers.length; j++) {
    const e = settlers[j] as Entity;
    if (!isFighter(world, ctx.content, e)) continue;
    if (!mobile && towerPostFor(world, ctx, e) !== null) continue;
    if (world.tryGet(e, AssistantRecruit)?.armed === false) continue;
    if (forTowers > 0 && isRangedFighter(world, ctx, e)) {
      forTowers--;
      continue;
    }
    field.push(e);
  }
  return field;
}

/**
 * The seat's `field` army ({@link fieldFighters}) per armed class, by the class of the weapon each man fights
 * with, plus each class's unpaid bookings. A fighter of another class or none counts for no class.
 */
function fieldedByIntent(
  world: World,
  ctx: SystemContext,
  field: readonly Entity[],
  booked: ReadonlyMap<AssistantRecruitIntent, number>,
): Map<AssistantRecruitIntent, number> {
  const fielded = new Map<AssistantRecruitIntent, number>();
  for (let j = 0; j < GARRISON_WEAPON_INTENTS.length; j++) {
    const intent = GARRISON_WEAPON_INTENTS[j];
    if (intent === undefined) continue;
    fielded.set(intent, booked.get(intent) ?? 0);
  }
  for (let j = 0; j < field.length; j++) {
    const e = field[j] as Entity;
    const weaponClass = fighterWeaponClass(world, ctx, e);
    const intent = GARRISON_WEAPON_INTENTS.find((i) => INTENT_WEAPON_CLASS[i] === weaponClass);
    if (intent !== undefined) fielded.set(intent, (fielded.get(intent) ?? 0) + 1);
  }
  return fielded;
}

/**
 * The counters this decision's allowance is split over: the armed classes the seat can arm a recruit
 * for. When it can arm none, `trainSoldiers` while no weapon shop stands, since fists are the only army
 * such a seat can have, and nothing once one does: the men wait for the arms it makes. Judged for
 * `next`'s tribe and from the barracks door, because the arming pass shops against the recruit's weapon
 * rows from where he stands when it first looks at him.
 */
function draftingClasses(
  world: World,
  ctx: SystemContext,
  player: number,
  barracks: Entity,
  next: Entity,
  vetoed: readonly number[],
): readonly AssistantRecruitIntent[] {
  const terrain = ctx.terrain;
  if (terrain === undefined) return GARRISON_WEAPON_INTENTS; // mapless sim: no network to walk
  const tribe = world.get(next, Settler).tribe;
  const door = interactionCell(world, ctx, terrain, barracks);
  const reach = networkLimitAt(world, terrain, player, terrain.xOf(door), terrain.yOf(door));
  const armable = armableIntents(world, ctx, terrain, player, tribe, GARRISON_WEAPON_INTENTS, reach, vetoed);
  if (armable.length > 0) return armable;
  return weaponShopStands(world, ctx, player) ? [] : ['trainSoldiers'];
}

/** Whether a finished building of the seat makes a good that arms a garrison class. */
function weaponShopStands(world: World, ctx: SystemContext, player: number): boolean {
  const shops = weaponShopTypes(ctx);
  return homeBuildings(world, ctx, player).some(
    (e) => shops.has(world.get(e, Building).buildingType) && isBuilt(world, e),
  );
}

const weaponShopsByContent = new WeakMap<ContentSet, ReadonlySet<number>>();

/** The building types whose products ({@link productsOf}) include a good some tribe arms a garrison class
 *  with ({@link armingGoodPreference}). */
function weaponShopTypes(ctx: SystemContext): ReadonlySet<number> {
  const known = weaponShopsByContent.get(ctx.content);
  if (known !== undefined) return known;
  const weapons = new Set<number>();
  for (const tribe of weaponTribes(ctx.content)) {
    for (const intent of GARRISON_WEAPON_INTENTS) {
      for (const good of armingGoodPreference(ctx.content, tribe, intent, [])) weapons.add(good);
    }
  }
  const shops = new Set(
    ctx.content.buildings
      .filter((type) => productsOf(ctx, type).some((good) => weapons.has(good)))
      .map((type) => type.typeId),
  );
  weaponShopsByContent.set(ctx.content, shops);
  return shops;
}

/** The spare men the dispatcher could still draft, in its own draft order. Men already booked are not
 *  here - each of their counters carries them. */
function draftableSpare(world: World, force: SpareForce): Entity[] {
  return force.remaining().filter((e) => isDraftable(world, e));
}

/** A reserved man the floor may draft: one {@link isDraftable} already, or an unmarried, unarmed builder the
 *  floor turns back into a civilian first. */
function isReclaimable(world: World, e: Entity, builderJob: number | null): boolean {
  if (isDraftable(world, e)) return true;
  return builderJob !== null && world.get(e, Settler).jobType === builderJob && isUnarmedBachelor(world, e);
}

/** An unmarried man wearing no weapon good: one the drill takes once his trade is a civilian's. */
function isUnarmedBachelor(world: World, e: Entity): boolean {
  return !isMarried(world, e) && (world.tryGet(e, Equipment)?.weapon ?? null) === null;
}

function isDraftable(world: World, e: Entity): boolean {
  if (!hasNoTrade(world, e) || isMarried(world, e)) return false;
  // A man wearing a weapon good (a manual civilian equip) is persistently undraftable - counting
  // him would leave the published want standing unfillable.
  return (world.tryGet(e, Equipment)?.weapon ?? null) === null;
}

/** The seat's marriageable men beyond its marriageable women, the men the family plan will never need
 *  as husbands. */
function bachelorSurplus(world: World, ctx: SystemContext, player: number): number {
  let surplus = 0;
  const settlers = homeSettlers(world, ctx, player);
  for (let i = 0; i < settlers.length; i++) {
    const e = settlers[i] as Entity;
    if (!mayMarry(world, ctx.content, e)) continue;
    surplus += world.has(e, Female) ? -1 : 1;
  }
  return surplus;
}

/** The seat's in-flight bookings per counter, its unpaid `bookings` ({@link unpaidBookings}). */
function bookedByIntent(world: World, bookings: readonly Entity[]): Map<AssistantRecruitIntent, number> {
  const booked = new Map<AssistantRecruitIntent, number>();
  for (const e of bookings) {
    const { intent } = world.get(e, AssistantRecruit);
    booked.set(intent, (booked.get(intent) ?? 0) + 1);
  }
  return booked;
}

/** The seat's unpaid recruits of an armed class out of drill, waiting for their weapon. */
function waitingRecruits(world: World, bookings: readonly Entity[]): Entity[] {
  return bookings.filter(
    (e) => !world.has(e, TrainingOrder) && isWeaponIntent(world.get(e, AssistantRecruit).intent),
  );
}

/** The seat's recruits booked on a garrison counter and still unpaid (`armed` marks the payment for a
 *  class recruit). A booking whose drill was abandoned is excluded: its man is back in the spare pool, and
 *  counting both sides would publish one recruit past the bachelor cap. */
function unpaidBookings(world: World, ctx: SystemContext, player: number): Entity[] {
  const recruits: Entity[] = [];
  for (const e of world.query(AssistantRecruit)) {
    if (ownerOf(world, e) !== player) continue;
    const booking = world.get(e, AssistantRecruit);
    if (booking.armed || !GARRISON_INTENTS.includes(booking.intent)) continue;
    if (!world.has(e, TrainingOrder) && !isSoldier(world, ctx.content, e)) continue;
    recruits.push(e);
  }
  return recruits;
}
