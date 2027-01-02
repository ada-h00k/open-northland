/** Approximation: ms one step holds off the next, so a trackpad's stream of small wheel events walks the steps
 *  at a readable pace. */
const WHEEL_STEP_COOLDOWN_MS = 60;

/** The wheel as single steps, 1 away from the player, -1 towards him and 0 for an event that makes none.
 *  Ctrl and Cmd, which a trackpad pinch reports too, leave the wheel to the zoom: null. */
export function createWheelSteps(): (event: WheelEvent) => -1 | 0 | 1 | null {
  let lastMs = Number.NEGATIVE_INFINITY;
  return (event) => {
    if (event.ctrlKey || event.metaKey) return null;
    // Held Shift turns the wheel sideways on macOS.
    const delta = event.deltaY !== 0 ? event.deltaY : event.deltaX;
    if (delta === 0 || event.timeStamp - lastMs < WHEEL_STEP_COOLDOWN_MS) return 0;
    lastMs = event.timeStamp;
    return delta < 0 ? 1 : -1;
  };
}
