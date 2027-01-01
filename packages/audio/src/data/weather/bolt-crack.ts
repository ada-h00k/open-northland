import type { Camera } from '@open-northland/render/data';
import type { SimEvent } from '@open-northland/sim';
import { perspectiveGain, zoomDistance } from '../perspective.js';
import { computeSpatialAtNode } from '../spatial.js';
import type { ThunderPlan } from './thunder.js';

/**
 * The crack of a thunder amulet's bolt: the near thunder's own sound, cut short. Our addition; levels tuned
 * to sit over the blows of a battle without covering them.
 */

const CRACK_GAIN = 0.34;
const RUMBLE_GAIN = 0.2;
const RUMBLE_PEAK_S = 0.05;
/** Longer than the crack, whose voice ends with the rumble. */
const RUMBLE_S = 1.6;
const LOWPASS_HZ = 420;
/** Bolts closer together than this share one crack, so a battle under many of them stays a battle. */
export const BOLT_CRACK_GAP_S = 0.3;

/** Where the listener's view stands. */
export interface CrackView {
  readonly camera: Camera;
  readonly canvasW: number;
  readonly canvasH: number;
}

/** Hears the bolts of each frame and picks the one that cracks. */
export class BoltCracks {
  private lastAt = Number.NEGATIVE_INFINITY;

  /** The crack of this frame's loudest bolt at audio time `now`, or null for none. */
  take(events: readonly SimEvent[], view: CrackView, now: number): ThunderPlan | null {
    let loudest: { readonly id: number; readonly gain: number; readonly pan: number } | null = null;
    for (const event of events) {
      if (event.kind !== 'lightningStruck') continue;
      const at = computeSpatialAtNode(event.at.hx, event.at.hy, view.camera, view.canvasW, view.canvasH);
      if (at !== null && at.gain > (loudest?.gain ?? 0)) loudest = { ...at, id: event.target };
    }
    if (loudest === null || now - this.lastAt < BOLT_CRACK_GAP_S) return null;
    this.lastAt = now;
    const gain = loudest.gain * perspectiveGain('impact', zoomDistance(view.camera.scale));
    return {
      strikeId: loudest.id,
      arriveSeconds: 0,
      crackGain: CRACK_GAIN * gain,
      lowpassHz: LOWPASS_HZ,
      rumbleS: RUMBLE_S,
      rolls: [{ atS: RUMBLE_PEAK_S, gain: RUMBLE_GAIN * gain }],
      pan: loudest.pan,
    };
  }
}
