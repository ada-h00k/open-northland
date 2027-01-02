import {
  alliedPlayers,
  alliedVisionEnabled,
  CurrentAtomic,
  Equipment,
  Garrison,
  Health,
  Hiding,
  MAX_PLAYERS,
  ownerOf,
  Position,
  playerBit,
  Resting,
  Settler,
  WILD_SIGHT_BIT,
} from '../../../components/index.js';
import type { AtomicEffect } from '../../../core/atomic-effect.js';
import { TICKS_PER_SECOND } from '../../../core/loop.js';
import type { ChangeFeed, Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition, rowReachLeft, rowReachRight } from '../../../nav/halfcell.js';
import type { System, SystemContext } from '../../context.js';
import { ambushOf, hidesAfterSeconds } from '../../equipment/index.js';
import { isTravelling } from '../../movement/nav-state.js';
import { settlersByNode } from '../../movement/settler-nodes.js';
import { isFighterJob } from '../../readviews/index.js';
import { armedAtRange } from '../weapons.js';

// A good that hides its bearer while he keeps still. Our item and our rule: a man who has neither walked,
// worked, struck nor been wounded for `hidesAfterSeconds` is hidden from everybody but his own side, until
// he stirs or somebody comes up to him.

/** How near (map points) a person or an animal sees a hidden man all the same: the next node. */
const HIDDEN_SEEN_WITHIN_NODES = 1;

/** The clips a man keeps still in: he stands, eats, drinks or sleeps, or is held by a stun or by frost. One
 *  held by a shock starts counting once he is free. */
const STILL_CLIPS: ReadonlySet<AtomicEffect['kind']> = new Set<AtomicEffect['kind']>([
  'idle',
  'eat',
  'drink',
  'sleep',
  'stunned',
  'frozen',
]);

const bearerFeeds = new WeakMap<World, ChangeFeed>();

/**
 * Keep {@link Hiding} on the living bearers of a hiding good, hide each once he has kept still long enough
 * and say who sees him. Work scales with the equipment changed since the last tick and with the bearers.
 */
export const hidingSystem: System = (world, ctx) => {
  syncBearers(world, ctx);
  let allies: readonly number[] | undefined;
  let mates: readonly number[] = [];
  for (const e of world.query(Hiding)) {
    const { stillSince, seenBy, ambushUntil, rushPacePct } = world.get(e, Hiding);
    if (rushPacePct !== undefined && ambushUntil !== undefined && ctx.tick >= ambushUntil)
      world.mutUnseen(e, Hiding).rushPacePct = undefined;
    if (!keepsStill(world, e)) {
      stirHiding(world, ctx, e);
      continue;
    }
    if (stillSince === undefined) {
      world.mutUnseen(e, Hiding).stillSince = ctx.tick;
      continue;
    }
    const seconds = hidesAfterSeconds(world, ctx.content, e) ?? 0;
    if (ctx.tick - stillSince < seconds * TICKS_PER_SECOND) continue;
    if (allies === undefined) {
      allies = alliedBits(world);
      mates = alliedVisionEnabled(world) ? allies : ALONE;
    }
    const owner = ownerOf(world, e);
    const sees = (owner === undefined ? 0 : (allies[owner] ?? 0)) | spotters(world, e, mates);
    if (sees === seenBy) continue;
    const hidden = world.mut(e, Hiding);
    hidden.seenBy = sees;
    hidden.ambushUntil = undefined;
    hidden.rushPacePct = rushPaceOf(world, ctx, e);
  }
};

/** Show `e` to everybody: he starts keeping still anew. One who was hidden has a while to land the first blow
 *  his good raises ({@link ambushOf}). */
export function stirHiding(world: World, ctx: SystemContext, e: Entity): void {
  const hiding = world.tryGet(e, Hiding);
  if (hiding?.stillSince === undefined) return;
  // No read view sees the clock alone.
  const hidden = hiding.seenBy !== undefined;
  const stirred = hidden ? world.mut(e, Hiding) : world.mutUnseen(e, Hiding);
  stirred.stillSince = undefined;
  stirred.seenBy = undefined;
  if (!hidden) return;
  const ambush = ambushOf(world, ctx.content, e);
  stirred.ambushUntil = ambush === undefined ? undefined : ctx.tick + ambush.meleeSeconds * TICKS_PER_SECOND;
}

