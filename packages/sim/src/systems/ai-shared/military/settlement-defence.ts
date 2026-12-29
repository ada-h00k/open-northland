import { BUILDING_KIND, hexDistanceBetween } from '@open-northland/data';
import {
  AiControl,
  aiControlEntity,
  Building,
  ComputerStrategy,
  computerModuleRuns,
  Engagement,
  isPlayerDead,
  MapAiDefence,
  type MapAiDefenceState,
  Owner,
  operationMembersOf,
  Position,
  WaveMarch,
} from '../../../components/index.js';
import { aiCommand, type PlayerCommand } from '../../../core/commands/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import { computerProfileOf } from '../../computer-player/difficulty.js';
import { unitPoints } from '../../computer-player/military/points.js';
import { leashedAttack, strikeParty } from '../../conflict/leash.js';
import { forgetOffenders, liveOffenders } from '../../conflict/offenders.js';
import { strikeBackLeash } from '../../conflict/strike-back.js';
import type { System, SystemContext } from '../../context.js';
import { peaceGroundFor } from '../../match/peace.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { hexNodeDistance } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import { militaryDecisionDue } from '../cadence.js';
import { colonyGarrisons, homeBuildings } from '../home-roster.js';
import { isBuilt } from '../seat-roster.js';
import { type ArmyCensus, archersInAction, takeCensus } from './census.js';
import { assessSeatThreat, NO_THREAT } from './defence/danger.js';
import {
  alarmOrders,
  armiesComing,
  type EnemyArmy,
  type EnemyGround,
  enemyGroundOf,
  enlistOrders,
  keepsMobileGarrison,
  LIGHT_RAID_MEN,
  MAP_AI_DEFENCE_REACH_POINTS,
  mannedTowers,
  mobileGarrisonOrders,
  NO_ENEMY_GROUND,
  outmatches,
  raidersOffEnemyGround,
  raidOnTheSettlement,
  seatRaiders,
  seatVehicleThreats,
  sortieOrders,
  towerPostOrders,
} from './defence/index.js';
import {
  type IntruderAnswer,
  type IntruderAnswers,
  intruderAnswers,
  NO_INTRUDER_ANSWERS,
} from './defence/intruder-answers.js';
import { musterMilitia } from './defence/militia.js';
import { garrisonSlots } from './defence/posts.js';
import {
  type Raider,
  raidersNearAny,
  THREAT_STAND_DOWN_MARGIN_NODES,
  watchBandOf,
} from './defence/threat.js';
import { wallDistanceWithin, wallSpanOf } from './defence/walls.js';
import { mapAiSoldierClaims, plannedTowerCrew } from './ownership.js';

export interface SettlementDefence {
  readonly commands: readonly PlayerCommand[];
  readonly army: ArmyCensus;
  readonly available: readonly Entity[];
  readonly raid: Raider | null;
  readonly mapSorties: readonly { entity: Entity; state: MapAiDefenceState }[];
  /** The computer seat's answers to unarmed intruders, applied by the defence system itself, since a
   *  leashed attack order has no command; the scouts it has no soldier for go to its militia. */
  readonly intruders: IntruderAnswers;
  /** Where the seat's home army does not go; none for a seat the map AI defends. */
  readonly enemyGround: EnemyGround;
  /** The armies that come at the town of a `disciplined` seat (`computer-player/difficulty.ts`) and outmatch it
   *  ({@link outmatches}), the largest first. While there is one, its men get no sortie here: the military module
   *  calls them in under the towers (`computer-player/military/tactics/home-battle.ts`). */
  readonly armies: readonly EnemyArmy[];
  /** The archers this decision sends to a tower. Their posts apply only next tick, so a planner that orders men by
   *  what the world shows has to leave them out by name. */
  readonly toTowers: ReadonlySet<Entity>;
}

/** The last plan per world, with everything it was derived from. The defence system and the computer
 *  player's military module plan the same seat on the same tick with nothing written in between, so the
 *  second asks for a plan of an unchanged world. */
