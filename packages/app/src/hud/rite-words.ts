import type { ButtonIcon, TribeType } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';
import type { components } from '@open-northland/sim';
import { countdownText } from './countdown.js';

/** Output tenths in percent of a piece. */
export const PCT_PER_TENTH = 10;

/** The picture of each rite on its button and its notice. */
export const RITE_ICON: Readonly<Record<components.Rite, ButtonIcon>> = {
  divineCare: 'dove',
  goldenAge: 'sun',
};

/** What a rite does, with its numbers, in one or two sentences; `good` names what it burns. */
export function riteWords(
  rite: components.Rite,
  rules: NonNullable<TribeType['templeRites']>,
  good: string,
): string {
  const copy = messages().hud.buildingPanel.rites.effects;
  switch (rite) {
    case 'divineCare':
      return formatMessage(copy.divineCare, {
        time: countdownText(rules.divineCare.seconds),
        pct: rules.divineCare.leftPct,
      });
    case 'goldenAge':
      return formatMessage(copy.goldenAge, {
        time: countdownText(rules.goldenAge.seconds),
        pct: rules.goldenAge.bonusTenths * PCT_PER_TENTH,
        good,
      });
  }
}
