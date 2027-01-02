import { type Camera, cameraViewport, type ElevationField } from '@open-northland/render';
import { cellOfNode, stampBrush } from '@open-northland/sim';
import { Container, Graphics } from 'pixi.js';
import { drawPatches, paddedNodeBox, patchLift, patchStep } from './patches.js';

/** The closed ground's red on the world and on the minimap. */
export const ZONE_COLOUR = 0xd8452f;
const AIM_COLOUR = 0xfff1d0;
/** Above the world, under the HUD, beside the signpost networks. */
const OVERLAY_Z = 889;
/** World px the viewport is widened by beyond the map's highest lift. */
const VIEW_MARGIN_PX = 40;

interface ZoneCells {
  /** One byte per cell, 1 where closed. */
  readonly cells: Uint8Array;
  readonly wide: number;
  readonly high: number;
  readonly version: number;
}

interface BrushAim {
  readonly tile: { readonly col: number; readonly row: number };
  /** In cells. */
  readonly radius: number;
}

export interface ForbiddenZoneOverlay {
  /** Draw `zone`, and the brush where it would paint next; null hides the overlay. */
  update(
    zone: ZoneCells | null,
    aim: BrushAim | null,
    camera: Camera,
    screen: { readonly width: number; readonly height: number },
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
  const field = new Graphics();
  const brush = new Graphics();
  root.addChild(field, brush);
  parent.addChild(root);
  const lift = patchLift(elevation);
  const aimed = new Uint8Array(mapSize.width * mapSize.height);
  const inCells = (cells: Uint8Array, hx: number, hy: number): boolean => {
    const { cx, cy } = cellOfNode(hx, hy);
    return (
      cx >= 0 && cy >= 0 && cx < mapSize.width && cy < mapSize.height && cells[cy * mapSize.width + cx] === 1
    );
  };
  let fieldKey = '';
  let brushKey = '';
  return {
    update: (zone, aim, camera, screen) => {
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
      const at = `${bounds.minX}:${bounds.maxX}:${bounds.minY}:${bounds.maxY}:${zoom}`;
      const step = patchStep(zoom);
      if (fieldKey !== `${zone.version}:${at}`) {
        fieldKey = `${zone.version}:${at}`;
        field.clear();
        drawPatches(field, {
          bounds,
          step,
          mapSize,
          lift,
          covered: (hx, hy) => inCells(zone.cells, hx, hy),
          fill: { color: ZONE_COLOUR, alpha: 0.26 },
          stroke: { color: ZONE_COLOUR, alpha: 0.95, width: 2 / zoom },
        });
      }
      const nextBrush = aim === null ? '' : `${aim.tile.col}:${aim.tile.row}:${aim.radius}:${zoom}`;
      if (nextBrush === brushKey) return;
      brushKey = nextBrush;
      brush.clear();
      if (aim === null) return;
      const { tile, radius } = aim;
      aimed.fill(0);
      stampBrush(aimed, mapSize.width, mapSize.height, tile.col, tile.row, radius, 1);
      // Two nodes a cell, and one more for the cells' stagger.
      const reach = 2 * radius + 3;
      drawPatches(brush, {
        bounds: {
          minX: Math.max(0, tile.col - reach),
          maxX: Math.min(mapSize.width * 2 - 1, tile.col + reach),
          minY: Math.max(0, tile.row - reach),
          maxY: Math.min(mapSize.height * 2 - 1, tile.row + reach),
        },
        step: 1,
        mapSize,
        lift,
        covered: (hx, hy) => inCells(aimed, hx, hy),
        fill: { color: AIM_COLOUR, alpha: 0.1 },
        stroke: { color: AIM_COLOUR, alpha: 0.9, width: 1.5 / zoom },
      });
    },
    dispose: () => root.destroy({ children: true }),
  };
}
