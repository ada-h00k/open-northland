import { describe, expect, it } from 'vitest';
import { FORBIDDEN_ZONE_BRUSH_MAX, FORBIDDEN_ZONE_SHAPES } from '../../../src/components/index.js';
import { stampBrush, type ZoneBrush } from '../../../src/systems/forbidden-zone/brush.js';

const WIDE = 40;
const HIGH = 31;
/** Corners, edges and both row parities. */
const MIDDLES = [
  { x: 0, y: 0 },
  { x: 20, y: 15 },
  { x: 21, y: 16 },
  { x: WIDE - 1, y: HIGH - 1 },
  { x: 3, y: 29 },
];

/** Whether `brush` laid on `at` covers node `(hx, hy)`, in half nodes of the ground plane. */
function covers({ radius, shape }: ZoneBrush, at: { x: number; y: number }, hx: number, hy: number): boolean {
  const across = 2 * (hx - at.x) + (hy & 1) - (at.y & 1);
  const deep = 2 * (hy - at.y);
  if (shape === 'square') return Math.abs(across) <= 2 * radius && Math.abs(deep) <= 2 * radius;
  return across * across + deep * deep <= (2 * radius + 1) ** 2;
}

describe('the forbidden zone brush', () => {
  it('sets just the nodes its circle or square covers, and says whether any changed', () => {
    for (const shape of FORBIDDEN_ZONE_SHAPES) {
      for (let radius = 0; radius <= FORBIDDEN_ZONE_BRUSH_MAX; radius++) {
        for (const at of MIDDLES) {
          for (const value of [0, 1] as const) {
            const brush = { radius, shape };
            const nodes = new Uint8Array(WIDE * HIGH).fill(1 - value);
            const expected = nodes.map((was, node) =>
              covers(brush, at, node % WIDE, Math.floor(node / WIDE)) ? value : was,
            );
            expect(stampBrush(nodes, WIDE, HIGH, at, brush, value)).toBe(true);
            expect(nodes).toEqual(expected);
            expect(stampBrush(nodes, WIDE, HIGH, at, brush, value)).toBe(false);
          }
        }
      }
    }
  });

  it('leaves the map alone when laid outside it', () => {
    const nodes = new Uint8Array(WIDE * HIGH);
    expect(stampBrush(nodes, WIDE, HIGH, { x: WIDE, y: 0 }, { radius: 3, shape: 'circle' }, 1)).toBe(false);
    expect(nodes.includes(1)).toBe(false);
  });
});
