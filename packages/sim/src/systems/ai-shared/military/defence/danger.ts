import {
  fightsPlayer,
  Health,
  hiddenFrom,
  MAX_PLAYERS,
  Owner,
  Person,
  Position,
  type SeatOffender,
  Settler,
  Vehicle,
  vehicleCommander,
  wearsArmor,
} from '../../../../components/index.js';
import type { DeepReadonly, Entity, World } from '../../../../ecs/world.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import { combatGridOf, playerBit } from '../../../conflict/combat-grid.js';
import type { SystemContext } from '../../../context.js';
import { isAdultSettler } from '../../../family/eligibility.js';
import { isAnimalTribe, isFighter, isScoutJob } from '../../../readviews/index.js';
import { entityNode } from '../../../spatial/nodes.js';
import { playerSeesNode } from '../../../vision/gates.js';
import type { FogState } from '../../../vision/state.js';
import { fighterWeaponClass } from '../census.js';
import type { EnemyGround } from './enemy-ground.js';
import {
  insideBox,
  type Raider,
  raidersNearAny,
  type SettlementBox,
  settlementBox,
  sightOf,
  THREAT_STAND_DOWN_MARGIN_NODES,
  watchBandOf,
} from './threat.js';
import { gaugeDistanceWithin, wallGaugeOf } from './walls.js';

// A computer seat weighing the enemies inside its settlement against what it can answer them with. The
// weights are the original's per-unit danger values; the zones are an approximation of its per-position
// ring sums: one zone per building an enemy stands inside the watch band of.

/** Danger of an enemy civilian. Original behavior. */
const CIVILIAN_DANGER = 1;
/** Danger of an enemy soldier or hero, and what each piece of his gear adds. Original behavior. */
const SOLDIER_DANGER = 10;
const ARMOUR_DANGER = 10;
const WEAPON_DANGER = 10;
/** Danger of an enemy vehicle, and of one a commander drives. Original behavior. */
const VEHICLE_DANGER = 10;
const COMMANDED_VEHICLE_DANGER = 50;

/** How many times its plain danger an enemy civilian who struck or robbed the seat weighs; a soldier or
 *  vehicle already weighs his own. Approximation: an offending civilian then weighs a soldier. */
const OFFENDER_DANGER_MULTIPLIER = 10;

/** The zone danger from which the seat answers. Original behavior for its defend task. */
export const DEFEND_DANGER_THRESHOLD = 6;
/** What the original rounds the danger by before dividing it into soldiers wanted. */
const SOLDIERS_WANTED_ROUNDING = 5;

/** One enemy unit inside the settlement, where he stands and what he weighs. */
export interface Intruder {
  readonly entity: Entity;
  readonly x: number;
  readonly y: number;
  readonly component: number;
  readonly danger: number;
  /** He struck or robbed the seat lately. */
  readonly offender: boolean;
  /** An enemy scout, who can drive off the seat's livestock at any moment. */
  readonly scout: boolean;
  /** No civilian: a fighter, whom the raid path answers, or a vehicle. The offender ladder and the
   *  offender weight are for civilians alone. */
  readonly armed: boolean;
}

/** One threatened building of the seat with the enemies inside its band. */
export interface ZoneThreat {
  readonly anchor: Entity;
  readonly x: number;
  readonly y: number;
  /** How far from the anchor (map points) a defender sent into the zone chases: its band and margin. */
  readonly radius: number;
  readonly intruders: readonly Intruder[];
  readonly danger: number;
}

/** The seat's threatened zones, ascending anchor id. */
export interface SeatThreat {
  readonly zones: readonly ZoneThreat[];
}

export const NO_THREAT: SeatThreat = { zones: [] };

