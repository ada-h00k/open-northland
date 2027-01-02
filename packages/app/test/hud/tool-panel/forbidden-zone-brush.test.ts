import { type ForbiddenZoneShape, stampBrush, type WorldSnapshot } from '@open-northland/sim';
import { DEFAULT_KEY_BINDINGS } from '@open-northland/ui/keybindings';
import { worldToTile } from '@open-northland/world-view/picking';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMinimapInput } from '../../../src/hud/minimap/input.js';
import {
  createForbiddenZoneBrush,
  type ForbiddenZoneBrush,
  type ShownZone,
} from '../../../src/hud/tool-panel/forbidden-zone-brush.js';
import { createToolPanelInput } from '../../../src/hud/tool-panel/input.js';

const WIDE = 20;
const HIGH = 12;
const SEAT = 0;
/** More size steps than there are, towards the smallest and the largest brush. */
const TO_SMALLEST = -10;
const TO_LARGEST = 10;

interface Painted {
  readonly stamps: readonly { readonly x: number; readonly y: number }[];
  readonly radius: number;
  readonly shape: ForbiddenZoneShape;
  readonly closed: boolean;
}

/** A snapshot whose seat closed `runs`, or nothing. */
function snapshotOf(runs?: readonly number[]): WorldSnapshot {
  const entities =
    runs === undefined ? [] : [{ id: 1, components: { ForbiddenZone: { player: SEAT, runs } } }];
  return { tick: 0, entities } as unknown as WorldSnapshot;
}

/** The snapshot of a zone the sim painted with `strokes` and nothing else. */
function appliedOf(strokes: readonly Painted[]): WorldSnapshot {
  const nodes = new Uint8Array(WIDE * 2 * HIGH * 2);
  for (const stroke of strokes)
    for (const at of stroke.stamps) stampBrush(nodes, WIDE * 2, HIGH * 2, at, stroke, stroke.closed ? 1 : 0);
  return snapshotOf([...nodes.entries()].flatMap(([node, closed]) => (closed === 1 ? [node, node + 1] : [])));
}

function mount(seat: number | null = SEAT, refusesOrder: () => boolean = () => false) {
  const painted: Painted[] = [];
  const brush = createForbiddenZoneBrush({
    strip: { show: vi.fn(), clear: vi.fn(), attach: vi.fn(), dispose: vi.fn() },
    mapSize: { width: WIDE, height: HIGH },
    // One client px a node.
    tileAt: (x, y) => (x < 0 ? null : { col: x, row: y }),
    seat: () => seat,
    refusesOrder,
    paint: (stroke) => {
      if (refusesOrder()) return false;
      painted.push(stroke);
      return true;
    },
    cue: vi.fn(),
    onHold: vi.fn(),
    onBrush: vi.fn(),
  });
  return { brush, painted };
}

/** Press at the first point, drag through the rest and let go. */
function strokeThrough(
  brush: ForbiddenZoneBrush,
  ...[first, ...rest]: readonly (readonly [number, number])[]
): void {
  if (first !== undefined) brush.handleClick(...first);
  for (const at of rest) brush.handleDrag?.(...at);
  brush.handleRelease?.();
}

const closedNodes = (zone: ShownZone | null): number => zone?.nodes.reduce((sum, node) => sum + node, 0) ?? 0;
const columns = (stroke: Painted | undefined): number[] => stroke?.stamps.map((at) => at.x) ?? [];

