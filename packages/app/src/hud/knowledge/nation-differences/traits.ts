import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { JOB_BREEDER, JOB_SOLDIER_SWORD, JOB_SOLDIER_UNARMED } from '@open-northland/content/catalog/jobs';
import { type NationTraits, PRAYER_SITE, type SoldierTraits, type TribeType } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import { components, systems } from '@open-northland/sim';
import type { KnowledgeBase } from '@open-northland/world-view/knowledge/model';
import { PCT_PER_TENTH, riteWords } from '../../rite-words.js';
import { CAP_POINTS, COMBAT_TARGETS, soldierTraitsOfTribe, stepSeconds } from '../combat.js';
import { numberText, preciseSecondsText, stepsText } from '../entry-format.js';
import { workDrainPerMinutePct } from '../facts/life.js';
import { minutes, PERCENT } from '../facts/reader.js';
import { CARRY_STEP_EXTRA_SECONDS } from '../facts/work.js';
import { differencesOf, mergeAlike, modifierText, type NationDifference } from './model.js';
import { armourSubject, goodSubject, houseSubject, jobSubject, plainSubject } from './subjects.js';

type RuleRows = (base: KnowledgeBase) => readonly NationDifference[];

/** One reader per trait, so a trait added to the schema does not compile until a row states it. */
type RowsPerTrait<Traits> = { readonly [Trait in keyof Traits]-?: RuleRows };

/** A tribe no record names: every trait reader answers it with the standard rule. */
const NO_NATION = -1;

const copy = () => messages().knowledge.entry.nation;
const pctText = (pct: number): string => `${numberText(pct)}%`;
/** A chance or limit no nation has by the standard rule stays blank there. */
const gainedPctText = (pct: number): string => (pct === 0 ? '' : pctText(pct));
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

/** The good a rule on `good` names; a catch is raw food, which the window only knows as the dish it becomes,
 *  so its trade says enough. */
const namedGood = (base: KnowledgeBase, good: number): number | undefined =>
  base.goodByType.get(good)?.typeId === good ? good : undefined;

/** Whether `tribe` walks at full pace with the good a pace row of `job` names, or with its unnamed catch. */
const haulsFree = (base: KnowledgeBase, tribe: number, job: number, named: number | undefined): boolean =>
  (nationOf(base, tribe)?.carryFreeGoods[job] ?? []).some((good) => namedGood(base, good) === named);

