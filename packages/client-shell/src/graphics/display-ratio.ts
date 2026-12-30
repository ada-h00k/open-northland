/** The window facts the browser's zoom shows in: the outer sizes ignore it, the others follow it. */
export type ZoomedView = Pick<
  Window,
  'devicePixelRatio' | 'innerHeight' | 'innerWidth' | 'outerHeight' | 'outerWidth'
>;

/** The zoom steps Chrome and Edge offer from 125 %. 110 % moves no usual display across the ratio that
 *  makes it dense, and is too near no zoom to tell from a side panel. */
const BROWSER_ZOOM_STEPS: readonly number[] = [1.25, 1.5, 1.75, 2, 2.5, 3, 4, 5];
/** How far from a step, as a share of it, the measured ratio may lie: a window's border widens the outer
 *  size. */
const ZOOM_STEP_TOLERANCE = 0.02;

/** The browser's zoom from 125 % up, or 1 where the view shows none. A zoom shrinks both inner sizes,
 *  while a side panel or a split view takes its width alone. */
function browserZoomOf({ innerHeight, innerWidth, outerHeight, outerWidth }: ZoomedView): number {
  const ratio = outerWidth / innerWidth;
  const step = BROWSER_ZOOM_STEPS.find((zoom) => Math.abs(ratio / zoom - 1) <= ZOOM_STEP_TOLERANCE);
  if (step === undefined || innerHeight * step > outerHeight * (1 + ZOOM_STEP_TOLERANCE)) return 1;
  return step;
}

/**
 * Device pixels per CSS pixel of the display itself. `devicePixelRatio` also carries the browser's zoom,
 * which adds no pixels to draw: a 4K display at 150 % is no denser than at 100 %.
 */
export function displayPixelRatioOf(view: ZoomedView): number {
  return view.devicePixelRatio / browserZoomOf(view);
}
