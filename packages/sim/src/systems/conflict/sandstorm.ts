import { hexDistanceBetween, type SandstormPower } from '@open-northland/data';
import {
  Building,
  FULL_PACE_PCT,
  Health,
  ownerOf,
  Position,
  SandBlown,
  Sandstorm,
  StormCharge,
  UnderConstruction,
} from '../../components/index.js';
import type { Command } from '../../core/commands/index.js';
import { ONE } from '../../core/fixed.js';
import { TICKS_PER_SECOND } from '../../core/loop.js';
import type { Entity, World } from '../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../nav/halfcell.js';
import type { ContentContext, System, SystemContext } from '../context.js';
import { sandstormPowerOf, stormChargeOf } from '../economy/production/storm-charge.js';
import { ownedFighters, ownedFightersOf } from '../movement/collision/owned-fighters.js';
import { type StormData, stormLossAt } from './storm-hold.js';

/** Ticks between two looks at who stands in a storm: one who walks in or out feels it within half a second. */
const STORM_BEAT_TICKS = TICKS_PER_SECOND / 2;

type SandHold = NonNullable<(typeof SandBlown)['__value']>;

/** The sandstorm `building` has ready: its type's, once the house stands and its charge is full. */
export function readySandstorm(
  world: World,
  ctx: ContentContext,
  building: Entity,
): SandstormPower | undefined {
  const power = sandstormPowerOf(world, ctx, building);
  if (power === undefined || world.has(building, UnderConstruction)) return undefined;
  if (world.get(building, Building).built < ONE) return undefined;
  return stormChargeOf(world, building) >= power.chargeFull ? power : undefined;
}

/** Whether a living fighter of `player` stands within `radius` map points of the node, so the seat may call
 *  its storm there. Costs the seat's own fighters. */
export function seatFighterWithin(
  world: World,
  ctx: ContentContext,
  player: number,
  hx: number,
  hy: number,
  radius: number,
): boolean {
  return ownedFightersOf(world, ctx.content, player).some((e) => standsWithin(world, e, hx, hy, radius));
}

/** The `callSandstorm` command: spends the whole charge on one storm. */
export function callSandstorm(
  world: World,
  ctx: SystemContext,
  command: Extract<Command, { kind: 'callSandstorm' }>,
): void {
  const { building, x: hx, y: hy } = command;
  if (!world.isAlive(building) || ctx.terrain?.inBounds(hx, hy) === false) return;
  const player = ownerOf(world, building);
  const power = readySandstorm(world, ctx, building);
  if (player === undefined || power === undefined) return;
  if (!seatFighterWithin(world, ctx, player, hx, hy, power.callRadius)) return;
  world.remove(building, StormCharge);
  const storm = world.create();
  const fullAt = ctx.tick + power.gatherSeconds * TICKS_PER_SECOND;
  world.add(storm, Sandstorm, {
    player,
    hx,
    hy,
    radius: power.radius,
    coreRadius: power.coreRadius,
    startedAt: ctx.tick,
    fullAt,
    until: fullAt + power.seconds * TICKS_PER_SECOND,
    walkPacePct: power.walkPacePct,
    attackPacePct: power.attackPacePct,
    shotLossPct: power.shotLossPct,
  });
  const seats = new Set([player]);
  for (const e of ownedFighters(world, ctx.content)) {
    const owner = ownerOf(world, e);
    if (owner !== undefined && !seats.has(owner) && standsWithin(world, e, hx, hy, power.radius))
      seats.add(owner);
  }
  ctx.events.emit({
    kind: 'sandstormCalled',
    storm,
    player,
    at: { hx, hy },
    seats: [...seats].sort((a, b) => a - b),
  });
}

function standsWithin(world: World, e: Entity, hx: number, hy: number, radius: number): boolean {
  const distance = livingDistance(world, e, hx, hy);
  return distance !== null && distance <= radius;
}

/** How many map points off the node `e` stands; null for the dead and for who stands nowhere. */
function livingDistance(world: World, e: Entity, hx: number, hy: number): number | null {
  const at = world.tryGet(e, Position);
  if (at === undefined || (world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) return null;
  return hexDistanceBetween(nodeHxOfPosition(at.x, at.y), nodeHyOfPosition(at.x, at.y), hx, hy);
}

/**
 * End the storms whose time is up and settle who stands in one: every seat's fighters alike, the
 * caller's included. Where storms overlap the harder one holds, never both. Work scales with the
 * map's fighters, on the beat and only while a storm blows.
 */
export const sandstormSystem: System = (world, ctx) => {
  const storms: StormData[] = [];
  let ended = false;
  for (const e of world.canonicalQuery(Sandstorm)) {
    const storm = world.get(e, Sandstorm);
    if (storm.until <= ctx.tick) {
      world.destroy(e);
      ended = true;
      continue;
    }
    storms.push(storm);
  }
  if (storms.length === 0) {
    for (const e of world.query(SandBlown)) world.remove(e, SandBlown);
    return;
  }
  if (!ended && ctx.tick % STORM_BEAT_TICKS !== 0) return;
  const blown = new Set<Entity>();
  for (const e of ownedFighters(world, ctx.content)) {
    const hold = stormHoldAt(world, storms, e, ctx.tick);
    if (hold === null) continue;
    blown.add(e);
    const held = world.tryGet(e, SandBlown);
    if (
      held?.walkPacePct !== hold.walkPacePct ||
      held.attackPacePct !== hold.attackPacePct ||
      held.shotLossPct !== hold.shotLossPct
    )
      world.add(e, SandBlown, hold);
  }
  for (const e of world.query(SandBlown)) if (!blown.has(e)) world.remove(e, SandBlown);
};

/** What the storms take of `e` at `tick` where it stands, the hardest of them each; null where none takes
 *  any. */
function stormHoldAt(world: World, storms: readonly StormData[], e: Entity, tick: number): SandHold | null {
  let walkLoss = 0;
  let attackLoss = 0;
  let shotLossPct = 0;
  for (const storm of storms) {
    const distance = livingDistance(world, e, storm.hx, storm.hy);
    if (distance === null) return null;
    walkLoss = Math.max(walkLoss, stormLossAt(storm, FULL_PACE_PCT - storm.walkPacePct, distance, tick));
    attackLoss = Math.max(
      attackLoss,
      stormLossAt(storm, FULL_PACE_PCT - storm.attackPacePct, distance, tick),
    );
    shotLossPct = Math.max(shotLossPct, stormLossAt(storm, storm.shotLossPct, distance, tick));
  }
  if (walkLoss === 0 && attackLoss === 0 && shotLossPct === 0) return null;
  return {
    walkPacePct: FULL_PACE_PCT - walkLoss,
    attackPacePct: FULL_PACE_PCT - attackLoss,
    shotLossPct,
  };
}
