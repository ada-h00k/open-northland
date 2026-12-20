import { GOOD_BOW_SHORT, GOOD_SHOES, GOOD_SWORD_SHORT } from '@open-northland/content/catalog/ids/index';
import { JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { type EntitySnapshot, ONE, systems } from '@open-northland/sim';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeEffects } from '../../../../src/hud/details-panel/model/active-effects.js';
import { sandboxCtx } from '../../../support/sandbox.js';

/** A relief of 40% whose last eased drain pass is tick 119: 120 passes, ten seconds, from tick 0. */
const RELIEF = { reliefPct: 40, reliefUntil: 119 } as const;
const RELIEF_SECONDS = 10;
/** Half the personal fight counter: 61% of a bowman's shots fly true rested, 46% with no Stamina left. */
const HALF_FIGHT = 50;

/** A soldier with `weapon` in hand, Stamina at `fatigue` (a deficit), and `extra` components or needs
 *  record fields. */
function soldier(
  weapon: number,
  fatigue: number,
  needs: Record<string, unknown> = {},
  extra: Record<string, unknown> = {},
): EntitySnapshot {
  return {
    id: 1,
    components: {
      Settler: { tribe: 1, jobType: JOB_SOLDIER },
      Equipment: { weapon: { goodType: weapon, degreeOfUse: 0 } },
      SettlerProgress: {
        experience: [[systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, systems.fightUnitsOfPoints(HALF_FIGHT)]],
      },
      SettlerNeeds: { hunger: 0, fatigue, enjoyment: 0, piety: 0, asOf: 0, drain: 'all', ...needs },
      ...extra,
    },
  };
}

function effectsOf(ent: EntitySnapshot, tick = 0) {
  return activeEffects(sandboxCtx(), ent, tick);
}

describe('active effects', () => {
  let previous = currentLocale();
  beforeEach(() => {
    previous = currentLocale();
    setActiveLocale('pol');
  });
  afterEach(() => setActiveLocale(previous));

  it('lists a running drain relief with the seconds it still lasts, and nothing once it ran out', () => {
    const relieved = soldier(GOOD_SWORD_SHORT, 0, RELIEF);
    expect(effectsOf(relieved)).toEqual([
      {
        kind: 'drainRelief',
        icon: 'relief',
        tone: 'boon',
        title: 'Pokrzepienie',
        text: 'Energia i Wytrzymałość spadają o 40% wolniej.',
        secondsLeft: RELIEF_SECONDS,
        until: null,
      },
    ]);
    expect(effectsOf(relieved, RELIEF.reliefUntil + 1)).toEqual([]);
  });

  it('lists tiredness with its slower step and swing, a bowman his lost accuracy, while it holds', () => {
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, systems.NEED_DRIVE_THRESHOLD))).toEqual([
      {
        kind: 'tired',
        icon: 'tired',
        tone: 'harm',
        title: 'Zmęczenie',
        text: 'Chodzi o 20% wolniej i atakuje o 10% wolniej.',
        secondsLeft: null,
        until: 'Mija, gdy Wytrzymałość wzrośnie powyżej 20%.',
      },
    ]);
    const [spentBowman] = effectsOf(soldier(GOOD_BOW_SHORT, ONE));
    expect(spentBowman?.title).toBe('Wyczerpanie');
    expect(spentBowman?.text).toBe(
      'Chodzi o 20% wolniej, atakuje o 20% wolniej i ma o 15 pkt mniej Celności.',
    );
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0))).toEqual([]);
  });

  it('counts a shod walker’s tired step against his shod one', () => {
    const shod = soldier(
      GOOD_SWORD_SHORT,
      systems.NEED_DRIVE_THRESHOLD,
      {},
      {
        Equipment: {
          weapon: { goodType: GOOD_SWORD_SHORT, degreeOfUse: 0 },
          boots: { goodType: GOOD_SHOES, degreeOfUse: 0 },
        },
      },
    );
    expect(effectsOf(shod)[0]?.text).toBe('Chodzi o 25% wolniej i atakuje o 10% wolniej.');
  });

  it('orders tiredness before the drain relief', () => {
    const both = soldier(GOOD_SWORD_SHORT, ONE, RELIEF);
    expect(effectsOf(both).map((effect) => effect.kind)).toEqual(['tired', 'drainRelief']);
  });
});
