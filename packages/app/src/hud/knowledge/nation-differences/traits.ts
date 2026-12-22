import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import {
  JOB_BREEDER,
  JOB_CIVILIST,
  JOB_HUNTER,
  JOB_SOLDIER_SWORD,
  JOB_SOLDIER_UNARMED,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import type { NationTraits, SoldierTraits, TribeType } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { components, systems } from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { CAP_POINTS, combatTargets, soldierTraitsOfTribe, stepSeconds } from '../combat.js';
import { numberText, preciseSecondsText, secondsText, stepsText } from '../entry-format.js';
import { workDrainPerMinutePct } from '../facts/life.js';
import { clipSeconds, minutes, PERCENT } from '../facts/reader.js';
import { CARRY_STEP_EXTRA_SECONDS } from '../facts/work.js';
import { differencesOf, mergeAlike, type NationDifference } from './model.js';
import { armourSubject, goodSubject, houseSubject, jobSubject } from './subjects.js';

type RuleRows = (base: KnowledgeBase) => readonly NationDifference[];

/** One reader per trait, so a trait added to the schema does not compile until a row states it. */
type RowsPerTrait<Traits> = { readonly [Trait in keyof Traits]-?: RuleRows };

/** A tribe no record names: every trait reader answers it with the standard rule. */
const NO_NATION = -1;
/** Production bonuses are stored in tenths of a piece. */
const TENTHS = 10;
const MAKE_LOVE_ATOMIC = 78;

const copy = () => messages().knowledge.entry.nation;
const pctText = (pct: number): string => `${numberText(pct)}%`;
const numberOf = (flag: boolean | undefined): number => (flag === true ? 1 : 0);
const pointsText = (points: number): string =>
  formatMessage(copy().values.points, { points: numberText(points) });

const nationOf = (base: KnowledgeBase, tribe: number): NationTraits | undefined =>
  base.content.tribes.find((row) => row.typeId === tribe)?.nation;

/** The distinct numbers `pick` lists over the playable nations, in tribe order. */
function acrossNations(
  base: KnowledgeBase,
  pick: (traits: NationTraits) => readonly number[],
): readonly number[] {
  return [
    ...new Set(
      base.tribes.flatMap(({ typeId }) => {
        const traits = nationOf(base, typeId);
        return traits === undefined ? [] : pick(traits);
      }),
    ),
  ];
}

const typesIn = (record: Readonly<Record<string, unknown>>): readonly number[] =>
  Object.keys(record).map(Number);

/** The pieces one batch of `goodType` makes before any bonus. */
function batchOf(base: KnowledgeBase, goodType: number): number {
  for (const { recipes } of base.buildings) {
    const made = recipes.flatMap((recipe) => recipe.outputs).find((out) => out.goodType === goodType);
    if (made !== undefined) return made.amount;
  }
  return 1;
}

const NATION_ROWS: RowsPerTrait<NationTraits> = {
  workPacePct: (base) => {
    const { content } = base;
    const jobs = acrossNations(base, (traits) => traits.workPacePct.map((line) => line.jobType));
    return jobs.flatMap((job) => {
      const lines = base.tribes.flatMap(
        ({ typeId }) => nationOf(base, typeId)?.workPacePct.filter((line) => line.jobType === job) ?? [],
      );
      const goods = new Set<number | undefined>(
        lines.flatMap((line) => (line.goodTypes.length === 0 ? [undefined] : line.goodTypes)),
      );
      return [...goods].flatMap((good) =>
        differencesOf(base, {
          group: 'economy',
          label: copy().rows.workPace,
          holder: jobSubject(base, job),
          subjects: good === undefined ? [] : [goodSubject(base, good)],
          standard: PERCENT,
          read: (tribe) => systems.workPacePctOf(content, tribe, job, good),
          write: pctText,
        }),
      );
    });
  },
  productionBonusTenths: (base) =>
    acrossNations(base, (traits) => typesIn(traits.productionBonusTenths)).flatMap((good) => {
      const batch = batchOf(base, good);
      return differencesOf(base, {
        group: 'economy',
        label: copy().rows.batch,
        subjects: [goodSubject(base, good)],
        relative: true,
        standard: batch,
        read: (tribe) => batch * (1 + systems.productionBonusTenthsOf(base.content, tribe, good) / TENTHS),
        write: numberText,
        note: () => copy().notes.batch,
      });
    }),
  experienceCurvePct: (base) =>
    acrossNations(base, (traits) => typesIn(traits.experienceCurvePct)).flatMap((job) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.workshopLearning,
        subjects: [jobSubject(base, job)],
        standard: PERCENT,
        read: (tribe) => systems.experienceCurvePctOf(base.content, tribe, job),
        write: pctText,
        note: (_, pct) =>
          formatMessage(copy().notes.workshopLearning, { pct: numberText((PERCENT * PERCENT) / pct) }),
      }),
    ),
  carryFreeGoods: (base) => {
    const { content } = base;
    const jobs = acrossNations(base, (traits) => typesIn(traits.carryFreeGoods));
    return jobs.flatMap((job) =>
      acrossNations(base, (traits) => traits.carryFreeGoods[job] ?? []).flatMap((good) =>
        differencesOf(base, {
          group: 'economy',
          label: copy().rows.loadedStep,
          holder: jobSubject(base, job),
          // A catch is raw food, which the window only knows as the dish it becomes: the trade says enough.
          subjects: base.goodByType.get(good)?.typeId === good ? [goodSubject(base, good)] : [],
          better: 'lower',
          standard: CARRY_STEP_EXTRA_SECONDS,
          read: (tribe) => (systems.carriesFree(content, tribe, job, good) ? 0 : CARRY_STEP_EXTRA_SECONDS),
          write: (seconds) => (seconds === 0 ? secondsText(0) : preciseSecondsText(seconds)),
        }),
      ),
    );
  },
  carryUnits: (base) =>
    acrossNations(base, (traits) => typesIn(traits.carryUnits)).flatMap((job) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.carryUnits,
        holder: jobSubject(base, job),
        relative: true,
        standard: components.CARRY_CAPACITY,
        read: (tribe) => nationOf(base, tribe)?.carryUnits[job] ?? components.CARRY_CAPACITY,
        write: numberText,
      }),
    ),
  buildCarryUnits: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.buildCarryUnits,
      relative: true,
      standard: components.CARRY_CAPACITY,
      read: (tribe) => nationOf(base, tribe)?.buildCarryUnits ?? components.CARRY_CAPACITY,
      write: numberText,
      note: () => copy().notes.buildCarryUnits,
    }),
  huntCadaverPct: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.huntYield,
      holder: jobSubject(base, JOB_HUNTER),
      standard: PERCENT,
      read: (tribe) => systems.huntCadaverPctOf(base.content, tribe),
      write: pctText,
      note: () => copy().notes.huntYield,
    }),
  jobSightNodes: (base) =>
    acrossNations(base, (traits) => typesIn(traits.jobSightNodes)).flatMap((job) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.sight,
        holder: jobSubject(base, job),
        relative: true,
        standard: systems.visionRadiusForJob(base.content, NO_NATION, job),
        read: (tribe) => systems.visionRadiusForJob(base.content, tribe, job),
        write: (nodes) => stepsText(nodes),
      }),
    ),
  houseAnyGround: (base) =>
    acrossNations(base, (traits) => traits.houseAnyGround).flatMap((house) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.ground,
        holder: houseSubject(base, house),
        standard: 0,
        read: (tribe) => numberOf(systems.houseOnAnyGround(base.content, tribe, house)),
        write: (any) => (any > 0 ? copy().values.anyGround : copy().values.grass),
      }),
    ),
  childFoodExtra: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.childFood,
      better: 'lower',
      relative: true,
      standard: components.CHILD_FOOD_UNITS,
      read: (tribe) =>
        Math.min(
          components.MAX_CHILD_FOOD_UNITS,
          components.CHILD_FOOD_UNITS + systems.childFoodExtraOf(base.content, tribe),
        ),
      write: numberText,
      note: () => copy().notes.childFood,
    }),
  soldierWalkDrainPct: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.marchDrain,
      better: 'lower',
      standard: PERCENT,
      read: (tribe) => systems.soldierWalkDrainPctOf(base.content, tribe),
      write: pctText,
    }),
  fightExperiencePct: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.fightLearning,
      standard: PERCENT,
      read: (tribe) => systems.fightExperiencePctOf(base.content, tribe),
      write: pctText,
      note: () =>
        formatMessage(copy().notes.fightLearning, {
          full: numberText(CAP_POINTS),
          dealt: numberText(systems.FIGHT_EXPERIENCE_DEALT_PCT_AT_FULL),
          taken: numberText(systems.FIGHT_EXPERIENCE_TAKEN_PCT_AT_FULL),
        }),
    }),
  soldierDrillLimit: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.drillLimit,
      relative: true,
      standard: systems.COIN_DRILL_LIMIT,
      read: (tribe) => systems.soldierDrillLimitOf(base.content, tribe) ?? systems.COIN_DRILL_LIMIT,
      write: pointsText,
      note: () => formatMessage(copy().notes.drillLimit, { full: numberText(CAP_POINTS) }),
    }),
};

