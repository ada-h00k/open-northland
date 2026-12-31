import { Building, Health, Position, seatPeaceEndTick, WaveMarch } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { isRangedFighter, weaponMix } from '../../ai-shared/military/census.js';
import type { EnemyGround } from '../../ai-shared/military/defence/index.js';
import { onGearErrand, spokenFor } from '../../ai-shared/military/errand.js';
import { seatOutmatched, seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import type { SystemContext } from '../../context.js';
import { rallyNodeOf } from '../../orders/rally-point.js';
import { houseNationOf, MILITARY_MODE, type MilitaryMode } from '../../readviews/index.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { manhattan } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import { seatBarracksOf, seatBaseOf } from '../base.js';
import { computerProfileOf, type Share, shareOf } from '../difficulty.js';
import { militaryOrdersOf } from '../strategy/military.js';
import {
  ASSAULT_COST_LIMIT,
  assaultCost,
  assaultForceOf,
  believedTownDefence,
  FULL_ARMY_COST_LIMIT,
  RETREAT_COST,
  type TownDefence,
} from './assault-cost.js';
import { type Campaign, type CampaignObjective, campaignOf } from './campaign.js';
import { armyOfAge, ownArmyPoints, townLookedAt } from './enemy-strength.js';
import { type HomeGuard, homeGuardOf, NO_HOME_GUARD } from './home-guard.js';
import { nodeOf } from './march/geometry.js';
import {
  advanceWave,
  endMarch,
  launchWave,
  NO_WAVE,
  reinforceWave,
  siegeTrainAt,
  type WaveAim,
  type WaveDecision,
} from './march/index.js';
import {
  fightAgain,
  gatherAt,
  meleeCoreFor,
  musterAround,
  type Rally,
  rallyAt,
  WAVE_MIN_SOLDIERS,
} from './muster.js';
import { leadNode } from './operations/band.js';
import { strongestFirst } from './operations/hold-band.js';
import { abandonWave, decideWave, fullArmyMen, type WaveReview } from './plan.js';
import { marchesWhileRaided } from './raid-hold.js';
import { bandStarves } from './rations.js';
import { strayRecallOrders } from './strays.js';
import { type StandGround, templeStationToward } from './temple-station.js';
import { towerStandOf } from './tower-stand.js';

/** What the caller has left to spend on the campaign: the tower garrison and the band a raid takes are
 *  already out of `army`, `awaitingWeapon` (the men still to be armed or dressed) is only ever called
 *  home, and `wave` holds the free men of the wave already marching. */
export interface CampaignForce {
  readonly army: readonly Entity[];
  readonly awaitingWeapon: readonly Entity[];
  readonly wave: readonly Entity[];
}

/** The campaign's decision: its orders, and whether it calls the army in for a wave, so nobody is sent on a
 *  new errand meanwhile. */
export interface CampaignDecision {
  readonly commands: readonly PlayerCommand[];
  readonly musters: boolean;
}

const NO_CAMPAIGN: CampaignDecision = { commands: [], musters: false };

/** The part of its price limit under which a wave does not wait for the men its plan sends out at the least
 *  (authored): an enemy seen to have a handful of men left needs no whole band. */
const SURE_PRICE: Share = { num: 1, den: 4 };

/** `commands` of a campaign that gathers no wave. */
function noMuster(commands: readonly PlayerCommand[]): CampaignDecision {
  return { commands, musters: false };
}

/**
 * One strategic decision for the seat's campaign: the marching wave takes its next step
 * ({@link advanceWave}), then the rest of `army` is sorted around the barracks door ({@link musterAround})
 * and, with no wave out, the launch is judged ({@link decideWave}). Until the peace ends
 * ({@link seatPeaceEndTick}) and the difficulty's first wave may march, and while the seat's posture holds the
 * army home (`strategy/military.ts`), the army only gathers at home ({@link armedStandOf}),
 * as it does with no target, a marching wave called back. With a target and no wave out, a seat awaiting a
 * scripted attack musters under its tower line ({@link towerStandOf}). `armourWaiting` holds
 * the men waiting for armour this decision (`fit.ts`). While some objective is worth its cost to the whole
 * army at home (`assault-cost.ts`) the army is called in, and once enough of it stands at the door, or
 * nearer the objective where a last fight left them, all of it sets out as a wave, less what its level always
 * keeps at home ({@link strikeForce}). A wave whose target fell or grew too dear takes one near it that it can bear
 * ({@link nextNear}), one it can still afford, or comes home, as does one whose men starve ({@link bandStarves})
 * unless little is left of its enemy. A few
 * archers stay by the towers whoever marches ({@link homeGuardOf}), unless the wave cannot set out without them.
 * The army's stands are picked on `ground`.
 */
export function runOffensive(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  { army, awaitingWeapon, wave }: CampaignForce,
  armourWaiting: ReadonlySet<Entity>,
  ground: StandGround,
): CampaignDecision {
  // No barracks, no rally point - and no army either, since its drill is the seat's only route to a
  // soldier (workforce/garrison.ts).
  const barracks = seatBarracksOf(world, ctx, player);
  if (barracks === null) return noMuster(fightAgain(world, ctx, [...army, ...awaitingWeapon]));
  const atHome = army.length > 0 || awaitingWeapon.length > 0;
  if (!atHome && !world.has(barracks, WaveMarch)) return NO_CAMPAIGN;
  const home = armyDoorOf(world, ctx, terrain, player, barracks, ground.enemyGround);
  const { army: armyProfile } = computerProfileOf(world, player);
  const peaceEnd = Math.max(seatPeaceEndTick(world, player), armyProfile.firstWaveFromTick);
  const waitsIn = seatPlaysForGround(world, player) ? MILITARY_MODE.IGNORE : MILITARY_MODE.ATTACK;
  const gather = (units: readonly Entity[], rally: Rally, stance: MilitaryMode = waitsIn): PlayerCommand[] =>
    gatherAt(world, ctx, terrain, units, rally, stance);
  // Guards fight what comes near and walk back: in ATTACK they went off one by one at a tower in sight (observed).
  const guardOrders = ({ men, stand }: HomeGuard): PlayerCommand[] =>
    stand === null
      ? []
      : gather([...men], rallyAt(world, ctx, terrain, stand, [...men]), MILITARY_MODE.DEFEND);
  const orders = militaryOrdersOf(world, player);
  const costLimit = shareOf(ASSAULT_COST_LIMIT, orders.assaultPrice);
  const marches = orders.launchRatio !== null || marchesWhileRaided(world, ctx, terrain, player);
  const campaign = campaignOf(world, ctx, terrain, player, home);
  const goal = ctx.tick < peaceEnd || !marches ? null : campaign.objective();
  if (goal === null) {
    abandonWave(world, barracks);
    endMarch(world, barracks);
    const guard = homeGuardOf(world, ctx, terrain, player, null, [...army, ...wave], ground.enemyGround);
    const armed = [...army, ...wave].filter((e) => !guard.men.has(e));
    // The men awaiting a weapon stay by the barracks that arms them.
    const stand = armedStandOf(world, ctx, terrain, player, barracks, home, ground);
    if (stand !== null) {
      const unarmed = doorBound(awaitingWeapon, armourWaiting);
      const atStand = rallyAt(world, ctx, terrain, stand, armed);
      const atDoor = rallyAt(world, ctx, terrain, home, unarmed);
      return noMuster([...gather(armed, atStand), ...gather(unarmed, atDoor), ...guardOrders(guard)]);
    }
    const everyone = [...armed, ...awaitingWeapon];
    const rally = rallyAt(world, ctx, terrain, home, everyone);
    return noMuster([...gather(everyone, rally), ...guardOrders(guard)]);
  }

  const aimAt = (objective: CampaignObjective): WaveAim => ({
    barracks,
    player,
    target: objective.entity,
    objective: objective.node,
  });
  const costFor = assaultCosts(world, ctx, terrain, player, barracks);
  const ownMen = ownArmyPoints(world, ctx, player, armourWaiting).men;
  // An army at its cap grows no further by waiting, so it goes in at a higher price.
  const armyCap = fullArmyMen(armyProfile.cap, orders.draftCapShare);
  const limit = ownMen >= armyCap ? Math.max(costLimit, FULL_ARMY_COST_LIMIT) : costLimit;
  const marchers = liveMarchers(world, barracks);
  let marchOn: WaveDecision = NO_WAVE;
  if (marchers.length === 0) endMarch(world, barracks);
  else {
    const { target, catapults } = world.get(barracks, WaveMarch);
    const cost = costFor(marchers, catapults);
    const bearable = (o: CampaignObjective): boolean => cost(o) < RETREAT_COST;
    const pursued =
      campaign.objective((o) => o.entity === target && bearable(o)) ??
      nextNear(world, ctx, terrain, player, marchers, bearable) ??
      campaign.objective((o) => cost(o) < limit);
    // A hungry army turns back to eat, but not a step before it wins.
    const pressesOn = (o: CampaignObjective): boolean => cost(o) < shareOf(limit, SURE_PRICE);
    if (pursued === null || (bandStarves(world, ctx, marchers) && !pressesOn(pursued))) {
      endMarch(world, barracks);
      const recalled = marchers.filter((e) => !onGearErrand(world, e));
      return noMuster(
        strayRecallOrders(world, terrain, recalled, recallStands(world, terrain, player, barracks, home)),
      );
    }
    marchOn = advanceWave(world, ctx, terrain, aimAt(pursued), wave);
  }
  if (!atHome && (marchOn.active || wave.length === 0)) return noMuster(marchOn.commands);
  // A wave spent this decision hands its men back to the muster.
  const gathering = marchOn.active ? army : [...army, ...wave].sort((a, b) => a - b);
  const doorSide = terrain.componentOf(home);
  const onDoorSide = (e: Entity): boolean => terrain.componentOf(entityNode(world, terrain, e)) === doorSide;
  const train = siegeTrainAt(world, ctx, player, nodeOf(terrain, home));
  const { strikeShare } = armyProfile;
  const strikers = (men: readonly Entity[]): readonly Entity[] =>
    strikeForce(world, ctx, men, ownMen, marchOn.active ? marchers.length : 0, strikeShare);
  const waveMen = shareOf(orders.waveMen, strikeShare);
  // A level that leaves part of `men` at home still weighs the town by all of them (authored), so it comes as early
  // as another with that army and pays more: weighed by those who go, it waited half an hour longer. Those who go
  // pay at most what an army at its cap does, well short of the price they would turn round at.
  const newWave = (men: readonly Entity[], only?: Entity): CampaignObjective | null => {
    const going = strikers(men);
    if (going.length < WAVE_MIN_SOLDIERS) return null;
    const sure = shareOf(limit, SURE_PRICE);
    const mostFor = ({ owner }: CampaignObjective): number => {
      if (going.length >= waveMen) return limit;
      return townLookedAt(world, ctx, player, owner) ? sure : 0;
    };
    const cost = costFor(men, train);
    const costGoing = going === men ? cost : costFor(going, train);
    return campaign.objective(
      (o) =>
        (only === undefined || o.entity === only) &&
        cost(o) < mostFor(o) &&
        costGoing(o) < FULL_ARMY_COST_LIMIT,
    );
  };
  const setsOut = (men: readonly Entity[]): boolean => newWave(men.filter(onDoorSide)) !== null;
  const kept = homeGuardOf(world, ctx, terrain, player, goal.owner, gathering, ground.enemyGround);
  const others = kept.men.size === 0 ? gathering : gathering.filter((e) => !kept.men.has(e));
  // The archers a wave cannot set out without go with it (owner ruling).
  const needed = kept.men.size > 0 && !marchOn.active && !setsOut(others) && setsOut(gathering);
  const guard = needed ? NO_HOME_GUARD : kept;
  const muster = needed ? gathering : others;
  // The armed men wait, and a wave forms, under the tower line while a scripted attack is awaited and no
  // wave is out, else at the barracks' rally flag, else inside a temple's reach; the men awaiting a weapon
  // stay by the barracks that arms them.
  const towerStand = marchOn.active ? null : towerStandOf(world, ctx, terrain, player, home, ground);
  const blessed =
    towerStand ?? flagStandOf(world, terrain, barracks) ?? templeStationToward(terrain, ground, home);
  const station = blessed === home ? null : blessed;
  const rally = rallyAt(
    world,
    ctx,
    terrain,
    station ?? home,
    station === null ? [...muster, ...awaitingWeapon] : muster,
  );
  const unarmed = station === null ? awaitingWeapon : doorBound(awaitingWeapon, armourWaiting);
  const doorRally = station === null ? rally : rallyAt(world, ctx, terrain, home, unarmed);
  // Sorted over the men this decision may actually order, so a wave is never measured at a strength the
  // march cannot fill. A man in transit sits out one decision and is read again once he arrives.
  const free = muster.filter((e) => !spokenFor(world, e));
  const { formed, forward, homing } = musterAround(world, terrain, free, rally, goal.node);
  // A wave of the whole army is worth what all at home bring, the men out on an errand or walking in among
  // them: they are called in for it, and those still out when it leaves follow it.
  const atDoorSide = muster.filter(onDoorSide);
  const callable = strikers(atDoorSide);
  const goes = new Set(callable);
  const callableMix = weaponMix(world, ctx, callable);
  // One wave at a time. While it stands before its objective, an army that could take that by itself is
  // called in and sent after it, so a hundred men never wait for forty to finish.
  const reinforced = marchOn.active ? stormedObjective(world, barracks, campaign) : null;
  const chosen = marchOn.active && reinforced === null ? null : newWave(atDoorSide, reinforced ?? undefined);
  const review: WaveReview = {
    army: callableMix,
    formed: [...formed, ...forward].filter((e) => goes.has(e)).length,
    walkingIn: homing.filter((e) => goes.has(e)).length,
    // Measured over the men this decision could send, so a wave already marching cannot bench the band still
    // at home for the front rank it took with it.
    meleeCore: meleeCoreFor(callableMix),
    peaceEnd,
    affords: chosen !== null,
    ownMen,
    armyCap,
  };
  const call = decideWave(world, ctx, barracks, review);
  const charges = call === 'march' && chosen !== null;
  // The men out for gear belong to the wave too: each follows it once his errand ends.
  const launch = !charges
    ? []
    : reinforced === null
      ? launchedWaveOrders(world, ctx, terrain, aimAt(chosen), home, callable)
      : reinforceWave(world, terrain, barracks, chosen.node, callable);

  const waiting = charges ? free.filter((e) => !goes.has(e)) : [...free];
  if (station === null) waiting.push(...awaitingWeapon);
  return {
    commands: [
      ...marchOn.commands,
      ...launch,
      ...gather(waiting, rally),
      ...(station === null ? [] : gather(unarmed, doorRally)),
      ...guardOrders(guard),
    ],
    musters: call === 'gather',
  };
}

/** Of `men` at home in an army of `army` with `out` of them out, those who may go too while no more than `share` of
 *  it is out, the others at home counted: the strongest of the archers and of the rest, as many of each as their
 *  part of `men`, so what goes keeps its front rank. Ascending id. */
function strikeForce(
  world: World,
  ctx: SystemContext,
  men: readonly Entity[],
  army: number,
  out: number,
  share: Share,
): readonly Entity[] {
  const others = Math.max(0, army - out - men.length);
  const staying = Math.max(0, army - shareOf(army, share) - others);
  if (staying === 0) return men;
  const going = Math.max(0, men.length - staying);
  const front = men.filter((e) => !isRangedFighter(world, ctx, e));
  const frontGoing = Math.ceil((going * front.length) / Math.max(1, men.length));
  const archers = men.filter((e) => isRangedFighter(world, ctx, e));
  return [
    ...strongestFirst({ world, ctx }, front).slice(0, frontGoing),
    ...strongestFirst({ world, ctx }, archers).slice(0, going - frontGoing),
  ].sort((a, b) => a - b);
}

/** How far off a wave goes on to its next objective at a price it can bear, in half-cell nodes (authored): a
 *  minute's walk, about the breadth of a large town. */
const GOES_ON_NODES = 150;

/** What the wave of `marchers` goes on to once its objective has fallen: it is there, and only a new wave has to pay
 *  the way in again, so the best objective about it that it can bear, the nearest to it first. */
function nextNear(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  marchers: readonly Entity[],
  bearable: (objective: CampaignObjective) => boolean,
): CampaignObjective | null {
  const lead = leadNode(world, marchers);
  if (lead === null) return null;
  const at = terrain.nodeAtClamped(lead.hx, lead.hy);
  return campaignOf(world, ctx, terrain, player, at).objective(
    (o) => manhattan(terrain, o.node, at) <= GOES_ON_NODES && bearable(o),
  );
}

/** The building the seat's wave storms, null while it still gathers short of it. */
function stormedObjective(world: World, barracks: Entity, campaign: Campaign): Entity | null {
  const march = world.tryGet(barracks, WaveMarch);
  if (march === undefined || march.gatherAt !== null) return null;
  return campaign.objective((o) => o.entity === march.target)?.entity ?? null;
}

/** Where a man called home goes: the barracks door `home`, or the rally flag when that is nearer to him. An
 *  outmatched seat calls everybody to the door, since its army stands at its base. */
export function recallStands(
  world: World,
  terrain: TerrainGraph,
  player: number,
  barracks: Entity,
  home: NodeId,
): readonly NodeId[] {
  const flag = seatOutmatched(world, player) ? null : flagStandOf(world, terrain, barracks);
  return flag === null ? [home] : [home, flag];
}

/**
 * Where the armed men at home gather apart from the door `home` of `barracks`, or null for the door: a seat
 * awaiting a scripted attack under its tower line ({@link towerStandOf}, which moves into a temple's reach
 * the towers still reach); else an outmatched seat at its base, under its towers, where a wave meets it
 * last (owner ruling: survive at any cost); else at the barracks' rally flag ({@link flagStandOf}); else
 * inside a temple's reach ({@link templeStationToward}), the base's or the door's nearest spot of it.
 */
function armedStandOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  barracks: Entity,
  home: NodeId,
  ground: StandGround,
): NodeId | null {
  const stand = towerStandOf(world, ctx, terrain, player, home, ground);
  if (stand !== null) return stand;
  const base = seatOutmatched(world, player) ? seatBaseOf(world, ctx, player) : null;
  const flag = base === null ? flagStandOf(world, terrain, barracks) : null;
  if (flag !== null) return flag === home ? null : flag;
  const at = base === null ? home : interactionCell(world, ctx, terrain, base);
  const blessed = templeStationToward(terrain, ground, at) ?? at;
  return blessed === home ? null : blessed;
}

