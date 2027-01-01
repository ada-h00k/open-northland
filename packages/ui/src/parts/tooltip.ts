/**
 * A cursor-following text chip. It is DOM, not Pixi, so it floats above the WebGL canvas. One instance
 * per hover surface; surfaces are mutually exclusive by cursor position and need no coordination.
 */

/** How far below-right of the cursor the chip sits, so it never hides the pixel being pointed at. */
const CURSOR_OFFSET = 14;
/** The chip wraps at this width (CSS px) instead of running as one endless row. */
const MAX_WIDTH = 300;
/** Minimum gap kept between the chip and the viewport edges when clamping (CSS px). */
const EDGE_MARGIN = 6;
const HEADING_CSS = 'font-weight:700;color:#efd28f';
/** A chip's default stacking order, above the HUD. */
export const TOOLTIP_Z_INDEX = 2000;

/** Where a chip or a card of `width` × `height` goes for a cursor at (`clientX`, `clientY`): below-right of it,
 *  pulled in from the right edge, and above the cursor when the bottom edge is too near. */
export function chipPlacement(
  clientX: number,
  clientY: number,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number,
): { readonly left: number; readonly top: number } {
  const left = Math.min(clientX + CURSOR_OFFSET, viewportWidth - width - EDGE_MARGIN);
  const below = clientY + CURSOR_OFFSET;
  const top = below + height + EDGE_MARGIN > viewportHeight ? clientY - CURSOR_OFFSET - height : below;
  return { left: Math.max(EDGE_MARGIN, left), top: Math.max(EDGE_MARGIN, top) };
}

export interface Tooltip {
  /** Anchors `text` below-right of a client (CSS) point, above it when the bottom edge is near.
   *  `headed` sets its first line apart as the heading. */
  show(clientX: number, clientY: number, text: string, headed?: boolean): void;
  hide(): void;
  destroy(): void;
}

/** The chip is attached to `parent`, `document.body` unless given (a modal dialog holds its own, since
 *  nothing outside the top layer shows over it), and stays hidden until the first `show`. */
export function createTooltip(
  opts: { readonly zIndex?: number; readonly parent?: HTMLElement } = {},
): Tooltip {
  const el = document.createElement('div');
  el.style.cssText = [
    'position:fixed',
    `z-index:${opts.zIndex ?? TOOLTIP_Z_INDEX}`,
    'pointer-events:none', // never eat a click meant for the canvas / HUD
    'display:none',
    'padding:2px 8px',
    'border-radius:3px',
    'background:rgba(20,16,10,0.92)',
    'color:#f0e0c0',
    'font:13px/1.4 var(--font-body)',
    // `pre-line` keeps authored newlines while still wrapping an over-long single line.
    `max-width:${MAX_WIDTH}px`,
    'width:max-content',
    'white-space:pre-line',
    'border:1px solid rgba(200,170,110,0.5)',
    'box-shadow:0 1px 4px rgba(0,0,0,0.5)',
  ].join(';');
  (opts.parent ?? document.body).appendChild(el);
  let shownText = '';
  let shownHeaded = false;
  let visible = false;
  // The chip's size follows its text alone, so it is measured when the text or the visibility changes
  // rather than forcing a layout on every frame the chip follows the cursor.
  let width = 0;
  let height = 0;
  let measured = false;
  let placedLeft = '';
  let placedTop = '';
  return {
    show(clientX, clientY, text, headed = false): void {
      if (text !== shownText || headed !== shownHeaded) {
        const heading = headed ? (text.split('\n', 1)[0] ?? '') : '';
        el.textContent = text.slice(heading.length);
        if (heading !== '') {
          const head = document.createElement('b');
          head.style.cssText = HEADING_CSS;
          head.textContent = heading;
          el.prepend(head);
        }
        shownText = text;
        shownHeaded = headed;
        measured = false;
      }
      if (!visible) {
        el.style.display = 'block';
        visible = true;
        measured = false;
      }
      // Measured after the text is set and the chip shown, so the width is the final one.
      if (!measured) {
        width = el.offsetWidth;
        height = el.offsetHeight;
        measured = true;
      }
      const { left, top } = chipPlacement(
        clientX,
        clientY,
        width,
        height,
        window.innerWidth,
        window.innerHeight,
      );
      const leftPx = `${left}px`;
      const topPx = `${top}px`;
      if (leftPx !== placedLeft) {
        el.style.left = leftPx;
        placedLeft = leftPx;
      }
      if (topPx !== placedTop) {
        el.style.top = topPx;
        placedTop = topPx;
      }
    },
    hide(): void {
      if (visible) {
        el.style.display = 'none';
        visible = false;
      }
    },
    destroy(): void {
      el.remove();
    },
  };
}
