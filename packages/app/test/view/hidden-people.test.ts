import { components } from '@open-northland/sim';
import { fixedViewerSeat, switchableViewerSeat } from '@open-northland/world/game/viewer-seat';
import { describe, expect, it } from 'vitest';
import { type Ent, snapshotOf } from '../../../world/test/support/snapshot.js';
import { createHiddenPeople } from '../../src/view/hidden-people.js';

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