interface PlanMemo {
  readonly ctx: SystemContext;
  readonly terrain: TerrainGraph;
  readonly tick: number;
  readonly mutationVersion: number;
  readonly player: number;
  readonly autonomous: boolean;
  readonly plan: SettlementDefence;
}

const lastPlans = new WeakMap<World, PlanMemo>();

/** One allocation for both callers: map tasks and marching campaigns keep their soldiers; towers
 * take their posts, a nearby raid takes the men it needs of the remaining home force ({@link raidAnswer}), and
 * autonomous planning gets the rest. */
export function planSettlementDefence(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  autonomous = computerModuleRuns(world, player, 'military'),
): SettlementDefence {
  const mutationVersion = world.mutationVersion;
  const memo = lastPlans.get(world);
  if (
    memo !== undefined &&
    memo.mutationVersion === mutationVersion &&
    memo.tick === ctx.tick &&
    memo.ctx === ctx &&
    memo.terrain === terrain &&
    memo.player === player &&
    memo.autonomous === autonomous
  ) {
    return memo.plan;
  }
  const plan = deriveSettlementDefence(world, ctx, terrain, player, autonomous);
  // A plan whose derivation wrote the world no longer matches the world a repeat call would see.
  if (world.mutationVersion === mutationVersion) {
    lastPlans.set(world, { ctx, terrain, tick: ctx.tick, mutationVersion, player, autonomous, plan });
  }
  return plan;
}

