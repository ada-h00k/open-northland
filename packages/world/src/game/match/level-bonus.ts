import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import type { ComputerDifficulty } from '@open-northland/lockstep';
import { components } from '@open-northland/sim';

const PERCENT = 100;
/** Decimals of either figure. */
const BONUS_DIGITS = 1;

/** A computer level's bonus as the texts give it: what it adds to every item, in items, and how many times as
 *  fast its children grow up. */
export interface LevelBonus {
  readonly output: number;
  readonly growth: number;
}

export function levelBonusOf(level: ComputerDifficulty): LevelBonus {
  const { outputPct, childhoodPct } = components.COMPUTER_BONUSES[level];
  return { output: outputPct / PERCENT, growth: PERCENT / childhoodPct };
}

/** What `level` gives a computer past a player's rules, for the lobby to say; undefined for a level that gives
 *  nothing and for a seat without one. */
export function levelBonusText(level: ComputerDifficulty | undefined): string | undefined {
  if (level === undefined) return undefined;
  const { output, growth } = levelBonusOf(level);
  if (output === 0 && growth === 1) return undefined;
  return formatMessage(messages().mainMenu.lobby.levelBonus, {
    output: formatNumber(output, BONUS_DIGITS),
    speed: formatNumber(growth, BONUS_DIGITS),
  });
}
