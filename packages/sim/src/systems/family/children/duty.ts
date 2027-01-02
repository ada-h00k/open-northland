import {
  Engagement,
  FamilyDuty,
  Fleeing,
  isAboardVehicle,
  MakingLove,
  PlayerOrder,
  Wedding,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { isTravelling } from '../../movement/nav-state.js';
import { atomicHoldsSettler } from '../../settlers/atomics/busy.js';
import { releaseBushClaim } from '../../settlers/targets/index.js';
import { heldMoverNode } from '../../spatial/node-moves.js';
import type { SupplyTally } from '../../stores/index.js';
import type { ExternalFoodIndex } from '../food-search.js';
import type { ExternalQualityIndex } from '../quality-search.js';

/**
 * Settlers a child-order pass is driving; their {@link FamilyDuty} fences them off the planner's economy
 * drives, while needs still fire until the couple makes love. Whatever a pass does not re-claim, it
 * strips at its end. Each claim is stamped with its pass number, so the same couples claimed tick after
 * tick rewrite entries in place.
 */
export class DutyClaims {
  private readonly stamps = new Map<Entity, number>();
  private pass = 0;
  private claimed = 0;

  /** Start a pass: every earlier claim lapses. */
  begin(): void {
    this.pass += 1;
    this.claimed = 0;
  }

  claim(e: Entity): void {
    if (this.stamps.get(e) === this.pass) return;
    this.stamps.set(e, this.pass);
    this.claimed += 1;
  }

  has(e: Entity): boolean {
    return this.stamps.get(e) === this.pass;
  }

  /** Forget `e`'s lapsed claim, keeping the stamps to the settlers still on duty. */
  forget(e: Entity): void {
    this.stamps.delete(e);
  }

  /** Drop the lapsed claims {@link forget} never saw, such as a claimed settler that died, once they
   *  outnumber this pass's own. */
  end(): void {
    if (this.stamps.size <= LAPSED_CLAIMS_SWEEP_RATIO * this.claimed + LAPSED_CLAIMS_SLACK) return;
    for (const [e, pass] of this.stamps) if (pass !== this.pass) this.stamps.delete(e);
  }
}

/** Lapsed claims are swept once the stamps hold this many times the live ones, plus the slack. */
const LAPSED_CLAIMS_SWEEP_RATIO = 2;
const LAPSED_CLAIMS_SLACK = 64;

/** The state one child-order pass shares across its orders. */
export type ChildOrderPass = {
  readonly dutyClaimed: DutyClaims;
  readonly externalFood: ExternalFoodIndex;
  readonly externalQuality: ExternalQualityIndex;
  readonly supply: SupplyTally;
  /** The wives whose {@link MakingLove} session their order advanced this pass. */
  readonly sessionsDriven: Set<Entity>;
};

/** Claim `e` for family duty this tick (idempotent). Taking a settler ends the economy errand it carried;
 *  the planner no longer releases a duty-bound settler's errands on the owner's account, only at its own
 *  re-plan, so the fetch this order stamps survives her walk. */
export function claimDuty(world: World, e: Entity, pass: ChildOrderPass): void {
  if (!world.has(e, FamilyDuty)) {
    world.add(e, FamilyDuty, { duty: true });
    pass.supply.releaseErrands(e);
    releaseBushClaim(world, e);
  }
  pass.dutyClaimed.claim(e);
}

/** Whether the pass may issue actions on `e` right now: {@link isUnclaimed} and at rest. */
export function isDrivable(world: World, e: Entity): boolean {
  return isUnclaimed(world, e) && !isTravelling(world, e);
}

/** Whether no clip and no drive that outranks family duty holds `e`. A rider seated aboard is off the map
 *  until its vehicle sets it down. */
export function isUnclaimed(world: World, e: Entity): boolean {
  return (
    !isAboardVehicle(world, e) &&
    !atomicHoldsSettler(world, e) &&
    !world.has(e, PlayerOrder) &&
    !world.has(e, Engagement) &&
    !world.has(e, Fleeing) &&
    !world.has(e, Wedding)
  );
}

/** `e`'s mover node: on a column step the step's start or destination, never the row it passes between. */
export function nodeUnder(world: World, terrain: TerrainGraph, e: Entity): NodeId {
  const node = heldMoverNode(world, e);
  return terrain.nodeAtClamped(node.hx, node.hy);
}