function deriveSettlementDefence(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  autonomous: boolean,
): SettlementDefence {
  const owned = homeBuildings(world, ctx, player);
  /** Null for a seat no computer player defends. */
  const rules =
    autonomous && aiControlEntity(world, player) !== null ? computerProfileOf(world, player).army : null;
  const claimed = mapAiSoldierClaims(world, player);
  const census = takeCensus(world, ctx, player);
  const army = {
    ready: without(census.ready, claimed),
    awaitingWeapon: without(census.awaitingWeapon, claimed),
  };
  const marching = marchingMen(world, player, autonomous);
  const home = without(army.ready, marching);
  const raiders = seatRaiders(world, ctx, terrain, player);
  const holdsGround = autonomous && seatPlaysForGround(world, player);
  const enemyGround = autonomous ? enemyGroundOf(world, ctx, terrain, player, owned) : NO_ENEMY_GROUND;
  const planned = plannedTowerCrew(world, ctx, player);
  const posts =
    autonomous && planned === null && keepsMobileGarrison(world, player)
      ? mobileGarrisonOrders(
          world,
          ctx,
          terrain,
          player,
          owned,
          home,
          raiders.length === 0
            ? []
            : without(without(archersInAction(world, ctx, player), claimed), marching),
          raidersOffEnemyGround(enemyGround, raiders),
        )
      : towerPostOrders(
          world,
          ctx,
          terrain,
          owned,
          home,
          autonomous ? 'computer-player' : 'map-ai',
          planned,
          () => raiders,
        );
  const free = without(home, posts.claimed);
  // A raider on a peace partner's ground draws no sortie: the peace refuses the walk, so he would hold the
  // whole home band in refused orders for as long as he stands there.
  const peace = peaceGroundFor(world, player);
  const raidable = peace === null ? raiders : raiders.filter((raider) => !peace.bars(raider.x, raider.y));
  const offenders = autonomous ? liveOffenders(world, player, ctx.tick) : [];
  const offGround = raidersOffEnemyGround(enemyGround, raidable);
  const answerable = holdsGround ? strikingBands(offGround, offenders) : offGround;
  const guarded = autonomous ? computerGuard(world, ctx, terrain, player, owned, answerable) : owned;
  const raid = raidOnTheSettlement(world, ctx, terrain, guarded, answerable);
  const coming =
    rules?.disciplined === true ? armiesComing(world, ctx, terrain, player, owned, offGround) : [];
  // A seat whose army belongs at the ground it holds answers with its party, whatever comes.
  const armies =
    !holdsGround &&
    coming.length > 0 &&
    outmatches(world, ctx, coming, homeFighters(world, ctx, player, marching))
      ? coming
      : [];
  const threat = autonomous
    ? assessSeatThreat(world, ctx, terrain, player, owned, raiders, offenders, enemyGround)
    : NO_THREAT;
  // A raid sends the whole free band, intruders among the raiders' targets, and an army calls it in.
  const answered =
    raid === null && armies.length === 0 && threat.zones.length > 0
      ? intruderAnswers(world, ctx, terrain, player, threat, free, holdsGround)
      : NO_INTRUDER_ANSWERS;
  // Approximation: a map-controlled camp answers with nearby free soldiers, using the same reach
  // as its extra tower guards. A distant camp must not empty merely because both share a player.
  const threatened =
    raid === null
      ? []
      : owned.filter(
          (building) =>
            wallDistanceWithin(
              world,
              ctx,
              terrain,
              building,
              watchBandOf(world, ctx, building),
              raid.x,
              raid.y,
            ) !== null,
        );
  const responders = autonomous
    ? raid === null || armies.length > 0
      ? []
      : holdsGround
        ? answeringParty(world, terrain, free, raid, answerable)
        : raidAnswer(world, ctx, terrain, player, free, raid, raidable)
    : free.filter((soldier) =>
        threatened.some(
          (building) =>
            hexNodeDistance(
              terrain,
              entityNode(world, terrain, soldier),
              entityNode(world, terrain, building),
            ) <= MAP_AI_DEFENCE_REACH_POINTS,
        ),
      );
  const sortie = raid === null ? [] : sortieOrders(world, terrain, responders, raid);
  const mapSorties: { entity: Entity; state: MapAiDefenceState }[] = [];
  if (!autonomous && raid !== null) {
    for (const command of sortie) {
      if (command.kind !== 'attackMoveUnit') continue;
      const here = entityNode(world, terrain, command.entity);
      let camp: Entity | undefined;
      let distance = Number.POSITIVE_INFINITY;
      for (const building of threatened) {
        const near = hexNodeDistance(terrain, here, entityNode(world, terrain, building));
        if (near < distance || (near === distance && (camp === undefined || building < camp))) {
          camp = building;
          distance = near;
        }
      }
      if (camp === undefined) continue;
      const centre = terrain.coordsOf(entityNode(world, terrain, camp));
      const home = terrain.coordsOf(here);
      mapSorties.push({
        entity: command.entity,
        state: {
          player,
          centre: { hx: centre.x, hy: centre.y },
          home: { hx: home.x, hy: home.y },
          radius:
            watchBandOf(world, ctx, camp) +
            wallSpanOf(world, ctx, terrain, camp) +
            THREAT_STAND_DOWN_MARGIN_NODES,
          threat: raid.entity,
          returning: false,
        },
      });
    }
  }
  return {
    army,
    available:
      raid === null ? without(free, answered.claimed) : autonomous ? without(free, new Set(responders)) : [],
    raid,
    mapSorties,
    intruders: answered,
    enemyGround,
    armies,
    toTowers: posts.claimed,
    commands: [
      ...enlistOrders(world, ctx, player),
      ...alarmOrders(
        world,
        ctx,
        terrain,
        owned,
        raiders,
        seatVehicleThreats(world, ctx, terrain, player),
        enemyGround,
        // The first men of an army are no light raid, however few have come close.
        rules?.assault.leavesLightRaids === true && coming.length === 0,
      ),
      ...posts.commands,
      ...sortie,
    ],
  };
}

/** How many men a hard computer seat sends out per raider of a band about its settlement, and at the fewest at a
 *  band of up to {@link LIGHT_RAID_MEN} (owner ruling: a small raid is met by a few men, the rest go on with what
 *  they do) and at a larger one (authored): that may be the head of a wave, so what goes out can meet all of
 *  an early one. */
const ANSWER_MEN_PER_RAIDER = 3;
const LIGHT_ANSWER_MIN_MEN = 6;
const ANSWER_MIN_MEN = 30;
/** How near the raid, in map points, a fighter counts as part of its fight (authored: past a long bow's
 *  reach). */
