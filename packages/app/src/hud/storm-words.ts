import type { SandstormPower } from '@open-northland/data';
import { formatMessage, messages } from '@open-northland/i18n';

const PERCENT = 100;

/** What a sandstorm does and where it may be called, with its numbers. */
export function stormWords(power: SandstormPower): string {
  return formatMessage(messages().hud.sandstorm.hint, {
    walk: PERCENT - power.walkPacePct,
    attack: PERCENT - power.attackPacePct,
    shots: power.shotLossPct,
    kinWalk: PERCENT - power.kin.walkPacePct,
    kinAttack: PERCENT - power.kin.attackPacePct,
    kinShots: power.kin.shotLossPct,
    wander: power.wanderRadius,
    gather: power.gatherSeconds,
    seconds: power.seconds,
    near: power.callRadius,
  });
}
