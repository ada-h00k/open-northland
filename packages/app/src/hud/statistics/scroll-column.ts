import { element } from '@open-northland/ui/parts/dom';

/** A tab's column of tables that scrolls as one. Its scrollbar stands out in the sheet's padding, so the
 *  tables keep the width of the chart and the head above them; one wider than the padding takes the rest off
 *  the tables, or the whole sheet would slide sideways. */
export interface ScrollColumn {
  readonly element: HTMLElement;
  /** Measure the scrollbar's gutter, after a resize and after a draw. In a hidden tab this does nothing, as
   *  the measure would lay the tab out. */
  fit(): void;
}

export function createScrollColumn(className: string): ScrollColumn {
  const column = element('div', `on-stats-scroll ${className}`);
  let shown = 0;
  return {
    element: column,
    fit() {
      if (column.closest('.on-stats-tab')?.hasAttribute('hidden') === true) return;
      // The gutter is reserved whether the column scrolls or not, so the measure holds while it grows.
      const gutter = column.offsetWidth - column.clientWidth;
      if (gutter === shown) return;
      shown = gutter;
      column.style.marginRight = gutter > 0 ? `max(-1 * var(--stats-sheet-padding), ${-gutter}px)` : '';
    },
  };
}
