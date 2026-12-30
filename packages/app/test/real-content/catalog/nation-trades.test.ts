import { JOB_BREEDER, JOB_BREWER, JOB_DRUID, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import type { ContentSet } from '@open-northland/data';
import { Simulation } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { tradesMaking } from '../../../src/hud/knowledge/chains.js';
import { schoolGroups } from '../../../src/view/unit-controls/panels/school-dialog.js';
import { hasRealIr, loadContentUnderTest } from '../helpers.js';

const SEAT = 0;

const tribeOf = (content: ContentSet, id: string): number => {
  const tribe = content.tribes.find((row) => row.id === id);
  if (tribe === undefined) throw new Error(`no tribe ${id}`);
  return tribe.typeId;
};

/** What the school offers a nation's `job`: the trade itself as `job`, else its methods by good slug. */
const coursesOf = (content: ContentSet, tribe: number, job: number): string[] => {
  const slugs = new Map(content.goods.map((good) => [good.typeId, good.id]));
  const group = schoolGroups(content, tribe).find((row) => row.jobType === job);
  return (group?.courses ?? []).map((course) =>
    course.target === 'job' ? 'job' : (slugs.get(course.typeId) ?? `${course.typeId}`),
  );
};

describe.runIf(hasRealIr())('what each nation’s people may take up', () => {
  it('teaches the Saracen breeder and the Egyptian priest their trade alone, and no druid the wrath of Set', async () => {
    const { real } = await loadContentUnderTest();
    const egypt = tribeOf(real, 'egypt');
    expect(coursesOf(real, tribeOf(real, 'saracen'), JOB_BREEDER)).toEqual(['job']);
    expect(coursesOf(real, tribeOf(real, 'viking'), JOB_BREEDER)).toEqual(['job', 'cattle', 'sheep']);
    expect(coursesOf(real, egypt, JOB_PRIEST)).toEqual(['job']);
    expect(coursesOf(real, egypt, JOB_DRUID)).toContain('balm_heal');
    expect(coursesOf(real, egypt, JOB_DRUID)).not.toContain('wrath_of_set');
  });

  it('names only the priest as the maker of the wrath of Set, which a druid discovers', async () => {
    const { real } = await loadContentUnderTest();
    const wrath = real.goods.find((good) => good.id === 'wrath_of_set');
    if (wrath === undefined) throw new Error('no wrath of Set');
    const base = createKnowledgeBase(real);
    expect(tradesMaking(base, wrath.typeId).map((trade) => trade.jobType)).toEqual([JOB_PRIEST]);
  });

  it('opens the brewer at the start to nobody, and never to the nations that dry spices', async () => {
    const { real } = await loadContentUnderTest();
    const sim = new Simulation({ seed: 1, content: real });
    const open = (id: string): boolean =>
      sim.unlockStatus('job', JOB_BREWER, tribeOf(real, id), SEAT).enabled;
    expect(['viking', 'frank', 'byzantine', 'saracen', 'egypt'].filter(open)).toEqual([]);
    sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    sim.step();
    expect(['viking', 'frank', 'byzantine', 'saracen', 'egypt'].filter(open)).toEqual([
      'viking',
      'frank',
      'byzantine',
    ]);
  });
});