/** The door the seat's men gather at and come home to: its barracks', or for a seat that plays for ground its
 *  base's while an enemy house's bows reach the barracks and not the base. Towns grow until a barracks stands
 *  beside a rival's, and the men idling at either went at the other one by one and died under its bows. */
export function armyDoorOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  barracks: Entity,
  enemyGround: EnemyGround,
): NodeId {
  const door = interactionCell(world, ctx, terrain, barracks);
  if (!seatPlaysForGround(world, player) || !enemyGround.reaches(terrain.xOf(door), terrain.yOf(door)))
    return door;
  const base = seatBaseOf(world, ctx, player);
  const refuge = base === null ? door : interactionCell(world, ctx, terrain, base);
  return enemyGround.reaches(terrain.xOf(refuge), terrain.yOf(refuge)) ? door : refuge;
}

/** Where the seat's army gathers at home: its {@link armedStandOf}, else the door `home` of its barracks. */
export function armyStandOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  barracks: Entity,
  home: NodeId,
  ground: StandGround,
): NodeId {
  return armedStandOf(world, ctx, terrain, player, barracks, home, ground) ?? home;
}

/** The men of `awaitingWeapon` called to the barracks door while the armed stand apart from it: those
 *  still to be armed. A man only waiting for armour keeps his place and takes his fetch order from there,
 *  since a call to the door would walk him away from the stand and back. */
