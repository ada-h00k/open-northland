import type { ContentSet } from '@open-northland/data';
import { buildTribes } from '../../components/index.js';
import type { World } from '../../ecs/world.js';

const makers = new WeakMap<ContentSet, Map<number, ReadonlySet<number>>>();

/** The tribes whose jobs make good `goodType`; empty for a good no job enables. */
function makerTribes(content: ContentSet, goodType: number): ReadonlySet<number> {
  let byGood = makers.get(content);
  if (byGood === undefined) {
    const found = new Map<number, Set<number>>();
    for (const tribe of content.tribes) {
      for (const edge of tribe.jobEnables) {
        if (edge.kind !== 'good') continue;
        const tribes = found.get(edge.targetId) ?? new Set();
        found.set(edge.targetId, tribes.add(tribe.typeId));
      }
    }
    byGood = found;
    makers.set(content, byGood);
  }
  return byGood.get(goodType) ?? NO_TRIBES;
}

const NO_TRIBES: ReadonlySet<number> = new Set();

/**
 * The default weapon line of a seat building as `nations` out of `goods`, which come strongest first: a weapon
 * none of them makes, such as another nation's crossbow taken as loot, goes behind all the others. A good no
 * job makes counts as everyone's, and a seat without declared nations keeps `goods` as they are.
 */
export function nationLineOf(
  content: ContentSet,
  nations: readonly number[],
  goods: readonly number[],
): readonly number[] {
  if (nations.length === 0) return goods;
  const foreign = goods.filter((good) => {
    const tribes = makerTribes(content, good);
    return tribes.size > 0 && !nations.some((tribe) => tribes.has(tribe));
  });
  return foreign.length === 0 ? goods : [...goods.filter((good) => !foreign.includes(good)), ...foreign];
}

/** {@link nationLineOf} for `player`'s nations. */
export function nationLine(
  world: World,
  content: ContentSet,
  player: number,
  goods: readonly number[],
): readonly number[] {
  return nationLineOf(content, buildTribes(world, player), goods);
}
