import { hexDistanceBetween, type SandstormPower } from '@open-northland/data';
import {
  Building,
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

/** Ticks between two looks at who stands in a storm: one who walks in or out feels it within half a second. */
const STORM_BEAT_TICKS = TICKS_PER_SECOND / 2;

type StormData = NonNullable<(typeof Sandstorm)['__value']>;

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
  if (!seatFighterWithin(world, ctx, player, hx, hy, power.radius)) return;
  world.remove(building, StormCharge);
  const storm = world.create();
  world.add(storm, Sandstorm, {
    player,
    hx,
    hy,
    radius: power.radius,
    startedAt: ctx.tick,
    until: ctx.tick + power.seconds * TICKS_PER_SECOND,
    walkPacePct: power.walkPacePct,
    attackPacePct: power.attackPacePct,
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
  const at = world.tryGet(e, Position);
  if (at === undefined || (world.tryGet(e, Health)?.hitpoints ?? 0) <= 0) return false;
  return hexDistanceBetween(nodeHxOfPosition(at.x, at.y), nodeHyOfPosition(at.x, at.y), hx, hy) <= radius;
}

/**
 * End the storms whose time is up and settle who stands in one: every seat's fighters alike, the
 * caller's included. Where storms overlap the slower pace holds, never both. Work scales with the
 * map's fighters, on the beat and only while a storm blows.
 */
export const sandstormSystem: System = (world, ctx) => {
  const storms: StormData[] = [];
  let changed = false;
  for (const e of world.canonicalQuery(Sandstorm)) {
    const storm = world.get(e, Sandstorm);
    if (storm.until <= ctx.tick) {
      world.destroy(e);
      changed = true;
      continue;
    }
    if (storm.startedAt === ctx.tick) changed = true;
    storms.push(storm);
  }
  if (storms.length === 0) {
    for (const e of world.query(SandBlown)) world.remove(e, SandBlown);
    return;
  }
  if (!changed && ctx.tick % STORM_BEAT_TICKS !== 0) return;
  const blown = new Set<Entity>();
  for (const e of ownedFighters(world, ctx.content)) {
    const pace = stormPaceAt(world, storms, e);
    if (pace === null) continue;
    blown.add(e);
    const held = world.tryGet(e, SandBlown);
    if (held?.walkPacePct !== pace.walkPacePct || held.attackPacePct !== pace.attackPacePct)
      world.add(e, SandBlown, pace);
  }
  for (const e of world.query(SandBlown)) if (!blown.has(e)) world.remove(e, SandBlown);
};

/** The pace the storms leave `e` where it stands, null outside them all. */
function stormPaceAt(
  world: World,
  storms: readonly StormData[],
  e: Entity,
): { walkPacePct: number; attackPacePct: number } | null {
  const over = storms.filter((storm) => standsWithin(world, e, storm.hx, storm.hy, storm.radius));
  if (over.length === 0) return null;
  return {
    walkPacePct: Math.min(...over.map((storm) => storm.walkPacePct)),
    attackPacePct: Math.min(...over.map((storm) => storm.attackPacePct)),
  };
}
