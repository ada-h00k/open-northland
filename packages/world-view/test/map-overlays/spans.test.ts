import { type ForbiddenZoneShape, stampBrush } from '@open-northland/sim';
import type { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import type { PatchLift } from '../../src/map-overlays/patches.js';
import { drawSpans } from '../../src/map-overlays/spans.js';

const CELLS = 20;
const NODES = CELLS * 2;

interface Line {
  readonly from: readonly [number, number];
  readonly to: readonly [number, number];
}

interface Drawing {
  readonly step?: number;
  readonly lift?: PatchLift;
}

/** What the nodes `covered` names draw: the outline's lines and each row's polygon as `x, y` pairs. */
function drawn(
  covered: (hx: number, hy: number) => boolean,
  { step = 1, lift = () => 0 }: Drawing = {},
): { readonly lines: readonly Line[]; readonly rows: readonly (readonly number[])[] } {
  const lines: Line[] = [];
  const rows: number[][] = [];
  let pen: readonly [number, number] = [0, 0];
  const area = { poly: (points: number[]) => rows.push(points), fill: () => undefined };
  const edge = {
    stroke: () => undefined,
    moveTo: (x: number, y: number) => {
      pen = [x, y];
      return edge;
    },
    lineTo: (x: number, y: number) => {
      lines.push({ from: pen, to: [x, y] });
      pen = [x, y];
      return edge;
    },
  };
  drawSpans(area as unknown as Graphics, edge as unknown as Graphics, {
    bounds: { minX: 0, maxX: NODES - 1, minY: 0, maxY: NODES - 1 },
    step,
    mapSize: { width: CELLS, height: CELLS },
    lift,
    covered,
    fill: { color: 0, alpha: 1 },
    stroke: { color: 0, alpha: 1, width: 1 },
  });
  return { lines, rows };
}

/** One stamp in the middle of the map. */
function stampOf(shape: ForbiddenZoneShape, radius: number): (hx: number, hy: number) => boolean {
  const nodes = new Uint8Array(NODES * NODES);
  stampBrush(nodes, NODES, NODES, { x: CELLS, y: CELLS }, { radius, shape }, 1);
  return (hx, hy) => nodes[hy * NODES + hx] === 1;
}

describe('the outline of a field of nodes', () => {
  it('runs straight down a square though every other node row lies half a node aside', () => {
    const { lines } = drawn(stampOf('square', 6));
    const sides = lines.filter(({ from, to }) => from[1] !== to[1]);
    expect(sides.every(({ from, to }) => from[0] === to[0])).toBe(true);
    expect(new Set(sides.map(({ from }) => from[0])).size).toBe(2);
    const levels = lines.filter(({ from, to }) => from[1] === to[1]);
    expect(new Set(levels.map(({ from }) => from[1])).size).toBe(2);
  });

  it.each(['circle', 'square'] as const)('closes round a %s', (shape) => {
    const ends = new Map<string, number>();
    for (const { from, to } of drawn(stampOf(shape, 9)).lines) {
      for (const at of [from, to]) ends.set(at.join(), (ends.get(at.join()) ?? 0) + 1);
    }
    expect([...ends.values()].every((count) => count === 2)).toBe(true);
  });
});

describe('the fill of a field of nodes', () => {
  it.each([1, 2, 3, 4])('shows a line one node wide wherever it lies, at %i nodes a patch', (step) => {
    for (let line = 0; line < NODES; line++) {
      expect(drawn((_hx, hy) => hy === line, { step }).rows, `row ${line}`).toHaveLength(1);
      expect(drawn((hx) => hx === line, { step }).rows.length, `column ${line}`).toBeGreaterThan(0);
    }
  });

  it('leaves no crack on a slope between two rows that end apart', () => {
    // A ridge that bends between the nodes, under two rows whose ends are not a whole node apart.
    const lift: PatchLift = (x) => (x * x) / 100;
    const { rows } = drawn((hx, hy) => (hy === 10 && hx < 20) || (hy === 11 && hx < 14), { lift });
    const [above = [], below = []] = rows;
    const pairs = (points: readonly number[]): string[] =>
      points.flatMap((x, i) => (i % 2 === 0 ? [`${x},${points[i + 1]}`] : []));
    const joint = pairs(below).slice(0, pairs(below).length / 2);
    const aboveJoint = new Set(pairs(above));
    // All but the lower row's right end, where the upper one runs on.
    expect(joint.slice(0, -1).filter((point) => !aboveJoint.has(point))).toEqual([]);
  });
});
