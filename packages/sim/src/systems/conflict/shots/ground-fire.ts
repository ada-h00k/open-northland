import {
  GROUND_FIRE_PULSE_DAMAGE_PCT,
  GROUND_FIRE_PULSE_TICKS,
  GroundFire,
  Settler,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import type { System, SystemContext } from '../../context.js';
import {
  applyPendingHitReactions,
  type PendingHitReaction,
  resolveCombatHit,
} from '../../settlers/atomics/effects/combat/index.js';
import { canonicalById } from '../../spatial/nodes.js';
import { CombatIndex, passIndexOf } from '../combat-index.js';
import { targetMaterial, weaponDamageVsTarget } from '../weapons.js';
import { blowSourceOn, inBoundsNeighbours, peaceSpares, strikeable } from './projectile.js';

type Fire = NonNullable<(typeof GroundFire)['__value']>;

const PERCENT = 100;
/** Map points (hex distance) from its centre a ground fire burns: its own and the six around it. */
export const GROUND_FIRE_REACH = 1;
/** The most bodies one pulse burns per map point; a point holds far fewer. */
const BURNT_PER_NODE = 16;

/**
 * GroundFireSystem - burn what stands in each {@link GroundFire} once per pulse and put out the spent
 * ones. Cost scales with the fires alight: a pulse asks the combat index about seven map points, and a
 * tick with no pulse due builds nothing.
 */
export const groundFireSystem: System = (world, ctx) => {
  const fires = world.canonicalQuery(GroundFire);
  if (fires.length === 0) return;
  const terrain = ctx.terrain;
  const pending: PendingHitReaction[] = [];
  let index: CombatIndex | null = null;
  for (let i = 0; i < fires.length; i++) {
    const e = fires[i] as Entity;
    const fire = world.get(e, GroundFire);
    const age = ctx.tick - fire.litTick;
    if (terrain !== undefined && age > 0 && age % GROUND_FIRE_PULSE_TICKS === 0) {
      // With no combat pass this tick the fire still burns, on an index built for presence alone.
      index ??= passIndexOf(world, ctx.tick) ?? new CombatIndex(world, ctx, terrain, 'presence');
      burn(world, ctx, terrain, index, e, fire, pending);
    }
    if (ctx.tick >= fire.outTick) world.destroy(e);
  }
  applyPendingHitReactions(world, ctx, pending);
};

/** One pulse of `fire`: every living body on its seven map points takes its share of the shot's damage,
 *  whatever its side, a lobby peace partner of the shooter's excepted as the shot itself spares it. */
function burn(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  index: CombatIndex,
  fireEntity: Entity,
  fire: Fire,
  pending: PendingHitReaction[],
): void {
  if (!terrain.inBounds(fire.hx, fire.hy)) return;
  const centre = terrain.nodeAt(fire.hx, fire.hy);
  const burns = (e: Entity): boolean =>
    world.has(e, Settler) && strikeable(world, e) && !peaceSpares(world, fire, e);
  const burnt = new Set<Entity>();
  for (const node of [centre, ...inBoundsNeighbours(terrain, centre)]) {
    const found = index.nearestFew(
      terrain.xOf(node),
      terrain.yOf(node),
      0,
      0,
      burns,
      BURNT_PER_NODE,
      null,
      0,
    );
    for (const { entity } of found) burnt.add(entity);
  }
  // Ascending by id: a pulse draws from the stream per victim (the critical roll, a flinch).
  for (const victim of canonicalById(burnt)) {
    const column = weaponDamageVsTarget(world, ctx.content, fire, victim, targetMaterial(world, ctx, victim));
    const damage = Math.floor((column * GROUND_FIRE_PULSE_DAMAGE_PCT) / PERCENT);
    if (damage <= 0) continue;
    const blow = { damage, side: fire.player, vehicleShot: true, blowTicks: 0, undirected: true as const };
    const source = blowSourceOn(world, fire.player, victim);
    const wound = resolveCombatHit(world, ctx, fire.source, victim, blow, pending, source);
    if (wound === null || !('damage' in wound)) continue;
    // A burn reports as the shot's own hit, so fight notices, tallies and blood see it.
    ctx.events.emit({
      kind: 'projectileHit',
      ...wound,
      projectile: fireEntity,
      shooter: fire.source,
      ...(fire.player !== null ? { shooterPlayer: fire.player } : {}),
      ...(source === 'collateral' ? { collateral: true } : {}),
      target: victim,
      munitionType: fire.munitionType,
      at: { hx: fire.hx, hy: fire.hy },
    });
  }
}
