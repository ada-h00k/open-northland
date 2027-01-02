import type { WorldSnapshot } from '@open-northland/sim';
import { isVisible, type Viewport } from '../../../data/projection/index.js';
import type { DrawnGeometry, DrawnWalker } from '../../sprite-pool/index.js';
import { retireUndrawn } from '../retained-pool.js';

/** One frame of a mark drawn on people. */
export interface BodyMarksFrame {
  readonly snapshot: WorldSnapshot;
  /** The drawn humans on the map ground, off the pool's culled draw list. */
  readonly walkers: readonly DrawnWalker[];
  readonly drawn: DrawnGeometry;
  readonly viewport: Viewport;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}

export interface StandingBody {
  readonly feet: { readonly x: number; readonly y: number };
  readonly depth: number;
}

/** Where the map draws body `ref`, or undefined when it is out of view or hidden, by the fog too. */
export function standingBody(
  { drawn, viewport }: Pick<BodyMarksFrame, 'drawn' | 'viewport'>,
  ref: number,
): StandingBody | undefined {
  const feet = drawn.anchorOf(ref);
  const depth = drawn.depthOf?.(ref);
  if (feet === undefined || depth === undefined || !isVisible(viewport, feet.x, feet.y)) return undefined;
  return { feet, depth };
}

/** The nodes a layer keeps by entity: those asked for between {@link begin} and {@link end} stay, the
 *  rest are disposed of. */
export class BodyNodes<N> {
  private readonly nodes = new Map<number, N>();
  private readonly drawn = new Set<number>();

  constructor(
    private readonly mint: (ref: number) => N,
    private readonly dispose: (node: N) => void,
  ) {}

  begin(): void {
    this.drawn.clear();
  }

  /** The node of `ref` for this frame, minted when it has none. */
  of(ref: number): N {
    let node = this.nodes.get(ref);
    if (node === undefined) {
      node = this.mint(ref);
      this.nodes.set(ref, node);
    }
    this.drawn.add(ref);
    return node;
  }

  /** The node `ref` holds already, if any; it does not count as drawn. */
  held(ref: number): N | undefined {
    return this.nodes.get(ref);
  }

  end(): void {
    retireUndrawn(this.nodes, this.drawn, this.dispose);
  }

  clear(): void {
    for (const node of this.nodes.values()) this.dispose(node);
    this.nodes.clear();
  }
}
