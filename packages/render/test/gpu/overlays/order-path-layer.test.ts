import type { Container, Sprite } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { makeElevationField } from '../../../src/data/terrain/index.js';
import { type OrderPath, OrderPathLayer } from '../../../src/gpu/overlays/order-path-layer.js';

const FLAT = makeElevationField(undefined, 0, 0);
const WIDE_VIEW = { minX: -1e6, minY: -1e6, maxX: 1e6, maxY: 1e6 };
const UNIT = 7;

const pathFrom = (feetX: number, stops: OrderPath['stops']) => ({
  paths: [{ unit: UNIT, at: { x: 0, y: 0 }, stops }],
  drawn: { boundsOf: () => undefined, anchorOf: () => ({ x: feetX, y: 0 }) },
});
const parts = (layer: OrderPathLayer) => {
  const [, lines, rings] = layer.container.children as Container[];
  return { lines: (lines?.children ?? []) as Sprite[], rings: rings?.children ?? [] };
};
const STOPS = [
  { x: 400, y: 0, kind: 'move' },
  { x: 400, y: 300, kind: 'attack' },
] as const;

describe('OrderPathLayer', () => {
  it('rings every stop and colours each leg by the order it leads to', () => {
    const layer = new OrderPathLayer();
    const { paths, drawn } = pathFrom(0, STOPS);
    layer.draw(paths, drawn, FLAT, 1, WIDE_VIEW);
    const { lines, rings } = parts(layer);
    expect(rings).toHaveLength(2);
    const tints = (along: (dash: Sprite) => boolean) => new Set(lines.filter(along).map((d) => d.tint));
    const toFirst = tints((d) => d.position.y === 0);
    const toSecond = tints((d) => d.position.y > 0);
    expect(toFirst.size).toBe(1);
    expect(toSecond.size).toBe(1);
    expect(toSecond).not.toEqual(toFirst);

    layer.draw([], drawn, FLAT, 1, WIDE_VIEW);
    expect(parts(layer).lines).toHaveLength(0);
    expect(parts(layer).rings).toHaveLength(0);
  });

  it('keeps the dashes ahead where they are while the unit walks up to them', () => {
    const layer = new OrderPathLayer();
    const lastDashes = (feetX: number): number[] => {
      const { paths, drawn } = pathFrom(feetX, STOPS.slice(0, 1));
      layer.draw(paths, drawn, FLAT, 1, WIDE_VIEW);
      return parts(layer)
        .lines.slice(0, 5)
        .map((dash) => dash.position.x);
    };
    expect(lastDashes(13)).toEqual(lastDashes(0));
  });

  it("draws a patrol's round between its stops, a circle closed, with no leg from the unit", () => {
    const layer = new OrderPathLayer();
    const { paths, drawn } = pathFrom(0, [...STOPS, { x: 800, y: 300, kind: 'move' }]);
    const legsOf = (round: 'line' | 'circle') => {
      const rounds = paths.map((path) => ({ ...path, round }));
      layer.draw(rounds, drawn, FLAT, 1, WIDE_VIEW);
      const at = parts(layer).lines.map((dash) => dash.position);
      return {
        rings: parts(layer).rings.length,
        fromUnit: at.some(({ x, y }) => x < 390 && y === 0),
        closing: at.some(({ x, y }) => x > 410 && y < 290),
      };
    };
    expect(legsOf('line')).toEqual({ rings: 3, fromUnit: false, closing: false });
    expect(legsOf('circle')).toEqual({ rings: 3, fromUnit: false, closing: true });
  });

  it('draws only the part of a long leg that crosses the view', () => {
    const layer = new OrderPathLayer();
    const { paths, drawn } = pathFrom(0, [{ x: 100_000, y: 0, kind: 'move' }]);
    layer.draw(paths, drawn, FLAT, 1, { minX: 50_000, minY: -100, maxX: 50_400, maxY: 100 });
    const { lines, rings } = parts(layer);
    expect(rings).toHaveLength(0);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.length).toBeLessThan(40);
    expect(lines.every((d) => d.position.x > 49_900 && d.position.x < 50_500)).toBe(true);
  });
});
