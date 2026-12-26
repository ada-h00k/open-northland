import { Projectile } from '../../components/index.js';
import { fx } from '../../core/fixed.js';
import type { Entity, World } from '../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition, positionXOfWorld } from '../../nav/halfcell.js';
import { worldX } from '../../nav/world-metric.js';
import type { SystemContext } from '../context.js';
import { mapPointDistance } from './shot-aim.js';

/** How many map points past a dodger his arrow comes down. Our balance. */
export const PASSED_ARROW_POINTS = 3;

/**
 * Let arrow `p`, about to strike `dodger`, fly on: it keeps its line and its speed to a new aim behind him
 * and comes down there as any stray does. False when it has no way on, and so comes down where it is: an
 * arrow already let by once is at the ground, one loosed at its own node has no line, and none leaves the map.
 */
export function flyPast(world: World, ctx: SystemContext, p: Entity, dodger: Entity): boolean {
  const { terrain } = ctx;
  const { originX, originY, aimX, aimY, launchTick, landTick, passed } = world.get(p, Projectile);
  const flownPoints = mapPointDistance({ x: originX, y: originY }, { x: aimX, y: aimY });
  if (terrain === undefined || passed !== undefined || flownPoints === 0) return false;
  // The line runs straight in world columns, which a Position's staggered rows bend.
  const points = fx.fromInt(PASSED_ARROW_POINTS);
  const flown = fx.fromInt(flownPoints);
  const worldAimX = worldX(aimX, aimY);
  const onX = fx.div(fx.mul(fx.sub(worldAimX, worldX(originX, originY)), points), flown);
  const onY = fx.div(fx.mul(fx.sub(aimY, originY), points), flown);
  const y = fx.add(aimY, onY);
  const x = positionXOfWorld(fx.add(worldAimX, onX), y);
  if (!terrain.inBounds(nodeHxOfPosition(x, y), nodeHyOfPosition(x, y))) return false;
  // A flight reaches its aim the tick before it lands, so the arrow passed him then.
  const passedTick = landTick - 1;
  const flightTicks = Math.max(1, passedTick - launchTick);
  const onTicks = Math.max(1, Math.round((PASSED_ARROW_POINTS * flightTicks) / flownPoints));
  const shot = world.mut(p, Projectile);
  shot.target = null;
  shot.passed = { by: dodger, x: aimX, y: aimY, tick: passedTick };
  shot.aimX = x;
  shot.aimY = y;
  shot.landTick = landTick + onTicks;
  return true;
}
