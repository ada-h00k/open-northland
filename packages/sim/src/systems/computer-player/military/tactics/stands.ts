import type { Entity, World } from '../../../../ecs/world.js';
import type { HalfCellNode } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { anchorNodeOf } from '../../../ai-shared/node-geometry.js';
import type { SystemContext } from '../../../context.js';
import { interactionCell } from '../../../settlers/targets/index.js';
import { seatBaseOf } from '../../base.js';
import { nodeOf } from '../march/geometry.js';
import type { StandGround } from '../temple-station.js';
import { towerStandToward } from '../tower-stand.js';

/** The places at the seat's town where its men take a fight. */
export interface Stands {
  /** Under the standing towers on the side `enemy` comes from ({@link towerStandToward}), or null. */
  toward(enemy: HalfCellNode): NodeId | null;
  /** Behind that line: under the towers nearest the base, the base's door and the men's `door`. */
  readonly behind: readonly NodeId[];
}

export function standsOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  owned: readonly Entity[],
  door: NodeId,
  ground: StandGround,
): Stands {
  const base = seatBaseOf(world, ctx, player);
  const baseDoor = base === null ? door : interactionCell(world, ctx, terrain, base);
  const baseAt = (base === null ? null : anchorNodeOf(world, base)) ?? nodeOf(terrain, door);
  const toward = (enemy: HalfCellNode): NodeId | null =>
    towerStandToward(world, ctx, terrain, owned, baseAt, enemy, door, ground);
  const atBase = toward(baseAt);
  return { toward, behind: atBase === null ? [baseDoor, door] : [atBase, baseDoor, door] };
}
