import type { Camera } from '@open-northland/render/data';
import type { SimEvent } from '@open-northland/sim';
import { computeSpatialAtNode } from '../spatial.js';

/** The pitch of a crack lies within this share of the sound's own, so two in a row do not sound alike. */
const PITCH_SPREAD = 0.1;
/** Steps the pitch well apart between neighbouring ids. */
const GOLDEN_SHARE = 0.618;
/** Bolts closer together than this share one crack, so a battle under many of them stays a battle. */
export const BOLT_CRACK_GAP_S = 0.3;

/** Where the listener's view stands. */
export interface CrackView {
  readonly camera: Camera;
  readonly canvasW: number;
  readonly canvasH: number;
}

/** One crack to play. */
export interface BoltCrack {
  readonly rate: number;
  /** 1 in the middle of the screen: about as loud as a house coming down, over the blows of a fight. */
  readonly gain: number;
  readonly pan: number;
}

/** Hears the bolts of each frame and picks the one that cracks. */
export class BoltCracks {
  private lastAt = Number.NEGATIVE_INFINITY;

  /** The crack of this frame's loudest bolt at audio time `now`, or null for none. */
  take(events: readonly SimEvent[], view: CrackView, now: number): BoltCrack | null {
    let loudest: BoltCrack | null = null;
    for (const event of events) {
      if (event.kind !== 'lightningStruck') continue;
      const at = computeSpatialAtNode(event.at.hx, event.at.hy, view.camera, view.canvasW, view.canvasH);
      if (at === null || at.gain <= (loudest?.gain ?? 0)) continue;
      const pitch = 2 * ((event.target * GOLDEN_SHARE) % 1) - 1;
      loudest = { rate: 1 + PITCH_SPREAD * pitch, gain: at.gain, pan: at.pan };
    }
    if (loudest === null || now - this.lastAt < BOLT_CRACK_GAP_S) return null;
    this.lastAt = now;
    return loudest;
  }
}
