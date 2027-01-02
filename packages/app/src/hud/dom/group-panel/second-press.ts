import { LEFT_BUTTON } from '../../mouse-press.js';

/** The browser's click count (`MouseEvent.detail`) on the second press of a double one. */
const SECOND_PRESS = 2;

/**
 * Run `onSecond` on the press that makes the one being handled a double one; any other press, or the returned
 * stop, ends the wait. The second press reaches nothing else: the player never aimed at the control the first
 * one put under the cursor.
 */
export function awaitSecondPress(onSecond: () => void): () => void {
  const wait = new AbortController();
  const options = { capture: true, signal: wait.signal };
  const isSecond = (event: MouseEvent): boolean =>
    event.button === LEFT_BUTTON && event.detail === SECOND_PRESS;
  const take = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  window.addEventListener(
    'mousedown',
    (event) => {
      if (isSecond(event)) take(event);
      else wait.abort();
    },
    options,
  );
  window.addEventListener(
    'click',
    (event) => {
      if (!isSecond(event)) return;
      take(event);
      onSecond();
    },
    options,
  );
  // Comes after the second click, to whatever that click left under the cursor.
  window.addEventListener('dblclick', take, options);
  return () => wait.abort();
}
