import type { WorldSnapshot } from '@open-northland/sim';
import { describe, expect, it, vi } from 'vitest';
import { createForbiddenZoneBrush } from '../../../src/hud/tool-panel/forbidden-zone-brush.js';

const WIDE = 20;
const HIGH = 12;
const SEAT = 0;

/** A snapshot whose seat closed `runs`, or nothing. */
function snapshotOf(runs?: readonly number[]): WorldSnapshot {
  const entities =
    runs === undefined ? [] : [{ id: 1, components: { ForbiddenZone: { player: SEAT, runs } } }];
  return { tick: 0, entities } as unknown as WorldSnapshot;
}

function mount(seat: number | null = SEAT) {
  const paint = vi.fn();
  const brush = createForbiddenZoneBrush({
    strip: { show: vi.fn(), clear: vi.fn(), attach: vi.fn(), dispose: vi.fn() },
    mapSize: { width: WIDE, height: HIGH },
    // One client px a node.
    tileAt: (x, y) => (x < 0 ? null : { col: x, row: y }),
    seat: () => seat,
    paint,
    cue: vi.fn(),
    onHold: vi.fn(),
    onBrush: vi.fn(),
  });
  return { brush, paint };
}

const closedNodes = (nodes: Uint8Array | undefined): number =>
  nodes?.reduce((sum, node) => sum + node, 0) ?? 0;

describe('forbidden zone brush', () => {
  it('sends one stroke on release, its stamps close enough to leave no gap', () => {
    const { brush, paint } = mount();
    brush.toggle();
    brush.resize(-10);
    brush.handleClick(4, 8);
    brush.handleDrag?.(16, 8);
    expect(paint).not.toHaveBeenCalled();
    brush.handleRelease?.();
    expect(paint).toHaveBeenCalledOnce();
    const [stroke] = paint.mock.calls[0] ?? [];
    expect(stroke).toMatchObject({ radius: 1, shape: 'circle', closed: true });
    expect(stroke.stamps.map((at: { x: number }) => at.x)).toEqual([
      4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16,
    ]);
  });

  it('opens ground with the right button', () => {
    const { brush, paint } = mount();
    brush.toggle();
    expect(brush.handleRightClick?.(4, 8)).toBe(true);
    brush.handleRelease?.();
    expect(paint.mock.calls[0]?.[0]).toMatchObject({ closed: false });
  });

  it('shows a stroke at once and hands over to the zone the sim applied', () => {
    const { brush } = mount();
    const empty = snapshotOf();
    brush.toggle();
    brush.resize(-10);
    expect(closedNodes(brush.shown(empty)?.nodes)).toBe(0);
    brush.handleClick(4, 8);
    brush.handleRelease?.();
    expect(closedNodes(brush.shown(empty)?.nodes)).toBe(7);
    expect(closedNodes(brush.shown(snapshotOf([10, 13]))?.nodes)).toBe(3);
  });

  it('takes the wheel for its size while held, and paints with the shape in hand', () => {
    const { brush, paint } = mount();
    expect(brush.handleWheel(1)).toBe(false);
    brush.toggle();
    const before = brush.aim({ x: 4, y: 8 })?.brush.radius ?? 0;
    expect(brush.handleWheel(1)).toBe(true);
    brush.setShape('square');
    const brushInHand = brush.aim({ x: 4, y: 8 })?.brush;
    expect(brushInHand?.radius).toBeGreaterThan(before);
    expect(brushInHand?.shape).toBe('square');
    brush.handleClick(4, 8);
    brush.handleRelease?.();
    expect(paint.mock.calls[0]?.[0]).toMatchObject({ ...brushInHand });
  });

  it('shows nothing and paints nothing while it is down or the player only watches', () => {
    const { brush, paint } = mount();
    expect(brush.shown(snapshotOf([1, 2]))).toBeNull();
    expect(brush.handleClick(4, 8)).toBe(false);
    const watcher = mount(null);
    watcher.brush.toggle();
    expect(watcher.brush.isActive()).toBe(false);
    expect(paint).not.toHaveBeenCalled();
  });
});