const ANSWER_FIGHT_RADIUS_NODES = 30;
/** How far one behind the other the men who strike a raid may come, in map points (authored): men who reached
 *  a band of their own strength by ones and twos, from all over the town, fell three to its one (observed). */
const ANSWER_DEPTH_NODES = 30;

/**
 * The men of `free` a computer seat sends at `raid`, the one of the `raiders` nearest its settlement: every
 * free man of a level that leaves no light raid. Else the nearest to it, as many as
 * {@link ANSWER_MEN_PER_RAIDER} asks for less those fighting there already, and nobody until enough of them
 * stand close together to match the band he is of: those left are the campaign's, whose muster draws them
 * together. Ascending id. Costs the seat's fighters.
 */
function raidAnswer(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  free: readonly Entity[],
  raid: Raider,
  raiders: readonly Raider[],
): readonly Entity[] {
  if (!computerProfileOf(world, player).army.assault.leavesLightRaids) return free;
  const band = raiders.filter(
    ({ x, y }) => hexDistanceBetween(x, y, raid.x, raid.y) <= ANSWER_FIGHT_RADIUS_NODES,
  );
  let toMatch = 0;
  for (const { entity } of band) toMatch += unitPoints(world, ctx, entity);
  const atLeast = band.length <= LIGHT_RAID_MEN ? LIGHT_ANSWER_MIN_MEN : ANSWER_MIN_MEN;
  let wanted = Math.min(free.length, Math.max(band.length * ANSWER_MEN_PER_RAIDER, atLeast));
  let fewest = Math.ceil(wanted / 2);
  const distance = (e: Entity): number => {
    const at = entityNode(world, terrain, e);
    return hexDistanceBetween(terrain.xOf(at), terrain.yOf(at), raid.x, raid.y);
  };
  for (const e of ownedFightersOf(world, ctx.content, player)) {
    if (!world.has(e, Engagement) || !world.has(e, Position)) continue;
    if (distance(e) > ANSWER_FIGHT_RADIUS_NODES) continue;
    wanted--;
    fewest--;
    toMatch -= unitPoints(world, ctx, e);
  }
  if (wanted <= 0) return [];
  const nearest = free
    .map((e) => ({ e, distance: distance(e), points: unitPoints(world, ctx, e) }))
    .sort((a, b) => a.distance - b.distance || a.e - b.e);
  const together = closedUp(nearest, fewest, toMatch);
  if (together === 0) return [];
  return nearest
    .slice(0, Math.max(together, wanted))
    .map(({ e }) => e)
    .sort((a, b) => a - b);
}

/** How many of `nearest`, by distance, go before `fewest` of them worth `points` come within
 *  {@link ANSWER_DEPTH_NODES} of each other's distance; 0 when no such body of them stands. */
function closedUp(
  nearest: readonly { readonly distance: number; readonly points: number }[],
  fewest: number,
  points: number,
): number {
  let from = 0;
  let sum = 0;
  for (let i = 0; i < nearest.length; i++) {
    const last = nearest[i];
    if (last === undefined) break;
    sum += last.points;
    for (let front = nearest[from]; front !== undefined; front = nearest[from]) {
      if (last.distance - front.distance <= ANSWER_DEPTH_NODES) break;
      sum -= front.points;
      from++;
    }
    if (sum >= points && i - from + 1 >= fewest) return i + 1;
  }
  return 0;
}

/** The seat's fighters at home: neither `marching` ({@link marchingMen}) nor a colony's garrison. */
function homeFighters(
  world: World,
  ctx: SystemContext,
  player: number,
  marching: ReadonlySet<Entity>,
): readonly Entity[] {
  const away = new Set([...marching, ...colonyGarrisons(world, player)]);
  return ownedFightersOf(world, ctx.content, player).filter((e) => !away.has(e) && world.has(e, Position));
}

/** The fewest enemy fighters seen about a settlement that make a big attack (authored): a computer raid
 *  band's size. A scripted wave comes into sight a few men at a time, so anything from a raid band up is
 *  read as the wave's head, and a lone scout or a pair of wolves is chased as anywhere else. */
const BIG_ATTACK_FIGHTERS = 4;

