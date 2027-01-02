import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  carriesFree,
  carriesPairs,
  experienceMaxPctOf,
  fightExperiencePctOf,
  houseOnAnyGround,
  huntCadaverPctOf,
  jobSightNodesOf,
  slaughterYieldPctOf,
  soldierDrillLimitOf,
  workPacePctOf,
} from '../../../../src/systems/readviews/index.js';
import { TEST_MANIFEST } from '../../../fixtures/content.js';

const VIKING = 1;
const EGYPT = 7;
const BUILDER = 7;
const COLLECTOR = 8;
const POTTER = 11;
const SCOUT = 27;
const STONE = 3;
const WOOD = 5;
const IRON = 6;
const CROCKERY = 28;
const WELL = 10;

function nationContent(): ContentSet {
  return parseContentSet({
    manifest: TEST_MANIFEST,
    goods: [STONE, WOOD, IRON, CROCKERY].map((typeId) => ({ typeId, id: `good_${typeId}` })),
    jobs: [BUILDER, COLLECTOR, POTTER, SCOUT].map((typeId) => ({ typeId, id: `job_${typeId}` })),
    buildings: [{ typeId: WELL, id: 'well', kind: 'workplace' }],
    tribes: [
      { typeId: VIKING, id: 'viking', kind: 'civilization' },
      {
        typeId: EGYPT,
        id: 'egypt',
        kind: 'civilization',
        nation: {
          workPacePct: [
            { jobType: BUILDER, pct: 125 },
            { jobType: COLLECTOR, pct: 150 },
            { jobType: COLLECTOR, pct: 125, goodTypes: [STONE, IRON] },
          ],
          carryFreeGoods: { [COLLECTOR]: [STONE, IRON] },
          carryPairs: [BUILDER],
          experienceMaxPct: { [POTTER]: 125 },
          fightExperiencePct: 50,
          huntCadaverPct: 150,
          slaughterYieldPct: 60,
          soldierDrillLimit: 100,
          jobSightNodes: { [SCOUT]: 36 },
          houseAnyGround: [WELL],
        },
      },
    ],
  });
}

describe('nation trait accessors', () => {
  const content = nationContent();

  it('read a work pace by its good before the job-wide line, and a work on no good by the job-wide line', () => {
    expect(workPacePctOf(content, EGYPT, COLLECTOR, STONE)).toBe(125);
    expect(workPacePctOf(content, EGYPT, COLLECTOR, WOOD)).toBe(150);
    expect(workPacePctOf(content, EGYPT, COLLECTOR, undefined)).toBe(150);
    expect(workPacePctOf(content, EGYPT, BUILDER, undefined)).toBe(125);
    expect(workPacePctOf(content, EGYPT, POTTER, CROCKERY)).toBe(100);
  });

  it('give the neutral value for a tribe without traits', () => {
    expect(workPacePctOf(content, VIKING, COLLECTOR, STONE)).toBe(100);
    expect(carriesFree(content, VIKING, COLLECTOR, STONE)).toBe(false);
    expect(carriesPairs(content, VIKING, BUILDER)).toBe(false);
    expect(experienceMaxPctOf(content, VIKING, POTTER)).toBe(100);
    expect(fightExperiencePctOf(content, VIKING)).toBe(100);
    expect(huntCadaverPctOf(content, VIKING)).toBe(100);
    expect(slaughterYieldPctOf(content, VIKING)).toBe(100);
    expect(soldierDrillLimitOf(content, VIKING)).toBeUndefined();
    expect(jobSightNodesOf(content, VIKING, SCOUT)).toBeUndefined();
    expect(houseOnAnyGround(content, VIKING, WELL)).toBe(false);
  });
});
