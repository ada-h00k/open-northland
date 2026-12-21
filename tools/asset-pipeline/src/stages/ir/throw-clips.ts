import {
  type AtomicAnimation,
  type BobSequenceSet,
  type GfxAnimAtomic,
  type JobGraphics,
  type JobType,
  THROW_CLIPS,
  type TribeType,
} from '@open-northland/data';

// The throws of the carried goods. The soldier bodies carry a spear throw and an axe throw the original
// binds to no atomic; Open Northland binds each for every fighting job whose body draws it, timed off the
// tribe's spear attack. A soldier of another weapon class whose own body lacks the throw, and an unarmed
// one, throws as the tribe's spearman, whose body holds it.

/** The attack slot a fighting job binds. */
const ATTACK_ATOMIC = 81;
const SPEAR_ATTACK_SEQUENCE = 'human_man_Warrior_spear_attack';
/** A soldier clip stores six facings and mirrors the other two. */
const STORED_FACINGS = 6;
const EVENT_ATTACK = 25;
const EVENT_SOUND = 34;

/** A throw the engine binds: its {@link THROW_CLIPS} row, the stem of the clip it names per tribe, and the
 *  clip frame the missile has left the hand on, measured on the viking body's drawn frames. */
interface EngineThrowClip {
  readonly atomicId: number;
  readonly sequence: string;
  readonly animation: string;
  readonly releaseFrame: number;
}

const ENGINE_THROW_CLIPS: readonly EngineThrowClip[] = [
  { ...THROW_CLIPS.spear, animation: 'soldier_throw', releaseFrame: 12 },
  { ...THROW_CLIPS.axe, animation: 'soldier_axe_throw', releaseFrame: 14 },
];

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

/** Bind each engine throw for every tribe with a spear attack to copy the facing order and timing from. A
 *  job the pack already binds that throw's slot for keeps its own. */
export function withEngineThrowClips<T extends ThrowTribe>(tables: ThrowClipTables<T>): ThrowClips<T> {
  const gfxAtomics = [...tables.gfxAtomics];
  const atomicAnimations = [...tables.atomicAnimations];
  const tribes = tables.tribes.map((tribe) => {
    const spear = tables.gfxAtomics.find(
      (g) => g.tribe === tribe.typeId && g.action === ATTACK_ATOMIC && g.bodySeq === SPEAR_ATTACK_SEQUENCE,
    );
    if (spear === undefined) return tribe;
    const bound: ThrowTribe['atomicBindings'] = [];
    for (const clip of ENGINE_THROW_CLIPS) {
      const out = bindThrow(tables, tribe, spear, clip);
      if (out === undefined) continue;
      gfxAtomics.push(...out.records);
      atomicAnimations.push(out.animation);
      bound.push(...out.bindings);
    }
    return bound.length === 0 ? tribe : { ...tribe, atomicBindings: [...tribe.atomicBindings, ...bound] };
  });
  return { tribes, gfxAtomics, atomicAnimations };
}

/** The records, bindings and timing of `clip` for `tribe`, or undefined when no body of it draws the throw. */
function bindThrow(
  tables: ThrowClipTables<ThrowTribe>,
  tribe: ThrowTribe,
  spear: GfxAnimAtomic,
  clip: EngineThrowClip,
):
  | { records: GfxAnimAtomic[]; bindings: ThrowTribe['atomicBindings']; animation: AtomicAnimation }
  | undefined {
  const spearman = spearmanOf(tables, tribe.typeId);
  const name = `${tribe.id}_${clip.animation}`;
  const records: GfxAnimAtomic[] = [];
  const bindings: ThrowTribe['atomicBindings'] = [];
  // The spear attack record's frames index its own body's attack, so that body sizes a facing block.
  const attack = bodySequences(tables, tribe.typeId, spear.job)?.find(
    (s) => s.name === SPEAR_ATTACK_SEQUENCE,
  );
  let length = 0;
  for (const { jobType, atomicId } of tribe.atomicBindings) {
    if (atomicId !== ATTACK_ATOMIC || bindings.some((b) => b.jobType === jobType)) continue;
    if (tribe.atomicBindings.some((b) => b.jobType === jobType && b.atomicId === clip.atomicId)) continue;
    // An unarmed soldier's body may list a throw it draws no frame of, so only a weapon class throws in
    // its own body.
    const own = armed(tables, jobType) ? throwBody(tables, tribe.typeId, jobType, clip) : undefined;
    const lookJob =
      own === undefined &&
      spearman !== undefined &&
      inRanksOf(tables, jobType, spearman.job) &&
      !wieldsSpear(tables, tribe.typeId, jobType)
        ? spearman.job
        : undefined;
    const thrown =
      own ?? (lookJob !== undefined ? throwBody(tables, tribe.typeId, lookJob, clip) : undefined);
    if (thrown === undefined || attack === undefined) continue;
    const frames = thrown.length / STORED_FACINGS;
    // One clip times a tribe's throw, so a body that draws it at another length keeps its attack clip.
    if (!Number.isInteger(frames) || (length > 0 && frames !== length)) continue;
    length = frames;
    const attackBlock = attack.length / STORED_FACINGS;
    records.push({
      tribe: tribe.typeId,
      job: jobType,
      action: clip.atomicId,
      bodySeq: clip.sequence,
      dirFrames: spear.dirFrames.map((frames) => {
        const block = Math.floor((frames[0] ?? 0) / attackBlock);
        return Array.from({ length }, (_, frame) => block * length + frame);
      }),
      mode: 0,
      ...(lookJob !== undefined ? { lookJob } : {}),
    });
    bindings.push({ jobType, atomicId: clip.atomicId, animation: name });
  }
  if (bindings.length === 0) return undefined;
  return {
    records,
    bindings,
    animation: throwAnimation(tables, tribe, spear.job, name, length, clip.releaseFrame),
  };
}

/** The throw `clip` in the body `job` of `tribe` draws, or undefined when that body lacks it. */
function throwBody(
  tables: ThrowClipTables<ThrowTribe>,
  tribe: number,
  job: number,
  clip: EngineThrowClip,
): BobSequenceSet['sequences'][number] | undefined {
  return bodySequences(tables, tribe, job)?.find((s) => s.name === clip.sequence);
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

const armed = (tables: ThrowClipTables<ThrowTribe>, job: number): boolean =>
  tables.jobs.find((j) => j.typeId === job)?.plays?.armed === true;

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
 *  forward and the release on `releaseFrame`. */
function throwAnimation(
  tables: ThrowClipTables<ThrowTribe>,
  tribe: ThrowTribe,
  spearJob: number,
  name: string,
  length: number,
  releaseFrame: number,
): AtomicAnimation {
  const attackName = tribe.atomicBindings.find(
    (b) => b.jobType === spearJob && b.atomicId === ATTACK_ATOMIC,
  )?.animation;
  const attack = tables.atomicAnimations.find((a) => a.name === attackName);
  const events = (attack?.events ?? []).flatMap((event) => {
    if (event.type === EVENT_ATTACK) return [];
    if (event.type === EVENT_SOUND) return [{ ...event, at: releaseFrame - 1 }];
    return event.at < length ? [event] : [];
  });
  events.push({ at: releaseFrame, type: EVENT_ATTACK, extended: false });
  return { id: name, name, length, interruptible: false, events: events.sort((a, b) => a.at - b.at) };
}
