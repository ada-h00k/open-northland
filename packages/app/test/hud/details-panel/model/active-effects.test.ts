import {
  GOOD_BOW_SHORT,
  GOOD_POTION_HEAL_BIG,
  GOOD_SHOES,
  GOOD_SWORD_SHORT,
} from '@open-northland/content/catalog/ids/index';
import { JOB_SMITH, JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { currentLocale, setActiveLocale } from '@open-northland/i18n';
import { components, type EntitySnapshot, fx, ONE, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type ActiveEffect, activeEffects } from '../../../../src/hud/details-panel/model/active-effects.js';
import type { UnitPanelModelContext } from '../../../../src/hud/details-panel/model/context.js';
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

const kindsOf = (effects: readonly ActiveEffect[]): readonly string[] => effects.map((each) => each.kind);

const OWNER = 0;
const OTHER_SEAT = 1;
const TEMPLE_ID = 2;
/** A soldier of {@link OWNER} standing at the map's corner. */
const standing = (needs: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): EntitySnapshot =>
  soldier(GOOD_SWORD_SHORT, 0, needs, { Owner: { player: OWNER }, Position: { x: 0, y: 0 }, ...extra });

const NODES_PER_CELL = 2;
/** A temple of `owner` whose anchor lies `nodes` half-cell nodes east of the map's corner. */
function temple(nodes: number, blessing = true, owner = OWNER): EntitySnapshot {
  return {
    id: TEMPLE_ID,
    components: {
      TempleFire: { burnedSeconds: 0, blessing, doused: false, fuelGood: null },
      Owner: { player: owner },
      Position: { x: fx.div(fx.fromInt(nodes), fx.fromInt(NODES_PER_CELL)), y: 0 },
    },
  };
}

function besideTemple(
  ent: EntitySnapshot,
  building: EntitySnapshot,
  over: Partial<UnitPanelModelContext> = {},
  options: { needs: boolean; foreign: boolean } = OWN,
) {
  return activeEffects({ ...sandboxCtx(), ...over }, snapshotOf([ent, building]), ent, options);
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
        kind: 'relief',
        tone: 'boon',
        title: 'Po miodzie',
        text: 'Energia i Wytrzymałość spadają o 40% wolniej. Tak działa łyk Miodu pitnego i porcja Prowiantu.',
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
        tone: 'warn',
        title: 'Opada z sił',
        text: 'Chodzi o 20% wolniej i atakuje o 10% wolniej.',
        secondsLeft: null,
        until: 'Potrzebuje snu: mija, gdy Wytrzymałość wzrośnie powyżej 20%.',
      },
    ]);
    expect(effectsOf(soldier(GOOD_BOW_SHORT, ONE))).toMatchObject([
      {
        kind: 'spent',
        tone: 'danger',
        title: 'Pada z nóg',
        text: 'Chodzi o 20% wolniej i atakuje o 20% wolniej. Celność spada o 15 pkt.',
      },
    ]);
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

  it('lists starving with the time his Health lasts, only while the hitpoint step takes it', () => {
    const perSecond = systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND;
    const secondsToLive = 75;
    const Health = { hitpoints: secondsToLive * perSecond, max: 5000 };
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE }, { Health }))).toEqual([
      {
        kind: 'starving',
        tone: 'danger',
        title: 'Głoduje',
        text: `Traci ${perSecond} Zdrowia na sekundę.`,
        secondsLeft: null,
        until: 'Bez posiłku śmierć za 1:15.',
      },
    ]);
    const unharmed = { MissionBehaviour: { flags: MISSION_BEHAVIOUR.INVULNERABLE } };
    expect(kindsOf(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE }, unharmed)))).toEqual([
      'unharmable',
    ]);
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE, drain: 'none' }))).toEqual([]);
  });

  it('lists frost as its slower pace while it melts, and frozen solid until the ice lets go', () => {
    const chilled = soldier(GOOD_SWORD_SHORT, 0, {}, { Frost: { amount: HALF_FROST, tick: 0 } });
    expect(effectsOf(chilled)).toMatchObject([
      {
        kind: 'chilled',
        tone: 'warn',
        text: expect.stringContaining(`o ${components.frostDragPct(HALF_FROST)}% wolniej`),
        secondsLeft: HALF_FROST / components.FROST_THAW_PER_TICK / TICKS_PER_SECOND,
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
      { kind: 'frozen', tone: 'danger', secondsLeft: components.FROZEN_TICKS / TICKS_PER_SECOND },
    ]);
  });

  it('lists a stun with what is left of it beside the frost, another seat’s man’s too', () => {
    const elapsed = TICKS_PER_SECOND;
    const stunned = soldier(
      GOOD_SWORD_SHORT,
      0,
      {},
      {
        CurrentAtomic: { effect: { kind: 'stunned' }, duration: systems.CRITICAL_STUN_TICKS },
        AtomicClock: { startedAt: 0 },
        Frost: { amount: HALF_FROST, tick: 0 },
      },
    );
    expect(effectsOf(stunned, { needs: false, foreign: true }, elapsed)).toMatchObject([
      {
        kind: 'stunned',
        tone: 'danger',
        secondsLeft: (systems.CRITICAL_STUN_TICKS - elapsed) / TICKS_PER_SECOND,
      },
      { kind: 'chilled' },
    ]);
  });

  it('lists an empty Religion bar for a trade whose work costs Religion alone', () => {
    const faithless = (jobType: number, piety: number): EntitySnapshot => ({
      id: 1,
      components: {
        Settler: { tribe: 1, jobType },
        SettlerNeeds: { hunger: 0, fatigue: 0, enjoyment: 0, piety, asOf: 0, drain: 'all' },
      },
    });
    const kinds = (ent: EntitySnapshot): readonly string[] =>
      kindsOf(
        activeEffects(
          { ...sandboxCtx(), needsReligion: (job) => job === JOB_SMITH },
          snapshotOf([ent]),
          ent,
          OWN,
        ),
      );
    expect(kinds(faithless(JOB_SMITH, ONE))).toEqual(['faithless']);
    expect(kinds(faithless(JOB_SMITH, ONE - 1))).toEqual([]);
    expect(kinds(faithless(JOB_SOLDIER, ONE))).toEqual([]);
  });

  it('lists the blessing of a burning temple in reach, his seat’s own or an ally’s', () => {
    expect(besideTemple(standing(), temple(systems.TEMPLE_AURA_RANGE))).toMatchObject([
      {
        kind: 'blessed',
        tone: 'boon',
        text: 'Zdrowie rośnie o 50 na sekundę, nawet do 150%, a Religia do 80%.',
      },
    ]);
    expect(besideTemple(standing(), temple(systems.TEMPLE_AURA_RANGE + 1))).toEqual([]);
    expect(besideTemple(standing(), temple(0, false))).toEqual([]);
    const theirs = temple(0, true, OTHER_SEAT);
    expect(besideTemple(standing(), theirs)).toEqual([]);
    expect(kindsOf(besideTemple(standing(), theirs, { allied: () => true }))).toEqual(['blessed']);
    expect(besideTemple(standing(), temple(0), {}, { needs: false, foreign: true })).toEqual([]);
  });

  it('promises no Religion from the blessing to a person whose needs stand still', () => {
    const [blessed] = besideTemple(standing({ drain: 'none' }), temple(0));
    expect(blessed?.text).toBe('Zdrowie rośnie o 50 na sekundę, nawet do 150%.');
  });

  it('names no hour of death for a starving man a blessing or a healing draught keeps up', () => {
    const Health = { hitpoints: 100, max: 5000 };
    const postponed = { kind: 'starving', until: 'Mija po posiłku.' };
    expect(besideTemple(standing({ hunger: ONE }, { Health }), temple(0))[0]).toMatchObject(postponed);
    const Equipment = {
      weapon: { goodType: GOOD_SWORD_SHORT, degreeOfUse: 0 },
      misc: [{ goodType: GOOD_POTION_HEAL_BIG, degreeOfUse: 0 }],
    };
    expect(effectsOf(standing({ hunger: ONE }, { Health, Equipment }))[0]).toMatchObject(postponed);
  });

  it('lists what the map set on the person, an entry each, but not on another seat’s', () => {
    const flags = MISSION_BEHAVIOUR.NEEDS_FROZEN | MISSION_BEHAVIOUR.WALKS_SLOWLY;
    const ruled = soldier(
      GOOD_SWORD_SHORT,
      0,
      { drain: 'none' },
      { MissionBehaviour: { flags }, FrostBlows: {} },
    );
    const effects = effectsOf(ruled);
    expect(kindsOf(effects)).toEqual(['frostBlows', 'needsNothing', 'slow']);
    expect(effects[2]).toEqual({
      kind: 'slow',
      tone: 'rule',
      title: 'Wlecze się',
      text: 'Chodzi o 50% wolniej.',
      secondsLeft: null,
      until: 'Tak ustawiła mapa.',
    });
    expect(effectsOf(ruled, { needs: false, foreign: true })).toEqual([]);
  });

  it('leaves out what every hero is created with, but not what the map adds to him', () => {
    const flags = systems.HERO_BEHAVIOUR | MISSION_BEHAVIOUR.INVULNERABLE;
    const hero = soldier(
      GOOD_SWORD_SHORT,
      0,
      { drain: 'none' },
      { Hero: { hero: 1 }, MissionBehaviour: { flags } },
    );
    expect(kindsOf(effectsOf(hero))).toEqual(['unharmable']);
  });

  it('orders the effects gravest first, then the helpful ones, then the map’s', () => {
    const everything = soldier(
      GOOD_SWORD_SHORT,
      ONE,
      { hunger: ONE, ...RELIEF },
      {
        Frost: { amount: HALF_FROST, tick: 0 },
        MissionBehaviour: { flags: MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE },
      },
    );
    expect(kindsOf(effectsOf(everything))).toEqual([
      'starving',
      'spent',
      'chilled',
      'relief',
      'noExperience',
    ]);
    expect(kindsOf(effectsOf(everything, { needs: false, foreign: true }))).toEqual(['chilled']);
  });
});
