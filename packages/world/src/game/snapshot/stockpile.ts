import { num } from './base.js';

/** The current holdings of a building's `Stockpile`, as a goodType→amount map. */
export function liveAmounts(stockpile: unknown): Map<number, number> {
  return numberByGood((stockpile as { amounts?: unknown } | undefined)?.amounts);
}

/** The degree of use of the opened unit of each good an `OpenedStock` names. */
export function openedDegrees(openedStock: unknown): Map<number, number> {
  return numberByGood((openedStock as { degrees?: unknown } | undefined)?.degrees);
}

function numberByGood(pairs: unknown): Map<number, number> {
  const live = new Map<number, number>();
  if (!Array.isArray(pairs)) return live;
  for (const pair of pairs) {
    if (!Array.isArray(pair)) continue;
    const goodType = num(pair[0]);
    const amount = num(pair[1]);
    if (goodType !== undefined && amount !== undefined) live.set(goodType, amount);
  }
  return live;
}
