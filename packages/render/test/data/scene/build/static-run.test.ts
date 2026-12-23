import { describe, expect, it } from 'vitest';
import { drawOrder, StaticRun } from '../../../../src/data/scene/build/static-run.js';
import type { SpriteDrawItem } from '../../../../src/data/scene/index.js';

const itemOf = (ref: number, depth: number) => ({ ref, depth }) as SpriteDrawItem;
const refsOf = (items: readonly SpriteDrawItem[]) => items.map((item) => item.ref);

describe('StaticRun', () => {
  it('takes items out and puts others in where a sort would, ties by ref, flagging the ones it kept', () => {
    const run = new StaticRun();
    const [first, second, third, last] = [itemOf(1, 10), itemOf(5, 20), itemOf(7, 20), itemOf(2, 30)];
    run.reset([first, second, third, last]);
    // The second comes back as a new item at its own place, and two join at the ends.
    const fresh = [itemOf(9, 5), itemOf(5, 20), itemOf(8, 40)];
    run.splice([second, last], fresh);
    expect(refsOf(run.items)).toEqual([9, 1, 5, 7, 8]);
    expect(run.get(5)).toBe(fresh[1]);
    expect(run.get(2)).toBeUndefined();

    const others = [itemOf(3, 20), itemOf(6, 20), itemOf(4, 50)];
    const merged = run.mergedWith(others);
    expect(merged.items).toEqual([...run.items, ...others].sort(drawOrder));
    expect(merged.items.filter((_, i) => merged.kept[i] === 1)).toEqual([first, third]);

    // A splice that changes nothing keeps every item, the last one's newcomers too.
    run.splice([], []);
    expect([...run.mergedWith([]).kept]).toEqual([1, 1, 1, 1, 1]);
  });
});
