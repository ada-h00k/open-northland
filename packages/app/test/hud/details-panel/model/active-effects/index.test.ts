import {
  GOOD_BOW_SHORT,
  GOOD_DESERT_CLOAK,
  GOOD_HOLY_OIL,
  GOOD_JAVELIN,
  GOOD_POTION_HEAL_BIG,
  GOOD_SHOES,
  GOOD_SWORD_SHORT,
} from '@open-northland/content/catalog/ids/index';
import { JOB_PRIEST, JOB_SMITH, JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR, NationTraits } from '@open-northland/data';
import { currentLocale, formatNumber, messages, setActiveLocale } from '@open-northland/i18n';
import { components, type EntitySnapshot, fx, ONE, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type ActiveEffect,
  activeEffects,
} from '../../../../../src/hud/details-panel/model/active-effects/index.js';
import type { UnitPanelModelContext } from '../../../../../src/hud/details-panel/model/context.js';
import { PRACTISED_LEARNING_TIMES } from '../../../../../src/hud/experience-gain.js';
import { sandboxCtx, snapshotOf } from '../../../../support/sandbox.js';

/** A relief of 40% whose last eased drain pass is tick 119: 120 passes, ten seconds, from tick 0. */
const RELIEF = { reliefPct: 40, reliefUntil: 119 } as const;
const RELIEF_SECONDS = 10;
/** Half the personal fight counter, which leaves a bowman without Stamina true shots to lose. */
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

/** The first percent a text names. */
const firstPct = (text: string | undefined): number => Number(text?.match(/(\d+)%/)?.[1]);

const STARVED_PER_SECOND = systems.STARVATION_HITPOINTS_PER_TICK * TICKS_PER_SECOND;
/** Health that hunger takes in 1:15. */
const STARVING_HEALTH = { hitpoints: 75 * STARVED_PER_SECOND, max: 5000 };

const kindsOf = (effects: readonly ActiveEffect[]): readonly string[] => effects.map((each) => each.kind);

const OWNER = 0;
const OTHER_SEAT = 1;
const TEMPLE_ID = 2;
const PRIEST_TRACK = {
  typeId: 79,
  id: 'priest_general',
  name: 'priest general',
  jobType: JOB_PRIEST,
  goodTypes: [],
  experienceFactor: 100,
  baseRepeatCounter: 10,
};
/** A soldier of {@link OWNER} standing at the map's corner. */
const standing = (needs: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): EntitySnapshot =>
  soldier(GOOD_SWORD_SHORT, 0, needs, { Owner: { player: OWNER }, Position: { x: 0, y: 0 }, ...extra });

const NODES_PER_CELL = 2;
/** A map-scripted temple of `owner` whose anchor lies `nodes` half-cell nodes east of the map's corner. */
function temple(
  nodes: number,
  burning = true,
  owner = OWNER,
  fuelGood: number | null = null,
): EntitySnapshot {
  return {
    id: TEMPLE_ID,
    components: {
      TempleFire: { burning, doused: false, fuelGood },
      Owner: { player: owner },
      Position: { x: fx.div(fx.fromInt(nodes), fx.fromInt(NODES_PER_CELL)), y: 0 },
    },
  };
}

