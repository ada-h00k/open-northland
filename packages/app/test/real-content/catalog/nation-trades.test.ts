import {
  JOB_BAKER,
  JOB_BREEDER,
  JOB_BREWER,
  JOB_COLLECTOR,
  JOB_DRUID,
  JOB_DRYER,
  JOB_FARMER,
  JOB_HERBALIST,
  JOB_MASON,
  JOB_MILLER,
  JOB_POTTER,
  JOB_PRIEST,
} from '@open-northland/content/catalog/jobs';
import type { ContentSet } from '@open-northland/data';
import { Simulation, systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { createKnowledgeBase } from '../../../src/hud/knowledge/base.js';
import { tradesMaking } from '../../../src/hud/knowledge/chains.js';
import { schoolGroups } from '../../../src/view/unit-controls/panels/school-dialog.js';
import { hasRealIr, loadContentUnderTest, uniformMap } from '../helpers.js';

const SEAT = 0;
const MAP_CELLS = 16;
/** The herbalist's works that open the brewer, `needforjob 21 10 54`. */
const WORKS_TO_BREW = 10;
/** More works than any trade or good on the way to a brewery asks. */
const MANY_WORKS = 100;
/** The trades that build a brewery beside the brewer and the herbalist. */
const BUILDING_TRADES = [JOB_COLLECTOR, JOB_FARMER, JOB_MASON, JOB_POTTER];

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

/** What a seat has open of `trade`, its `house` and the hive once people of these trades have done these works. */
const openedBy = (
  content: ContentSet,
  tribe: number,
  works: ReadonlyMap<number, number>,
  trade: number,
  house: string,
): { trade: boolean; house: boolean; hive: boolean } => {
  const sim = new Simulation({ seed: 1, content, map: uniformMap(MAP_CELLS) });
  let x = 2;
  for (const [jobType, done] of works) {
    const experience = content.jobExperience
      .filter((track) => track.jobType === jobType)
      .map((track): [number, number] => [track.typeId, done * systems.EXPERIENCE_XP_PER_WORK]);
    sim.enqueueSetup({ kind: 'spawnSettler', x, y: 2, tribe, jobType, owner: SEAT, experience });
    x += 2;
  }
  sim.step();
  sim.step();
  const houseOpen = (id: string): boolean => {
    const type = content.buildings.find((row) => row.id === id);
    if (type === undefined) throw new Error(`no house ${id}`);
    return sim.unlockStatus('house', type.typeId, tribe, SEAT).enabled;
  };
  return {
    trade: sim.unlockStatus('job', trade, tribe, SEAT).enabled,
    house: houseOpen(house),
    hive: houseOpen('work_hive_00'),
  };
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

  it.each([
    ['viking', JOB_BREWER, 'work_brewery'],
    ['frank', JOB_BREWER, 'work_brewery'],
    ['byzantine', JOB_BREWER, 'work_brewery'],
    ['saracen', JOB_DRYER, 'work_drying_house'],
    ['egypt', JOB_DRYER, 'work_drying_house'],
  ])(
    'opens the %s trade %i, its %s and the hive to the herbalist and not to the baker',
    async (id, trade, house) => {
      const { content } = (await loadContentUnderTest()).merge;
      const tribe = tribeOf(content, id);
      const others = BUILDING_TRADES.map((job): [number, number] => [job, MANY_WORKS]);
      const settlement = (herbalist: number, more: [number, number][] = []) =>
        openedBy(content, tribe, new Map([...others, [JOB_HERBALIST, herbalist], ...more]), trade, house);
      expect(settlement(WORKS_TO_BREW)).toEqual({ trade: true, house: true, hive: true });
      expect(settlement(WORKS_TO_BREW - 1)).toEqual({ trade: false, house: false, hive: false });
      expect(
        settlement(0, [
          [JOB_MILLER, MANY_WORKS],
          [JOB_BAKER, MANY_WORKS],
        ]),
      ).toEqual({ trade: false, house: false, hive: true });
    },
  );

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
