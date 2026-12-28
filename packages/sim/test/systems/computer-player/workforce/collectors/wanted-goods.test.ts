import { describe, expect, it } from 'vitest';
import type { Entity } from '../../../../../src/ecs/world.js';
import {
  emptiestFirst,
  type WantedGood,
  yieldedPosts,
} from '../../../../../src/systems/computer-player/workforce/collectors/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { COLLECTOR, IRON, STONE, WOOD, WOOD_HARVEST } from '../../support.js';

const CONTENT = aiContent();

/** A wanted good of `row` standing posts out of `target`, `min` of them ahead of the builder reserve. */
function wanted(goodType: number, target: number, min: number, row: number): WantedGood {
  const good = CONTENT.goods.find((g) => g.typeId === goodType);
  if (good === undefined) throw new Error('good not in the fixture');
  return { good, harvestAtomic: WOOD_HARVEST, job: COLLECTOR, target, min, row };
}

/** `count` holders of each good, best first. */
function holders(...counts: readonly (readonly [number, number])[]): Map<number, Entity[]> {
  let next = 1;
  return new Map(
    counts.map(([good, count]) => [good, Array.from({ length: count }, () => next++ as Entity)]),
  );
}

const targets = (goods: readonly WantedGood[]) => goods.map((w) => w.target);

describe('the gatherer posts of a seat short of builders', () => {
  const goods = [wanted(WOOD, 8, 8, 2), wanted(STONE, 4, 4, 2), wanted(IRON, 3, 1, 1)];

  it('gives back one post a missing builder, off the good furthest over its row', () => {
    const held = holders([WOOD, 6], [STONE, 3], [IRON, 1]);
    // Nobody new past the rows: the posts held stand, but for the ones given back.
    expect(targets(yieldedPosts(goods, held, new Set(), 0))).toEqual([6, 3, 1]);
    expect(targets(yieldedPosts(goods, held, new Set(), 2))).toEqual([4, 3, 1]);
    expect(targets(yieldedPosts(goods, held, new Set(), 20))).toEqual([2, 2, 1]);
  });

  it('keeps an apprentice at his flag', () => {
    const held = holders([WOOD, 4]);
    const apprentice = held.get(WOOD)?.at(-1) as Entity;
    expect(targets(yieldedPosts([wanted(WOOD, 8, 8, 2)], held, new Set([apprentice]), 1))).toEqual([4]);
  });
});

it('fills the good with the smallest part of its posts held first, in plan order on a tie', () => {
  const plan = [wanted(STONE, 4, 4, 2), wanted(WOOD, 10, 10, 2), wanted(IRON, 2, 0, 1)];
  const order = (held: Map<number, Entity[]>) => emptiestFirst(plan, held).map((w) => w.good.typeId);
  expect(order(holders([STONE, 2], [WOOD, 2]))).toEqual([WOOD, STONE, IRON]);
  expect(order(holders([STONE, 2], [WOOD, 5]))).toEqual([STONE, WOOD, IRON]);
});
