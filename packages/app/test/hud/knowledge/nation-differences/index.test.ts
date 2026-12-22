import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import { describe, expect, it } from 'vitest';
import { knowledgeContent, VIKING } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import {
  type NationDifference,
  nationDifferences,
  verdictOf,
} from '../../../../src/hud/knowledge/nation-differences/index.js';
import { nationContent } from '../../../support/nation-content.js';

const TRAIT_GROUPS = ['economy', 'soldiers'];

const HUNDREDTHS = 100;
const rounded = (amount: number | undefined): number =>
  Math.round((amount ?? Number.NaN) * HUNDREDTHS) / HUNDREDTHS;

/** Whom the row is about and its two numbers, without the wording. */
const numbersOf = (row: NationDifference, tribe: number): string => {
  const about = [row.holder, ...row.subjects].map((subject) => subject?.entry?.id ?? subject?.text);
  const names = about.filter((name) => name !== undefined);
  return [...names, rounded(row.standard.amount), '>', rounded(row.values.get(tribe)?.amount)].join(' ');
};

describe('the nations of the content', () => {
  it('have every trait stated beside the standard rule', () => {
    const rows = nationDifferences(createKnowledgeBase(nationContent())).filter((row) =>
      TRAIT_GROUPS.includes(row.group),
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
          "coin 1 > 1.5",
          "2 > 3",
          "100 > 50",
          "50 > 100",
          "38 0 > 75",
          "25 > 35",
        ],
        "egypt": [
          "collector stone iron gold 100 > 150",
          "7 100 > 125",
          "crockery 1 > 1.5",
          "collector stone iron gold 0.08 > 0",
          "carrier 1 > 2",
          "1 > 2",
        ],
        "frank": [
          "100 > 92",
          "0 > 10",
          "100 > 86",
          "armor_plate sword_short 1 > 1.5",
          "smith 100 > 200",
          "15 100 > 150",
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
          "collector wood 100 > 125",
          "mead 1 > 1.5",
          "collector wood 0.08 > 0",
          "100 > 200",
        ],
      }
    `);
  });

  it('share every rule when their content carries no trait', () => {
    const traits = nationDifferences(createKnowledgeBase(knowledgeContent())).filter((row) =>
      TRAIT_GROUPS.includes(row.group),
    );
    expect(traits).toEqual([]);
  });
});
