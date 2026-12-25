import type { ContentSet } from '@open-northland/data';
import { Owner, PathFollow, PathRoute, PlayerOrder, Position } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import { hasBodyCollision } from '../collision/owned-fighters.js';
import { isMarching } from './marching.js';
import type { MateWalk } from './plan.js';

/** How far off, in nodes either way, a mate may be and still come to walk beside a man setting out. Authored:
 *  a cost guard past the depth of a large band. */
const MATE_REACH_NODES = 48;

interface MarchingMate extends MateWalk {
  readonly hx: number;
  readonly hy: number;
}

/**
 * The soldiers already on the march when a routing pass begins, whom a man setting out in it walks beside. The
 * men routed in the pass itself are left out: they have their lanes, and a crowd routed one by one would
 * otherwise weigh every pair of its men. Each player's are gathered once a pass.
 */
export class MarchingMates {
  private readonly asking: ReadonlySet<Entity>;
  private readonly byPlayer = new Map<number, readonly MarchingMate[]>();

  constructor(
    private readonly world: World,
    private readonly content: ContentSet,
    requests: readonly Entity[],
  ) {
    this.asking = new Set(requests);
  }

  /** The walks of `player`'s soldiers marching near `e`, in no particular order. */
  near(e: Entity, player: number): MateWalk[] {
    const here = this.world.get(e, Position);
    const hx = nodeHxOfPosition(here.x, here.y);
    const hy = nodeHyOfPosition(here.x, here.y);
    return this.of(player).filter(
      (mate) => Math.abs(mate.hx - hx) <= MATE_REACH_NODES && Math.abs(mate.hy - hy) <= MATE_REACH_NODES,
    );
  }

  private of(player: number): readonly MarchingMate[] {
    const held = this.byPlayer.get(player);
    if (held !== undefined) return held;
    const { world, content } = this;
    const mates: MarchingMate[] = [];
    for (const e of world.query(PlayerOrder, PathFollow, PathRoute, Position)) {
      if (this.asking.has(e) || world.tryGet(e, Owner)?.player !== player) continue;
      if (!isMarching(world, e) || !hasBodyCollision(world, content, e)) continue;
      const p = world.get(e, Position);
      mates.push({
        hx: nodeHxOfPosition(p.x, p.y),
        hy: nodeHyOfPosition(p.x, p.y),
        stops: world.get(e, PathRoute).nodes,
        next: world.get(e, PathFollow).index,
      });
    }
    this.byPlayer.set(player, mates);
    return mates;
  }
}
