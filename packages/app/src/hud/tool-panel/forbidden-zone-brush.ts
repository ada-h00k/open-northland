import type { UiCue } from '@open-northland/audio';
import { messages } from '@open-northland/i18n';
import {
  FORBIDDEN_ZONE_STROKE_MAX,
  type ForbiddenZoneShape,
  forbiddenZoneView,
  nodesOfRuns,
  stampBrush,
  type WorldSnapshot,
  type ZoneBrush,
} from '@open-northland/sim';
import { clampTile, worldToTile } from '@open-northland/world-view/picking';
import type { PlacementStrip } from '../dom/placement-strip.js';
import type { ZoneBrushState } from '../dom/zone-brush-bar.js';
import type { MinimapBrush } from '../minimap/input.js';
import { isRightPress, LEFT_BUTTON, RIGHT_BUTTON } from '../mouse-press.js';
import type { HeldMode } from './input.js';

/** The brush radii the wheel and the strip walk, in half-cell nodes. Authored. */
const ZONE_BRUSH_RADII = [1, 2, 3, 4, 6, 9, 13, 18, 24] as const;
const DEFAULT_RADIUS_STEP = 4;
/** Stamps collected before a stroke still under way is sent, so a long one closes ground as it goes. */
const STROKE_SEND_STAMPS = 128;

/** A half-cell node under the pointer. */
export interface BrushTile {
  readonly col: number;
  readonly row: number;
}

interface Stamp {
  readonly x: number;
  readonly y: number;
}

interface Stroke extends ZoneBrush {
  readonly stamps: readonly Stamp[];
  readonly closed: boolean;
}

/** What a stroke is drawn on. The corner minimap lies over the world's canvas, so a stroke follows only the
 *  surface that began it. */
type BrushSurface = 'world' | 'minimap';

/** The stroke under way, with the stamps not sent yet. */
interface LiveStroke extends Stroke {
  readonly surface: BrushSurface;
  stamps: Stamp[];
  /** The newest stamp's node, and where the pointer stands by now; null until the pointer is on the map. */
  last: BrushTile | null;
  pointer: BrushTile | null;
}

/** The zone as the maps draw it: one byte per half-cell node, 1 where closed. */
export interface ShownZone {
  readonly nodes: Uint8Array;
  readonly wide: number;
  readonly high: number;
  /** Moves whenever `nodes` change. */
  readonly version: number;
}

export interface ForbiddenZoneBrushDeps {
  readonly strip: PlacementStrip;
  /** The map in cells. */
  readonly mapSize: { readonly width: number; readonly height: number };
  readonly tileAt: (clientX: number, clientY: number) => BrushTile | null;
  /** The seat the player gives orders for, null while his orders go nowhere. */
  readonly seat: () => number | null;
  /** `ToolPanelInputDeps.refusesOrder`, for the presses that reach the brush through the minimap. */
  readonly refusesOrder?: (() => boolean) | undefined;
  /** Order a stroke; false when the order did not go out. */
  readonly paint: (stroke: Stroke) => boolean;
  readonly cue: (cue: UiCue) => void;
  /** The brush is taken up: whatever else is held gives way. */
  readonly onHold: () => void;
  /** The brush in hand changed; null once it is down. */
  readonly onBrush: (brush: ZoneBrushState | null) => void;
}

/**
 * The forbidden zone brush. While it is held the zone shows, the left button closes ground and the right one
 * opens it, on the world and on the minimap, until Esc or its button puts it down.
 */
export interface ForbiddenZoneBrush extends HeldMode {
  toggle(): void;
  resize(steps: number): void;
  setShape(shape: ForbiddenZoneShape): void;
  /** The brush as the minimap works it. */
  readonly minimap: MinimapBrush;
  /** The zone with the strokes the sim has yet to apply; null while the brush is down. */
  shown(snapshot: WorldSnapshot): ShownZone | null;
  /** Where the next press would stamp, and with what; null off the map or while the brush is down. */
  aim(
    pointer: { readonly x: number; readonly y: number } | null,
  ): { tile: BrushTile; brush: ZoneBrush } | null;
}

