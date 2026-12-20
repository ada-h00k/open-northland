import { type ContentSet, parseContentSet } from '@open-northland/data';

/** The fixture's carrier job, the one a nation's `carryUnits` names. */
const CARRIER = 24;
/** What a nation's pair carry lets a settler lift at once. */
export const PAIR_UNITS = 2;

/** `base` with `tribe`'s carriers, where `base` has the job, lifting {@link PAIR_UNITS} of one good at
 *  once, and every one of its settlers as many for a building's material. */
export function pairCarryContent(base: ContentSet, tribe: number): ContentSet {
  const carryUnits = base.jobs.some((job) => job.typeId === CARRIER) ? { [CARRIER]: PAIR_UNITS } : {};
  return parseContentSet({
    ...base,
    tribes: base.tribes.map((t) =>
      t.typeId === tribe ? { ...t, nation: { carryUnits, buildCarryUnits: PAIR_UNITS } } : t,
    ),
  });
}
