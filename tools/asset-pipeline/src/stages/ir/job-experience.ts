import type { HumanJobExperienceType, TribeRecord } from '@open-northland/data';

/**
 * Fails the content build when a good-specific experience record names a profession the tribe table
 * does not enable for its good, or when two records claim the same profession and good: `trackFor`
 * would then resolve the pairing by table position.
 */
export function assertJobExperienceConsistent(
  tracks: readonly HumanJobExperienceType[],
  tribes: readonly TribeRecord[],
): void {
  const producers = producersByGood(tribes);
  // A partial mod tree may resolve the experience table without the tribe table; there is then nothing
  // to compare an owner against, and `resolveIniSources` promises such a run still yields an IR.
  const ownersAreKnown = producers.size > 0;
  const problems: string[] = [];
  const ownerOfPairing = new Map<string, number>();
  for (const track of tracks) {
    for (const good of track.goodTypes) {
      const jobs = producers.get(good);
      if (ownersAreKnown && (jobs === undefined || !jobs.has(track.jobType))) {
        const owners = [...(jobs ?? [])].sort((a, b) => a - b);
        problems.push(
          `"${track.id}" (type ${track.typeId}) specializes job ${track.jobType} on good ${good}, ` +
            (owners.length === 0
              ? 'which no jobEnablesGood row enables'
              : `which only job ${owners.join('/')} enables`),
        );
      }
      const pairing = `${track.jobType}:${good}`;
      const owner = ownerOfPairing.get(pairing);
      if (owner === undefined) ownerOfPairing.set(pairing, track.typeId);
      else {
        problems.push(
          `"${track.id}" (type ${track.typeId}) repeats the job ${track.jobType} / good ${good} ` +
            `specialization type ${owner} already owns`,
        );
      }
    }
  }
  if (problems.length > 0) {
    throw new Error(`ir: job experience records are inconsistent:\n  ${problems.join('\n  ')}`);
  }
}

/** Every job each tribe's `jobEnablesGood` edges name as making a good, unioned across tribes: a good
 *  may have several owners. */
function producersByGood(tribes: readonly TribeRecord[]): Map<number, Set<number>> {
  const producers = new Map<number, Set<number>>();
  for (const tribe of tribes) {
    for (const edge of tribe.jobEnables) {
      if (edge.kind !== 'good') continue;
      const jobs = producers.get(edge.targetId) ?? new Set<number>();
      jobs.add(edge.jobType);
      producers.set(edge.targetId, jobs);
    }
  }
  return producers;
}
