import type { BlazeSize } from '@open-northland/data';
import { TICKS_PER_SECOND } from '../core/loop.js';
import { defineComponent, type Entity, type World } from '../ecs/world.js';
import type { LingeringWound } from './lingering-wound.js';

// Fire in a fight, our rule.

/** Fire on a living body, a building or a vehicle, small or big, lit by a fiery blow (`EquipClass.fireOnHit`),
 *  a shot of Greek fire (`EquipClass.burningShots`) or a burning stone (`VehicleType.burningShots`). */
export const Ablaze = defineComponent<LingeringWound & { size: BlazeSize }>('Ablaze', 'combat', {
  simOnlyFields: ['by', 'player'],
});

/** A shooter whose shots fly alight: a bowman, a building that shoots, or a war vehicle. */
export const BurningShots = defineComponent<Record<string, never>>('BurningShots', 'combat', {
  simOnly: true,
});

/** Set `e`'s shots alight, or put them out. */
export function setBurningShots(world: World, e: Entity, on: boolean): void {
  if (!on) {
    if (world.has(e, BurningShots)) world.remove(e, BurningShots);
  } else if (!world.has(e, BurningShots)) world.add(e, BurningShots, {});
}

/** Percent of its damage a burning arrow deals, to a body and to a house, a wall or a vehicle. Our
 *  balance: a jar is cheap, so it serves a siege far more than a field battle. A burning siege shot deals its
 *  own, and leaves a {@link GroundFire} besides the fire it may set what it strikes to. */
export const BURNING_ARROW_VS_BODY_PCT = 115;
export const BURNING_ARROW_VS_STRUCTURE_PCT = 200;

/**
 * The fire a burning siege shot leaves where it came down: it burns every living body on its map point
 * and the six around it, once per {@link GROUND_FIRE_PULSE_TICKS}, until {@link outTick}. It spares houses,
 * walls and vehicles, which burn only when a blow sets them {@link Ablaze}; a wall never does.
 */
export const GroundFire = defineComponent<{
  /** The half-cell node the shot came down on. */
  hx: number;
  hy: number;
  litTick: number;
  outTick: number;
  /** Who loosed the shot, and its side: a burn is their blow. */
  source: Entity;
  player: number | null;
  /** The shot's munition, which a burn's hit event carries. */
  munitionType: number;
  /** The shot's `damagevalue` table, of which each pulse deals {@link GROUND_FIRE_PULSE_DAMAGE_PCT}. */
  damage: Readonly<Record<string, number>>;
}>('GroundFire', 'combat', { simOnlyFields: ['source', 'munitionType', 'damage'] });

// How long a ground fire burns, how often and how hard: approximations awaiting balance.
export const GROUND_FIRE_TICKS = 10 * TICKS_PER_SECOND;
export const GROUND_FIRE_PULSE_TICKS = TICKS_PER_SECOND;
export const GROUND_FIRE_PULSE_DAMAGE_PCT = 3;
