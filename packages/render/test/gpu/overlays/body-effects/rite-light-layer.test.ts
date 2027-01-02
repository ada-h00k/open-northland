import type { SimEvent } from '@open-northland/sim';
import { Container } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { ONE, type Viewport } from '../../../../src/data/projection/index.js';
import { RiteLightLayer } from '../../../../src/gpu/overlays/body-effects/rite-light-layer.js';
import type { DoorBadge } from '../../../../src/gpu/overlays/building-signs/door-badge.js';
import { drawnGeometry, snapshotOf } from '../../../support/fixtures.js';

const VIEW_ALL: Viewport = { minX: -1e6, maxX: 1e6, minY: -1e6, maxY: 1e6 };
const TICK = 100;
const SPENT = 1000;
const HALF_TEMPLE = 60;
const OWNER = 0;
const RIVAL = 1;
const POTTERY = 20;
const POTTER = 11;
const PORTER = 24;
const [TEMPLE, SOLDIER, WORKSHOP, RIVAL_WORKSHOP] = [1, 2, 3, 4];
const [CRAFTSMAN, CARRIER, RIVAL_CRAFTSMAN] = [5, 6, 7];
/** A temple seen before and since lost in the fog. */
const REMEMBERED_TEMPLE = 8;
const FEET: Readonly<Record<number, number>> = {
  [TEMPLE]: 0,
  [SOLDIER]: 100,
  [CRAFTSMAN]: 200,
  [CARRIER]: 300,
  [RIVAL_CRAFTSMAN]: 400,
  [REMEMBERED_TEMPLE]: 500,
};

const house = (id: number, player: number) => ({
  id,
  components: { Building: { buildingType: POTTERY }, Owner: { player } },
});
const staff = (id: number, player: number, jobType: number, workplace: number) => ({
  id,
  components: { Settler: { jobType }, Owner: { player }, JobAssignment: { workplace } },
});
const badge = (id: number, player: number, settlers: readonly number[]): DoorBadge => ({
  id,
  x: 2 * ONE,
  y: 2 * ONE,
  player,
  rows: settlers.map((settler) => ({ role: settler === CARRIER ? 'carrier' : 'craftsman', settler })),
});

function setup() {
  const sprites = new Container();
  const layer = new RiteLightLayer(sprites);
  layer.setCrafts(new Map([[POTTERY, new Set([POTTER])]]));
  const draw = (tick: number, until: number, badges: readonly DoorBadge[] = []) =>
    layer.draw({
      snapshot: snapshotOf(
        [
          { id: SOLDIER, components: { Owner: { player: OWNER }, DivineCare: { until, leftPct: 10 } } },
          house(WORKSHOP, OWNER),
          house(RIVAL_WORKSHOP, RIVAL),
          staff(CRAFTSMAN, OWNER, POTTER, WORKSHOP),
          staff(CARRIER, OWNER, PORTER, WORKSHOP),
          staff(RIVAL_CRAFTSMAN, RIVAL, POTTER, RIVAL_WORKSHOP),
          { id: 99, components: { RunningRites: { runs: [{ player: OWNER, rite: 'goldenAge', until }] } } },
        ],
        tick,
      ),
      walkers: [SOLDIER, CRAFTSMAN, CARRIER, RIVAL_CRAFTSMAN].map((ref) => ({ ref, marksGround: true })),
      badges,
      drawn: drawnGeometry({
        anchorOf: (id) => {
          const x = FEET[id];
          return x === undefined ? undefined : { x, y: 50 };
        },
        boundsOf: (id) =>
          id === TEMPLE ? { minX: -HALF_TEMPLE, maxX: HALF_TEMPLE, minY: 0, maxY: 50 } : undefined,
        depthOf: () => 0,
      }),
      viewport: VIEW_ALL,
      renderTime: tick,
    });
  return { sprites, layer, draw };
}

describe('rite lights', () => {
  it('put a halo on everyone a rite works for, and take it when the rite ends', () => {
    const { sprites, draw } = setup();
    draw(TICK, TICK + 1);
    expect(sprites.children.map((halo) => halo.x)).toEqual([FEET[SOLDIER], FEET[CRAFTSMAN]]);
    draw(TICK + 1, TICK + 1);
    expect(sprites.children).toHaveLength(0);
  });

  it("light the door sign of the age's craftsman, not the porter's or a rival's", () => {
    const { sprites, draw } = setup();
    draw(TICK, SPENT);
    const people = sprites.children.length;
    draw(TICK + 1, SPENT, [
      badge(WORKSHOP, OWNER, [CRAFTSMAN, CARRIER]),
      badge(RIVAL_WORKSHOP, RIVAL, [RIVAL_CRAFTSMAN]),
    ]);
    expect(sprites.children).toHaveLength(people + 1);
  });

  it('let a shaft fall on the seen temple of a called rite and on a soldier care keeps alive, then clear', () => {
    const { sprites, layer, draw } = setup();
    const events: SimEvent[] = [
      {
        kind: 'riteCalled',
        player: OWNER,
        rite: 'goldenAge',
        temples: [TEMPLE as never, REMEMBERED_TEMPLE as never],
      },
      { kind: 'savedByCare', entity: SOLDIER as never },
    ];
    layer.ingest(events, TICK);
    draw(TICK + 2, 0);
    expect(sprites.children.map((shaft) => shaft.x)).toEqual([FEET[TEMPLE], FEET[SOLDIER]]);
    draw(SPENT, 0);
    expect(sprites.children).toHaveLength(0);
  });
});
