import { GOOD_BOW_SHORT, GOOD_SWORD_SHORT } from '@open-northland/content/catalog/ids/index';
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

/** A soldier with `weapon` in hand, Stamina at `fatigue` (a deficit), and the needs record's `extra` fields. */
function soldier(weapon: number, fatigue: number, extra: Record<string, unknown> = {}): EntitySnapshot {
  return {
    id: 1,
    components: {
      Settler: { tribe: 1, jobType: JOB_SOLDIER },
      Equipment: { weapon: { goodType: weapon, degreeOfUse: 0 } },
      SettlerProgress: {
        experience: [[systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, systems.fightUnitsOfPoints(HALF_FIGHT)]],
      },
      SettlerNeeds: { hunger: 0, fatigue, enjoyment: 0, piety: 0, asOf: 0, drain: 'all', ...extra },
    },
  };
}

describe('active effects', () => {
  let previous = currentLocale();
  beforeEach(() => {
    previous = currentLocale();
    setActiveLocale('pol');
  });
  afterEach(() => setActiveLocale(previous));

  it('lists a running drain relief under the mead icon with the seconds it still lasts, and nothing once it ran out', () => {
    const relieved = soldier(GOOD_SWORD_SHORT, 0, RELIEF);
    expect(activeEffects(sandboxCtx(), relieved, 0)).toEqual([
      {
        kind: 'drainRelief',
        icon: { kind: 'good', goodId: 'mead' },
        text: 'Energia i Wytrzymałość spadają o 40% wolniej.',
        secondsLeft: RELIEF_SECONDS,
      },
    ]);
    expect(activeEffects(sandboxCtx(), relieved, RELIEF.reliefUntil + 1)).toEqual([]);
  });

  it('lists tiredness under the moon with what it costs, a bowman his lost accuracy, while it holds', () => {
    const ctx = sandboxCtx();
    const tired = activeEffects(ctx, soldier(GOOD_SWORD_SHORT, systems.NEED_DRIVE_THRESHOLD), 0);
    expect(tired).toEqual([
      {
        kind: 'tired',
        icon: { kind: 'picture', name: 'moon' },
        text: 'Zmęczenie: chodzi wolniej i atakuje o 10% wolniej. Mija, gdy Wytrzymałość wzrośnie powyżej 20%.',
        secondsLeft: null,
      },
    ]);
    const [spentBowman] = activeEffects(ctx, soldier(GOOD_BOW_SHORT, ONE), 0);
    expect(spentBowman?.text).toBe(
      'Wyczerpanie: chodzi wolniej, atakuje o 20% wolniej i ma o 15 pkt mniej Celności. Mija, gdy Wytrzymałość wzrośnie powyżej 20%.',
    );
    expect(activeEffects(ctx, soldier(GOOD_SWORD_SHORT, 0), 0)).toEqual([]);
  });
});