/** A priest of `owner` kneeling with oil `nodes` half-cell nodes east of the map's corner. */
const priest = (nodes: number, over: Record<string, unknown> = {}, owner = OWNER): EntitySnapshot => ({
  id: TEMPLE_ID,
  components: {
    BlessingOil: { hitpointsLeft: 1 },
    CurrentAtomic: { effect: { kind: 'bless' } },
    Owner: { player: owner },
    Position: { x: fx.div(fx.fromInt(nodes), fx.fromInt(NODES_PER_CELL)), y: 0 },
    ...over,
  },
});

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

  describe('of the good that hides its bearer', () => {
    const SECONDS = 3;
    const cloaked = (weapon: number, hiding: Record<string, unknown>, ...bag: number[]): EntitySnapshot => {
      const misc = [GOOD_DESERT_CLOAK, ...bag].map((goodType) => ({ goodType, degreeOfUse: 0 }));
      return soldier(
        weapon,
        0,
        {},
        { Equipment: { weapon: { goodType: weapon, degreeOfUse: 0 }, misc }, Hiding: hiding },
      );
    };
    const comingOut = { ambushUntil: SECONDS * TICKS_PER_SECOND };
    const ambush = () => {
      const rule = sandboxCtx().goods.find((good) => good.typeId === GOOD_DESERT_CLOAK)?.equip?.ambush;
      if (rule === undefined) throw new Error('the catalogue lacks the cloak');
      return { factor: `×${formatNumber(rule.damagePct / 100, 1)}`, rush: `${rule.rushPacePct - 100}%` };
    };

    it('say he is hidden, with what his first blow deals', () => {
      const [hidden, ...rest] = effectsOf(cloaked(GOOD_BOW_SHORT, { seenBy: 1 }));
      expect(hidden).toMatchObject({ kind: 'hidden', secondsLeft: null });
      expect(hidden?.text).toContain(ambush().factor);
      expect(rest).toEqual([]);
    });

    it('count down the blow he may still land after it, which a drawn bow is not', () => {
      expect(effectsOf(cloaked(GOOD_SWORD_SHORT, comingOut))).toMatchObject([
        { kind: 'ambush', secondsLeft: SECONDS, text: expect.stringContaining(ambush().rush) },
      ]);
      expect(effectsOf(cloaked(GOOD_SWORD_SHORT, comingOut), OWN, comingOut.ambushUntil)).toEqual([]);
      expect(effectsOf(cloaked(GOOD_BOW_SHORT, comingOut))).toEqual([]);
      const [thrower] = effectsOf(cloaked(GOOD_BOW_SHORT, comingOut, GOOD_JAVELIN));
      expect(thrower?.kind).toBe('ambush');
      expect(thrower?.text).not.toContain('%');
    });

    it('are kept from another seat', () => {
      expect(effectsOf(cloaked(GOOD_SWORD_SHORT, comingOut), { needs: false, foreign: true })).toEqual([]);
    });
  });

  it('lists a running drain relief with the seconds it still lasts, and nothing once it ran out', () => {
    const relieved = soldier(GOOD_SWORD_SHORT, 0, RELIEF);
    expect(effectsOf(relieved)).toEqual([
      {
        kind: 'relief',
        title: 'Pokrzepiony',
        text: 'Po Miodzie Pitnym Energia i Wytrzymałość spadają o 40% wolniej.',
        secondsLeft: RELIEF_SECONDS,
        until: null,
      },
    ]);
    expect(effectsOf(relieved, OWN, RELIEF.reliefUntil + 1)).toEqual([]);
  });

  it('lists tiredness with its slower step and swing, a bowman his lost accuracy, while it holds', () => {
    const { NEED_DRIVE_UNITS, NEED_RESERVE_UNITS, SPENT_AIM_MALUS_PCT } = systems;
    const drivePct = (NEED_DRIVE_UNITS * 100) / NEED_RESERVE_UNITS;
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, systems.NEED_DRIVE_THRESHOLD))).toEqual([
      {
        kind: 'tired',
        title: expect.any(String),
        text: expect.stringContaining(`${components.TIRED_ATTACK_DRAG_PCT}%`),
        secondsLeft: null,
        until: expect.stringContaining(`${drivePct}%`),
      },
    ]);
    const [spent, ...rest] = effectsOf(soldier(GOOD_BOW_SHORT, ONE));
    expect(rest).toEqual([]);
    expect(spent?.kind).toBe('spent');
    expect(spent?.text).toContain(`${components.SPENT_ATTACK_DRAG_PCT}%`);
    expect(spent?.text).toContain(`${SPENT_AIM_MALUS_PCT} pkt`);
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
    const [bare] = effectsOf(soldier(GOOD_SWORD_SHORT, systems.NEED_DRIVE_THRESHOLD));
    // The same ticks on top of a shorter step slow him by more.
    expect(firstPct(effectsOf(shod)[0]?.text)).toBeGreaterThan(firstPct(bare?.text));
  });

  it('lists starving with the time his Health lasts, only while the hitpoint step takes it', () => {
    expect(effectsOf(soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE }, { Health: STARVING_HEALTH }))).toEqual([
      {
        kind: 'starving',
        title: 'Wygłodzony',
        text: `Traci ${STARVED_PER_SECOND} Zdrowia na sekundę.`,
        secondsLeft: null,
        until: 'Umrze za 1:15, jeśli nic nie zje.',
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
      { kind: 'frozen', secondsLeft: components.FROZEN_TICKS / TICKS_PER_SECOND },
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
        secondsLeft: (systems.CRITICAL_STUN_TICKS - elapsed) / TICKS_PER_SECOND,
      },
      { kind: 'chilled' },
    ]);
  });

  it('lists poison with what it takes, how it spoils healing and the time it still holds', () => {
    const struck = soldier(
      GOOD_SWORD_SHORT,
      0,
      {},
      {
        Poison: { pending: 90, perSecond: 20, strength: 1, healingPct: 40 },
      },
    );
    expect(effectsOf(struck)).toMatchObject([
      {
        kind: 'poisoned',
        text: 'Traci 20 Zdrowia na sekundę. Mikstury i balsam leczą go o 60% słabiej.',
        secondsLeft: 5,
      },
    ]);
    const flags = MISSION_BEHAVIOUR.INVULNERABLE;
    const unharmable = { ...struck, components: { ...struck.components, MissionBehaviour: { flags } } };
    expect(kindsOf(effectsOf(unharmable))).toEqual(['unharmable']);
  });

  it('lists a ground fire for whoever stands on its seven map points outdoors', () => {
    const fire = (hx: number): EntitySnapshot => ({
      id: TEMPLE_ID,
      components: {
        GroundFire: { hx, hy: 0, litTick: 0, outTick: 7 * TICKS_PER_SECOND, player: OTHER_SEAT },
      },
    });
    const inFire = (ent: EntitySnapshot, hx: number, ...rest: EntitySnapshot[]) =>
      activeEffects(sandboxCtx(), snapshotOf([ent, fire(hx), ...rest]), ent, OWN);
    expect(inFire(standing(), 1)).toMatchObject([
      { kind: 'burning', until: expect.stringContaining('0:07') },
    ]);
    expect(inFire(standing(), 2)).toEqual([]);
    expect(inFire(standing({}, { Resting: { at: 9 } }), 0)).toEqual([]);
    expect(inFire(standing({}, { Age: { ticks: 0 } }), 0)).toEqual([]);
    const peace = (holds: boolean): EntitySnapshot => ({
      id: TEMPLE_ID + 1,
      components: { PeaceRules: { untilTick: 9, players: (1 << OWNER) | (1 << OTHER_SEAT), holds } },
    });
    expect(inFire(standing(), 0, peace(true))).toEqual([]);
    expect(kindsOf(inFire(standing(), 0, peace(false)))).toEqual(['burning']);
  });

  it('lists a rage by its paces and the weakness after it apart', () => {
    const until = 4 * TICKS_PER_SECOND;
    const rage = (phase: string, pace: number, damageTakenPct: number) =>
      effectsOf(
        soldier(
          GOOD_SWORD_SHORT,
          0,
          {},
          { Rage: { phase, until, attackPacePct: pace, walkPacePct: pace, damageTakenPct } },
        ),
      );
    expect(rage('raging', 130, 75)).toMatchObject([
      {
        kind: 'raging',
        text: 'Atakuje o 30% szybciej, chodzi o 30% szybciej i otrzymuje o 25% mniej obrażeń.',
        secondsLeft: 4,
      },
    ]);
    expect(rage('spent', 75, 100)).toMatchObject([
      { kind: 'weakened', text: expect.stringContaining('25%'), secondsLeft: 4 },
    ]);
  });

  it('gives a starving man no time to live while something else changes his Health', () => {
    const starving = (extra: Record<string, unknown>): string | null | undefined =>
      effectsOf(
        soldier(GOOD_SWORD_SHORT, 0, { hunger: ONE }, { Health: { hitpoints: 900, max: 5000 }, ...extra }),
      ).find((each) => each.kind === 'starving')?.until;
    const untilFed = messages().hud.effects.starving.until;
    expect(starving({})).not.toBe(untilFed);
    expect(starving({ Poison: { pending: 90, perSecond: 20, strength: 1 } })).toBe(untilFed);
    expect(
      starving({
        Mending: { potion: null, balm: { hitpoints: 100, startedAt: 0, until: 20 * TICKS_PER_SECOND } },
      }),
    ).toBe(untilFed);
  });

  it('lists agility with its shorter haste, and a potion and a balm at work each by itself', () => {
    const helped = soldier(
      GOOD_SWORD_SHORT,
      0,
      {},
      {
        Agility: {
          until: 3 * TICKS_PER_SECOND,
          dodgeChancePct: 70,
          hasteUntil: TICKS_PER_SECOND,
          walkPacePct: 130,
        },
        Mending: {
          potion: { hitpoints: 60, startedAt: 0, until: 2 * TICKS_PER_SECOND },
          balm: { hitpoints: 100, startedAt: 0, until: 20 * TICKS_PER_SECOND },
        },
      },
    );
    expect(effectsOf(helped)).toMatchObject([
      { kind: 'agile', text: expect.stringContaining('70%'), secondsLeft: 3 },
      { kind: 'hastened', text: expect.stringContaining('30%'), secondsLeft: 1 },
      {
        kind: 'potionMending',
        text: expect.stringContaining(' 30 '),
        secondsLeft: 2,
      },
      { kind: 'mending', text: expect.stringContaining(' 5 '), secondsLeft: 20 },
    ]);
    expect(kindsOf(effectsOf(helped, { needs: false, foreign: true }))).toEqual([
      'agile',
      'hastened',
      'potionMending',
      'mending',
    ]);
  });

  it('tells a soldier under Divine Care that one deadly blow will leave him alive, until it ends', () => {
    const until = 60 * TICKS_PER_SECOND;
    const cared = soldier(GOOD_SWORD_SHORT, 0, {}, { DivineCare: { until, leftPct: 10 } });
    expect(effectsOf(cared)).toMatchObject([
      { kind: 'cared', text: expect.stringContaining('10%'), secondsLeft: 60 },
    ]);
    expect(effectsOf(cared, OWN, until)).toEqual([]);
  });

  it('lists a company bar a drink holds, only while the bar would drop', () => {
    const held = { companyHeldThrough: 2 * TICKS_PER_SECOND };
    const drinker = (drain: components.NeedDrain) => soldier(GOOD_SWORD_SHORT, 0, { ...held, drain });
    expect(effectsOf(drinker('company'))).toMatchObject([{ kind: 'merry', secondsLeft: 2 }]);
    expect(effectsOf(drinker('all'), OWN, held.companyHeldThrough)).toEqual([]);
    expect(effectsOf(drinker('body'))).toEqual([]);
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

  it('lists the blessing of a scripted temple in reach, his seat’s own or an ally’s', () => {
    const blessedPct = systems.blessedHitpointCeiling(100);
    const satedPct = (systems.NEED_SATED_UNITS * 100) / systems.NEED_RESERVE_UNITS;
    expect(besideTemple(standing(), temple(systems.TEMPLE_AURA_RANGE))).toMatchObject([
      {
        kind: 'blessed',
        text: `Zdrowie rośnie o ${systems.TEMPLE_AURA_HITPOINTS} na sekundę, nawet do ${blessedPct}%, a Religia do ${satedPct}%.`,
      },
    ]);
    expect(besideTemple(standing(), temple(systems.TEMPLE_AURA_RANGE + 1))).toEqual([]);
    expect(besideTemple(standing(), temple(0, false))).toEqual([]);
    expect(besideTemple(standing(), temple(0, true, OWNER, GOOD_HOLY_OIL))).toEqual([]);
    const theirs = temple(0, true, OTHER_SEAT);
    expect(besideTemple(standing(), theirs)).toEqual([]);
    expect(kindsOf(besideTemple(standing(), theirs, { allied: () => true }))).toEqual(['blessed']);
    expect(besideTemple(standing(), temple(0), {}, { needs: false, foreign: true })).toEqual([]);
  });

  it('lists the blessing of a priest kneeling with oil in reach, and of no other', () => {
    expect(besideTemple(standing(), priest(systems.BLESSING_RADIUS))).toMatchObject([
      {
        kind: 'blessed',
        text: expect.stringContaining(` ${systems.BLESSING_HITPOINTS} `),
        until: messages().hud.effects.blessed.untilPriest,
      },
    ]);
    const practised = priest(systems.BLESSING_RADIUS_AT_FULL, {
      Settler: { tribe: 1, jobType: JOB_PRIEST },
      SettlerProgress: { skill: [[PRIEST_TRACK.typeId, systems.EXPERIENCE_MASTERY_XP]] },
    });
    expect(besideTemple(standing(), practised, { jobExperience: [PRIEST_TRACK] })).toMatchObject([
      { text: expect.stringContaining(` ${systems.BLESSING_HITPOINTS_AT_FULL} `) },
    ]);
    const RAISED_MAX_PCT = 200;
    const nation = NationTraits.parse({ experienceMaxPct: { [JOB_PRIEST]: RAISED_MAX_PCT } });
    const tribes = sandboxCtx().tribes.map((tribe) => ({ ...tribe, nation }));
    expect(besideTemple(standing(), practised, { jobExperience: [PRIEST_TRACK], tribes })).toMatchObject([
      { text: expect.stringContaining(` ${systems.blessingHitpointsAt(RAISED_MAX_PCT)} `) },
    ]);
    for (const other of [
      priest(systems.BLESSING_RADIUS + 1),
      priest(0, {}, OTHER_SEAT),
      priest(0, { BlessingOil: { hitpointsLeft: 0 } }),
      priest(0, { CurrentAtomic: { effect: { kind: 'eat' } } }),
      priest(0, { CurrentAtomic: undefined }),
    ])
      expect(besideTemple(standing(), other)).toEqual([]);
  });

  it('lists the surplus of Health a priest’s blessing left on him, and nothing at full Health', () => {
    const withHealth = (hitpoints: number) => standing({}, { Health: { hitpoints, max: 5000 } });
    expect(effectsOf(withHealth(7500))).toMatchObject([
      { kind: 'blessed', text: expect.stringContaining('150%') },
    ]);
    expect(effectsOf(withHealth(5000))).toEqual([]);
    expect(effectsOf(withHealth(7500), { needs: false, foreign: true })).toEqual([]);
  });

  it('promises no Religion from the blessing to a person whose needs stand still', () => {
    const [blessed] = besideTemple(standing({ drain: 'none' }), temple(0));
    expect(blessed?.text).toContain('Zdrowie');
    expect(blessed?.text).not.toContain('Religia');
  });

  it('names no hour of death for a starving man a blessing or a healing draught keeps up', () => {
    const Health = { hitpoints: 100, max: 5000 };
    const postponed = { kind: 'starving', until: messages().hud.effects.starving.until };
    expect(besideTemple(standing({ hunger: ONE }, { Health }), temple(0))[0]).toMatchObject(postponed);
    const Equipment = {
      weapon: { goodType: GOOD_SWORD_SHORT, degreeOfUse: 0 },
      misc: [{ goodType: GOOD_POTION_HEAL_BIG, degreeOfUse: 0 }],
    };
    expect(effectsOf(standing({ hunger: ONE }, { Health, Equipment }))[0]).toMatchObject(postponed);
  });

  it('promises a starving man no Health from a priest, and still names his hour of death', () => {
    const starving = standing({ hunger: ONE }, { Health: STARVING_HEALTH });
    const alone = effectsOf(starving);
    expect(kindsOf(alone)).toEqual(['starving']);
    expect(alone[0]?.until).toContain('1:15');
    expect(besideTemple(starving, priest(0))).toEqual(alone);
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
    expect(effects[2]).toMatchObject({ secondsLeft: null, until: null });
    expect(firstPct(effects[2]?.text)).toBeGreaterThan(0);
    expect(effectsOf(ruled, { needs: false, foreign: true })).toEqual([]);
  });

  it('shows the practice course a person served in the trade he holds now, and in no other', () => {
    const trained = (jobType: number, practised: readonly number[]): EntitySnapshot => ({
      id: 1,
      components: { Settler: { tribe: 1, jobType }, SettlerProgress: { experience: [], practised } },
    });
    const NEEDLESS = { needs: false, foreign: false };
    expect(effectsOf(trained(JOB_SMITH, [JOB_PRIEST, JOB_SMITH]), NEEDLESS)).toEqual([
      {
        kind: 'practised',
        title: 'Kurs mistrzowski',
        text: `Zdobywa doświadczenie ×${PRACTISED_LEARNING_TIMES} w zawodzie: Kowal.`,
        secondsLeft: null,
        until: null,
      },
    ]);
    expect(effectsOf(trained(JOB_SMITH, [JOB_PRIEST]), NEEDLESS)).toEqual([]);
    expect(effectsOf(trained(JOB_SMITH, [JOB_SMITH]), { needs: false, foreign: true })).toEqual([]);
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