describe('forbidden zone brush', () => {
  it('sends one stroke on release, its stamps close enough to leave no gap', () => {
    const { brush, painted } = mount();
    brush.toggle();
    brush.resize(TO_SMALLEST);
    brush.handleClick(4, 8);
    brush.handleDrag?.(16, 8);
    expect(painted).toEqual([]);
    brush.handleRelease?.();
    expect(painted).toHaveLength(1);
    expect(painted[0]).toMatchObject({ radius: 1, shape: 'circle', closed: true });
    expect(columns(painted[0])).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  });

  it.each([
    ['closes', false],
    ['opens', true],
  ] as const)('%s ground up to where the pointer let go, past the last spaced stamp', (_what, erase) => {
    const { brush, painted } = mount();
    brush.toggle();
    brush.resize(TO_LARGEST);
    if (erase) brush.handleRightClick?.(4, 8);
    else brush.handleClick(4, 8);
    brush.handleDrag?.(11, 8);
    brush.handleRelease?.();
    expect(columns(painted[0])).toEqual([4, 11]);
    expect(painted[0]?.closed).toBe(!erase);
  });

  it('begins a stroke pressed off the map at the first node on it', () => {
    const { brush, painted } = mount();
    brush.toggle();
    strokeThrough(brush, [-3, 8], [-1, 8], [2, 8]);
    expect(columns(painted[0])).toEqual([2]);
  });

  it('goes on from the pointer with the new brush when its size or shape changes on the way', () => {
    const { brush, painted } = mount();
    brush.toggle();
    brush.resize(TO_SMALLEST);
    brush.handleClick(4, 8);
    brush.handleDrag?.(6, 8);
    brush.handleWheel?.(1);
    brush.setShape('square');
    brush.handleDrag?.(7, 8);
    brush.handleRelease?.();
    expect(painted.map(({ radius, shape }) => [radius, shape])).toEqual([
      [1, 'circle'],
      [2, 'circle'],
      [2, 'square'],
    ]);
    expect(painted.map(columns)).toEqual([[4, 5, 6], [6], [6, 7]]);
  });

  it('shows a stroke at once and hands over to the zone the sim applied', () => {
    const { brush, painted } = mount();
    const empty = snapshotOf();
    brush.toggle();
    brush.resize(TO_SMALLEST);
    expect(closedNodes(brush.shown(empty))).toBe(0);
    strokeThrough(brush, [4, 8]);
    expect(closedNodes(brush.shown(empty))).toBe(7);
    expect(closedNodes(brush.shown(appliedOf(painted)))).toBe(7);
    expect(closedNodes(brush.shown(snapshotOf([10, 13])))).toBe(3);
  });

  it('keeps showing the strokes the sim has yet to apply when it applied an older one', () => {
    const { brush, painted } = mount();
    brush.toggle();
    brush.resize(TO_SMALLEST);
    brush.shown(snapshotOf());
    strokeThrough(brush, [4, 8]);
    strokeThrough(brush, [20, 8]);
    brush.handleRightClick?.(20, 8);
    brush.handleRelease?.();
    strokeThrough(brush, [30, 8]);
    const all = closedNodes(brush.shown(snapshotOf()));
    for (let applied = 1; applied <= painted.length; applied++)
      expect(closedNodes(brush.shown(appliedOf(painted.slice(0, applied)))), `${applied} applied`).toBe(all);
    // Nothing waits any more, so the zone shows as the sim has it.
    expect(closedNodes(brush.shown(snapshotOf()))).toBe(0);
  });

  it('shows the zone as the sim has it once an order was lost on the way', () => {
    const { brush, painted } = mount();
    brush.toggle();
    brush.resize(TO_SMALLEST);
    brush.shown(snapshotOf());
    strokeThrough(brush, [4, 8]);
    strokeThrough(brush, [20, 8]);
    expect(closedNodes(brush.shown(snapshotOf()))).toBe(14);
    expect(closedNodes(brush.shown(appliedOf(painted.slice(1))))).toBe(7);
  });

  it('draws only the stamps that are new, and nothing for one that changes no node', () => {
    const { brush } = mount();
    const empty = snapshotOf();
    brush.toggle();
    const nodes = brush.shown(empty)?.nodes;
    strokeThrough(brush, [4, 8]);
    const shown = brush.shown(empty);
    expect(shown?.nodes).toBe(nodes);
    strokeThrough(brush, [4, 8]);
    expect(brush.shown(empty)?.version).toBe(shown?.version);
  });

  it('drops a stroke the session refused, begun before the refusal or after', () => {
    let refuses = false;
    const { brush, painted } = mount(SEAT, () => refuses);
    const empty = snapshotOf();
    brush.toggle();
    brush.handleClick(4, 8);
    expect(closedNodes(brush.shown(empty))).toBeGreaterThan(0);
    refuses = true;
    brush.handleRelease?.();
    expect(closedNodes(brush.shown(empty))).toBe(0);
    const press = { button: 0, ctrlKey: false } as MouseEvent;
    expect(brush.minimap.press(0, 0, press)).toBe(true);
    brush.minimap.release();
    expect(closedNodes(brush.shown(empty))).toBe(0);
    expect(painted).toEqual([]);
  });

  it('takes the wheel for its size while held, and paints with the shape in hand', () => {
    const { brush, painted } = mount();
    expect(brush.handleWheel?.(1)).toBe(false);
    brush.toggle();
    const before = brush.aim({ x: 4, y: 8 })?.brush.radius ?? 0;
    expect(brush.handleWheel?.(1)).toBe(true);
    brush.setShape('square');
    const brushInHand = brush.aim({ x: 4, y: 8 })?.brush;
    expect(brushInHand?.radius).toBeGreaterThan(before);
    expect(brushInHand?.shape).toBe('square');
    strokeThrough(brush, [4, 8]);
    expect(painted[0]).toMatchObject({ ...brushInHand });
  });

  it('shows nothing and paints nothing while it is down or the player only watches', () => {
    const { brush, painted } = mount();
    expect(brush.shown(snapshotOf([1, 2]))).toBeNull();
    expect(brush.handleClick(4, 8)).toBe(false);
    const watcher = mount(null);
    watcher.brush.toggle();
    expect(watcher.brush.isActive()).toBe(false);
    expect(painted).toEqual([]);
  });
});

