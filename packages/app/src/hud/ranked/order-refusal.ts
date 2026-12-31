import { messages } from '@open-northland/i18n';
import type { CentreNotice } from '../dom/centre-notice.js';

/** How long a short notice of a ranked or training match stands in the middle of the screen. */
export const RANKED_NOTICE_MS = 3500;

/** A refused order says why at most this often. */
const REFUSAL_EVERY_MS = 4000;

/** Tells the player, once in a while, that orders wait until the match runs. */
export function orderRefusal(notice: Pick<CentreNotice, 'show'>, now: () => number): () => void {
  let toldAt = Number.NEGATIVE_INFINITY;
  return () => {
    const at = now();
    if (at - toldAt < REFUSAL_EVERY_MS) return;
    toldAt = at;
    notice.show({ title: messages().rankedGame.pause.ordersWait });
  };
}
