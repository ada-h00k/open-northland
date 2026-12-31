import type { ContentSet } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import type { UnlockKind, UnlockStatus } from '@open-northland/sim';
import { describe, expect, it, vi } from 'vitest';
import { GOOD, HOUSE, knowledgeContent, VIKING } from '../../../../content/test/support/knowledge-content.js';
import { statusText } from '../../../src/hud/knowledge/entry-format.js';
import { createKnowledgeSettlement, knowledgeStatusOf } from '../../../src/hud/knowledge/settlement.js';

const OPEN: UnlockStatus = {
  allowed: true,
  enabled: true,
  enablingJobs: [],
  requiredJobs: [],
  requiredGoods: [],
  requiredWorks: [],
};
const BANNED: UnlockStatus = { ...OPEN, allowed: false, enabled: false };
const LOCKED: UnlockStatus = {
  ...OPEN,
  enabled: false,
  requiredGoods: [{ good: GOOD.iron, jobs: [] }],
};

const content: ContentSet = knowledgeContent();
const SEAT = 2;

describe('the settlement Knowledge reads', () => {
  it('tells a map ban from a discovery still to make', () => {
    expect(knowledgeStatusOf(content, OPEN).kind).toBe('available');
    expect(knowledgeStatusOf(content, BANNED).kind).toBe('mapForbidden');
    expect(knowledgeStatusOf(content, LOCKED)).toEqual({
      kind: 'locked',
      missing: [messages().goods.iron],
      jobs: [],
      goods: [GOOD.iron],
      houses: [],
      lacksWorks: false,
    });
    expect(knowledgeStatusOf(content, { ...LOCKED, openedBy: [HOUSE.druid] })).toMatchObject({
      houses: [{ id: HOUSE.druid }],
    });
  });

  it('says a trade only other nations take up is not theirs, instead of naming nothing it waits on', () => {
    const status = knowledgeStatusOf(content, { ...OPEN, enabled: false, foreign: true });
    expect(statusText(status)).toBe(messages().hud.technologyForeign);
    expect(knowledgeStatusOf(content, { ...BANNED, foreign: true })).toEqual(status);
  });

  it('says when a house waits for the works of one person', () => {
    const works: UnlockStatus = {
      ...OPEN,
      enabled: false,
      requiredWorks: [{ jobs: [], current: 1, required: 2 }],
    };
    expect(knowledgeStatusOf(content, works)).toMatchObject({ kind: 'locked', lacksWorks: true });
  });

  it('never calls a tier a standing house may still rise to forbidden by the map', () => {
    const kept: UnlockStatus = { ...OPEN, allowed: false, upgradeOnly: true };
    expect(knowledgeStatusOf(content, kept).kind).toBe('available');
    expect(knowledgeStatusOf(content, { ...LOCKED, allowed: false, upgradeOnly: true }).kind).toBe('locked');
  });

  it('reads each status for its seat and tribe, once per refresh, and never asks in between', async () => {
    const unlockStatus = vi.fn(
      (kind: UnlockKind, typeId: number): Promise<UnlockStatus> =>
        Promise.resolve(kind === 'house' && typeId === HOUSE.druid ? BANNED : OPEN),
    );
    const settlement = createKnowledgeSettlement({
      content,
      tribe: VIKING,
      seat: () => SEAT,
      tribeOf: () => VIKING,
      unlockStatus,
      progressOf: () => () => null,
    });
    await settlement.refresh();
    const asked = unlockStatus.mock.calls.length;
    expect(unlockStatus).toHaveBeenCalledWith('house', HOUSE.druid, VIKING, SEAT);
    expect(settlement.status('building', HOUSE.druid).kind).toBe('mapForbidden');
    expect(settlement.status('job', 1).kind).toBe('available');
    expect(unlockStatus).toHaveBeenCalledTimes(asked);
  });

  it('reads a watched seat by its own people, and says which people it read', async () => {
    const OTHER_TRIBE = VIKING + 1;
    const unlockStatus = vi.fn(() => Promise.resolve(OPEN));
    const progressOf = vi.fn(() => () => null);
    const settlement = createKnowledgeSettlement({
      content,
      tribe: VIKING,
      seat: () => SEAT,
      tribeOf: () => OTHER_TRIBE,
      unlockStatus,
      progressOf,
    });
    expect(settlement.tribe).toBe(VIKING);
    await settlement.refresh();
    expect(settlement.tribe).toBe(OTHER_TRIBE);
    expect(unlockStatus).toHaveBeenCalledWith('house', HOUSE.druid, OTHER_TRIBE, SEAT);
    expect(progressOf).toHaveBeenCalledWith(SEAT, OTHER_TRIBE);
  });

  it('a watcher with no seat reads everything open', async () => {
    const unlockStatus = vi.fn(() => Promise.resolve(BANNED));
    const settlement = createKnowledgeSettlement({
      content,
      tribe: VIKING,
      seat: () => null,
      tribeOf: () => VIKING,
      unlockStatus,
      progressOf: () => () => null,
    });
    await settlement.refresh();
    expect(unlockStatus).not.toHaveBeenCalled();
    expect(settlement.status('building', HOUSE.druid).kind).toBe('available');
  });
});
