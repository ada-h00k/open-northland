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
import type { PlacementStrip } from '../dom/placement-strip.js';
import type { ZoneBrushState } from '../dom/zone-brush-bar.js';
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

interface Stroke extends ZoneBrush {
  readonly stamps: { readonly x: number; readonly y: number }[];
  readonly closed: boolean;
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
  /** The seat the player gives orders for, null while he only watches. */
  readonly seat: () => number | null;
  readonly paint: (stroke: Stroke) => void;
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
  /** The same press and drag from a surface that names the node itself, as the minimap does. */
  pressAt(tile: BrushTile, erase: boolean): boolean;
  handleWheel(steps: number): boolean;
  dragTo(tile: BrushTile): void;
  /** The zone with the strokes the sim has yet to apply; null while the brush is down. */
  shown(snapshot: WorldSnapshot): ShownZone | null;
  /** Where the next press would stamp, and with what; null off the map or while the brush is down. */
  aim(
    pointer: { readonly x: number; readonly y: number } | null,
  ): { tile: BrushTile; brush: ZoneBrush } | null;
}

export function createForbiddenZoneBrush(deps: ForbiddenZoneBrushDeps): ForbiddenZoneBrush {
  const wide = deps.mapSize.width * 2;
  const high = deps.mapSize.height * 2;
  let active = false;
  let radiusStep = DEFAULT_RADIUS_STEP;
  let shape: ForbiddenZoneShape = 'circle';
  let stroke: (Stroke & { last: BrushTile }) | null = null;
  /** Strokes sent and not yet in the zone the snapshot shows, oldest first. */
  let sent: Stroke[] = [];
  let runs: readonly number[] = [];
  let zone: ShownZone | null = null;
  let stale = true;

  const inHand = (): ZoneBrush => ({ radius: ZONE_BRUSH_RADII[radiusStep] ?? 0, shape });
  const showBrush = (): void => deps.onBrush({ shape, step: radiusStep, steps: ZONE_BRUSH_RADII.length });

  const send = (): void => {
    if (stroke === null || stroke.stamps.length === 0) return;
    const { stamps, radius, closed } = stroke;
    const part: Stroke = { stamps: [...stamps], radius, shape: stroke.shape, closed };
    stroke.stamps.length = 0;
    sent.push(part);
    deps.paint(part);
  };
  const stamp = (tile: BrushTile): void => {
    if (stroke === null) return;
    stroke.stamps.push({ x: tile.col, y: tile.row });
    stale = true;
    if (stroke.stamps.length >= Math.min(STROKE_SEND_STAMPS, FORBIDDEN_ZONE_STROKE_MAX)) send();
  };
  const end = (): void => {
    send();
    stroke = null;
  };
  const exit = (): void => {
    end();
    active = false;
    sent = [];
    deps.strip.clear();
    deps.onBrush(null);
  };

  const pressAt = (tile: BrushTile, erase: boolean): boolean => {
    if (!active) return false;
    end();
    stroke = { ...inHand(), stamps: [], closed: !erase, last: tile };
    stamp(tile);
    deps.cue('confirm');
    return true;
  };
  const dragTo = (tile: BrushTile): void => {
    if (stroke === null) return;
    const { last } = stroke;
    const apart = Math.max(Math.abs(tile.col - last.col), Math.abs(tile.row - last.row));
    // Stamps a quarter of the brush apart leave no notches along the stroke's sides.
    const steps = Math.floor(apart / Math.max(1, Math.floor(stroke.radius / 2)));
    if (steps === 0) return;
    for (let i = 1; i <= steps; i++) {
      stamp({
        col: Math.round(last.col + ((tile.col - last.col) * i) / steps),
        row: Math.round(last.row + ((tile.row - last.row) * i) / steps),
      });
    }
    if (stroke !== null) stroke.last = tile;
  };
  const pressClient = (clientX: number, clientY: number, erase: boolean): boolean => {
    if (!active) return false;
    const tile = deps.tileAt(clientX, clientY);
    if (tile !== null) pressAt(tile, erase);
    return true;
  };

  const resize = (steps: number): void => {
    radiusStep = Math.max(0, Math.min(ZONE_BRUSH_RADII.length - 1, radiusStep + steps));
    showBrush();
  };
  const handleWheel = (steps: number): boolean => {
    if (!active) return false;
    if (steps !== 0) resize(steps);
    return true;
  };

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
      stale = true;
      const copy = messages().hud.mapOverlays;
      deps.strip.show({ label: copy.forbiddenZone, hint: copy.forbiddenZoneHint, rightButtonCancels: false });
      showBrush();
    },
    cancel: () => {
      if (active) exit();
    },
    resize,
    setShape: (next) => {
      shape = next;
      showBrush();
    },
    handleWheel,
    handleClick: (clientX, clientY) => pressClient(clientX, clientY, false),
    handleRightClick: (clientX, clientY) => pressClient(clientX, clientY, true),
    handleDrag: (clientX, clientY) => {
      const tile = stroke === null ? null : deps.tileAt(clientX, clientY);
      if (tile !== null) dragTo(tile);
    },
    handleRelease: end,
    pressAt,
    dragTo,
    shown: (snapshot) => {
      const seat = deps.seat();
      if (active && seat === null) exit();
      if (!active || seat === null) return null;
      const now = forbiddenZoneView(snapshot, seat);
      if (now !== runs) {
        runs = now;
        sent = [];
        stale = true;
      }
      if (stale || zone === null) {
        const nodes = nodesOfRuns(runs, wide * high);
        for (const part of stroke === null ? sent : [...sent, stroke])
          for (const at of part.stamps) stampBrush(nodes, wide, high, at, part, part.closed ? 1 : 0);
        zone = { nodes, wide, high, version: (zone?.version ?? 0) + 1 };
        stale = false;
      }
      return zone;
    },
    aim: (pointer) => {
      const tile = !active || pointer === null ? null : deps.tileAt(pointer.x, pointer.y);
      return tile === null ? null : { tile, brush: inHand() };
    },
  };
}