/** Whether a computer seat's last posture review found its strongest enemy clearly stronger: such a seat
 *  fights under its towers ({@link coveredCore}), and its army waits at its base while it launches no wave. */
export function seatOutmatched(world: World, player: number): boolean {
  return militaryStrategyOf(world, player)?.evidence.includes('outmatched') === true;
}

/** Whether a computer seat's last posture review found a scripted or map-AI attack on it ahead or under
 *  way: such a seat's army stands under its towers on the attack side and meets a big attack there. */
export function seatAwaitsScriptedAttack(world: World, player: number): boolean {
  const threatIn = militaryStrategyOf(world, player)?.threatInTicks;
  return threatIn !== undefined && threatIn !== null;
}

/** Whether a computer seat's last posture review found the map rewards it for holding an area away from its
 *  settlement: its army belongs there, and a raid at home is answered by a party, never by all of it. */
export function seatPlaysForGround(world: World, player: number): boolean {
  return militaryStrategyOf(world, player)?.evidence.includes('holdAimed') === true;
}

/** How near the raider a party goes out at the others stand who count as his band, in map points, and how
 *  many men answer each man of it (authored): enough to win at once, so neighbours whose towns touch do not
 *  bleed each other's armies at the fence. */
const RAID_BAND_POINTS = 20;
const ANSWERS_PER_RAIDER = 2;

/** Of `raiders`, the ones who struck the seat's people or houses lately and those standing with them. A seat
 *  whose army belongs elsewhere goes out at nobody else: where two towns touch, each one's sortie against
 *  the men standing in the other's was what drew the next. */
function strikingBands(
  raiders: readonly Raider[],
  offenders: ReturnType<typeof liveOffenders>,
): readonly Raider[] {
  if (raiders.length === 0 || offenders.length === 0) return [];
  const struck = new Set(offenders.map((o) => o.entity));
  const strikers = raiders.filter((r) => struck.has(r.entity));
  return raiders.filter((r) =>
    strikers.some((s) => hexDistanceBetween(r.x, r.y, s.x, s.y) <= RAID_BAND_POINTS),
  );
}

/** The men of `free` nearest `raid`, {@link ANSWERS_PER_RAIDER} for each raider about him. */
function answeringParty(
  world: World,
  terrain: TerrainGraph,
  free: readonly Entity[],
  raid: Raider,
  raiders: readonly Raider[],
): readonly Entity[] {
  const band = raiders.filter((r) => hexDistanceBetween(r.x, r.y, raid.x, raid.y) <= RAID_BAND_POINTS).length;
  const at = terrain.nodeAtClamped(raid.x, raid.y);
  return free
    .map((e) => ({ e, distance: hexNodeDistance(terrain, entityNode(world, terrain, e), at) }))
    .sort((a, b) => a.distance - b.distance || a.e - b.e)
    .slice(0, band * ANSWERS_PER_RAIDER)
    .map(({ e }) => e);
}

function militaryStrategyOf(world: World, player: number) {
  const carrier = aiControlEntity(world, player);
  return carrier === null ? undefined : world.tryGet(carrier, ComputerStrategy)?.military;
}

/**
 * The buildings a computer seat sorties for. A seat awaiting a scripted attack meets one of
 * {@link BIG_ATTACK_FIGHTERS} or more only inside its manned towers' reach, or at its stores behind them
 * (owner ruling: the army meets the big attacks together under the tower line, never out past it); a
 * smaller band is answered as anywhere else. An outmatched seat fights under its towers and stores
 * ({@link coveredCore}); every other seat for all it owns.
 */
function computerGuard(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  raiders: readonly Raider[],
): readonly Entity[] {
  if (
    seatAwaitsScriptedAttack(world, player) &&
    raidersNearAny(world, ctx, terrain, owned, raiders).length >= BIG_ATTACK_FIGHTERS
  ) {
    const towers = mannedTowers(world, ctx, owned);
    if (towers.length > 0) return [...towers, ...storesOf(world, ctx, owned)].sort((a, b) => a - b);
  }
  return seatOutmatched(world, player) ? coveredCore(world, ctx, owned) : owned;
}

