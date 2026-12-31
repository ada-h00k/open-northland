import { messages } from '@open-northland/i18n';
import type { CentreNotice } from '../dom/centre-notice.js';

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
