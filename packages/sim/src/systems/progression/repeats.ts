import type { HumanJobExperienceType } from '@open-northland/data';

/**
 * Completed-work repeats a settler's raw XP on `track` represents: accrual adds `experienceFactor` per
 * completed work, so dividing it back out recovers the count the `needfor*` requirement gates and the
 * experience rows are stated in. Partial credit truncates, and a rate-0 track represents no repeats.
 */
export function experienceRepeats(xp: number, track: HumanJobExperienceType): number {
  return track.experienceFactor > 0 ? Math.trunc(xp / track.experienceFactor) : 0;
}

/** Requirements sum only the named tracks; XP retains the saved factor-scaled encoding. */
export function requirementRepeats(
  tracks: readonly HumanJobExperienceType[],
  experience: ReadonlyMap<number, number>,
  expTypes: readonly number[],
): number {
  let repeats = 0;
  // Plain loops: the gate is asked per settler per good, and a closure per track adds up.
  for (let i = 0; i < expTypes.length; i++) {
    const id = expTypes[i] as number;
    let track: HumanJobExperienceType | undefined;
    for (let t = 0; t < tracks.length && track === undefined; t++) {
      if (tracks[t]?.typeId === id) track = tracks[t];
    }
    const xp = experience.get(id) ?? 0;
    repeats += track === undefined ? xp : experienceRepeats(xp, track);
  }
  return repeats;
}

/** The raw XP worth `repeats` on an optional track - {@link experienceRepeats}' inverse. */
export function rawXpForRepeats(track: HumanJobExperienceType | undefined, repeats: number): number {
  return repeats * (track?.experienceFactor ?? 1);
}

/** The repeats a threshold asks for under the match's learning slowdown: its amount times the slowdown. Every
 *  reader of one, the sim's gates, the computer player and the HUD, goes through here. The slowdown is a
 *  project rule a host picks, not the original's. */
export function neededRepeats(requirement: { readonly amount: number }, slowdown: number): number {
  return requirement.amount * slowdown;
}