const SOLDIER_ROWS: RowsPerTrait<SoldierTraits> = {
  damageTakenPct: (base) => {
    const targets = combatTargets(base).filter((target) => target.person);
    const rows = targets.flatMap((target) =>
      differencesOf(base, {
        group: 'soldiers',
        label: copy().rows.damageTaken,
        subjects: [armourSubject(base, target)],
        better: 'lower',
        standard: PERCENT,
        read: (tribe) => soldierTraitsOfTribe(base, tribe)?.damageTakenPct[target.column] ?? PERCENT,
        write: pctText,
      }),
    );
    // A cut that holds in every armour needs no list of them.
    return mergeAlike(rows).map((row) =>
      row.subjects.length === targets.length ? { ...row, subjects: [] } : row,
    );
  },
  arrowBlock: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.arrowBlock,
      standard: 0,
      read: (tribe) => soldierTraitsOfTribe(base, tribe)?.arrowBlock?.chancePct ?? 0,
      write: pctText,
      note: () => copy().notes.arrowBlock,
    }),
  stepTicks: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.marchPace,
      standard: PERCENT,
      read: (tribe) =>
        Math.round((stepSeconds(0) * PERCENT) / stepSeconds(0, true, soldierTraitsOfTribe(base, tribe))),
      write: pctText,
      note: (tribe) =>
        formatMessage(copy().notes.marchPace, {
          own: preciseSecondsText(stepSeconds(0, true, soldierTraitsOfTribe(base, tribe))),
          usual: preciseSecondsText(stepSeconds(0)),
        }),
    }),
  equipmentWeightPct: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.gearWeight,
      better: 'lower',
      standard: PERCENT,
      read: (tribe) => soldierTraitsOfTribe(base, tribe)?.equipmentWeightPct ?? PERCENT,
      write: pctText,
    }),
};

