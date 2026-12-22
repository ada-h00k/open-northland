/**
 * How far (map points) an owned combatant looks for an enemy to advance on - the radius an ATTACK fighter
 * scans around itself whatever its weapon's reach, and a fleeing unit for a threat. Original behavior.
 */
export const SIGHT_RADIUS_NODES = 18;

/** How far from its stay point a wild herd leader looks for a victim, in map points; one without a stay
 *  point looks around itself. Original behavior. */
export const ANIMAL_AGGRO_RADIUS_NODES = 20;

/** How far from its stay point, in map points, a wild herd leader takes up a target, and how far an angry
 *  attacker walks from it before it lets its target go. Original behavior: on each map point an angry adult
 *  leader walks to its target it looks again for a victim nearer its stay point while within this range, and
 *  past it drops its target and goes back to its stay. A provoked animal whose anger lapsed has no leash: its
 *  attack runs until the target is gone or the walk to it fails. */
export const ANIMAL_ACQUIRE_RANGE_NODES = 40;
