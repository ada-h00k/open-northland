import { formatNumber } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { knowledgeContent } from '../../../../../content/test/support/knowledge-content.js';
import { createKnowledgeBase } from '../../../../src/hud/knowledge/base.js';
import { FACTS, factText } from '../../../../src/hud/knowledge/facts/index.js';
import {
  BYZANTINE_DRILL_POINTS,
  nationContent,
  VIKING_SWORD_DRAIN_PCT,
} from '../../../support/nation-content.js';

const OPTIONAL_FACT_NAMES = Object.keys(FACTS).filter((name) => FACTS[name]?.optional === true);

/** What each named fact reads in the fixture's content. */
function facts<Name extends string>(...names: readonly Name[]): Record<Name, string | undefined> {
  const base = createKnowledgeBase(nationContent());
  return Object.fromEntries(names.map((name) => [name, factText(`nation.${name}`, base)])) as Record<
    Name,
    string | undefined
  >;
}

describe('nation facts', () => {
  it('read how much faster a nation works, on the goods its line names', () => {
    expect(
      facts('viking.fishPacePct', 'viking.woodPacePct', 'egypt.buildPacePct', 'egypt.goldPacePct'),
    ).toEqual({
      'viking.fishPacePct': '40',
      'viking.woodPacePct': '60',
      'egypt.buildPacePct': '30',
      'egypt.goldPacePct': '80',
    });
  });

  it('read what a free load saves a step, and the pair a builder takes', () => {
    const saved = factText('step.carryExtra', createKnowledgeBase(nationContent()));
    expect(saved).toBeDefined();
    expect(facts('viking.woodCarrySaved', 'egypt.stoneCarrySaved', 'egypt.builderPair')).toEqual({
      'viking.woodCarrySaved': saved,
      'egypt.stoneCarrySaved': saved,
      'egypt.builderPair': String(systems.PAIR_UNITS),
    });
  });

  it('read how a nation gains experience and how far', () => {
    expect(
      facts(
        'viking.fightXpFactor',
        'byzantine.fightXpFactor',
        'byzantine.drillLimit',
        'byzantine.coinPoints',
        'frank.workshopMaxPct',
        'frank.workshopLessonPct',
        'frank.workshopMaxBonusUnits',
      ),
    ).toEqual({
      'viking.fightXpFactor': '3',
      'byzantine.fightXpFactor': '0,4',
      'byzantine.drillLimit': '80',
      'byzantine.coinPoints': String(BYZANTINE_DRILL_POINTS),
      'frank.workshopMaxPct': '140',
      'frank.workshopLessonPct': '40',
      'frank.workshopMaxBonusUnits': formatNumber(1.4 * (systems.MASTERY_BONUS_TENTHS / 10), 1),
    });
  });

  it('read what a hunt adds and a slaughter loses', () => {
    expect(facts('frank.cadaverPct', 'frank.slaughterLossPct')).toEqual({
      'frank.cadaverPct': '70',
      'frank.slaughterLossPct': '80',
    });
  });

  it('read how far a scout sees, unpractised and practised', () => {
    expect(facts('saracen.scoutSight', 'saracen.scoutSightFull')).toEqual({
      'saracen.scoutSight': '50',
      'saracen.scoutSightFull': String(50 + systems.SCOUT_SIGHT_AT_FULL_NODES),
    });
  });

  it('read what a minute of a lighter fight takes of each bar, the passing time included', () => {
    const { hunger, fatigue } = systems.NEED_DRAIN_PCT_PER_MINUTE;
    expect(facts('viking.combatPct', 'viking.combatStaminaPct')).toEqual({
      'viking.combatPct': String(VIKING_SWORD_DRAIN_PCT.hunger + hunger),
      'viking.combatStaminaPct': String(VIKING_SWORD_DRAIN_PCT.rest + fatigue),
    });
  });

  it('read the rites off their record, each at its own cost', () => {
    expect(
      facts(
        'byzantine.carePct',
        'byzantine.agePct',
        'byzantine.graceCoin',
        'byzantine.graceMax',
        'byzantine.careCost100',
        'byzantine.ageCost300',
      ),
    ).toEqual({
      'byzantine.carePct': '20',
      'byzantine.agePct': '30',
      'byzantine.graceCoin': '40',
      'byzantine.graceMax': '3000',
      'byzantine.careCost100': String(systems.riteCost(50, 3000, 100)),
      'byzantine.ageCost300': String(systems.riteCost(80, 3000, 300)),
    });
  });

  it('read the well off grass only for the nation that may place it there', () => {
    const wells = facts('saracen.wellAnyGround', 'egypt.wellAnyGround');
    expect(wells['saracen.wellAnyGround']).toBeDefined();
    expect(wells['egypt.wellAnyGround']).toBeUndefined();
  });

  it('read nothing for nations without traits, so their article blocks hide', () => {
    const base = createKnowledgeBase(knowledgeContent());
    expect(OPTIONAL_FACT_NAMES.filter((name) => factText(name, base) !== undefined)).toEqual([]);
  });
});