const nodeValue = (stroke: Stroke): 0 | 1 => (stroke.closed ? 1 : 0);

function sameNodes(a: Uint8Array, b: Uint8Array): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

const nodesApart = (a: BrushTile, b: BrushTile): number =>
  Math.max(Math.abs(a.col - b.col), Math.abs(a.row - b.row));

export function createForbiddenZoneBrush(deps: ForbiddenZoneBrushDeps): ForbiddenZoneBrush {
  const wide = deps.mapSize.width * 2;
  const high = deps.mapSize.height * 2;
  let active = false;
  let radiusStep = DEFAULT_RADIUS_STEP;
  let shape: ForbiddenZoneShape = 'circle';
  let stroke: LiveStroke | null = null;
  /** Strokes sent and not yet in the zone the snapshot shows, oldest first. */
  let sent: Stroke[] = [];
  let runs: readonly number[] = [];
  /** Null once it has to be built anew. A new stamp goes straight into its nodes. */
  let zone: ShownZone | null = null;
  let version = 0;

  const inHand = (): ZoneBrush => ({ radius: ZONE_BRUSH_RADII[radiusStep] ?? 0, shape });
  const showBrush = (): void => deps.onBrush({ shape, step: radiusStep, steps: ZONE_BRUSH_RADII.length });

  const stampStroke = (nodes: Uint8Array, part: Stroke): void => {
    for (const at of part.stamps) stampBrush(nodes, wide, high, at, part, nodeValue(part));
  };
  /** The sent strokes left to apply once the sim's zone stands at `now`: it takes them in order, so the oldest
   *  ones that lead there are done. None, should an order have been lost on the way. */
  const stillSent = (now: readonly number[]): Stroke[] => {
    const nodes = nodesOfRuns(runs, wide * high);
    const applied = nodesOfRuns(now, wide * high);
    let done = 0;
    while (!sameNodes(nodes, applied)) {
      const next = sent[done++];
      if (next === undefined) return [];
      stampStroke(nodes, next);
    }
    return sent.slice(done);
  };
  const build = (): ShownZone => {
    const nodes = nodesOfRuns(runs, wide * high);
    for (const part of stroke === null ? sent : [...sent, stroke]) stampStroke(nodes, part);
    return { nodes, wide, high, version: ++version };
  };

  const send = (): void => {
    if (stroke === null || stroke.stamps.length === 0) return;
    const { stamps, radius, closed } = stroke;
    const part: Stroke = { stamps, radius, shape: stroke.shape, closed };
    stroke.stamps = [];
    if (deps.paint(part)) sent.push(part);
    else zone = null; // its stamps are already drawn
  };
  const stamp = (tile: BrushTile): void => {
    if (stroke === null) return;
    const at = { x: tile.col, y: tile.row };
    stroke.stamps.push(at);
    stroke.last = tile;
    if (zone !== null && stampBrush(zone.nodes, wide, high, at, stroke, nodeValue(stroke)))
      zone = { ...zone, version: ++version };
    if (stroke.stamps.length >= Math.min(STROKE_SEND_STAMPS, FORBIDDEN_ZONE_STROKE_MAX)) send();
  };
  const moveTo = (surface: BrushSurface, tile: BrushTile | null): void => {
    if (stroke === null || stroke.surface !== surface || tile === null) return;
    const { last, radius } = stroke;
    stroke.pointer = tile;
    if (last === null) {
      stamp(tile);
      return;
    }
    // Stamps a quarter of the brush apart leave no notches along the stroke's sides.
    const steps = Math.floor(nodesApart(last, tile) / Math.max(1, Math.floor(radius / 2)));
    for (let i = 1; i <= steps; i++) {
      stamp({
        col: Math.round(last.col + ((tile.col - last.col) * i) / steps),
        row: Math.round(last.row + ((tile.row - last.row) * i) / steps),
      });
    }
  };
  /** A stroke that starts off the map, at null, waits for the pointer to come onto it. */
  const begin = (surface: BrushSurface, tile: BrushTile | null, closed: boolean): void => {
    stroke = { ...inHand(), surface, closed, stamps: [], last: null, pointer: null };
    moveTo(surface, tile);
  };
  const end = (): void => {
    if (stroke === null) return;
    const { last, pointer } = stroke;
    // The pointer may stand past the newest stamp by less than the stamps' spacing.
    if (last !== null && pointer !== null && nodesApart(last, pointer) > 0) stamp(pointer);
    send();
    stroke = null;
  };
  const exit = (): void => {
    end();
    active = false;
    sent = [];
    zone = null;
    deps.strip.clear();
    deps.onBrush(null);
  };

  const press = (surface: BrushSurface, tile: BrushTile | null, erase: boolean): void => {
    end();
    begin(surface, tile, !erase);
    if (tile !== null) deps.cue('confirm');
  };
  const pressWorld = (clientX: number, clientY: number, erase: boolean): boolean => {
    if (active) press('world', deps.tileAt(clientX, clientY), erase);
    return active;
  };
  const release = (surface: BrushSurface): void => {
    if (stroke?.surface === surface) end();
  };

  const change = (step: number, nextShape: ForbiddenZoneShape): void => {
    if (step === radiusStep && nextShape === shape) return;
    radiusStep = step;
    shape = nextShape;
    showBrush();
    if (stroke === null) return;
    // One order carries one brush, so the stroke goes on as another.
    const { surface, pointer, closed } = stroke;
    end();
    begin(surface, pointer, closed);
  };
  const resize = (steps: number): void =>
    change(Math.max(0, Math.min(ZONE_BRUSH_RADII.length - 1, radiusStep + steps)), shape);
  const handleWheel = (steps: number): boolean => {
    if (active) resize(steps);
    return active;
  };
  /** The node the minimap draws at a world point: it lays the map out flat. */
  const minimapTile = (worldX: number, worldY: number): BrushTile =>
    clampTile(worldToTile(worldX, worldY), wide, high);

  return {
    isActive: () => active,
    toggle: () => {
      if (active) {
        exit();
        return;
      }
      if (deps.seat() === null) return;
      deps.onHold();
      active = true;
      const copy = messages().hud.mapOverlays;
      deps.strip.show({ label: copy.forbiddenZone, hint: copy.forbiddenZoneHint, rightButtonCancels: false });
      showBrush();
    },
    cancel: () => {
      if (active) exit();
    },
    resize,
    setShape: (next) => change(radiusStep, next),
    handleWheel,
    handleClick: (clientX, clientY) => pressWorld(clientX, clientY, false),
    handleRightClick: (clientX, clientY) => pressWorld(clientX, clientY, true),
    handleDrag: (clientX, clientY) => {
      if (stroke !== null) moveTo('world', deps.tileAt(clientX, clientY));
    },
    handleRelease: () => release('world'),
    minimap: {
      press: (worldX, worldY, event) => {
        if (!active || (event.button !== LEFT_BUTTON && event.button !== RIGHT_BUTTON)) return false;
        if (deps.refusesOrder?.() !== true)
          press('minimap', minimapTile(worldX, worldY), isRightPress(event));
        return true;
      },
      drag: (worldX, worldY) => moveTo('minimap', minimapTile(worldX, worldY)),
      release: () => release('minimap'),
      wheel: handleWheel,
    },
    shown: (snapshot) => {
      const seat = deps.seat();
      if (active && seat === null) exit();
      if (!active || seat === null) return null;
      const now = forbiddenZoneView(snapshot, seat);
      if (now !== runs) {
        sent = stillSent(now);
        runs = now;
        zone = null;
      }
      zone ??= build();
      return zone;
    },
    aim: (pointer) => {
      const tile = !active || pointer === null ? null : deps.tileAt(pointer.x, pointer.y);
      return tile === null ? null : { tile, brush: inHand() };
    },
  };
}