/** Whether every nation that carries `good` free has a pace row naming the same, which tells both. */
const toldByPace = (base: KnowledgeBase, job: number, good: number): boolean => {
  const named = namedGood(base, good);
  return base.tribes.every(({ typeId }) => {
    if (!haulsFree(base, typeId, job, named)) return true;
    const lines = nationOf(base, typeId)?.workPacePct.filter((line) => line.jobType === job) ?? [];
    return lines.some(({ goodTypes, pct }) => {
      const same = named === undefined ? goodTypes.length === 0 : goodTypes.includes(named);
      return same && pct !== PERCENT;
    });
  });
};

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
          write: modifierText,
          extra: (tribe) => (haulsFree(base, tribe, job, good) ? copy().values.freeLoad : undefined),
          note: (tribe) =>
            haulsFree(base, tribe, job, good)
              ? formatMessage(copy().notes.freeLoad, { value: preciseSecondsText(CARRY_STEP_EXTRA_SECONDS) })
              : undefined,
        }),
      );
    });
  },
  productionBonusTenths: (base) =>
    acrossNations(base, (traits) => typesIn(traits.productionBonusTenths)).flatMap((good) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.production,
        subjects: [goodSubject(base, good)],
        standard: PERCENT,
        read: (tribe) => PERCENT + systems.productionBonusTenthsOf(base.content, tribe, good) * PCT_PER_TENTH,
        write: modifierText,
        note: () => copy().notes.production,
      }),
    ),
  experienceMaxPct: (base) =>
    acrossNations(base, (traits) => typesIn(traits.experienceMaxPct)).flatMap((job) =>
      differencesOf(base, {
        group: 'experience',
        label: copy().rows.fullExperience,
        holder: plainSubject(copy().aspects.workshops),
        subjects: [jobSubject(base, job)],
        standard: PERCENT,
        read: (tribe) => systems.experienceMaxPctOf(base.content, tribe, job),
        write: pctText,
        note: () => copy().notes.workshops,
      }),
    ),
  carryFreeGoods: (base) => {
    const { content } = base;
    const jobs = acrossNations(base, (traits) => typesIn(traits.carryFreeGoods));
    return jobs.flatMap((job) =>
      acrossNations(base, (traits) => traits.carryFreeGoods[job] ?? []).flatMap((good) =>
        toldByPace(base, job, good)
          ? []
          : differencesOf(base, {
              group: 'economy',
              label: copy().rows.loadPenalty,
              holder: jobSubject(base, job),
              subjects: namedGood(base, good) === undefined ? [] : [goodSubject(base, good)],
              better: 'lower',
              standard: CARRY_STEP_EXTRA_SECONDS,
              read: (tribe) =>
                systems.carriesFree(content, tribe, job, good) ? 0 : CARRY_STEP_EXTRA_SECONDS,
              write: (seconds) =>
                seconds === 0
                  ? copy().values.none
                  : formatMessage(copy().values.perStep, { value: preciseSecondsText(seconds) }),
            }),
      ),
    );
  },
  carryUnits: (base) =>
    acrossNations(base, (traits) => typesIn(traits.carryUnits)).flatMap((job) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.carryUnits,
        subjects: [jobSubject(base, job)],
        relative: 'amount',
        standard: components.CARRY_CAPACITY,
        read: (tribe) => nationOf(base, tribe)?.carryUnits[job] ?? components.CARRY_CAPACITY,
        write: numberText,
      }),
    ),
  // Left to the nation's story and the building articles: the row above tells the same number of the carrier.
  buildCarryUnits: () => [],
  huntCadaverPct: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.huntYield,
      standard: PERCENT,
      read: (tribe) => systems.huntCadaverPctOf(base.content, tribe),
      write: modifierText,
      note: () => copy().notes.huntYield,
    }),
  slaughterYieldPct: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.slaughterYield,
      holder: jobSubject(base, JOB_BREEDER),
      standard: PERCENT,
      read: (tribe) => systems.slaughterYieldPctOf(base.content, tribe),
      write: modifierText,
    }),
  jobSightNodes: (base) =>
    acrossNations(base, (traits) => typesIn(traits.jobSightNodes)).flatMap((job) =>
      differencesOf(base, {
        group: 'economy',
        label: copy().rows.sight,
        holder: jobSubject(base, job),
        relative: 'amount',
        standard: systems.visionRadiusForJob(base.content, NO_NATION, job),
        read: (tribe) => systems.visionRadiusForJob(base.content, tribe, job),
        write: (nodes) => stepsText(nodes),
      }),
    ),
  houseAnyGround: (base) =>
    acrossNations(base, (traits) => traits.houseAnyGround).flatMap((house) =>
      differencesOf(base, {
        group: 'buildings',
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
      relative: 'amount',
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
      label: copy().rows.marchFatigue,
      better: 'lower',
      standard: PERCENT,
      read: (tribe) => systems.soldierWalkDrainPctOf(base.content, tribe),
      write: modifierText,
    }),
  fightExperiencePct: (base) =>
    differencesOf(base, {
      group: 'experience',
      label: copy().rows.experience,
      holder: plainSubject(copy().aspects.fight),
      standard: PERCENT,
      read: (tribe) => systems.fightExperiencePctOf(base.content, tribe),
      write: modifierText,
    }),
  soldierDrillLimit: (base) =>
    differencesOf(base, {
      group: 'experience',
      label: copy().rows.drillLimit,
      relative: 'amount',
      standard: systems.COIN_DRILL_LIMIT,
      read: (tribe) => systems.soldierDrillLimitOf(base.content, tribe) ?? systems.COIN_DRILL_LIMIT,
      write: pointsText,
      note: () => formatMessage(copy().notes.drillLimit, { full: numberText(CAP_POINTS) }),
    }),
};

