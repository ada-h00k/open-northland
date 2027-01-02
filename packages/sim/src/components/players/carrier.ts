import type { Component, Entity, World } from '../../ecs/world.js';

/** `player`'s carrier of a per-player component, or null when it has none. The lowest-id carrier wins should
 *  more than one ever exist. */
export function playerCarrier(
  world: World,
  component: Component<{ player: number }>,
  player: number,
): Entity | null {
  let best: Entity | null = null;
  for (const e of world.query(component)) {
    if (world.get(e, component).player !== player) continue;
    if (best === null || e < best) best = e;
  }
  return best;
}
