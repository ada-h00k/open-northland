/** `MouseEvent.button` of the main button. */
const MAIN_BUTTON = 0;
/** The browser's click count (`MouseEvent.detail`) on the second press of a double one. */
const SECOND_PRESS = 2;

/**
 * Wait for the press that makes the one being handled a double one: the browser counts it by time and
 * place, whatever the first press put under the cursor since. It runs `onSecond` and reaches nothing
 * else, as the player never aimed at the control now lying there. Any other press ends the wait, and so
 * does the returned stop.
 */
export function awaitSecondPress(onSecond: () => void): () => void {
  const wait = new AbortController();
  const options = { capture: true, signal: wait.signal };
  const isSecond = (event: MouseEvent): boolean =>
    event.button === MAIN_BUTTON && event.detail === SECOND_PRESS;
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