const SOLDIER_ROWS: RowsPerTrait<SoldierTraits> = {
  damageTakenPct: (base) => {
    const targets = COMBAT_TARGETS.filter((target) => target.person);
    const rows = targets.flatMap((target) =>
      differencesOf(base, {
        group: 'soldiers',
        label: copy().rows.damageTaken,
        subjects: [armourSubject(base, target)],
        better: 'lower',
        standard: PERCENT,
        read: (tribe) => soldierTraitsOfTribe(base, tribe)?.damageTakenPct[target.column] ?? PERCENT,
        write: modifierText,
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
      write: gainedPctText,
      note: () => copy().notes.arrowBlock,
    }),
  stepTicks: (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.marchPace,
      standard: PERCENT,
      read: (tribe) =>
        Math.round((stepSeconds(0) * PERCENT) / stepSeconds(0, true, soldierTraitsOfTribe(base, tribe))),
      write: modifierText,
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
      write: modifierText,
    }),
};

const mixedHerdOfTribe = (base: KnowledgeBase, tribe: number) =>
  base.content.tribes.find((row) => row.typeId === tribe)?.mixedHerd;

const TRIBE_ROWS: RowsPerTrait<Pick<TribeType, 'mixedHerd' | 'practiceHouses' | 'templeRites'>> = {
  practiceHouses: (base) => {
    const houses = [...new Set(base.content.tribes.flatMap((tribe) => tribe.practiceHouses))];
    return houses.flatMap((house) =>
      differencesOf(base, {
        group: 'experience',
        label: copy().rows.practice,
        holder: houseSubject(base, house),
        standard: 0,
        read: (tribe) =>
          systems.tribePractisesAt(base.content, tribe, house) ? systems.PRACTICE_CAP_PCT : 0,
        write: (pct) => (pct === 0 ? '' : formatMessage(copy().values.upTo, { value: pctText(pct) })),
        note: () =>
          formatMessage(copy().notes.practice, {
            points: systems.PRACTICE_SESSION_PCT,
            minutes: numberText(minutes(systems.PRACTICE_COOLDOWN_TICKS)),
          }),
      }),
    );
  },
  templeRites: (base) => {
    const ritesOf = (tribe: number) => base.content.tribes.find((row) => row.typeId === tribe)?.templeRites;
    return base.content.buildings
      .filter((house) => house.prayerSite === PRAYER_SITE.temple)
      .flatMap((house) =>
        differencesOf(base, {
          group: 'buildings',
          label: copy().rows.rites,
          article: 'rites',
          holder: houseSubject(base, house.typeId),
          standard: 0,
          read: (tribe) => numberOf(ritesOf(tribe) !== undefined),
          write: (held) => (held > 0 ? copy().values.yes : copy().values.none),
          note: (tribe) => {
            const rites = ritesOf(tribe);
            if (rites === undefined) return undefined;
            const good = base.goodByType.get(rites.goodType)?.name ?? '';
            return components.RITES.map((rite) => riteWords(rite, rites, good)).join(' ');
          },
        }),
      );
  },
  mixedHerd: (base) =>
    differencesOf(base, {
      group: 'economy',
      label: copy().rows.mixedHerd,
      holder: jobSubject(base, JOB_BREEDER),
      standard: 0,
      read: (tribe) => numberOf(mixedHerdOfTribe(base, tribe) !== undefined),
      write: (mixed) => (mixed > 0 ? copy().values.severalSpecies : copy().values.oneSpecies),
      note: (tribe) => {
        const mixed = mixedHerdOfTribe(base, tribe);
        return mixed === undefined
          ? undefined
          : formatMessage(copy().notes.mixedHerd, {
              chances: mixed.alongPct.map(pctText).join(', '),
              limit: numberText(mixed.limit),
            });
      },
    }),
};

/** What the nations' own clips set, with no trait to name it. */
const CLIP_ROWS: readonly RuleRows[] = [
  (base) =>
    differencesOf(base, {
      group: 'experience',
      label: copy().rows.experience,
      holder: plainSubject(copy().aspects.drill),
      read: (tribe) => {
        const clip = systems.coinDrillClip(base.content, systems.playedIdentity(tribe, JOB_SOLDIER_UNARMED));
        return clip === undefined ? undefined : systems.coinDrillPointsOf(clip);
      },
      relative: 'amount',
      write: pointsText,
    }),
  (base) =>
    differencesOf(base, {
      group: 'soldiers',
      label: copy().rows.fightFatigue,
      better: 'lower',
      read: (tribe) => workDrainPerMinutePct(base, ATTACK_ATOMIC, JOB_SOLDIER_SWORD, tribe),
      write: (pct) =>
        pct === 0 ? copy().values.none : formatMessage(copy().values.perMinute, { value: pctText(pct) }),
      note: () => copy().notes.fightDrain,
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
