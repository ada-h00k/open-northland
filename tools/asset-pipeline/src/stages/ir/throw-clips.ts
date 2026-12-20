import type {
  AtomicAnimation,
  BobSequenceSet,
  GfxAnimAtomic,
  JobGraphics,
  JobType,
  TribeType,
} from '@open-northland/data';

// The throw of a carried javelin. The soldier bodies carry a spear throw the original binds to no atomic;
// Open Northland binds it for every fighting job whose body draws it, timed off the tribe's spear attack.
// A soldier of another weapon class throws as the tribe's spearman, whose body holds the spear.

/** The atomic slot the sim plays a throw in, and the attack slot a fighting job binds. */
const THROW_ATOMIC = 83;
const ATTACK_ATOMIC = 81;
const THROW_SEQUENCE = 'human_man_Warrior_spear_throw';
const SPEAR_ATTACK_SEQUENCE = 'human_man_Warrior_spear_attack';
/** A soldier clip stores six facings and mirrors the other two. */
const STORED_FACINGS = 6;
/** The clip frame the spear has left the hand on, measured on the viking body's drawn frames. */
const RELEASE_FRAME = 12;
const EVENT_ATTACK = 25;
const EVENT_SOUND = 34;

type ThrowTribe = Pick<TribeType, 'typeId' | 'id' | 'atomicBindings'>;

export interface ThrowClipTables<T extends ThrowTribe> {
  readonly tribes: readonly T[];
  readonly jobs: readonly Pick<JobType, 'typeId' | 'baseJob' | 'plays'>[];
  readonly jobGraphics: readonly Pick<JobGraphics, 'tribe' | 'job' | 'body'>[];
  readonly bobSequences: readonly BobSequenceSet[];
  readonly gfxAtomics: readonly GfxAnimAtomic[];
  readonly atomicAnimations: readonly AtomicAnimation[];
}

export type ThrowClips<T extends ThrowTribe> = Pick<
  ThrowClipTables<T>,
  'tribes' | 'gfxAtomics' | 'atomicAnimations'
>;

/** Bind the throw clip for every tribe with a spear attack to copy the facing order and timing from. A
 *  job the pack already binds a throw for keeps its own. */
export function withEngineThrowClips<T extends ThrowTribe>(tables: ThrowClipTables<T>): ThrowClips<T> {
  const gfxAtomics = [...tables.gfxAtomics];
  const atomicAnimations = [...tables.atomicAnimations];
  const tribes = tables.tribes.map((tribe) => {
    const spear = tables.gfxAtomics.find(
      (g) => g.tribe === tribe.typeId && g.action === ATTACK_ATOMIC && g.bodySeq === SPEAR_ATTACK_SEQUENCE,
    );
    if (spear === undefined) return tribe;
    const spearman = spearmanOf(tables, tribe.typeId);
    const name = `${tribe.id}_soldier_throw`;
    const bound: ThrowTribe['atomicBindings'] = [];
    let length = 0;
    for (const { jobType, atomicId } of tribe.atomicBindings) {
      if (atomicId !== ATTACK_ATOMIC || bound.some((b) => b.jobType === jobType)) continue;
      if (tribe.atomicBindings.some((b) => b.jobType === jobType && b.atomicId === THROW_ATOMIC)) continue;
      const lookJob =
        spearman !== undefined &&
        inRanksOf(tables, jobType, spearman.job) &&
        !wieldsSpear(tables, tribe.typeId, jobType)
          ? spearman.job
          : undefined;
      const sequences = bodySequences(tables, tribe.typeId, lookJob ?? jobType);
      const thrown = sequences?.find((s) => s.name === THROW_SEQUENCE);
      const attack = sequences?.find((s) => s.name === SPEAR_ATTACK_SEQUENCE);
      if (thrown === undefined || attack === undefined) continue;
      const frames = thrown.length / STORED_FACINGS;
      // One clip times a tribe's throw, so a body that draws it at another length keeps its attack clip.
      if (!Number.isInteger(frames) || (length > 0 && frames !== length)) continue;
      length = frames;
      const attackBlock = attack.length / STORED_FACINGS;
      gfxAtomics.push({
        tribe: tribe.typeId,
        job: jobType,
        action: THROW_ATOMIC,
        bodySeq: THROW_SEQUENCE,
        dirFrames: spear.dirFrames.map((frames) => {
          const block = Math.floor((frames[0] ?? 0) / attackBlock);
          return Array.from({ length }, (_, frame) => block * length + frame);
        }),
        mode: 0,
        ...(lookJob !== undefined ? { lookJob } : {}),
      });
      bound.push({ jobType, atomicId: THROW_ATOMIC, animation: name });
    }
    if (bound.length === 0) return tribe;
    atomicAnimations.push(throwAnimation(tables, tribe, spear.job, name, length));
    return { ...tribe, atomicBindings: [...tribe.atomicBindings, ...bound] };
  });
  return { tribes, gfxAtomics, atomicAnimations };
}

