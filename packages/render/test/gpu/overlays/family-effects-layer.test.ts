import type { Entity, EntitySnapshot } from '@open-northland/sim';
import { Container, type TextureSource } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { ONE, tileToScreen } from '../../../src/data/projection/index.js';
import { FamilyEffectsLayer } from '../../../src/gpu/overlays/family-effects-layer.js';
import { TextureCache } from '../../../src/gpu/textures/texture-cache.js';
import type { SpriteSheet } from '../../../src/index.js';
import { drawnGeometry, entity, snapshotOf } from '../../support/fixtures.js';

const source = {} as TextureSource;
const flightFrames = Array.from({ length: 90 }, (_, i) => i + 10);
const sheet: SpriteSheet = {
  source,
  atlas: { width: 0, height: 0, frames: new Map() },
  bindings: {
    settler: 0,
    resource: 0,
    building: 0,
    familyEffects: {
      hearts: { layer: 'family', valencies: [[1, 2]], loop: true, directional: false },
      stork: { layer: 'family', valencies: [flightFrames], loop: false, directional: false },
    },
  },
  families: {
    family: {
      source,
      atlas: {
        width: 512,
        height: 32,
        frames: new Map(
          [1, 2, ...flightFrames].map((i) => [
            i,
            {
              x: i * 4,
              y: 0,
              width: 4,
              height: 8,
              offsetX: i >= 10 ? 100 - i : -2,
              offsetY: -20,
            },
          ]),
        ),
      },
    },
  },
};
const base = tileToScreen(3, 5);
const badge = { id: 1, x: 3 * ONE, y: 5 * ONE, dx: 120, dy: 60, rows: [] };
const WIFE = 2;
const BABY = 3;
const elevation = { maxLift: 7, liftAt: () => 7, liftAtNode: () => 7 };
const viewport = { minX: -10000, minY: -10000, maxX: 10000, maxY: 10000 };
const drawn = drawnGeometry({ anchorOf: () => base });
const house = entity(1, 3, 5, { Building: { typeId: 1 } });
/** A wife whose session, running as the sim ships it, has `elapsed` ticks behind it at `tick`. */
const wife = (id: number, elapsed: number | undefined, tick: number, child: number | null = null) =>
  entity(id, 3, 5, {
    Marriage: { spouse: 9, child },
    ...(elapsed === undefined
      ? {}
      : { MakingLove: { elapsed: 0, startedAt: tick - elapsed, duration: 200 } }),
  });
const newborn = (id: number) => entity(id, 0, 0, { Residence: { home: 1 } });
function setup() {
  const root = new Container();
  const layer = new FamilyEffectsLayer(root, new TextureCache(), sheet);
  const draw = (elapsed?: number, tick = 100, visible = true, view = viewport) =>
    layer.draw({
      snapshot: snapshotOf([house, wife(WIFE, elapsed, tick)], tick),
      renderTime: tick,
      elevation,
      viewport: view,
      doorBadges: [elapsed === undefined ? badge : { ...badge, lovingWives: [WIFE] }],
      drawn: visible ? drawn : drawnGeometry(),
    });
  return { root, layer, draw };
}

describe('family effects', () => {
  it('keeps the approach, delivers at birth and finishes the departure exactly once', () => {
    const { root, layer, draw } = setup();
    draw(124);
    expect(root.children).toHaveLength(1);
    draw(125, 101);
    expect(root.children).toHaveLength(2);
    const stork = root.children[1];
    expect(stork?.x).toBe(base.x + 90);
    draw(150, 126);
    expect(root.children[1]).toBe(stork);
    expect(stork?.x).toBe(base.x + 65);
    layer.ingest([{ kind: 'settlerBorn', entity: BABY as Entity }], 176);
    layer.draw({
      snapshot: snapshotOf([house, wife(WIFE, undefined, 176, BABY), newborn(BABY)], 176),
      renderTime: 176,
      elevation,
      viewport,
      doorBadges: [badge],
      drawn,
    });
    expect(root.children).toEqual([stork]);
    expect(stork?.x).toBe(base.x + 15);
    draw(undefined, 190);
    expect(root.children).toHaveLength(1);
    draw(undefined, 191);
    expect(root.children).toHaveLength(0);
  });

  it('cancels an interrupted approach and hides effects with the house', () => {
    const { root, draw } = setup();
    draw(150);
    expect(root.children).toHaveLength(2);
    draw(151, 101, false);
    expect(root.children).toHaveLength(0);
    draw(152, 102);
    expect(root.children).toHaveLength(2);
    draw(undefined, 103);
    expect(root.children).toHaveLength(0);
  });

  it('hides a continuing flight and a birth over a remembered house in fog', () => {
    const { root, layer, draw } = setup();
    draw(150);
    expect(root.children).toHaveLength(2);
    const fogFrame = {
      snapshot: snapshotOf([house, wife(WIFE, 151, 101)], 101),
      renderTime: 101,
      elevation,
      viewport,
      doorBadges: [],
      drawn,
    };
    // A remembered building still has drawn geometry, but no live door badge.
    layer.draw(fogFrame);
    expect(root.children).toHaveLength(0);
    layer.ingest([{ kind: 'settlerBorn', entity: BABY as Entity }], 150);
    layer.draw({
      ...fogFrame,
      renderTime: 150,
      snapshot: snapshotOf([house, wife(WIFE, undefined, 150, BABY), newborn(BABY)], 150),
    });
    expect(root.children).toHaveLength(0);
  });

  it('flies a stork for each couple of a home under one plume, a birth ending only its own approach', () => {
    const { root, layer } = setup();
    const NEIGHBOUR = 4;
    const frame = (tick: number, wives: readonly EntitySnapshot[], loving: readonly number[]) =>
      layer.draw({
        snapshot: snapshotOf([house, ...wives], tick),
        renderTime: tick,
        elevation,
        viewport,
        doorBadges: [{ ...badge, lovingWives: loving }],
        drawn,
      });
    const xs = () => root.children.map((node) => node.x - base.x);
    frame(100, [wife(WIFE, 199, 100), wife(NEIGHBOUR, 150, 100)], [WIFE, NEIGHBOUR]);
    expect(xs().sort((a, b) => a - b)).toEqual([-2, 16, 65]); // the plume, then the two flights
    layer.ingest([{ kind: 'settlerBorn', entity: 5 as Entity }], 101);
    frame(101, [wife(WIFE, undefined, 101, 5), wife(NEIGHBOUR, 151, 101), newborn(5)], [NEIGHBOUR]);
    expect(xs().sort((a, b) => a - b)).toEqual([-2, 15, 64]);
    // The neighbours stop: only the delivered flight goes on.
    frame(102, [wife(WIFE, undefined, 102, 5), wife(NEIGHBOUR, undefined, 102), newborn(5)], []);
    expect(xs()).toEqual([14]);
  });
});
