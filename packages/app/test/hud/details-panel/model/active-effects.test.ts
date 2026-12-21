import { GOOD_BOW_SHORT, GOOD_SHOES, GOOD_SWORD_SHORT } from '@open-northland/content/catalog/ids/index';
import { JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { components, type EntitySnapshot, ONE, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { activeEffects } from '../../../../src/hud/details-panel/model/active-effects.js';
import { sandboxCtx, snapshotOf } from '../../../support/sandbox.js';

/** A relief of 40% whose last eased drain pass is tick 119: 120 passes, ten seconds, from tick 0. */
const RELIEF = { reliefPct: 40, reliefUntil: 119 } as const;
const RELIEF_SECONDS = 10;
/** Half the personal fight counter: 61% of a bowman's shots fly true rested, 46% with no Stamina left. */
const HALF_FIGHT = 50;
const OWN = { needs: true, foreign: false } as const;
const HALF_FROST = components.FROST_FULL / 2;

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

function effectsOf(ent: EntitySnapshot, options: { needs: boolean; foreign: boolean } = OWN, tick = 0) {
  return activeEffects(sandboxCtx(), snapshotOf([ent], tick), ent, options);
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
    expect(effectsOf(relieved, OWN, RELIEF.reliefUntil + 1)).toEqual([]);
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

  it('lists starving while Energy is out and the hitpoint step takes his health, until he eats', () => {
    const starving = soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE });
    expect(effectsOf(starving)).toEqual([
      {
        kind: 'starving',
        icon: 'starving',
        tone: 'harm',
        title: 'Głód',
        text: `Traci ${systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND} Zdrowia na sekundę i się nie leczy.`,
        secondsLeft: null,
        until: 'Mija, gdy coś zje.',
      },
    ]);
    const unharmed = { MissionBehaviour: { flags: MISSION_BEHAVIOUR.INVULNERABLE } };
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE }, unharmed)).map((e) => e.kind)).toEqual([
      'mapRules',
    ]);
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE, drain: 'none' }))).toEqual([]);
  });

  it('lists frost as its slower pace while it melts, and frozen solid until the ice lets go', () => {
    const chilled = soldier(GOOD_SWORD_SHORT, 0, {}, { Frost: { amount: HALF_FROST, tick: 0 } });
    expect(effectsOf(chilled)).toEqual([
      {
        kind: 'frost',
        icon: 'chill',
        tone: 'harm',
        title: 'Wychłodzenie',
        text: `Chodzi, walczy i pracuje o ${components.frostDragPct(HALF_FROST)}% wolniej.`,
        secondsLeft: HALF_FROST / components.FROST_THAW_PER_TICK / TICKS_PER_SECOND,
        until: null,
      },
    ]);
    expect(effectsOf(chilled, OWN, HALF_FROST / components.FROST_THAW_PER_TICK)).toEqual([]);
    const frozen = soldier(
      GOOD_SWORD_SHORT,
      0,
      {},
      {
        Frost: { amount: components.FROST_FULL, tick: components.FROZEN_TICKS },
        CurrentAtomic: { effect: { kind: 'frozen' } },
      },
    );
    expect(effectsOf(frozen)).toMatchObject([
      {
        icon: 'frozen',
        title: 'Zamrożenie',
        text: 'Nie może się ruszać ani nic robić.',
        secondsLeft: components.FROZEN_TICKS / TICKS_PER_SECOND,
      },
    ]);
  });

  it('lists a root with the time it still holds, and nothing once it has let go', () => {
    const rootTicks = 3 * TICKS_PER_SECOND;
    const rooted = soldier(GOOD_SWORD_SHORT, 0, {}, { WalkRoot: { until: rootTicks } });
    expect(effectsOf(rooted)).toEqual([
      {
        kind: 'rooted',
        icon: 'frozen',
        tone: 'harm',
        title: 'Przykuty',
        text: 'Nie może zrobić kroku; wciąż uderza, strzela i pracuje.',
        secondsLeft: 3,
        until: null,
      },
    ]);
    expect(effectsOf(rooted, OWN, rootTicks)).toEqual([]);
  });

  it('lists the map’s rules for the person in one entry, but not another seat’s person’s', () => {
    const flags = MISSION_BEHAVIOUR.NEEDS_FROZEN | MISSION_BEHAVIOUR.WALKS_SLOWLY;
    const ruled = soldier(GOOD_SWORD_SHORT, 0, { drain: 'none' }, { MissionBehaviour: { flags } });
    expect(effectsOf(ruled)).toEqual([
      {
        kind: 'mapRules',
        icon: 'map',
        tone: 'rule',
        title: 'Zasady mapy',
        text: 'Jego potrzeby się nie zmieniają.\nChodzi o 50% wolniej.',
        secondsLeft: null,
        until: null,
      },
    ]);
    expect(effectsOf(ruled, { needs: false, foreign: true })).toEqual([]);
  });

  it('orders the effects harmful first, the map’s rules, then the helpful ones', () => {
    const everything = soldier(
      GOOD_SWORD_SHORT,
      ONE,
      { hunger: ONE, ...RELIEF },
      {
        Frost: { amount: HALF_FROST, tick: 0 },
        MissionBehaviour: { flags: MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE },
      },
    );
    expect(effectsOf(everything).map((effect) => effect.kind)).toEqual([
      'frost',
      'starving',
      'tired',
      'mapRules',
      'drainRelief',
    ]);
    expect(effectsOf(everything, { needs: false, foreign: true }).map((effect) => effect.kind)).toEqual([
      'frost',
    ]);
  });
});
