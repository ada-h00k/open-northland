import { components } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { knowledgeContent } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { FACTS, factText } from '../../../../src/hud/knowledge/facts/index.js';
import { CARRY_STEP_EXTRA_SECONDS } from '../../../../src/hud/knowledge/facts/work.js';
import { BYZANTINE_DRILL_POINTS, nationContent } from '../../../support/nation-content.js';

const OPTIONAL_FACT_NAMES = Object.keys(FACTS).filter((name) => FACTS[name]?.optional === true);

describe('nation facts', () => {
  it('read every bonus the nations carry', () => {
    const base = createKnowledgeBase(nationContent());
    const read = (name: string) => factText(name, base);
    expect({
      fish: read('nation.viking.fishPacePct'),
      wood: read('nation.viking.woodPacePct'),
      woodCarry: read('nation.viking.woodCarrySaved'),
      vikingFight: read('nation.viking.fightXpFactor'),
      vikingCombat: read('nation.viking.combatPct'),
      cadaver: read('nation.frank.cadaverPct'),
      slaughterLoss: read('nation.frank.slaughterLossPct'),
      workshopMax: read('nation.frank.workshopMaxPct'),
      workshopMaxBonus: read('nation.frank.workshopMaxBonusUnits'),
      frankChild: read('nation.frank.childFood'),
      drillLimit: read('nation.byzantine.drillLimit'),
      coinPoints: read('nation.byzantine.coinPoints'),
      byzantineFight: read('nation.byzantine.fightXpFactor'),
      rites: [
        'careTime',
        'carePct',
        'ageTime',
        'agePct',
        'graceCoin',
        'graceMax',
        'careCost100',
        'ageCost300',
      ].map((name) => read(`nation.byzantine.${name}`)),
      scout: read('nation.saracen.scoutSight'),
      march: read('nation.saracen.soldierWalkDrainPct'),
      saracenWell: read('nation.saracen.wellAnyGround') !== undefined,
      egyptWell: read('nation.egypt.wellAnyGround') !== undefined,
      build: read('nation.egypt.buildPacePct'),
      gold: read('nation.egypt.goldPacePct'),
    }).toEqual({
      fish: '25',
      wood: '25',
      woodCarry: factText('step.carryExtra', base),
      vikingFight: '2',
      vikingCombat: '0',
      cadaver: '50',
      slaughterLoss: '40',
      workshopMax: '125',
      workshopMaxBonus: '1,8',
      frankChild: String(components.CHILD_FOOD_UNITS + 1),
      drillLimit: '100',
      coinPoints: String(BYZANTINE_DRILL_POINTS),
      byzantineFight: '0,5',
      rites: [expect.any(String), '10', expect.any(String), '50', '50', '2500', '400', '1220'],
      scout: '36',
      march: '50',
      saracenWell: true,
      egyptWell: false,
      build: '25',
      gold: '50',
    });
    expect(CARRY_STEP_EXTRA_SECONDS).toBeGreaterThan(0);
  });

  it('read nothing for nations without traits, so their article blocks hide', () => {
    const base = createKnowledgeBase(knowledgeContent());
    expect(OPTIONAL_FACT_NAMES.filter((name) => factText(name, base) !== undefined)).toEqual([]);
  });
});
