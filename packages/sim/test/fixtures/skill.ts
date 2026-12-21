import { SettlerProgress } from '../../src/components/index.js';
import type { Entity, World } from '../../src/ecs/world.js';

/** Give `e` `xp` raw XP on `track` as both his work count and his skill, as standard works earn it. */
export function setTrackXp(world: World, e: Entity, track: number, xp: number): void {
  const progress = world.mut(e, SettlerProgress);
  progress.experience.set(track, xp);
  progress.skill ??= new Map();
  progress.skill.set(track, xp);
}