function doorBound(awaitingWeapon: readonly Entity[], armourWaiting: ReadonlySet<Entity>): readonly Entity[] {
  return awaitingWeapon.filter((e) => !armourWaiting.has(e));
}

/** The node of the rally flag the seat planted for `barracks` (`rally-stand.ts`), or null with none. */
function flagStandOf(world: World, terrain: TerrainGraph, barracks: Entity): NodeId | null {
  return rallyNodeOf(world, terrain, barracks) ?? null;
}

/** What each objective would cost a body of men ({@link assaultCost}), the seat's picture of each enemy's
 *  defence built once per decision, when first asked for. `catapults` go with the men. */
function assaultCosts(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  barracks: Entity,
): (men: readonly Entity[], catapults: readonly Entity[]) => (objective: CampaignObjective) => number {
  const nation = houseNationOf(ctx.content, world.get(barracks, Building));
  const usual = armyOfAge(world, ctx, player);
  const defences = new Map<number, TownDefence>();
  const defenceOf = (owner: number): TownDefence => {
    let defence = defences.get(owner);
    if (defence === undefined) {
      defence = believedTownDefence(world, ctx, player, owner, nation, true, usual);
      defences.set(owner, defence);
    }
    return defence;
  };
  return (men, catapults) => {
    const force = assaultForceOf(world, ctx, men, catapults);
    return ({ owner, node }) => {
      const { fieldPoints, strongholds } = defenceOf(owner);
      return assaultCost(force, fieldPoints, strongholds, nodeOf(terrain, node));
    };
  };
}

/** The live men of the seat's wave, in a fight or not; none with no wave out. */
function liveMarchers(world: World, barracks: Entity): readonly Entity[] {
  const men = world.tryGet(barracks, WaveMarch)?.men ?? [];
  return men.filter((e) => world.has(e, Position) && (world.tryGet(e, Health)?.hitpoints ?? 0) > 0);
}

/** Send `formed` out as the seat's wave, with the catapults parked at home, toward its gathering point. */
function launchedWaveOrders(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  aim: WaveAim,
  home: NodeId,
  formed: readonly Entity[],
): readonly PlayerCommand[] {
  launchWave(world, ctx, terrain, aim, home, formed);
  return advanceWave(world, ctx, terrain, aim, formed).commands;
}
