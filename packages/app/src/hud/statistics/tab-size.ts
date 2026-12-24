/** How long a hidden tab's size must stand still before it is fitted. */
const HIDDEN_FIT_DELAY_MS = 200;

/**
 * Call `fit` as `node` takes a new size, at once while its tab `root` is shown. A hidden tab keeps its
 * layout, so it follows only once the size settles: fitted before its next showing, and not at every step
 * of a window being dragged. Returns the call that ends the watch.
 */
export function watchTabSize(root: HTMLElement, node: HTMLElement, fit: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => undefined;
  let settling: ReturnType<typeof setTimeout> | undefined;
  const observer = new ResizeObserver(() => {
    clearTimeout(settling);
    if (root.hidden) settling = setTimeout(fit, HIDDEN_FIT_DELAY_MS);
    else fit();
  });
  observer.observe(node);
  return () => {
    clearTimeout(settling);
    observer.disconnect();
  };
}
