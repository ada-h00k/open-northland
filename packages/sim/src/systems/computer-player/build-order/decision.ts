import type { Entity, World } from '../../../ecs/world.js';
import type { HalfCellNode } from '../../../nav/halfcell.js';
import type { TerrainGraph } from '../../../nav/terrain/index.js';
import type { EnemyFire } from '../../ai-shared/military/defence/index.js';
import type { SystemContext } from '../../context.js';

/** A seat's settlement as a walk over its ground reads it. */
export interface SeatGround {
  readonly world: World;
  readonly ctx: SystemContext;
  readonly terrain: TerrainGraph;
  readonly player: number;
  /** The seat's home buildings, sites included, ascending id. */
  readonly owned: readonly Entity[];
  /** The node the searches grow out from: the base's, or where a lost base is rebuilt. */
  readonly anchor: HalfCellNode;
  /** The tribe the seat builds as. */
  readonly tribe: number;
  /** The enemy's fire no site may rise in, read once a walk asks. */
  readonly underFire: () => EnemyFire;
}

/** What every site search of one decision reads. */
export interface SiteSearch extends SeatGround {
  /** Whether a building that needs no grass looks off it first (`grassReserved`). */
  readonly reserveGrass: boolean;
}

/** What one build-order decision reads to turn a step into a command. */
export interface BuildDecision extends SiteSearch {
  /** The goods the seat's buildings make (`goodsMadeBy`), read once a bill asks. */
  readonly made: () => ReadonlySet<number>;
}
