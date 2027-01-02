import type { Recipe } from '@open-northland/data';
import { type SettlerIdentity, Stockpile } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import type { ContentContext, SystemContext } from '../context.js';
import {
  ATOMIC_EVENT_TYPE_PUT_GOOD_IN_STOCK,
  atomicAnimationByName,
  atomicClipName,
  clipFrameAt,
} from '../readviews/animations.js';
import { slayAtomicOfSpecies } from '../readviews/index.js';
import { stockCapacity } from '../stores/index.js';

// What a slaughter yields is the clip's own data: `atomicanimations.ini` gives the breeder's slay
// animation an `event <frame> 27 <good>` per unit (`logicdefines.inc`
// ATOMIC_ANIMATION_EVENT_TYPE_PUT_GOOD_IN_STOCK), which is how the sheep clip lands 1 wool + 2 meat and
// the cattle one 1 leather + 2 meat. Approximation: the original scales each deposit by the worker's
// job efficiency, which is not applied here.

/** One slaughter's whole yield by good: every unit the clip deposits, in clip order. */
export function slayYield(
  ctx: ContentContext,
  settler: SettlerIdentity,
  speciesGood: number,
): ReadonlyMap<number, number> {
  const atomicId = slayAtomicOfSpecies(ctx.content, speciesGood);
  const amounts = new Map<number, number>();
  if (atomicId === null) return amounts;
  for (const good of stockEventGoods(ctx, settler, atomicId)) {
    amounts.set(good, (amounts.get(good) ?? 0) + 1);
  }
  return amounts;
}

/** The wares of one more slaughter of `speciesGood` that `farm` has no room for. Any of them keeps `settler`
 *  from it, as a full shelf stops a workshop's batch; what his skill adds may lie past the capacity. */
export function slayWaresWithoutRoom(
  world: World,
  ctx: SystemContext,
  farm: Entity,
  settler: SettlerIdentity,
  speciesGood: number,
): Recipe['outputs'] {
  const stock = world.get(farm, Stockpile).amounts;
  return [...slayYield(ctx, settler, speciesGood)]
    .map(([goodType, amount]) => ({ goodType, amount }))
    .filter(
      ({ goodType, amount }) =>
        (stock.get(goodType) ?? 0) + amount > stockCapacity(world, ctx, farm, goodType),
    );
}

/** The goods `settler`'s running clip puts in the house on its clip tick `clipTick` - one entry per
 *  unit, so a clip depositing two of a good lands both. */
export function stockDepositsAt(
  ctx: ContentContext,
  settler: SettlerIdentity,
  atomicId: number,
  clipTick: number,
): readonly number[] {
  const animation = clipOf(ctx, settler, atomicId);
  if (animation === undefined) return [];
  const frame = clipFrameAt(clipTick, animation.length);
  const goods: number[] = [];
  for (const event of animation.events) {
    if (event.type !== ATOMIC_EVENT_TYPE_PUT_GOOD_IN_STOCK || event.at !== frame) continue;
    if (event.value !== undefined) goods.push(event.value);
  }
  return goods;
}

function* stockEventGoods(
  ctx: ContentContext,
  settler: SettlerIdentity,
  atomicId: number,
): IterableIterator<number> {
  const events = clipOf(ctx, settler, atomicId)?.events ?? [];
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    if (event === undefined) continue;
    if (event.type === ATOMIC_EVENT_TYPE_PUT_GOOD_IN_STOCK && event.value !== undefined) yield event.value;
  }
}

function clipOf(ctx: ContentContext, settler: SettlerIdentity, atomicId: number) {
  const name = atomicClipName(ctx.content, settler, atomicId);
  return name === undefined ? undefined : atomicAnimationByName(ctx.content, name);
}
