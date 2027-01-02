import {
  ChildOrder,
  FamilyDuty,
  MakingLove,
  Marriage,
  Position,
  Residence,
  Settler,
  Sheltering,
  stopWorkClock,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { isInside } from '../../settlers/indoors.js';
import { wakeHumanIdler } from '../../settlers/planner/idle-replan.js';
import { collectSupplyTally } from '../../stores/index.js';
import { ExternalFoodIndex } from '../food-search.js';
import { ExternalQualityIndex } from '../quality-search.js';
import { type ChildOrderPass, DutyClaims } from './duty.js';
import { driveOrder, waitsOnWalk } from './order.js';

/**
 * The child-making half of the FamilySystem: drive every married woman's standing {@link ChildOrder} one
 * tick through its stages, then strip whatever this tick's orders did not re-claim. Authored: the ordered
 * sex and the one-child limit.
 */
export function driveChildOrders(world: World, ctx: SystemContext, terrain: TerrainGraph | undefined): void {
  cancelAbandonedSessions(world);
  const dutyBefore = world.canonicalQuery(FamilyDuty);
  const supply = collectSupplyTally(world);
  const dutyClaimed = dutyClaimsOf(world);
  dutyClaimed.begin();
  const pass: ChildOrderPass = {
    dutyClaimed,
    externalFood: new ExternalFoodIndex(world, ctx, terrain, supply),
    externalQuality: new ExternalQualityIndex(world, ctx, terrain, supply),
    supply,
    sessionsDriven: new Set(),
  };
  const orders = world.canonicalQuery(ChildOrder, Settler, Position);
  for (let i = 0; i < orders.length; i++) {
    const e = orders[i] as Entity;
    // A sheltering mother keeps her standing order but not her errand; nothing walks her out of cover
    // until the alarm drops.
    if (world.has(e, Sheltering)) continue;
    if (waitsOnWalk(world, ctx.tick, e, pass)) continue;
    driveOrder(world, ctx, terrain, e, pass);
  }
  stopUndrivenSessions(world, ctx.tick, pass.sessionsDriven);
  for (let i = 0; i < dutyBefore.length; i++) {
    const e = dutyBefore[i] as Entity;
    if (dutyClaimed.has(e)) continue;
    world.remove(e, FamilyDuty);
    dutyClaimed.forget(e);
    // A birth or a stood-down order steps the holder out before its duty goes.
    wakeHumanIdler(world, e);
  }
  dutyClaimed.end();
}

const dutyClaims = new WeakMap<World, DutyClaims>();

function dutyClaimsOf(world: World): DutyClaims {
  let claims = dutyClaims.get(world);
  if (claims === undefined) {
    claims = new DutyClaims();
    dutyClaims.set(world, claims);
  }
  return claims;
}

/** Stop the clock of every running {@link MakingLove} session no order advanced this tick. */
function stopUndrivenSessions(world: World, tick: number, driven: ReadonlySet<Entity>): void {
  const wives = world.canonicalQuery(MakingLove);
  for (let i = 0; i < wives.length; i++) {
    const wife = wives[i] as Entity;
    if (world.get(wife, MakingLove).startedAt === undefined || driven.has(wife)) continue;
    stopWorkClock(world.mut(wife, MakingLove), tick);
  }
}

/**
 * Cancel every {@link MakingLove} session its couple no longer carries out. Central and ahead of any
 * order, so a session whose order is gone or not driven cannot linger; the food it consumed stays spent.
 */
function cancelAbandonedSessions(world: World): void {
  const wives = world.canonicalQuery(MakingLove);
  for (let i = 0; i < wives.length; i++) {
    const wife = wives[i] as Entity;
    const husband = world.tryGet(wife, Marriage)?.spouse;
    const home = world.tryGet(wife, Residence)?.home;
    const valid =
      husband !== undefined &&
      world.isAlive(husband) &&
      home !== undefined &&
      world.has(wife, ChildOrder) &&
      isInside(world, wife, home) &&
      isInside(world, husband, home);
    if (valid) continue;
    world.remove(wife, MakingLove);
    // Her duty may go on, and the session held her needs back.
    wakeHumanIdler(world, wife);
  }
}
