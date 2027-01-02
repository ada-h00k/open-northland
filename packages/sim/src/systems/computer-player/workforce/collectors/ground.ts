import { Building, Position } from '../../../../components/index.js';
import { contentIndex } from '../../../../core/content-index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, nodeHxOfPosition, nodeHyOfPosition } from '../../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../../nav/terrain/index.js';
import type { SystemContext } from '../../../context.js';
import { interactionCell } from '../../../settlers/targets/index.js';
import { type NavigationLimit, networkLimitAt } from '../../../signposts/index.js';
import {
  type AnchorGate,
  bothGates,
  knownResourceTest,
  limitResourceGate,
  reachableResourceGate,
  reachableResourceTest,
  type WorkableTest,
  workableResourceTest,
} from '../../live-resources.js';
import { type FlagGround, flagGround, unsealedResourceTest } from '../flag-spots.js';
import { type CollectorAnchors, collectorAnchors } from './anchor.js';

/** Where one decision's flag gatherers stand: each good's anchors, the ground the flags go on, and which
 *  resources can still be worked. */
export interface CollectorGround {
  readonly anchors: CollectorAnchors;
  readonly baseNode: HalfCellNode;
  readonly flags: FlagGround;
  readonly workable: WorkableTest;
  /** {@link workable}'s anchor gate, when it has one; it holds for every test narrowing it. */
  readonly gate?: AnchorGate | undefined;
  /** The deposits the seat may know of (`knownResourceTest`), already part of {@link workable};
   *  absent or null when it knows every one. */
  readonly known?: WorkableTest | null;
}

/** The decision's {@link CollectorGround}, or null on a mapless sim or a base with no node. A resource
 *  counts as workable only on the base's own walkable component, where the seat's men stand, with its
 *  work cell inside the seat's signpost reach, where its gatherer may walk, and not sealed in a pocket
 *  of buildings, resources or landscape that walk never enters. */
export function collectorGround(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
  baseNode: HalfCellNode | null,
): CollectorGround | null {
  if (ctx.terrain === undefined || baseNode === null) return null;
  const terrain = ctx.terrain;
  const flags = flagGround(
    world,
    ctx,
    terrain,
    networkLimitAt(world, terrain, player, baseNode.hx, baseNode.hy),
    'aimed',
  );
  const reachable = reachableResourceTest(
    world,
    ctx,
    terrain,
    baseNode,
    workableResourceTest(world, ctx, terrain),
  );
  const unsealed = unsealedResourceTest(world, ctx, flags, baseNode);
  const { limit } = flags;
  const origin = terrain.nodeAtClamped(baseNode.hx, baseNode.hy);
  const maxWorkOffset = contentIndex(ctx.content).maxResourceWorkOffset;
  const verdicts = workableVerdictsOf(world);
  const epoch = verdicts.open();
  const judge =
    limit === null
      ? (e: Entity): boolean => reachable(e) && unsealed(e)
      : (e: Entity): boolean =>
          mayWorkInside(world, terrain, limit, e, maxWorkOffset) &&
          reachable(e) &&
          limit.allowsNode(interactionCell(world, ctx, terrain, e, origin)) &&
          unsealed(e);
  // Every test reads state the decision cannot change, so each resource is judged once per decision.
  const judged = (e: Entity): boolean => verdicts.judged(e, epoch, judge);
  const known = knownResourceTest(world, ctx, player);
  const workable = known === null ? judged : (e: Entity): boolean => known(e) && judged(e);
  const gate = bothGates(
    limitResourceGate(ctx, terrain, limit),
    reachableResourceGate(ctx, terrain, baseNode),
  );
  return { anchors: collectorAnchors(world, ctx, owned, baseNode), baseNode, flags, workable, known, gate };
}

/** False only when `limit` provably refuses `e`'s work cell: a resource's work cell lies at most
 *  `maxWorkOffset` Manhattan nodes from its anchor, so an anchor with nothing allowed that near has none
 *  inside. A building's door can lie farther out, and is judged by the full test. */
function mayWorkInside(
  world: World,
  terrain: TerrainGraph,
  limit: NavigationLimit,
  e: Entity,
  maxWorkOffset: number,
): boolean {
  if (limit.mayAllowNear === undefined || world.has(e, Building)) return true;
  const p = world.tryGet(e, Position);
  if (p === undefined) return true;
  const hx = nodeHxOfPosition(p.x, p.y);
  const hy = nodeHyOfPosition(p.x, p.y);
  return !terrain.inBounds(hx, hy) || limit.mayAllowNear(hx, hy, maxWorkOffset);
}

/** Verdicts per entity id, each valid only for the decision that stamped it: `stamps[e]` is that
 *  decision's epoch shifted left by one, plus the verdict. Derived read-state, never hashed. */
class DecisionVerdicts {
  private stamps = new Float64Array(0);
  private epochs = 0;

  /** A fresh epoch: no stamp of an earlier one matches it. */
  open(): number {
    return ++this.epochs;
  }

  judged(e: Entity, epoch: number, judge: (e: Entity) => boolean): boolean {
    if (e >= this.stamps.length) {
      const next = new Float64Array(Math.max(e + 1, this.stamps.length * 2));
      next.set(this.stamps);
      this.stamps = next;
    }
    const stamp = this.stamps[e] as number;
    const base = epoch * 2;
    if (stamp === base || stamp === base + 1) return stamp === base + 1;
    const verdict = judge(e);
    this.stamps[e] = base + (verdict ? 1 : 0);
    return verdict;
  }
}

/** Per world, so two simulations in one process never read each other's stamps. */
const workableVerdicts = new WeakMap<World, DecisionVerdicts>();

function workableVerdictsOf(world: World): DecisionVerdicts {
  let verdicts = workableVerdicts.get(world);
  if (verdicts === undefined) {
    verdicts = new DecisionVerdicts();
    workableVerdicts.set(world, verdicts);
  }
  return verdicts;
}