/** The pace `e` leaves his hiding at ({@link Hiding} `rushPacePct`): a fighter's with a hand-to-hand weapon. */
function rushPaceOf(world: World, ctx: SystemContext, e: Entity): number | undefined {
  const job = world.tryGet(e, Settler)?.jobType;
  if (job == null || !isFighterJob(ctx.content, job) || armedAtRange(world, ctx, e)) return undefined;
  return ambushOf(world, ctx.content, e)?.rushPacePct;
}

function syncBearers(world: World, ctx: SystemContext): void {
  const sync = (e: Entity): void => {
    const hides = world.has(e, Settler) && hidesAfterSeconds(world, ctx.content, e) !== undefined;
    if (hides === world.has(e, Hiding)) return;
    if (hides)
      world.add(e, Hiding, {
        stillSince: undefined,
        seenBy: undefined,
        ambushUntil: undefined,
        rushPacePct: undefined,
      });
    else world.remove(e, Hiding);
  };
  let feed = bearerFeeds.get(world);
  const fresh = feed === undefined;
  if (feed === undefined) {
    feed = world.watchChanges([Equipment, Settler], [Equipment]);
    bearerFeeds.set(world, feed);
  }
  // The feed hands changes out in the order they came, which a restored world does not share: the bearers
  // join in ascending id either way.
  const changed: Entity[] = [];
  const lost = feed.pending && feed.drain((e) => changed.push(e));
  if (fresh || lost) for (const e of world.canonicalQuery(Equipment)) sync(e);
  else for (const e of changed.sort((a, b) => a - b)) sync(e);
}

/** Whether `e` stands in the open and neither walks, works nor fights. */
function keepsStill(world: World, e: Entity): boolean {
  if (!world.has(e, Position) || world.has(e, Resting) || world.has(e, Garrison)) return false;
  if ((world.tryGet(e, Health)?.hitpoints ?? 1) <= 0 || isTravelling(world, e)) return false;
  const clip = world.tryGet(e, CurrentAtomic)?.effect.kind;
  return clip === undefined || STILL_CLIPS.has(clip);
}

/** Per player slot, his own bit alone: what a player's people see, without allied vision. */
const ALONE: readonly number[] = Array.from({ length: MAX_PLAYERS }, (_, player) => playerBit(player));

/** Per player slot, his bit with those of his allies. */
function alliedBits(world: World): readonly number[] {
  return ALONE.map((own, player) => {
    let bits = own;
    for (let other = 0; other < MAX_PLAYERS; other++) {
      if (other !== player && alliedPlayers(world, player, other)) bits |= playerBit(other);
    }
    return bits;
  });
}

/** The bits of those with somebody within {@link HIDDEN_SEEN_WITHIN_NODES} of `e`. Approximation: nobody
 *  looks out of a house or a vehicle. */
function spotters(world: World, e: Entity, mates: readonly number[]): number {
  const p = world.get(e, Position);
  const at = { hx: nodeHxOfPosition(p.x, p.y), hy: nodeHyOfPosition(p.x, p.y) };
  const byNode = settlersByNode(world);
  let bits = 0;
  for (let hy = at.hy - HIDDEN_SEEN_WITHIN_NODES; hy <= at.hy + HIDDEN_SEEN_WITHIN_NODES; hy++) {
    const right = rowReachRight(at, hy, HIDDEN_SEEN_WITHIN_NODES);
    for (let hx = rowReachLeft(at, hy, HIDDEN_SEEN_WITHIN_NODES); hx <= right; hx++) {
      const here = byNode.at(hx, hy);
      for (let i = 0; i < here.length; i++) {
        const other = here[i] as Entity;
        if (other === e || world.has(other, Resting)) continue;
        if ((world.tryGet(other, Health)?.hitpoints ?? 1) <= 0) continue;
        const owner = ownerOf(world, other);
        bits |= owner === undefined ? WILD_SIGHT_BIT : (mates[owner] ?? 0);
      }
    }
  }
  return bits;
}
