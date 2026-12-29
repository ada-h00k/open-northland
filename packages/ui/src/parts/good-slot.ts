/** The design px box the goods' icons are drawn for. */
export const GOOD_ICON_BOX_PX = 25;

/** An empty icon slot: a `boxPx` box centring the frame element `goodIconStyle` fills. */
export function goodIconMarkup(boxPx: number): string {
  return `<span class="on-good" aria-hidden="true" style="width:${boxPx}px;height:${boxPx}px"><i class="on-good__frame"></i></span>`;
}

/** Fills a `goodIconMarkup` frame with a good's icon at `boxPx`; the frame's style is replaced once the
 *  source resolves, and a frame that left the document meanwhile is skipped. */
export type GoodIconPainter = (frame: HTMLElement, goodId: string, boxPx: number) => void;