const spearAttacks = (tables: ThrowClipTables<ThrowTribe>, tribe: number): GfxAnimAtomic[] =>
  tables.gfxAtomics.filter(
    (g) => g.tribe === tribe && g.action === ATTACK_ATOMIC && g.bodySeq === SPEAR_ATTACK_SEQUENCE,
  );

function wieldsSpear(tables: ThrowClipTables<ThrowTribe>, tribe: number, job: number): boolean {
  return spearAttacks(tables, tribe).some((g) => g.job === job);
}

/** The tribe's spear soldier the other weapon classes throw as: the last spear class of the ranks, a
 *  hero apart. */
function spearmanOf(tables: ThrowClipTables<ThrowTribe>, tribe: number): GfxAnimAtomic | undefined {
  return spearAttacks(tables, tribe)
    .filter((g) => tables.jobs.find((j) => j.typeId === g.job)?.plays?.hero === undefined)
    .sort((a, b) => b.job - a.job)[0];
}

/** Whether `job` is a soldier of the profession `spearJob` plays, no hero. */
function inRanksOf(tables: ThrowClipTables<ThrowTribe>, job: number, spearJob: number): boolean {
  const plays = (id: number) => tables.jobs.find((j) => j.typeId === id)?.plays;
  const own = plays(job);
  return own !== undefined && own.hero === undefined && own.profession === plays(spearJob)?.profession;
}

/** The sequences of the body `job` of `tribe` draws: its own record's, else its base job's. A body that
 *  ships no table of its own draws no throw: the pack's soldier bodies without one leave those bobs empty. */
function bodySequences(
  tables: ThrowClipTables<ThrowTribe>,
  tribe: number,
  job: number,
): BobSequenceSet['sequences'] | undefined {
  const seen = new Set<number>();
  for (let at: number | undefined = job; at !== undefined && !seen.has(at); ) {
    seen.add(at);
    const row = tables.jobGraphics.find((g) => g.tribe === tribe && g.job === at);
    if (row !== undefined) {
      const lib = libraryName(row.body);
      return tables.bobSequences.find((set) => libraryName(set.imagelib) === lib)?.sequences;
    }
    const current: number = at;
    at = tables.jobs.find((j) => j.typeId === current)?.baseJob;
  }
  return undefined;
}

function libraryName(path: string): string {
  return (path.split(/[\\/]/).pop() ?? path).toLowerCase();
}

/** The throw's timing: the spear attack's need events where they stand, its sound as the arm comes
 *  forward and the release on {@link RELEASE_FRAME}. */
function throwAnimation(
  tables: ThrowClipTables<ThrowTribe>,
  tribe: ThrowTribe,
  spearJob: number,
  name: string,
  length: number,
): AtomicAnimation {
  const attackName = tribe.atomicBindings.find(
    (b) => b.jobType === spearJob && b.atomicId === ATTACK_ATOMIC,
  )?.animation;
  const attack = tables.atomicAnimations.find((a) => a.name === attackName);
  const events = (attack?.events ?? []).flatMap((event) => {
    if (event.type === EVENT_ATTACK) return [];
    if (event.type === EVENT_SOUND) return [{ ...event, at: RELEASE_FRAME - 1 }];
    return event.at < length ? [event] : [];
  });
  events.push({ at: RELEASE_FRAME, type: EVENT_ATTACK, extended: false });
  return { id: name, name, length, interruptible: false, events: events.sort((a, b) => a.at - b.at) };
}
