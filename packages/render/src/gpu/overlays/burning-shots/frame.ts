import type { WorldSnapshot } from '@open-northland/sim';
import type { Viewport } from '../../../data/projection/index.js';
import type { ElevationField } from '../../../data/terrain/index.js';
import type { ViewDetail } from '../../../data/view-detail.js';
import type { WindSway } from '../../../data/weather/climate.js';
import type { DrawnGeometry } from '../../sprite-pool/index.js';

/** One frame's inputs: the snapshot, what the pool drew, the cull box, fog and the render clock. */
export interface BurningShotFrame {
  readonly snapshot: WorldSnapshot;
  readonly drawn: DrawnGeometry;
  readonly elevation: ElevationField;
  readonly viewport: Viewport;
  /** What the camera frames, without the cull box's slack; the cull box when absent. */
  readonly screenViewport?: Viewport | undefined;
  readonly detail: ViewDetail;
  readonly fogVisible?: ((tileX: number, tileY: number) => boolean) | undefined;
  /** The weather's wind, which bends flames and smoke; still air when absent. */
  readonly wind?: WindSway | undefined;
  /** Interpolated render clock, `tick + alpha`. */
  readonly renderTime: number;
}
