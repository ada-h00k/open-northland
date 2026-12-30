import type { OrderPath } from '@open-northland/render';

export interface ShownOrderPaths {
  /** The paths to draw now, or undefined while Shift is up. */
  readonly shown: () => readonly OrderPath[] | undefined;
  readonly dispose: () => void;
}

/** The order lines, on the map only while Shift is held. `read` runs while they are hidden too, since a
 *  queue's last leg is told from a lone order by the queue that stood before it. */
export function createShownOrderPaths(read: () => readonly OrderPath[]): ShownOrderPaths {
  const scope = new AbortController();
  let held = false;
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Shift') held = event.type === 'keydown';
  };
  window.addEventListener('keydown', onKey, { signal: scope.signal });
  window.addEventListener('keyup', onKey, { signal: scope.signal });
  // A Shift let go in another window never reports its keyup here.
  window.addEventListener(
    'blur',
    () => {
      held = false;
    },
    { signal: scope.signal },
  );
  return {
    shown: () => {
      const paths = read();
      return held ? paths : undefined;
    },
    dispose: () => scope.abort(),
  };
}