describe('the brush on a canvas the minimap shares', () => {
  const MINIMAP_RECT = { x: 0, y: 0, w: 10, h: 10 };
  /** World px a px of the minimap shows. */
  const WORLD_PER_MINIMAP_PX = 100;
  const overMinimap = (x: number, y: number): boolean => x < MINIMAP_RECT.w && y < MINIMAP_RECT.h;

  let windowTarget: EventTarget;
  beforeEach(() => {
    windowTarget = new EventTarget();
    vi.stubGlobal('window', windowTarget);
  });
  afterEach(() => vi.unstubAllGlobals());

  function wire() {
    const { brush, painted } = mount();
    const canvas = new EventTarget() as HTMLCanvasElement;
    const panel = createToolPanelInput({
      canvas,
      held: [brush],
      bindings: DEFAULT_KEY_BINDINGS,
      closeWindow: () => false,
      openMenu: () => undefined,
      toggleNav: () => undefined,
      togglePause: () => undefined,
      cycleSpeed: () => undefined,
      toggleHud: () => undefined,
      toggleReveal: () => undefined,
      toggleDiplomacyMap: () => undefined,
      cue: () => undefined,
      deferToOverlay: overMinimap,
    });
    const layout = {
      panel: MINIMAP_RECT,
      inner: MINIMAP_RECT,
      map: MINIMAP_RECT,
      scaleX: 1 / WORLD_PER_MINIMAP_PX,
      scaleY: 1 / WORLD_PER_MINIMAP_PX,
      artScale: 1,
    };
    const onJump = vi.fn();
    const minimap = createMinimapInput({
      canvas,
      bounds: { minX: 0, minY: 0, width: 1000, height: 1000 },
      layout: () => layout,
      enabled: () => true,
      toScreenPx: (x, y) => ({ x, y }),
      onJump,
      brush: brush.minimap,
      onZoom: () => undefined,
      onPan: () => undefined,
    });
    /** A mouse event as the page sends it: to the canvas, then on to the window. */
    const mouse = (type: string, x: number, y: number, button: number, buttons: number, ctrlKey = false) => {
      for (const target of [canvas, windowTarget])
        target.dispatchEvent(
          Object.assign(new Event(type, { cancelable: true }), {
            clientX: x,
            clientY: y,
            button,
            buttons,
            ctrlKey,
            metaKey: false,
            shiftKey: false,
            altKey: false,
          }),
        );
    };
    brush.toggle();
    brush.resize(TO_SMALLEST);
    const dispose = (): void => {
      panel.dispose();
      minimap.dispose();
    };
    return { brush, painted, mouse, onJump, dispose };
  }

  const LEFT = 0;
  const RIGHT = 2;
  const LEFT_DOWN = 1;
  const RIGHT_DOWN = 2;

  it('paints a stroke begun on the minimap at the minimap alone, wherever the pointer goes', () => {
    const { painted, mouse, onJump, dispose } = wire();
    mouse('mousedown', 2, 2, LEFT, LEFT_DOWN);
    mouse('mousemove', 4, 2, LEFT, LEFT_DOWN);
    mouse('mousemove', 30, 2, LEFT, LEFT_DOWN);
    mouse('mouseup', 30, 2, LEFT, 0);
    expect(onJump).not.toHaveBeenCalled();
    expect(painted).toHaveLength(1);
    // From world x 200 to the minimap's right edge at 1000, a node every 34 px; world y 200 is row 10 or 11.
    const from = worldToTile(2 * WORLD_PER_MINIMAP_PX, 2 * WORLD_PER_MINIMAP_PX).col;
    const to = worldToTile(MINIMAP_RECT.w * WORLD_PER_MINIMAP_PX, 2 * WORLD_PER_MINIMAP_PX).col;
    expect(columns(painted[0])).toEqual(Array.from({ length: to - from + 1 }, (_, i) => from + i));
    for (const { y } of painted[0]?.stamps ?? []) expect([10, 11]).toContain(y);
    dispose();
  });

  it('keeps a stroke begun on the world off the minimap it passes over', () => {
    const { painted, mouse, dispose } = wire();
    mouse('mousedown', 14, 8, LEFT, LEFT_DOWN);
    mouse('mousemove', 8, 8, LEFT, LEFT_DOWN);
    mouse('mouseup', 8, 8, LEFT, 0);
    expect(painted.map(columns)).toEqual([[14, 13, 12, 11, 10, 9, 8]]);
    dispose();
  });

  it('erases with the right button on both, and counts a Ctrl press on macOS as the left one', () => {
    vi.stubGlobal('navigator', { userAgent: 'Macintosh' });
    const { painted, mouse, dispose } = wire();
    for (const [x, y] of [
      [2, 2],
      [14, 8],
    ] as const) {
      mouse('mousedown', x, y, RIGHT, RIGHT_DOWN);
      mouse('mouseup', x, y, RIGHT, 0);
      mouse('mousedown', x, y, RIGHT, RIGHT_DOWN, true);
      mouse('mouseup', x, y, RIGHT, 0, true);
    }
    expect(painted.map((stroke) => stroke.closed)).toEqual([false, true, false, true]);
    dispose();
  });

  it.each([
    ['the world', 14, 18],
    ['the minimap', 2, 4],
  ] as const)('ends a stroke on %s only with the button that began it', (_where, from, to) => {
    const { painted, mouse, dispose } = wire();
    mouse('mousedown', from, 8, LEFT, LEFT_DOWN);
    mouse('mouseup', from, 8, RIGHT, LEFT_DOWN);
    expect(painted).toEqual([]);
    mouse('mousemove', to, 8, LEFT, LEFT_DOWN);
    mouse('mouseup', to, 8, LEFT, 0);
    expect(painted).toHaveLength(1);
    expect(columns(painted[0]).length).toBeGreaterThan(1);
    dispose();
  });
});