/** Whether `e` is a standing store. */
function isStandingStore(world: World, ctx: SystemContext, e: Entity): boolean {
  const kind = contentIndex(ctx.content).buildings.get(world.get(e, Building).buildingType)?.kind;
  return isBuilt(world, e) && kind === BUILDING_KIND.storage;
}

/** The standing stores of `owned`. */
function storesOf(world: World, ctx: SystemContext, owned: readonly Entity[]): Entity[] {
  return owned.filter((e) => isStandingStore(world, ctx, e));
}

/**
 * The buildings an outmatched computer seat sorties for: its standing towers and stores, the heart of the
 * town under the towers' bows. Owner ruling (survive at any cost, heavy defence on the towers): such a seat
 * fights raiders under its towers and never walks its army out to meet a wave past them, where a scripted
 * wave cuts it down in the open.
 */
function coveredCore(world: World, ctx: SystemContext, owned: readonly Entity[]): readonly Entity[] {
  return owned.filter(
    (e) => isStandingStore(world, ctx, e) || (isBuilt(world, e) && garrisonSlots(world, ctx, e).size > 0),
  );
}

/** `men` less those in `taken`, in order; `men` itself when nothing is taken. */
function without(men: readonly Entity[], taken: ReadonlySet<Entity>): readonly Entity[] {
  return taken.size === 0 ? men : men.filter((e) => !taken.has(e));
}

/** The men a seat's own military planning keeps out of home defence: its marching wave's and those of
 *  its other operations (a raid); none while that planning does not run. */
export function marchingMen(world: World, player: number, autonomous: boolean): Set<Entity> {
  const marching = autonomous ? operationMembersOf(world, player) : new Set<Entity>();
  if (!autonomous) return marching;
  for (const carrier of world.query(WaveMarch, Owner)) {
    if (world.get(carrier, Owner).player !== player) continue;
    for (const e of world.get(carrier, WaveMarch).men) marching.add(e);
  }
  return marching;
}

/** Local protection remains active for map AI even when autonomous military planning is disabled. */
export const settlementDefenceSystem: System = (world, ctx) => {
  const terrain = ctx.terrain;
  if (terrain === undefined) return;
  // Collected before planning, since a plan adds components; only the seats whose slot this is.
  const seats: { readonly player: number; readonly mapAiEnabled: boolean }[] = [];
  for (const e of world.query(AiControl)) {
    const seat = world.get(e, AiControl);
    if (militaryDecisionDue(ctx.tick, seat.player, seat.computerEnabled)) seats.push(seat);
  }
  seats.sort((a, b) => a.player - b.player);
  for (const seat of seats) {
    if (isPlayerDead(world, seat.player)) continue;
    const autonomous = computerModuleRuns(world, seat.player, 'military');
    if (!seat.mapAiEnabled && !autonomous) continue;
    if (autonomous) forgetOffenders(world, seat.player, ctx.tick);
    const plan = planSettlementDefence(world, ctx, terrain, seat.player, autonomous);
    for (const { entity, state } of plan.mapSorties) world.add(entity, MapAiDefence, state);
    for (const command of plan.commands) {
      ctx.commands.enqueue(aiCommand(seat.player, command, 'settlement-defence'));
    }
    answerIntruders(world, ctx, terrain, seat.player, plan.intruders.answers);
    if (autonomous) musterMilitia(world, ctx, terrain, seat.player, plan.intruders.scoutChases);
  }
};

/** Send the soldiers each answer names at its intruder on his zone's leash, or, with none, the first free
 *  civilians it lists on their own strike-back leash. */
function answerIntruders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  answers: readonly IntruderAnswer[],
): void {
  const origin = { player, source: 'settlement-defence' } as const;
  for (const { intruder, leash, soldiers, people } of answers) {
    for (const e of soldiers) leashedAttack(world, ctx, e, intruder, { ...leash }, origin);
    if (people.length > 0) {
      strikeParty(world, ctx, terrain, intruder, people, null, origin, (e) =>
        strikeBackLeash(world, terrain, e),
      );
    }
  }
}
