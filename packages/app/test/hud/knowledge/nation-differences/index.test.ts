import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import {
  JOB_BREEDER,
  JOB_BUILDER,
  JOB_COLLECTOR,
  JOB_FISHER,
  JOB_SCOUT,
} from '@open-northland/content/catalog/jobs';
import { type ContentSet, NationTraits, SoldierTraits, type TribeType } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { components, systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { HOUSE, knowledgeContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { PRACTISED_LEARNING_TIMES } from '../../../../src/hud/experience-gain.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import {
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/index.js';
import {
  BYZANTINE_DRILL_POINTS,
  COMMON_DRILL_POINTS,
  nationContent,
  SLOW_COUPLE_TICKS,
  SWORD_DRAIN_PCT,
  VIKING_SWORD_DRAIN_PCT,
} from '../../../support/nation-content.js';

const TRAIT_GROUPS = ['economy', 'experience', 'soldiers'];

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

const NATIONS = [
  ['viking', VIKING],
  ['frank', FRANK],
  ['byzantine', BYZANTINE],
  ['saracen', SARACEN],
  ['egypt', EGYPTIAN],
] as const;

type Rule = keyof ReturnType<typeof messages>['knowledge']['entry']['nation']['rows'];

/** The rows of `rules` in the fixture's content, under each nation that departs from the standard. */
function departures(...rules: readonly Rule[]): Record<string, readonly string[]> {
  const { rows: labels } = messages().knowledge.entry.nation;
  const wanted = rules.map((rule) => labels[rule]);
  const rows = nationDifferences(createKnowledgeBase(nationContent())).filter(
    (row) => TRAIT_GROUPS.includes(row.group) && wanted.includes(row.label),
  );
  return Object.fromEntries(
    NATIONS.flatMap(([name, tribe]) => {
      const own = rows.filter((row) => verdictOf(row, tribe) !== 'same');
      return own.length === 0 ? [] : [[name, own.map((row) => numbersOf(row, tribe))]];
    }),
  );
}

/** The fixture's content with `traits` in place of each tribe's own. */
function withTraits(traits: (tribe: TribeType) => Pick<TribeType, 'nation' | 'soldier'>): ContentSet {
  const content = nationContent();
  return { ...content, tribes: content.tribes.map((tribe) => ({ ...tribe, ...traits(tribe) })) };
}

describe('the nations of the content', () => {
  it('have a row for every trait the schema knows, each by itself', () => {
    const rowsOf = (content: ContentSet) => nationDifferences(createKnowledgeBase(content)).length;
    const without = rowsOf(withTraits(() => ({ nation: undefined, soldier: undefined })));
    const nationKeys = Object.keys(NationTraits.shape) as (keyof NationTraits)[];
    const soldierKeys = Object.keys(SoldierTraits.shape) as (keyof SoldierTraits)[];
    const untold = [
      ...nationKeys.filter((key) => {
        const only = withTraits(({ nation }) => ({
          nation: NationTraits.parse({ [key]: nation?.[key] }),
          soldier: undefined,
        }));
        return rowsOf(only) <= without;
      }),
      ...soldierKeys.filter((key) => {
        const only = withTraits(({ soldier }) => ({
          nation: undefined,
          soldier: SoldierTraits.parse({ [key]: soldier?.[key] }),
        }));
        return rowsOf(only) <= without;
      }),
    ];
    expect(untold, 'a trait with no row, or one the fixture gives no nation').toEqual([]);
  });

  it('tell the pace of a trade, goods of one pace in one row', () => {
    expect(departures('workPace')).toEqual({
      viking: [
        `workPace: ${JOB_FISHER} 100 > 140 better`,
        'workPace: collector wood 100 > 160 better and more',
      ],
      egypt: [
        'workPace: collector stone iron gold 100 > 180 better and more',
        `workPace: ${JOB_BUILDER} 100 > 130 better`,
      ],
    });
  });

  it('tell how a nation gains experience and how far', () => {
    expect(departures('experience', 'fullExperience', 'drillLimit', 'practice')).toEqual({
      viking: ['experience: fight 100 > 300 better'],
      frank: ['fullExperience: workshops smith 100 > 140 better'],
      byzantine: [
        'experience: fight 100 > 40 worse',
        `drillLimit: ${systems.COIN_DRILL_LIMIT} > 80 better`,
        `practice: ${HOUSE.school} 1 > ${PRACTISED_LEARNING_TIMES} better`,
        `experience: drill ${COMMON_DRILL_POINTS} > ${BYZANTINE_DRILL_POINTS} better`,
      ],
    });
  });

  it('tell the damage a soldier takes by what he wears, and the arrows he blocks', () => {
    expect(departures('damageTaken', 'arrowBlock')).toEqual({
      frank: [
        'damageTaken: Bez pancerza Tunika armor_leather 100 > 70 better',
        'damageTaken: armor_chain armor_plate 100 > 70 better',
        'arrowBlock: 0 > 30 better',
      ],
      saracen: ['damageTaken: armor_chain armor_plate 100 > 130 worse'],
    });
  });

  it('tell which soldiers march slower than the others and which faster', () => {
    expect(departures('marchPace')).toEqual({
      frank: [expect.stringMatching(/ worse$/)],
      saracen: [expect.stringMatching(/ better$/)],
    });
  });

  it('tell what a hunt and a slaughter yield', () => {
    expect(departures('huntYield', 'slaughterYield')).toEqual({
      frank: ['huntYield: 100 > 170 better', `slaughterYield: ${JOB_BREEDER} 100 > 20 worse`],
    });
  });

  it('tell how far a trade sees', () => {
    // The thin content has no scout trade, so its job sees as far as any civilian without the trait.
    expect(departures('sight')).toEqual({
      saracen: [`sight: ${JOB_SCOUT} ${systems.CIVILIAN_VISION_NODES} > 50 better`],
    });
  });

  it('tell the units a trade carries', () => {
    expect(departures('carryUnits')).toEqual({
      egypt: [`carryUnits: ${JOB_BUILDER} ${components.CARRY_CAPACITY} > ${systems.PAIR_UNITS} better`],
    });
  });

  it('tell the species a farm keeps together', () => {
    expect(departures('mixedHerd')).toEqual({ saracen: [`mixedHerd: ${JOB_BREEDER} 0 > 1 better`] });
  });

  it("tell what only a nation's own clips set", () => {
    const { hunger, sleep } = messages().hud;
    const usual = systems.makeLoveDuration(nationContent(), VIKING);
    const lighter = VIKING_SWORD_DRAIN_PCT;
    expect(departures('childTime', 'fightFatigue')).toEqual({
      frank: [
        `childTime: ${usual} > ${SLOW_COUPLE_TICKS} worse`,
        `fightFatigue: ${hunger} ${lighter.hunger} > ${SWORD_DRAIN_PCT} worse`,
        `fightFatigue: ${sleep} ${lighter.rest} > ${SWORD_DRAIN_PCT} worse`,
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
    expect(collecting(content)).toEqual(['workPace: collector wood 100 > 160 better and more']);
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
