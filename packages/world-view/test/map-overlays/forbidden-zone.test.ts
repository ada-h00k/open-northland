import type { ElevationField } from '@open-northland/render';
import { FOG_MODE, FOG_STATE, type FogView, stampBrush } from '@open-northland/sim';
import { Container, Graphics } from 'pixi.js';
import { expect, it, vi } from 'vitest';
import { createForbiddenZoneOverlay } from '../../src/map-overlays/forbidden-zone.js';

// Its shader needs a GL context, which the test environment has none of.
vi.mock('pixi.js', async (original) => ({
  ...(await original<typeof import('pixi.js')>()),
  AlphaFilter: class {},
}));

const CELLS = 20;
const NODES = CELLS * 2;
const PLATEAU_LIFT = 100;
const PLATEAU: ElevationField = {
  maxLift: PLATEAU_LIFT,
  liftAt: () => PLATEAU_LIFT,
  liftAtNode: () => PLATEAU_LIFT,
};
const SCREEN = { width: 1400, height: 800 };
/** The node row the brush stands on, 19 px a row. */
const ROW = 20;
const ROW_Y = ROW * 19;
const BRUSH = { radius: 2, shape: 'circle' } as const;

function fogOf(generation: number, state: number): FogView {
  return {
    player: 0,
    mode: FOG_MODE.CLASSIC,
    cellsWide: CELLS,
    cellsHigh: CELLS,
    generation,
    stateAt: () => state,
  };
}

it('shows the zone and the brush flat over unexplored ground, and on its height once it is explored', () => {
  const nodes = new Uint8Array(NODES * NODES);
  stampBrush(nodes, NODES, NODES, { x: ROW, y: ROW }, BRUSH, 1);
  const zone = { nodes, wide: NODES, high: NODES, version: 1 };
  const aim = { tile: { col: ROW, row: ROW }, brush: BRUSH };
  const parent = new Container();
  const overlay = createForbiddenZoneOverlay(parent, { width: CELLS, height: CELLS }, PLATEAU);
  const layers = parent.children[0]?.children ?? [];
  /** The middle height every layer is drawn at. */
  const heights = (fog: FogView | null): number[] => {
    overlay.update(zone, aim, { offsetX: 0, offsetY: 0, scale: 1 }, SCREEN, fog);
    return layers.map((layer) => {
      if (!(layer instanceof Graphics)) throw new Error('not a drawing');
      const { minY, maxY } = layer.bounds;
      return Math.round((minY + maxY) / 2);
    });
  };
  const flat = [ROW_Y, ROW_Y, ROW_Y];
  const raised = flat.map((y) => y - PLATEAU_LIFT);
  expect(heights(fogOf(1, FOG_STATE.UNEXPLORED))).toEqual(flat);
  expect(heights(fogOf(2, FOG_STATE.EXPLORED))).toEqual(raised);
  expect(heights(null)).toEqual(raised);
  overlay.dispose();
});
