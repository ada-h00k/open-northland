import type { ForbiddenZoneShape } from '../../components/players/forbidden-zone.js';

/** One brush stroke over a player's forbidden zone. */
export type ForbiddenZoneCommand = {
  /**
   * Close the ground under a stroke to `player`'s own people, or open it again (`ForbiddenZone`). Each stamp
   * covers the nodes its `shape` reaches round its own. Whoever is on a walk of his own into the closed
   * ground turns back, and whoever works there stops. Fighters and ordered walks pass.
   */
  readonly kind: 'paintForbiddenZone';
  /** The player slot (`[0, MAX_PLAYERS)`); an out-of-range slot skips the command. */
  readonly player: number;
  /** The stroke's brush stamps, at most `FORBIDDEN_ZONE_STROKE_MAX`. */
  readonly stamps: readonly { readonly x: number; readonly y: number }[];
  /** In half-cell nodes, clamped into `[0, FORBIDDEN_ZONE_BRUSH_MAX]`; 0 is the one node under the stamp. */
  readonly radius: number;
  readonly shape: ForbiddenZoneShape;
  readonly closed: boolean;
};
