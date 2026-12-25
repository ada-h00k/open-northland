import { hexDistanceBetween } from '@open-northland/data';
import {
  alliedPlayers,
  Health,
  isScriptedEconomySeat,
  MAX_PLAYERS,
  ownerOf,
  Person,
  Position,
  TempleFire,
} from '../../../components/index.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import type { System, SystemContext } from '../../context.js';
import { bless } from './blessing.js';
import { finishedTemples } from './finished.js';
import { tendTempleFire } from './fire.js';
import { tendTempleRites } from './rites.js';

/** Map points (hex distance) from a temple's anchor its blessing reaches. Original behavior. */
export const TEMPLE_AURA_RANGE = 50;
/** Religion reserve units a blessing adds, only to a bar at or under the sated level. Original behavior. */
export const TEMPLE_AURA_PIETY_UNITS = 250;
/** Hitpoints a blessing adds, past the max. Original behavior. */
export const TEMPLE_AURA_HITPOINTS = 50;

/**
 * Keep every finished temple's fire and rites, and once per game second let the temples of map-scripted
 * seats bless every person of their owner and of its allies within {@link TEMPLE_AURA_RANGE}: hitpoints above
 * the max, and religion up to the sated level for a settler whose bars move. One wound on such a temple stops its
 * blessing until it is whole again. Original behavior; its campaigns are balanced for these seats' armies
 * having it. The temples of players and computer players bless through their priests (`blessing.ts`, owner
 * ruling). The original also blesses children, whose bars this sim does not keep, and once per temple in
 * reach, so a cluster of temples multiplies the bonus, where here a person is blessed once a second however
 * many temples reach it.
 */
export const templeAuraSystem: System = (world, ctx) => {
  // Caught up every tick, so a busy tick's building writes never pile past the feed's limit.
  const temples = finishedTemples(world, ctx);
  if (ctx.tick % TICKS_PER_SECOND !== 0) {
    for (const e of temples) {
      if (world.has(e, TempleFire)) continue;
      tendTempleFire(world, ctx, e);
      tendTempleRites(world, ctx, e);
    }
    return;
  }
  if (temples.length === 0) return;
  const anchorsByPlayer = withAllies(world, blessingTempleAnchors(world, ctx, temples));
  if (anchorsByPlayer.size === 0) return;
  for (const e of world.query(Person, Position, Health)) {
    const owner = ownerOf(world, e);
    const anchors = owner === undefined ? undefined : anchorsByPlayer.get(owner);
    if (anchors === undefined) continue;
    const at = world.get(e, Position);
    if (!withinAnyAnchor(anchors, nodeHxOfPosition(at.x, at.y), nodeHyOfPosition(at.x, at.y))) continue;
    bless(world, ctx, e, TEMPLE_AURA_HITPOINTS, TEMPLE_AURA_PIETY_UNITS);
  }
};

/** Tend every temple's fire and rites for this second, and return the anchors of the scripted seats' that
 *  bless, flattened as `hx, hy` pairs per owner. */
function blessingTempleAnchors(
  world: World,
  ctx: SystemContext,
  temples: readonly Entity[],
): Map<number, number[]> {
  const byOwner = new Map<number, number[]>();
  for (const e of temples) {
    tendTempleRites(world, ctx, e);
    if (!tendTempleFire(world, ctx, e)) continue;
    const owner = ownerOf(world, e);
    if (owner === undefined || !isScriptedEconomySeat(world, owner)) continue;
    const at = world.get(e, Position);
    let anchors = byOwner.get(owner);
    if (anchors === undefined) {
      anchors = [];
      byOwner.set(owner, anchors);
    }
    anchors.push(nodeHxOfPosition(at.x, at.y), nodeHyOfPosition(at.x, at.y));
  }
  return byOwner;
}

/** Each player's own temple anchors joined by those of every ally: the temples whose blessing reaches
 *  that player's people. */
function withAllies(world: World, byOwner: ReadonlyMap<number, readonly number[]>): Map<number, number[]> {
  const byPlayer = new Map<number, number[]>();
  const reach = (player: number, anchors: readonly number[]): void => {
    const held = byPlayer.get(player);
    if (held === undefined) byPlayer.set(player, [...anchors]);
    else held.push(...anchors);
  };
  for (const [owner, anchors] of byOwner) {
    reach(owner, anchors);
    for (let player = 0; player < MAX_PLAYERS; player++) {
      if (player !== owner && alliedPlayers(world, owner, player)) reach(player, anchors);
    }
  }
  return byPlayer;
}

function withinAnyAnchor(anchors: readonly number[], hx: number, hy: number): boolean {
  for (let i = 0; i < anchors.length; i += 2) {
    if (hexDistanceBetween(anchors[i] ?? 0, anchors[i + 1] ?? 0, hx, hy) <= TEMPLE_AURA_RANGE) return true;
  }
  return false;
}