/** The plain danger `e` poses, before any offender weight: 0 for an animal, a building or a corpse. */
export function unitDanger(world: World, ctx: SystemContext, e: Entity): number {
  if ((world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) return 0;
  const vehicle = world.tryGet(e, Vehicle);
  if (vehicle !== undefined)
    return vehicleCommander(vehicle) === null ? VEHICLE_DANGER : COMMANDED_VEHICLE_DANGER;
  const settler = world.tryGet(e, Settler);
  if (settler === undefined || isAnimalTribe(ctx.content, settler.tribe)) return 0;
  if (!isFighter(world, ctx.content, e)) return CIVILIAN_DANGER;
  // Approximation: the original adds a further WEAPON_DANGER for one weapon kind this content carries none of.
  return (
    SOLDIER_DANGER +
    (wearsArmor(world, e) ? ARMOUR_DANGER : 0) +
    (fighterWeaponClass(world, ctx, e) !== null ? WEAPON_DANGER : 0)
  );
}

/**
 * Weigh the enemies inside `player`'s settlement: its loose enemy fighters near any building (`raiders`),
 * the enemy civilians walking in it and the offenders it remembers, each counted once, an offending
 * civilian {@link OFFENDER_DANGER_MULTIPLIER} times over. An enemy on his own town's ground (`enemyGround`)
 * is no intruder.
 *
 * Costs the raiders near the settlement, the enemy people inside its box (read off the combat grid's unit
 * layer) and the remembered offenders, times the seat's buildings only when someone is near.
 */
export function assessSeatThreat(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  raiders: readonly Raider[],
  offenders: readonly DeepReadonly<SeatOffender>[],
  enemyGround: EnemyGround,
): SeatThreat {
  const intruders = intrudersOf(world, ctx, terrain, player, owned, raiders, offenders).filter(
    (i) => !enemyGround.holds(i.x, i.y),
  );
  if (intruders.length === 0) return NO_THREAT;
  const zones: ZoneThreat[] = [];
  for (const anchor of owned) {
    const gauge = wallGaugeOf(world, ctx, terrain, anchor);
    const band = watchBandOf(world, ctx, anchor);
    let inside: Intruder[] | null = null;
    let danger = 0;
    for (let k = 0; k < intruders.length; k++) {
      const i = intruders[k] as Intruder;
      if (gaugeDistanceWithin(terrain, gauge, band, i.x, i.y) === null) continue;
      if (inside === null) inside = [];
      inside.push(i);
      danger += i.danger;
    }
    if (inside === null) continue;
    zones.push({
      anchor,
      x: gauge.x,
      y: gauge.y,
      radius: band + gauge.span + THREAT_STAND_DOWN_MARGIN_NODES,
      intruders: inside,
      danger,
    });
  }
  return { zones };
}

/** The enemy units inside the box round the seat's buildings, ascending id. A seat whose computer
 *  controller runs counts only those it sees now ({@link sightOf}); its raiders arrive gated already. */
function intrudersOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  raiders: readonly Raider[],
  offenders: readonly DeepReadonly<SeatOffender>[],
): Intruder[] {
  const box = settlementBox(world, ctx, terrain, owned);
  if (box === null) return [];
  const sight = sightOf(world, ctx, player);
  const remembered = new Set<Entity>();
  for (let i = 0; i < offenders.length; i++) {
    const o = offenders[i];
    if (o === undefined) continue;
    remembered.add(o.entity);
  }
  const intruders: Intruder[] = [];
  const listed = new Set<Entity>();
  const near = raidersNearAny(world, ctx, terrain, owned, raiders);
  for (let j = 0; j < near.length; j++) {
    const r = near[j] as Raider;
    listed.add(r.entity);
    intruders.push(intruderOf(world, ctx, r.entity, r.x, r.y, r.component, remembered.has(r.entity), true));
  }
  let enemies = 0;
  for (let side = 0; side < MAX_PLAYERS; side++) {
    if (side !== player && fightsPlayer(world, side, player)) enemies |= playerBit(side);
  }
  const ownedUnits = combatGridOf(world, ctx, terrain).ownedUnitsInBox(world, ctx.tick, enemies, box);
  for (let i = 0; i < ownedUnits.length; i++) {
    const e = ownedUnits[i] as Entity;
    if (!world.has(e, Person) || !isCivilian(world, ctx, e) || !isAdultSettler(world, e)) continue;
    const at = boxedNode(world, terrain, box, e);
    if (at === null || !seen(world, sight, player, e, at) || unitDanger(world, ctx, e) === 0) continue;
    listed.add(e);
    intruders.push(intruderOf(world, ctx, e, at.x, at.y, at.component, remembered.has(e), false));
  }
  for (let i = 0; i < offenders.length; i++) {
    const o = offenders[i];
    if (o === undefined) continue;
    const e = o.entity;
    if (listed.has(e)) continue;
    const side = world.tryGet(e, Owner)?.player;
    if (side === undefined || !fightsPlayer(world, side, player)) continue;
    const at = boxedNode(world, terrain, box, e);
    if (at === null || !seen(world, sight, player, e, at)) continue;
    const civilian = isCivilian(world, ctx, e);
    intruders.push(intruderOf(world, ctx, e, at.x, at.y, at.component, true, !civilian));
  }
  return intruders.sort((a, b) => a.entity - b.entity);
}

/** Whether `player` sees `e` standing on `at`, in any fog when no `sight` gates it. */
function seen(
  world: World,
  sight: FogState | null,
  player: number,
  e: Entity,
  at: { x: number; y: number },
): boolean {
  return !hiddenFrom(world, player, e) && (sight === null || playerSeesNode(sight, player, at.x, at.y));
}

/** The node `e` stands on with its walkable component, or null when it has no place inside `box`. */
function boxedNode(
  world: World,
  terrain: TerrainGraph,
  box: SettlementBox,
  e: Entity,
): { x: number; y: number; component: number } | null {
  if (!world.has(e, Position)) return null;
  const node = entityNode(world, terrain, e);
  const x = terrain.xOf(node);
  const y = terrain.yOf(node);
  if (!insideBox(box, x, y)) return null;
  return { x, y, component: terrain.componentOf(node) };
}

function intruderOf(
  world: World,
  ctx: SystemContext,
  entity: Entity,
  x: number,
  y: number,
  component: number,
  offender: boolean,
  armed: boolean,
): Intruder {
  const plain = unitDanger(world, ctx, entity);
  const danger = offender && !armed ? plain * OFFENDER_DANGER_MULTIPLIER : plain;
  const scout = !armed && isScoutJob(ctx.content, world.tryGet(entity, Settler)?.jobType ?? null);
  return { entity, x, y, component, danger, offender, scout, armed };
}

/** Whether `e` is a person of no fighting trade: no soldier, hero, animal or vehicle. */
function isCivilian(world: World, ctx: SystemContext, e: Entity): boolean {
  const settler = world.tryGet(e, Settler);
  return (
    settler !== undefined && !isFighter(world, ctx.content, e) && !isAnimalTribe(ctx.content, settler.tribe)
  );
}

/** How many soldiers the original sends at a zone of `danger`. */
export function soldiersWanted(danger: number): number {
  return Math.floor((danger + SOLDIERS_WANTED_ROUNDING) / SOLDIER_DANGER);
}
