import type { UiCue } from '@open-northland/audio';
import { messages } from '@open-northland/i18n';
import {
  cellsOfRuns,
  FORBIDDEN_ZONE_STROKE_MAX,
  forbiddenZoneView,
  stampBrush,
  type WorldSnapshot,
} from '@open-northland/sim';
import type { PlacementStrip } from '../dom/placement-strip.js';
import type { HeldMode } from './input.js';

/** The brush radii the strip's stepper walks, in cells. Authored. */
export const ZONE_BRUSH_RADII = [0, 1, 2, 3, 5, 8, 12] as const;
const DEFAULT_RADIUS_STEP = 3;
/** Stamps collected before a stroke still under way is sent, so a long one closes ground as it goes. */
const STROKE_SEND_STAMPS = 128;
/** Nodes between two stamps of a fast drag, for the narrowest brush: one cell. */
const NODES_PER_CELL = 2;

/** A half-cell node under the pointer. */
export interface BrushTile {
  readonly col: number;
  readonly row: number;
}

interface Stroke {
  readonly stamps: { readonly x: number; readonly y: number }[];
  readonly radius: number;
  readonly closed: boolean;
}

/** The zone as the maps draw it: one byte per cell, 1 where closed. */
export interface ShownZone {
  readonly cells: Uint8Array;
  readonly wide: number;
  readonly high: number;
  /** Moves whenever `cells` change. */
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
  /** The step of {@link ZONE_BRUSH_RADII} in hand; null once the brush is down. */
  readonly onRadius: (step: number | null) => void;
}

/**
 * The forbidden zone brush. While it is held the zone shows, the left button closes ground and the right one
 * opens it, on the world and on the minimap, until Esc or its button puts it down.
 */
export interface ForbiddenZoneBrush extends HeldMode {
  toggle(): void;
  resize(steps: number): void;
  /** The same press and drag from a surface that names the node itself, as the minimap does. */
  pressAt(tile: BrushTile, erase: boolean): boolean;
  dragTo(tile: BrushTile): void;
  /** The zone with the strokes the sim has yet to apply; null while the brush is down. */
  shown(snapshot: WorldSnapshot): ShownZone | null;
  /** The cells the next press would cover, by their brush; null off the map or while the brush is down. */
  aim(pointer: { readonly x: number; readonly y: number } | null): { tile: BrushTile; radius: number } | null;
}

export function createForbiddenZoneBrush(deps: ForbiddenZoneBrushDeps): ForbiddenZoneBrush {
  const { width: wide, height: high } = deps.mapSize;
  let active = false;
  let radiusStep = DEFAULT_RADIUS_STEP;
  let stroke: (Stroke & { last: BrushTile }) | null = null;
  /** Strokes sent and not yet in the zone the snapshot shows, oldest first. */
  let sent: Stroke[] = [];
  let runs: readonly number[] = [];
  let zone: ShownZone | null = null;
  let stale = true;

  const radius = (): number => ZONE_BRUSH_RADII[radiusStep] ?? 0;

  const send = (): void => {
    if (stroke === null || stroke.stamps.length === 0) return;
    const part: Stroke = { stamps: [...stroke.stamps], radius: stroke.radius, closed: stroke.closed };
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
    deps.onRadius(null);
  };

  const pressAt = (tile: BrushTile, erase: boolean): boolean => {
    if (!active) return false;
    end();
    stroke = { stamps: [], radius: radius(), closed: !erase, last: tile };
    stamp(tile);
    deps.cue('confirm');
    return true;
  };
  const dragTo = (tile: BrushTile): void => {
    if (stroke === null) return;
    const { last } = stroke;
    const apart = Math.max(Math.abs(tile.col - last.col), Math.abs(tile.row - last.row));
    // Stamps half a brush apart leave no notches along the stroke's sides.
    const steps = Math.floor(apart / Math.max(NODES_PER_CELL, stroke.radius));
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
      deps.onRadius(radiusStep);
    },
    cancel: () => {
      if (active) exit();
    },
    resize: (steps) => {
      radiusStep = Math.max(0, Math.min(ZONE_BRUSH_RADII.length - 1, radiusStep + steps));
      deps.onRadius(radiusStep);
    },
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
        const cells = cellsOfRuns(runs, wide * high);
        for (const part of stroke === null ? sent : [...sent, stroke])
          for (const at of part.stamps)
            stampBrush(cells, wide, high, at.x, at.y, part.radius, part.closed ? 1 : 0);
        zone = { cells, wide, high, version: (zone?.version ?? 0) + 1 };
        stale = false;
      }
      return zone;
    },
    aim: (pointer) => {
      const tile = !active || pointer === null ? null : deps.tileAt(pointer.x, pointer.y);
      return tile === null ? null : { tile, radius: radius() };
    },
  };
}
