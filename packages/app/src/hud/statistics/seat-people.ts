import type { ContentSet, EquipCategory } from '@open-northland/data';
import { ONE, systems, type WorldSnapshot } from '@open-northland/sim';
import { shortOfExperienceLimit } from '@open-northland/world/game/assistant-shortages';
import {
  customRulesIn,
  isFemale,
  isMonster,
  isWildlife,
  num,
  playedJobType,
  residenceHomeOf,
  type SnapshotEntity,
  settlerExperienceOf,
  settlerPracticeOf,
  settlerSkillOf,
  settlersOwnedBy,
  settlerTribeOf,
  storedNeedsOf,
  workplaceOf,
} from '@open-northland/world/game/snapshot/index';
import { residentKindOf } from '../tool-panel/residents/projection.js';
import type { ResidentKind } from '../tool-panel/residents/rows.js';
import { PERCENT } from './percent.js';

/** A good in one of a person's equipment slots. */
export interface HeldGood {
  readonly goodType: number;
  readonly slot: EquipCategory;
}

/** One of the seat's people as the people tab counts them. */
export interface SeatPerson {
  readonly id: number;
  /** Who the person is, as the residents window groups its people. */
  readonly kind: ResidentKind;
  /** A monster of the seat's army, whatever job its species is played as. */
  readonly monster: boolean;
  readonly female: boolean;
  /** The job the person is played as: a soldier's class, a hero's own; null for none. */
  readonly jobType: number | null;
  readonly housed: boolean;
  /** Every filled equipment slot; a carried good once per slot it fills. */
  readonly held: readonly HeldGood[];
  /** A fighter's personal fight counter as a whole percent of its full, as his panel shows it; null for
   *  anyone who does not fight. */
  readonly fightPct: number | null;
  readonly hunger: PersonHunger;
  /** The people the person belongs to; null for one of no tribe. */
  readonly tribe: number | null;
  /** The skill earned at work, raw XP by experience track. */
  readonly skill: ReadonlyMap<number, number>;
  /** The percent school practice adds to each trade practised, by trade. */
  readonly practicePct: ReadonlyMap<number, number>;
  /** Whether the seat's assistant would still hand the person a good that raises experience: less
   *  experience than its limit. */
  readonly underExperienceLimit: boolean;
  /** The building the person is posted at; null for none. */
  readonly workplace: number | null;
}

/** How a person's Energy stands: enough, low enough to look for food, or empty, which costs health. */
export type PersonHunger = 'fed' | 'hungry' | 'starving';

/** Any seat's people off the owner index; the window asks only for the seat it may show. */
export interface StatisticsPeople {
  people(seat: number): readonly SeatPerson[];
}

const SINGLE_SLOTS = ['boots', 'tool', 'weapon', 'armor'] as const;

function fightPctOf(ent: SnapshotEntity): number {
  const points = systems.personalFightPoints(settlerExperienceOf(ent.components));
  return Math.trunc((points * PERCENT) / systems.FIGHT_EXPERIENCE_FULL);
}

/** Off the bars as last stored, which stand on the same side of both levels as the current ones. */
function hungerOf(ent: SnapshotEntity): PersonHunger {
  const hunger = storedNeedsOf(ent)?.hunger;
  if (hunger === undefined) return 'fed';
  if (hunger >= ONE) return 'starving';
  return hunger >= systems.NEED_DRIVE_THRESHOLD ? 'hungry' : 'fed';
}

function heldGoods(ent: SnapshotEntity): HeldGood[] {
  const eq = ent.components.Equipment as Readonly<Record<string, unknown>> | undefined;
  if (eq === undefined) return [];
  const goodOf = (slot: unknown): number | undefined =>
    num((slot as { goodType?: unknown } | null)?.goodType);
  const held: HeldGood[] = [];
  for (const slot of SINGLE_SLOTS) {
    const goodType = goodOf(eq[slot]);
    if (goodType !== undefined) held.push({ goodType, slot });
  }
  const misc = Array.isArray(eq.misc) ? (eq.misc as unknown[]) : [];
  for (const entry of misc) {
    const goodType = goodOf(entry);
    if (goodType !== undefined) held.push({ goodType, slot: 'misc' });
  }
  return held;
}

const NO_PRACTICE: ReadonlyMap<number, number> = new Map();

function practicePcts(ent: SnapshotEntity, slowdown: number): ReadonlyMap<number, number> {
  const { practice } = settlerPracticeOf(ent.components);
  if (practice.size === 0) return NO_PRACTICE;
  return new Map([...practice].map(([job, points]) => [job, systems.practicePercent(points, slowdown)]));
}

/** The reader over the session's latest snapshot, by each seat's experience limit: one walk over the seat's
 *  settlers per call, so a caller asks only while it shows them and not every frame. */
export function snapshotPeople(
  snapshot: () => WorldSnapshot,
  content: ContentSet,
  experienceLimitOf: (seat: number) => number,
): StatisticsPeople {
  return {
    people(seat) {
      const people: SeatPerson[] = [];
      const latest = snapshot();
      const slowdown = customRulesIn(latest).learningSlowdownFactor;
      const limit = experienceLimitOf(seat);
      for (const ent of settlersOwnedBy(latest, seat)) {
        if (isWildlife(ent)) continue;
        const jobType = playedJobType(content, ent) ?? null;
        const kind = residentKindOf(content, ent, jobType);
        const monster = isMonster(ent);
        const fights = monster || kind === 'soldier' || kind === 'hero';
        people.push({
          id: ent.id,
          kind,
          monster,
          female: isFemale(ent),
          jobType,
          housed: residenceHomeOf(ent) !== undefined,
          held: heldGoods(ent),
          fightPct: fights ? fightPctOf(ent) : null,
          hunger: hungerOf(ent),
          tribe: settlerTribeOf(ent) ?? null,
          skill: settlerSkillOf(ent.components),
          practicePct: practicePcts(ent, slowdown),
          underExperienceLimit:
            jobType !== null && shortOfExperienceLimit(latest, content, ent, jobType, limit, slowdown),
          workplace: workplaceOf(ent) ?? null,
        });
      }
      return people;
    },
  };
}
