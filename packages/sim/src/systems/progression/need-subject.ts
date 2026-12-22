import { ownerOf, Settler, SettlerProgress } from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';

/** Who is asking a `needfor*` gate. */
export interface NeedSubject {
  readonly tribe: number;
  /** The owning player, or `undefined` for a neutral settler (which the gates do apply to). */
  readonly owner: number | undefined;
  /** The settler's current trade, null when it holds none. */
  readonly jobType: number | null;
  readonly experience: ReadonlyMap<number, number>;
  readonly learned: { readonly job: readonly number[]; readonly good: readonly number[] } | undefined;
}

export function needSubjectOf(world: World, settler: Entity): NeedSubject {
  const { experience, learned } = world.get(settler, SettlerProgress);
  const { tribe, jobType } = world.get(settler, Settler);
  return { tribe, owner: ownerOf(world, settler), jobType, experience, learned };
}

/** A {@link NeedSubject} a caller owns and refills, for a per-tick loop that keeps none past its gates. */
export type NeedSubjectScratch = { -readonly [K in keyof NeedSubject]: NeedSubject[K] };

export function emptyNeedSubject(): NeedSubjectScratch {
  return { tribe: 0, owner: undefined, jobType: null, experience: new Map(), learned: undefined };
}

/** {@link needSubjectOf} written into `into`. */
export function needSubjectInto(world: World, settler: Entity, into: NeedSubjectScratch): NeedSubject {
  const progress = world.get(settler, SettlerProgress);
  const settlerState = world.get(settler, Settler);
  into.tribe = settlerState.tribe;
  into.owner = ownerOf(world, settler);
  into.jobType = settlerState.jobType;
  into.experience = progress.experience;
  into.learned = progress.learned;
  return into;
}
