// @vitest-environment jsdom

import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { JOB_CIVILIST, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import { ContentSet, PRAYER_SITE } from '@open-northland/data';
import type { KnowledgeContext } from '@open-northland/world-view/knowledge/context';
import { describe, expect, it } from 'vitest';
import { HOUSE, SMITH_JOB, VIKING } from '../../../../../../content/test/support/knowledge-content.js';
import { renderJob } from '../../../../../src/hud/dom/knowledge/entries/job.js';
import { createKnowledgeBase } from '../../../../../src/hud/knowledge/base.js';
import { nationContent } from '../../../../support/nation-content.js';

/** The nations' content with a priest in the smithy, which stands for the temple. */
function templeContent(): ContentSet {
  const content = nationContent();
  return ContentSet.parse({
    ...content,
    jobs: [...content.jobs, { typeId: JOB_PRIEST, id: 'priest', baseJob: JOB_CIVILIST }],
    buildings: content.buildings.map((house) =>
      house.typeId === HOUSE.smithy
        ? { ...house, prayerSite: PRAYER_SITE.temple, workers: [{ jobType: JOB_PRIEST, count: 3 }] }
        : house,
    ),
    tribes: content.tribes.map((tribe) => ({
      ...tribe,
      ...(tribe.permissions === undefined
        ? {}
        : { permissions: { ...tribe.permissions, job: [...tribe.permissions.job, JOB_PRIEST] } }),
      jobEnables: tribe.jobEnables.map((row) =>
        row.jobType === SMITH_JOB ? { ...row, jobType: JOB_PRIEST } : row,
      ),
    })),
  });
}

describe("the priest's card", () => {
  const base = createKnowledgeBase(templeContent());
  const cardFor = (tribe: number): HTMLElement => {
    const priest = base.jobById.get('priest');
    if (priest === undefined) throw new Error('fixture lacks the priest');
    const context = {
      base,
      art: {
        goodIcon: () => undefined,
        buildingThumb: () => false,
        animalPicture: () => false,
        motion: null,
      },
      settlement: null,
      tribe: () => tribe,
    } as unknown as KnowledgeContext;
    return renderJob(context, priest);
  };
  const duties = (tribe: number) =>
    [...cardFor(tribe).querySelectorAll('.kn-steps li > b')].map((who) => who.textContent);

  it('sets what every nation does apart from the work of one, whichever is picked', () => {
    expect(duties(VIKING)).toHaveLength(2);
    expect(duties(VIKING)).toEqual(duties(BYZANTINE));
    expect(duties(VIKING)[1]).toBe(`${base.tribes.find((t) => t.typeId === BYZANTINE)?.name}:`);
  });

  it('leads to the rites only for the nation that holds them', () => {
    expect(cardFor(BYZANTINE).querySelector('[data-go="article:rites"]')).not.toBeNull();
    expect(cardFor(VIKING).querySelector('[data-go="article:rites"]')).toBeNull();
    expect(cardFor(VIKING).querySelector('[data-go="article:religion"]')).not.toBeNull();
  });
});
