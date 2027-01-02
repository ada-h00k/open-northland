import { defineComponent, type Entity, type World } from '../../ecs/world.js';
import { playerCarrier } from './carrier.js';

/**
 * The ground a player closed to his own people: nobody but a fighter goes there, or through it, unless he is
 * ordered to. At most one carrier entity exists per player, made by the first stroke and destroyed once
 * nothing is painted. Our rule; the original has no such zone.
 */
export const ForbiddenZone = defineComponent<{
  /** The player slot the zone belongs to (`[0, MAX_PLAYERS)`). */
  player: number;
  /** The painted half-cell nodes as `start, end` pairs over row-major node ids, `end` exclusive: ascending,
   *  apart from one another and never empty, so equal zones are equal lists. */
  runs: readonly number[];
}>('ForbiddenZone', 'players');

/** The brush's outline on the ground. */
export const FORBIDDEN_ZONE_SHAPES = ['circle', 'square'] as const;
export type ForbiddenZoneShape = (typeof FORBIDDEN_ZONE_SHAPES)[number];

/** The largest brush radius, in half-cell nodes. Authored. */
export const FORBIDDEN_ZONE_BRUSH_MAX = 24;

/** The most brush stamps one stroke command carries; a longer stroke is sent in parts. Authored. */
export const FORBIDDEN_ZONE_STROKE_MAX = 256;

/** `player`'s zone carrier, or null while he has painted nothing. */
export function forbiddenZoneEntity(world: World, player: number): Entity | null {
  return playerCarrier(world, ForbiddenZone, player);
}
