/** Approximation: the px of a mouse notch that reports the least, on a display scaled to 200%; most report
 *  100, each in one event. */
const NOTCH_PX = 50;
/** Approximation: the travel a gesture's first step takes, under the 4 px of a slow notch on macOS. */
const FIRST_STEP_PX = 3;
/** Approximation: events further apart than this belong to two gestures. */
const GESTURE_PAUSE_MS = 80;
/** The px of one unit of each `WheelEvent.deltaMode`: px, lines at three to a notch, pages. */
const UNIT_PX = [1, NOTCH_PX / 3, NOTCH_PX] as const;

/** The wheel as single steps, 1 away from the player, -1 towards him and 0 for an event that makes none: one a
 *  mouse notch, and one a notch's worth of travel for a trackpad, which reports it in a stream of small events.
 *  Ctrl and Cmd, which a trackpad pinch reports too, leave the wheel to the zoom: null. */
export function createWheelSteps(): (event: WheelEvent) => -1 | 0 | 1 | null {
  let lastMs = Number.NEGATIVE_INFINITY;
  let away = false;
  /** The gesture's travel, and where along it the next step falls. */
  let travel = 0;
  let next = 0;
  return (event) => {
    if (event.ctrlKey || event.metaKey) return null;
    // Held Shift turns the wheel sideways on macOS.
    const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    if (delta === 0) return 0;
    if (delta < 0 !== away || event.timeStamp - lastMs > GESTURE_PAUSE_MS) {
      away = delta < 0;
      travel = 0;
      next = FIRST_STEP_PX;
    }
    lastMs = event.timeStamp;
    travel += Math.abs(delta) * (UNIT_PX[event.deltaMode] ?? 1);
    if (travel < next) return 0;
    // The first step comes early, so the rest of its own notch makes no second one.
    next = Math.max(2 * NOTCH_PX, travel + NOTCH_PX);
    return away ? 1 : -1;
  };
}
