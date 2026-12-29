import type { SandstormPower } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';

const PERCENT = 100;

/** What a sandstorm does and where it may be called, with its numbers. */
export function stormWords(power: SandstormPower): string {
  return formatMessage(messages().hud.sandstorm.hint, {
    walk: PERCENT - power.walkPacePct,
    attack: PERCENT - power.attackPacePct,
    shots: power.shotLossPct,
    own: power.ownLossPct,
    drift: power.driftPoints,
    gather: power.gatherSeconds,
    seconds: power.seconds,
    near: power.callRadius,
  });
}
