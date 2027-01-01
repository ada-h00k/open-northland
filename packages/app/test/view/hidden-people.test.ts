import { components, fx, systems } from '@open-northland/sim';
import { fixedViewerSeat, switchableViewerSeat } from '@open-northland/world/game/viewer-seat';
import { describe, expect, it } from 'vitest';
import { type Ent, snapshotOf } from '../../../world/test/support/snapshot.js';
import { createGlimpsedPeople, createHiddenPeople } from '../../src/view/hidden-people.js';

const OWN = 0;
const ENEMY = 1;
const SEEN_BY_OWN = components.playerBit(OWN);

const person = (id: number, hiding?: { seenBy?: number }): Ent => ({
  id,
  components: { Settler: {}, Owner: { player: OWN }, ...(hiding === undefined ? {} : { Hiding: hiding }) },
});
/** One man hides, one wears the cloak and walks, one has none. */
const world = (tick: number) =>
  snapshotOf([person(1, { seenBy: SEEN_BY_OWN }), person(2, {}), person(3)], tick);

describe('the people hidden from the viewer', () => {
  it('are those whose hiding the viewer does not see through', () => {
    expect(createHiddenPeople(fixedViewerSeat(ENEMY))(world(0))).toEqual(new Set([1]));
    expect(createHiddenPeople(fixedViewerSeat(OWN))(world(0))).toEqual(new Set());
  });

  it('stay one set until somebody hides or shows himself', () => {
    const hidden = createHiddenPeople(fixedViewerSeat(ENEMY));
    const first = hidden(world(0));
    expect(hidden(world(1))).toBe(first);
    expect(hidden(snapshotOf([person(1, {})], 2))).toEqual(new Set());
  });

  it('follow a spectator who changes seats, and are nobody on the whole map', () => {
    const viewer = switchableViewerSeat(ENEMY);
    const hidden = createHiddenPeople(viewer);
    const snapshot = world(0);
    expect(hidden(snapshot)).toEqual(new Set([1]));
    viewer.watch(null);
    expect(hidden(snapshot)).toEqual(new Set());
  });
});

describe('the hidden people whose light the viewer may notice', () => {
  const HIDDEN = 1;
  const NODES_PER_TILE = 2;
  const NEAR = systems.HIDDEN_GLIMPSED_WITHIN_NODES / NODES_PER_TILE;
  const at = (id: number, player: number, x: number, extra: Record<string, unknown> = {}): Ent => ({
    id,
    components: {
      Settler: {},
      Owner: { player },
      Position: { x: fx.fromInt(x), y: fx.fromInt(0) },
      ...extra,
    },
  });
  const noticedBy = (...people: Ent[]): ReadonlySet<number> =>
    createGlimpsedPeople(fixedViewerSeat(OWN))(
      snapshotOf([at(HIDDEN, ENEMY, 0, { Hiding: { seenBy: 0 } }), ...people]),
      new Set([HIDDEN]),
    );

  it('are those one of his own people is near enough to, and no farther', () => {
    expect(noticedBy(at(2, OWN, NEAR))).toEqual(new Set([HIDDEN]));
    expect(noticedBy(at(2, OWN, NEAR + 1))).toEqual(new Set());
  });

  it('are not shown by somebody else, by the dead or by one inside a house', () => {
    expect(
      noticedBy(at(2, ENEMY, 1), at(3, OWN, 1, { Health: { hitpoints: 0 } }), at(4, OWN, 1, { Resting: {} })),
    ).toEqual(new Set());
  });

  it('stay one set while nobody comes or goes, and are nobody on the whole map', () => {
    const viewer = switchableViewerSeat(OWN);
    const glimpsed = createGlimpsedPeople(viewer);
    const world = (tick: number) => snapshotOf([at(HIDDEN, ENEMY, 0), at(2, OWN, 1)], tick);
    const hidden = new Set([HIDDEN]);
    const first = glimpsed(world(0), hidden);
    expect(first).toEqual(hidden);
    expect(glimpsed(world(1), hidden)).toBe(first);
    viewer.watch(null);
    expect(glimpsed(world(2), hidden)).toEqual(new Set());
  });
});
