import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import { JOB_COLLECTOR } from '@open-northland/content/catalog/jobs';
import type { NationTraits } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { knowledgeContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { PRACTISED_LEARNING_TIMES } from '../../../../src/hud/experience-gain.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import {
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/index.js';
import { nationContent, SLOW_COUPLE_TICKS } from '../../../support/nation-content.js';

const TRAIT_GROUPS = ['economy', 'experience', 'soldiers'];
/** A house's own hit points tell nations apart without any trait. */
const GROUPS_WITH_HOUSES = [...TRAIT_GROUPS, 'buildings'];

const HUNDREDTHS = 100;
const rounded = (amount: number | undefined): number =>
  Math.round((amount ?? Number.NaN) * HUNDREDTHS) / HUNDREDTHS;

/** The rule by its catalog key, whom it is about, its two numbers and which way the nation leans. */
const numbersOf = (row: NationDifference, tribe: number): string => {
  const { nation } = messages().knowledge.entry;
  const aspects = Object.entries(nation.aspects);
  const rule = Object.entries(nation.rows).find(([, text]) => text === row.label)?.[0] ?? row.label;
  const about = [row.holder, ...row.subjects].map(
    (subject) =>
      subject?.entry?.id ?? aspects.find(([, text]) => text === subject?.text)?.[0] ?? subject?.text,
  );
  const names = about.filter((name) => name !== undefined);
  const own = row.values.get(tribe);
  const numbers = [rounded(row.standard.amount), '>', rounded(own?.amount), verdictOf(row, tribe)];
  const more = own?.extra === undefined ? [] : ['and more'];
  return [`${rule}:`, ...names, ...numbers, ...more].join(' ');
};

describe('the nations of the content', () => {
  it('have every trait stated beside the standard rule', () => {
    const rows = nationDifferences(createKnowledgeBase(nationContent())).filter((row) =>
      GROUPS_WITH_HOUSES.includes(row.group),
    );
    const of = (tribe: number) =>
      rows.filter((row) => verdictOf(row, tribe) !== 'same').map((row) => numbersOf(row, tribe));
    const { CIVILIAN_VISION_NODES, COIN_DRILL_LIMIT } = systems;
    const { hunger, sleep } = messages().hud;
    const slowCouple = `childTime: ${systems.makeLoveDuration(nationContent(), VIKING)} > ${SLOW_COUPLE_TICKS} worse`;
    expect({
      viking: of(VIKING),
      frank: of(FRANK),
      byzantine: of(BYZANTINE),
      saracen: of(SARACEN),
      egypt: of(EGYPTIAN),
    }).toEqual({
      viking: [
        'workPace: 22 100 > 125 better',
        'workPace: collector wood 100 > 125 better and more',
        'experience: fight 100 > 200 better',
      ],
      frank: [
        'damageTaken: Bez pancerza Tunika armor_leather 100 > 92 better',
        'damageTaken: armor_chain armor_plate 100 > 92 better',
        'arrowBlock: 0 > 10 better',
        'marchPace: 100 > 86 worse',
        'fullExperience: workshops smith 100 > 125 better',
        'huntYield: 100 > 150 better',
        'slaughterYield: 16 100 > 60 worse',
        slowCouple,
        `fightFatigue: ${hunger} 1.08 > 5.4 worse`,
        `fightFatigue: ${sleep} 0 > 5.4 worse`,
      ],
      byzantine: [
        'experience: fight 100 > 50 worse',
        `drillLimit: ${COIN_DRILL_LIMIT} > 100 better`,
        `practice: 38 1 > ${PRACTISED_LEARNING_TIMES} better`,
        'experience: drill 25 > 35 better',
      ],
      // The thin content has no scout trade, so job 27 sees as far as any civilian without the trait.
      saracen: [
        'damageTaken: armor_chain armor_plate 100 > 110 worse',
        'marchPace: 100 > 120 better',
        `sight: 27 ${CIVILIAN_VISION_NODES} > 31 better`,
        'ground: work_well_00 0 > 1 better',
        'mixedHerd: 16 0 > 1 better',
      ],
      egypt: [
        'workPace: collector stone iron gold 100 > 150 better and more',
        'workPace: 7 100 > 125 better',
        'carryUnits: 7 1 > 2 better',
      ],
    });
  });

  it('have a load carried free told by the work it goes with, and alone where no pace row names the good', () => {
    const content = nationContent();
    const withPace = (workPacePct: NationTraits['workPacePct']): typeof content => ({
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === VIKING && tribe.nation !== undefined
          ? { ...tribe, nation: { ...tribe.nation, workPacePct } }
          : tribe,
      ),
    });
    const usualPace = withPace([]);
    const collecting = (set: typeof content) =>
      nationDifferences(createKnowledgeBase(set))
        .filter((row) => row.subjects.some((subject) => subject.entry?.id === 'wood'))
        .map((row) => numbersOf(row, VIKING));
    expect(collecting(content)).toEqual(['workPace: collector wood 100 > 125 better and more']);
    expect(collecting(usualPace)).toEqual(['loadPenalty: collector wood 0.08 > 0 better']);
    const anyGood = withPace([{ jobType: JOB_COLLECTOR, pct: 125, goodTypes: [] }]);
    expect(collecting(anyGood)).toEqual(['loadPenalty: collector wood 0.08 > 0 better']);
  });

  it('share every rule when their content carries no trait', () => {
    const traits = nationDifferences(createKnowledgeBase(knowledgeContent())).filter((row) =>
      TRAIT_GROUPS.includes(row.group),
    );
    expect(traits).toEqual([]);
  });
});
