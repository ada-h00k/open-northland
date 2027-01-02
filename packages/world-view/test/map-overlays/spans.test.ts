import { type ForbiddenZoneShape, stampBrush } from '@open-northland/sim';
import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawSpans } from '../../src/map-overlays/spans.js';

const CELLS = 20;
const NODES = CELLS * 2;

interface Line {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

/** The outline drawn round one stamp in the middle of the map. */
function outlineOf(shape: ForbiddenZoneShape, radius: number): Line[] {
  const nodes = new Uint8Array(NODES * NODES);
  stampBrush(nodes, NODES, NODES, { x: CELLS, y: CELLS }, { radius, shape }, 1);
  const lines: Line[] = [];
  let pen: readonly [number, number] = [0, 0];
  const graphics = {
    poly: () => graphics,
    fill: () => graphics,
    stroke: () => graphics,
    moveTo: (x: number, y: number) => {
      pen = [x, y];
      return graphics;
    },
    lineTo: (x: number, y: number) => {
      lines.push({ from: pen, to: [x, y] });
      pen = [x, y];
      return graphics;
    },
  };
  drawSpans(graphics as unknown as Graphics, {
    bounds: { minX: 0, maxX: NODES - 1, minY: 0, maxY: NODES - 1 },
    step: 1,
    mapSize: { width: CELLS, height: CELLS },
    lift: () => 0,
    covered: (hx, hy) => nodes[hy * NODES + hx] === 1,
    fill: { color: 0, alpha: 1 },
    stroke: { color: 0, alpha: 1, width: 1 },
  });
  return lines;
}

describe('the outline of a field of nodes', () => {
  it('runs straight down a square though every other node row lies half a node aside', () => {
    const lines = outlineOf('square', 6);
    const sides = lines.filter(({ from, to }) => from[1] !== to[1]);
    expect(sides.every(({ from, to }) => from[0] === to[0])).toBe(true);
    expect(new Set(sides.map(({ from }) => from[0])).size).toBe(2);
    const levels = lines.filter(({ from, to }) => from[1] === to[1]);
    expect(new Set(levels.map(({ from }) => from[1])).size).toBe(2);
  });

  it.each(['circle', 'square'] as const)('closes round a %s', (shape) => {
    const ends = new Map<string, number>();
    for (const { from, to } of outlineOf(shape, 9)) {
      for (const at of [from, to]) ends.set(at.join(), (ends.get(at.join()) ?? 0) + 1);
    }
    expect([...ends.values()].every((count) => count === 2)).toBe(true);
  });
});
