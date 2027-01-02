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
    onRadius: vi.fn(),
  });
  return { brush, paint };
}

const closedCells = (cells: Uint8Array | undefined): number =>
  cells?.reduce((sum, cell) => sum + cell, 0) ?? 0;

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
    expect(stroke).toMatchObject({ radius: 0, closed: true });
    expect(stroke.stamps.map((at: { x: number }) => at.x)).toEqual([4, 6, 8, 10, 12, 14, 16]);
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
    expect(closedCells(brush.shown(empty)?.cells)).toBe(0);
    brush.handleClick(4, 8);
    brush.handleRelease?.();
    expect(closedCells(brush.shown(empty)?.cells)).toBe(1);
    expect(closedCells(brush.shown(snapshotOf([10, 13]))?.cells)).toBe(3);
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