const TRIBE_ROWS: RowsPerTrait<Pick<TribeType, 'breedsEveryPair' | 'practiceHouses'>> = {
  practiceHouses: (base) => {
    const houses = [...new Set(base.content.tribes.flatMap((tribe) => tribe.practiceHouses))];
    return houses.flatMap((house) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.practice,
        holder: houseSubject(base, house),
        standard: 0,
        read: (tribe) =>
          systems.tribePractisesAt(base.content, tribe, house) ? systems.PRACTICE_CAP_PCT : 0,
        write: (pct) =>
          pct === 0 ? copy().values.none : formatMessage(copy().values.upTo, { value: pctText(pct) }),
        note: () =>
          formatMessage(copy().notes.practice, {
            points: systems.PRACTICE_SESSION_PCT,
            minutes: numberText(minutes(systems.PRACTICE_COOLDOWN_TICKS)),
          }),
      }),
    );
  },
  breedsEveryPair: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.breedsEveryPair,
      holder: jobSubject(base, JOB_BREEDER),
      standard: 0,
      read: (tribe) => numberOf(base.content.tribes.find((row) => row.typeId === tribe)?.breedsEveryPair),
      write: (every) => (every > 0 ? copy().values.allSpecies : copy().values.oneSpecies),
      note: () => copy().notes.breedsEveryPair,
    }),
};

/** What the nations' own clips set, with no trait to name it. */
const CLIP_ROWS: readonly RuleRows[] = [
  (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.drillPoints,
      read: (tribe) => {
        const clip = systems.coinDrillClip(base.content, systems.playedIdentity(tribe, JOB_SOLDIER_UNARMED));
        return clip === undefined ? undefined : systems.coinDrillPointsOf(clip);
      },
      relative: true,
      write: pointsText,
    }),
  (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.fightDrain,
      better: 'lower',
      read: (tribe) => workDrainPerMinutePct(base, ATTACK_ATOMIC, JOB_SOLDIER_SWORD, tribe),
      write: (pct) => formatMessage(copy().values.perMinute, { value: pctText(pct) }),
      note: () => copy().notes.fightDrain,
    }),
  (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.makeLove,
      better: 'lower',
      read: (tribe) => {
        const spans = [JOB_WOMAN, JOB_CIVILIST].flatMap(
          (job) => clipSeconds(base, MAKE_LOVE_ATOMIC, job, tribe) ?? [],
        );
        return spans.length === 0 ? undefined : Math.max(...spans);
      },
      relative: true,
      write: secondsText,
    }),
];

export function traitDifferences(base: KnowledgeBase): readonly NationDifference[] {
  return [
    ...Object.values(SOLDIER_ROWS),
    ...Object.values(NATION_ROWS),
    ...Object.values(TRIBE_ROWS),
    ...CLIP_ROWS,
  ].flatMap((rows) => rows(base));
}
