/** Where a ship lay at one moment, world px, its heading on the water plane and its share of full way. */
export interface WakePose {
  x: number;
  y: number;
  heading: number;
  way: number;
}

/** How many ticks of a ship's track the water it stirred is laid along. */
export const WAKE_TRACK_TICKS = 72;

/**
 * The last {@link WAKE_TRACK_TICKS} of a drawn ship's track, a pose a tick, so the water it pushed aside
 * stays where it pushed it and a turning ship leaves a curved wake.
 */
export class WakeTrack {
  private readonly poses: WakePose[] = [];
  /** The tick of the newest pose, and the slot it lies in. */
  private tick = 0;
  private newest = 0;

  /** A track that led straight to `pose` at the pace of `reach` world px a tick over the water plane. */
  constructor(time: number, pose: WakePose, reach: { readonly x: number; readonly y: number }) {
    this.tick = Math.floor(time);
    for (let age = 0; age < WAKE_TRACK_TICKS; age++) {
      const back = age * pose.way;
      this.poses.push({ ...pose, x: pose.x - reach.x * back, y: pose.y - reach.y * back });
    }
    this.poses.reverse();
    this.newest = WAKE_TRACK_TICKS - 1;
  }

  /** Lay the ship at `pose` at `time`; the ticks since the last call run straight to it. */
  record(time: number, pose: Readonly<WakePose>): void {
    const tick = Math.floor(time);
    const from = this.poses[this.newest] as WakePose;
    const steps = tick - this.tick;
    const { x, y, way } = from;
    for (let i = Math.max(1, steps - WAKE_TRACK_TICKS + 1); i <= steps; i++) {
      this.newest = (this.newest + 1) % WAKE_TRACK_TICKS;
      const slot = this.poses[this.newest] as WakePose;
      const t = i / steps;
      slot.x = x + (pose.x - x) * t;
      slot.y = y + (pose.y - y) * t;
      slot.way = way + (pose.way - way) * t;
      slot.heading = pose.heading;
    }
    this.tick = tick;
  }

  /** The pose at `time`, between two recorded ticks; the oldest for a time before them. */
  at(time: number, out: WakePose): WakePose {
    const age = Math.min(Math.max(this.tick - time, 0), WAKE_TRACK_TICKS - 2);
    const older = Math.floor(age) + 1;
    const from = this.pose(older);
    const to = this.pose(older - 1);
    const t = older - age;
    out.x = from.x + (to.x - from.x) * t;
    out.y = from.y + (to.y - from.y) * t;
    out.way = from.way + (to.way - from.way) * t;
    out.heading = to.heading;
    return out;
  }

  private pose(age: number): WakePose {
    return this.poses[(this.newest - age + WAKE_TRACK_TICKS) % WAKE_TRACK_TICKS] as WakePose;
  }
}
