import {
  type Camera,
  cameraViewport,
  type ElevationField,
  halfCellToScreenX,
  halfCellToScreenY,
  screenToHalfCell,
  TILE_HALF_H,
  TILE_HALF_W,
} from '@open-northland/render';
import type { FogView, ZoneBrush } from '@open-northland/sim';
import { AlphaFilter, Container, Graphics } from 'pixi.js';
import { clampTile } from '../picking.js';
import { type PatchLift, paddedNodeBox, patchLift, patchStep } from './patches.js';
import { exploredOverlayNode } from './signposts.js';
import { drawSpans } from './spans.js';

/** The closed ground's red on the world and on the minimap. */
export const ZONE_COLOUR = 0xd8452f;
const AIM_COLOUR = 0xfff1d0;
const FILL_ALPHA = 0.26;
/** Above the world, under the HUD, beside the signpost networks. */
const OVERLAY_Z = 889;
/** World px the viewport is widened by beyond the map's highest lift. */
const VIEW_MARGIN_PX = 40;
/** Lines a round brush's outline is drawn with, and each side of a square one. */
const CIRCLE_LINES = 48;
const SIDE_LINES = 12;

interface ZoneNodes {
  /** One byte per half-cell node, 1 where closed. */
  readonly nodes: Uint8Array;
  readonly wide: number;
  readonly high: number;
  readonly version: number;
}

interface BrushAim {
  readonly tile: { readonly col: number; readonly row: number };
  readonly brush: ZoneBrush;
}

export interface ForbiddenZoneOverlay {
  /** Draw `zone`, and the brush where it would paint next; null hides the overlay. Ground `fog` leaves
   *  unexplored shows both flat, so neither tells its relief. */
  update(
    zone: ZoneNodes | null,
    aim: BrushAim | null,
    camera: Camera,
    screen: { readonly width: number; readonly height: number },
    fog: FogView | null,
  ): void;
  dispose(): void;
}

export function createForbiddenZoneOverlay(
  parent: Container,
  mapSize: { readonly width: number; readonly height: number },
  elevation?: ElevationField,
): ForbiddenZoneOverlay {
  const root = new Container();
  root.zIndex = OVERLAY_Z;
  root.eventMode = 'none';
  root.visible = false;
  const area = new Graphics();
  // Where a cliff folds the ground over itself its rows overlap; faded as one picture they stay one tone.
  area.filters = [new AlphaFilter({ alpha: FILL_ALPHA, resolution: 'inherit' })];
  const edge = new Graphics();
  const brush = new Graphics();
  root.addChild(area, edge, brush);
  parent.addChild(root);
  const groundLift = patchLift(elevation);
  let seenFog: FogView | null = null;
  const lift: PatchLift = (x, y) => {
    const { col, row } = clampTile(screenToHalfCell(x, y), mapSize.width * 2, mapSize.height * 2);
    return exploredOverlayNode(seenFog, col, row) ? groundLift(x, y) : 0;
  };
  let fieldKey = '';
  let brushKey = '';
  return {
    update: (zone, aim, camera, screen, fog) => {
      root.visible = zone !== null;
      if (zone === null) return;
      const zoom = camera.scale ?? 1;
      root.position.set(camera.offsetX, camera.offsetY);
      root.scale.set(zoom);
      const view = cameraViewport(
        camera,
        screen.width,
        screen.height,
        (elevation?.maxLift ?? 0) + VIEW_MARGIN_PX,
      );
      const bounds = paddedNodeBox(view, mapSize);
      seenFog = fog;
      const at = `${bounds.minX}:${bounds.maxX}:${bounds.minY}:${bounds.maxY}:${zoom}`;
      const seen = `${fog?.player}:${fog?.generation}`;
      const step = patchStep(zoom);
      const nextField = `${zone.version}:${seen}:${at}`;
      if (fieldKey !== nextField) {
        fieldKey = nextField;
        area.clear();
        edge.clear();
        const { nodes, wide, high } = zone;
        drawSpans(area, edge, {
          bounds,
          step,
          mapSize,
          lift,
          covered: (hx, hy) => hx >= 0 && hy >= 0 && hx < wide && hy < high && nodes[hy * wide + hx] === 1,
          fill: { color: ZONE_COLOUR, alpha: 1 },
          stroke: { color: ZONE_COLOUR, alpha: 0.95, width: 2 / zoom },
        });
      }
      const nextBrush =
        aim === null
          ? ''
          : `${aim.tile.col}:${aim.tile.row}:${aim.brush.radius}:${aim.brush.shape}:${seen}:${zoom}`;
      if (nextBrush === brushKey) return;
      brushKey = nextBrush;
      brush.clear();
      if (aim === null) return;
      const points = brushOutline(aim).flatMap(({ x, y }) => [x, y - lift(x, y)]);
      brush
        .poly(points)
        .fill({ color: AIM_COLOUR, alpha: 0.1 })
        .stroke({ color: AIM_COLOUR, alpha: 0.9, width: 1.5 / zoom });
    },
    dispose: () => root.destroy({ children: true }),
  };
}

/** The brush's outline on the ground round its node, in unlifted px: a circle there is as flat as every ring
 *  the world lies under. */
function brushOutline({ tile, brush }: BrushAim): { x: number; y: number }[] {
  const x = halfCellToScreenX(tile.col, tile.row);
  const y = halfCellToScreenY(tile.row);
  const across = (brush.radius + 0.5) * TILE_HALF_W;
  const deep = (brush.radius + 0.5) * (TILE_HALF_H / 2);
  if (brush.shape === 'circle') {
    return Array.from({ length: CIRCLE_LINES }, (_, i) => {
      const turn = (2 * Math.PI * i) / CIRCLE_LINES;
      return { x: x + across * Math.cos(turn), y: y + deep * Math.sin(turn) };
    });
  }
  const corners = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ] as const;
  return corners.flatMap(([cx, cy], i) => {
    const [nx, ny] = corners[(i + 1) % corners.length] ?? [cx, cy];
    return Array.from({ length: SIDE_LINES }, (_, part) => {
      const t = part / SIDE_LINES;
      return { x: x + across * (cx + (nx - cx) * t), y: y + deep * (cy + (ny - cy) * t) };
    });
  });
}
