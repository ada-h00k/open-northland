import { Position, Resting, Sheltering } from '../../components/index.js';
import type { ChangeFeed, Entity, World } from '../../ecs/world.js';
import { isInside } from '../settlers/indoors.js';

/**
 * The shelter `e` is manning: the defence-mode building it claimed and reached, rather than one it is still
 * running to. A manned settler sits the fight out and is not a target itself, and its building fires for
 * it; a claimant still crossing the ground is an ordinary civilian.
 */
function mannedShelter(world: World, e: Entity): Entity | null {
  const shelter = reachedShelter(world, e);
  // A claim outlives a razed building until the DefenceSystem sheds it, so reading a gone shelter as
  // unmanned keeps every reader that wants the building's Position off that ordering.
  return shelter !== null && world.has(shelter, Position) ? shelter : null;
}

export function isManningShelter(world: World, e: Entity): boolean {
  return mannedShelter(world, e) !== null;
}

/** The shelter `e` claimed and stands inside, whether or not the building still stands. */
function reachedShelter(world: World, e: Entity): Entity | null {
  const claim = world.tryGet(e, Sheltering);
  return claim !== undefined && isInside(world, e, claim.shelter) ? claim.shelter : null;
}

/** Each world's claimants inside their shelters, listed per shelter and kept by the writes to the two
 *  stores a claimant's {@link reachedShelter} reads. */
interface ShelterRoster {
  readonly feed: ChangeFeed;
  /** The shelter each listed claimant stands inside. */
  readonly inside: Map<Entity, Entity>;
  /** The claimants inside each shelter, ascending; a shelter with none is absent. */
  readonly people: Map<Entity, Entity[]>;
}

const rosters = new WeakMap<World, ShelterRoster>();

/** The settlers each defence-mode building holds right now, in ascending id: the arrived claimants only, since
 *  one still crossing the field adds nothing to the building's fire. Costs the claims written since the last
 *  call and the occupied shelters, not every claim. */
export function shelterOccupancy(world: World): ReadonlyMap<Entity, readonly Entity[]> {
  const roster = rosterOf(world);
  const people = roster.people;
  if (roster.feed.drain((e) => relist(world, roster, e))) {
    roster.inside.clear();
    people.clear();
    for (const e of world.query(Sheltering)) relist(world, roster, e);
  }
  for (const shelter of people.keys()) {
    if (!world.has(shelter, Position)) return standingOnly(world, people);
  }
  return people;
}

function rosterOf(world: World): ShelterRoster {
  let roster = rosters.get(world);
  if (roster === undefined) {
    roster = {
      feed: world.watchChanges([Sheltering, Resting], [Sheltering, Resting]),
      inside: new Map(),
      people: new Map(),
    };
    rosters.set(world, roster);
    for (const e of world.query(Sheltering)) relist(world, roster, e);
    world.registerCacheVerifier('shelterOccupancy', () => verifyOccupancy(world));
  }
  return roster;
}

/** Move `e` to the list of the shelter it stands inside now, if any. */
function relist(world: World, roster: ShelterRoster, e: Entity): void {
  const was = roster.inside.get(e);
  const now = reachedShelter(world, e);
  if (was === now || (was === undefined && now === null)) return;
  if (was !== undefined) {
    const left = roster.people.get(was) ?? [];
    left.splice(left.indexOf(e), 1);
    if (left.length === 0) roster.people.delete(was);
    roster.inside.delete(e);
  }
  if (now !== null) {
    const list = roster.people.get(now);
    if (list === undefined) roster.people.set(now, [e]);
    else list.splice(firstAbove(list, e), 0, e);
    roster.inside.set(e, now);
  }
}

/** The index in ascending `list` of the first entity above `e`. */
function firstAbove(list: readonly Entity[], e: Entity): number {
  let at = list.length;
  while (at > 0 && (list[at - 1] as Entity) > e) at--;
  return at;
}

/** `people` without the shelters that no longer stand, whose claims the DefenceSystem has yet to shed. */
function standingOnly(
  world: World,
  people: ReadonlyMap<Entity, readonly Entity[]>,
): Map<Entity, readonly Entity[]> {
  const standing = new Map<Entity, readonly Entity[]>();
  for (const [shelter, list] of people) if (world.has(shelter, Position)) standing.set(shelter, list);
  return standing;
}

/** The held occupancy against a fresh walk over every claim. */
function verifyOccupancy(world: World): string[] {
  const held = shelterOccupancy(world);
  const fresh = new Map<Entity, Entity[]>();
  for (const e of world.canonicalQuery(Sheltering)) {
    const shelter = mannedShelter(world, e);
    if (shelter !== null) fresh.set(shelter, [...(fresh.get(shelter) ?? []), e]);
  }
  const same = ([shelter, list]: [Entity, Entity[]]): boolean => held.get(shelter)?.join() === list.join();
  if (fresh.size === held.size && [...fresh].every(same)) return [];
  return ['shelterOccupancy differs from a fresh walk over the claims'];
}
