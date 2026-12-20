import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  carriesFree,
  childFoodExtraOf,
  experienceCurvePctOf,
  fightExperiencePctOf,
  houseOnAnyGround,
  huntCadaverPctOf,
  jobSightNodesOf,
  nationTraitsOf,
  productionBonusTenthsOf,
  soldierDrillLimitOf,
  soldierWalkDrainPctOf,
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
    goods: [],
    jobs: [],
    buildings: [],
    tribes: [
      { typeId: VIKING, id: 'viking', kind: 'civilization' },
      {
        typeId: EGYPT,
        id: 'egypt',
        kind: 'civilization',
        nation: {
          productionBonusTenths: { [CROCKERY]: 5 },
          workPacePct: [
            { jobType: BUILDER, pct: 125 },
            { jobType: COLLECTOR, pct: 150 },
            { jobType: COLLECTOR, pct: 125, goodTypes: [STONE, IRON] },
          ],
          carryFreeGoods: { [COLLECTOR]: [STONE, IRON] },
          experienceCurvePct: { [POTTER]: 200 },
          fightExperiencePct: 50,
          huntCadaverPct: 150,
          childFoodExtra: 1,
          soldierDrillLimit: 100,
          jobSightNodes: { [SCOUT]: 36 },
          soldierWalkDrainPct: 50,
          houseAnyGround: [WELL],
        },
      },
    ],
  });
}

describe('nation trait accessors', () => {
  const content = nationContent();

  it("read a nation's traits", () => {
    expect(nationTraitsOf(content, EGYPT)?.huntCadaverPct).toBe(150);
    expect(productionBonusTenthsOf(content, EGYPT, CROCKERY)).toBe(5);
    expect(productionBonusTenthsOf(content, EGYPT, WOOD)).toBe(0);
    expect(carriesFree(content, EGYPT, COLLECTOR, IRON)).toBe(true);
    expect(carriesFree(content, EGYPT, COLLECTOR, WOOD)).toBe(false);
    expect(carriesFree(content, EGYPT, BUILDER, IRON)).toBe(false);
    expect(experienceCurvePctOf(content, EGYPT, POTTER)).toBe(200);
    expect(experienceCurvePctOf(content, EGYPT, BUILDER)).toBe(100);
    expect(fightExperiencePctOf(content, EGYPT)).toBe(50);
    expect(huntCadaverPctOf(content, EGYPT)).toBe(150);
    expect(childFoodExtraOf(content, EGYPT)).toBe(1);
    expect(soldierDrillLimitOf(content, EGYPT)).toBe(100);
    expect(jobSightNodesOf(content, EGYPT, SCOUT)).toBe(36);
    expect(jobSightNodesOf(content, EGYPT, BUILDER)).toBeUndefined();
    expect(soldierWalkDrainPctOf(content, EGYPT)).toBe(50);
    expect(houseOnAnyGround(content, EGYPT, WELL)).toBe(true);
  });

  it('read a work pace by its good before the job-wide line, and a work on no good by the job-wide line', () => {
    expect(workPacePctOf(content, EGYPT, COLLECTOR, STONE)).toBe(125);
    expect(workPacePctOf(content, EGYPT, COLLECTOR, WOOD)).toBe(150);
    expect(workPacePctOf(content, EGYPT, COLLECTOR, undefined)).toBe(150);
    expect(workPacePctOf(content, EGYPT, BUILDER, undefined)).toBe(125);
    expect(workPacePctOf(content, EGYPT, POTTER, CROCKERY)).toBe(100);
  });

  it('give the neutral value for a tribe without traits', () => {
    expect(nationTraitsOf(content, VIKING)).toBeUndefined();
    expect(productionBonusTenthsOf(content, VIKING, CROCKERY)).toBe(0);
    expect(workPacePctOf(content, VIKING, COLLECTOR, STONE)).toBe(100);
    expect(carriesFree(content, VIKING, COLLECTOR, STONE)).toBe(false);
    expect(experienceCurvePctOf(content, VIKING, POTTER)).toBe(100);
    expect(fightExperiencePctOf(content, VIKING)).toBe(100);
    expect(huntCadaverPctOf(content, VIKING)).toBe(100);
    expect(childFoodExtraOf(content, VIKING)).toBe(0);
    expect(soldierDrillLimitOf(content, VIKING)).toBeUndefined();
    expect(jobSightNodesOf(content, VIKING, SCOUT)).toBeUndefined();
    expect(soldierWalkDrainPctOf(content, VIKING)).toBe(100);
    expect(houseOnAnyGround(content, VIKING, WELL)).toBe(false);
  });
});
