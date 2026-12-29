import type { SpriteSheet } from '@open-northland/render';
import { TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { entity, snapshotOf } from '../../../../render/test/support/fixtures.js';
import { FigureScene } from '../../../src/hud/figures/figure-scene.js';

const SETTLER = 5;
const SUBJECTS = [SETTLER];
const STORM_GOOD = 82;
const sheet = {
  atlas: { width: 0, height: 0, frames: new Map() },
  bindings: { settler: 0, resource: 0, building: 0 },
} as unknown as SpriteSheet;

/** The settler with `extra` components, as the snapshot of `tick` holds him. */
const at = (tick: number, extra: Record<string, unknown>, x = 3): WorldSnapshot => ({
  ...snapshotOf([entity(SETTLER, x, 3, { Settler: { tribe: 1, jobType: 8 }, ...extra })]),
  tick,
});

/** The item the figure of the settler shows after `ticks` ticks with `extra`, asked for every tick. */
function figureAfter(ticks: number, extra: Record<string, unknown>, step = 0) {
  const scene = new FigureScene(sheet, undefined, new Set([STORM_GOOD]));
  let item = scene.items(at(1, extra), SUBJECTS).get(SETTLER);
  for (let tick = 1; tick <= ticks; tick++) {
    item = scene.items(at(tick, extra, 3 + tick * step), SUBJECTS).get(SETTLER);
    if (item !== undefined) scene.layers(item, tick, 1);
  }
  return item;
}

const LOAD = { Carrying: { goodType: 2, amount: 1 } };
const LONG_REST = TICKS_PER_SECOND * 3;

describe('figure scene', () => {
  it('keeps a settler indoors alive instead of holding one frame', () => {
    expect(figureAfter(1, { Resting: { at: 9 } })?.frozen).not.toBe(true);
  });

  it('holds one praying for a sandstorm still, and no other craftsman indoors', () => {
    const making = (recipeOutput: number) => ({
      Resting: { at: 9 },
      CurrentAtomic: { effect: { kind: 'produce', recipeOutput } },
    });
    expect(figureAfter(1, making(STORM_GOOD))?.frozen).toBe(true);
    expect(figureAfter(1, making(STORM_GOOD + 1))?.frozen).not.toBe(true);
  });

  it('sets the load of a settler down once he has stood for a while', () => {
    expect(figureAfter(2, LOAD)?.carrying).toBe(true);
    expect(figureAfter(LONG_REST, LOAD)?.carrying).toBe(false);
    expect(figureAfter(LONG_REST, { ...LOAD, Resting: { at: 9 } })?.carrying).toBe(false);
  });

  it('keeps the load of a settler who walks', () => {
    const walking = { ...LOAD, PathFollow: {} };
    expect(figureAfter(LONG_REST, walking, 0.05)?.carrying).toBe(true);
  });
});
