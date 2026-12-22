import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import { messages } from '@open-northland/i18n';
import { describe, expect, it } from 'vitest';
import { knowledgeContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import {
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/index.js';
import { nationContent } from '../../../support/nation-content.js';

const TRAIT_GROUPS = ['economy', 'experience', 'soldiers'];
/** A house's own hit points tell nations apart without any trait. */
const GROUPS_WITH_HOUSES = [...TRAIT_GROUPS, 'buildings'];

const HUNDREDTHS = 100;
const rounded = (amount: number | undefined): number =>
  Math.round((amount ?? Number.NaN) * HUNDREDTHS) / HUNDREDTHS;

/** Whom the row is about and its two numbers, without the wording. */
const numbersOf = (row: NationDifference, tribe: number): string => {
  const aspects = Object.entries(messages().knowledge.entry.nation.aspects);
  const about = [row.holder, ...row.subjects].map(
    (subject) =>
      subject?.entry?.id ?? aspects.find(([, text]) => text === subject?.text)?.[0] ?? subject?.text,
  );
  const names = about.filter((name) => name !== undefined);
  const own = row.values.get(tribe);
  const numbers = [...names, rounded(row.standard.amount), '>', rounded(own?.amount)];
  return [...numbers, ...(own?.extra === undefined ? [] : ['and more'])].join(' ');
};

describe('the nations of the content', () => {
  it('have every trait stated beside the standard rule', () => {
    const rows = nationDifferences(createKnowledgeBase(nationContent())).filter((row) =>
      GROUPS_WITH_HOUSES.includes(row.group),
    );
    const of = (tribe: number) =>
      rows.filter((row) => verdictOf(row, tribe) !== 'same').map((row) => numbersOf(row, tribe));
    expect({
      viking: of(VIKING),
      frank: of(FRANK),
      byzantine: of(BYZANTINE),
      saracen: of(SARACEN),
      egypt: of(EGYPTIAN),
    }).toMatchInlineSnapshot(`
      {
        "byzantine": [
          "coin 100 > 150",
          "2 > 3",
          "fight 100 > 50",
          "50 > 100",
          "38 0 > 75",
          "drill 25 > 35",
        ],
        "egypt": [
          "collector stone iron gold 100 > 150 and more",
          "7 100 > 125",
          "crockery 100 > 150",
          "carrier buildMaterial 1 > 2",
        ],
        "frank": [
          "100 > 92",
          "0 > 10",
          "100 > 86",
          "armor_plate sword_short 100 > 150",
          "workshops smith 100 > 200",
          "100 > 150",
          "2 > 3",
          "0 > 5.4",
        ],
        "saracen": [
          "100 > 50",
          "27 15 > 36",
          "work_well_00 0 > 1",
          "100 > 50",
          "16 0 > 1",
        ],
        "viking": [
          "22 100 > 125",
          "collector wood 100 > 125 and more",
          "mead 100 > 150",
          "fight 100 > 200",
        ],
      }
    `);
  });

  it('have a load carried free told by the work it goes with, and alone where the pace is the usual', () => {
    const content = nationContent();
    const usualPace = {
      ...content,
      tribes: content.tribes.map((tribe) =>
        tribe.typeId === VIKING && tribe.nation !== undefined
          ? { ...tribe, nation: { ...tribe.nation, workPacePct: [] } }
          : tribe,
      ),
    };
    const collecting = (set: typeof content) =>
      nationDifferences(createKnowledgeBase(set))
        .filter((row) => row.subjects.some((subject) => subject.entry?.id === 'wood'))
        .map((row) => numbersOf(row, VIKING));
    expect(collecting(content)).toEqual(['collector wood 100 > 125 and more']);
    expect(collecting(usualPace)).toEqual(['collector wood 0.08 > 0']);
  });

  it('share every rule when their content carries no trait', () => {
    const traits = nationDifferences(createKnowledgeBase(knowledgeContent())).filter((row) =>
      TRAIT_GROUPS.includes(row.group),
    );
    expect(traits).toEqual([]);
  });
});
