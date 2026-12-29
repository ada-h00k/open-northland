import { formatMessage, messages } from '@open-northland/i18n';
import type { StormChargeModel } from './details-panel/model/index.js';

const PERCENT = 100;

/** What a sandstorm does, where it may be called and what charging it takes, with its numbers, line by line. */
export function stormWords({ power, prayerCost }: Pick<StormChargeModel, 'power' | 'prayerCost'>): string {
  return formatMessage(messages().hud.sandstorm.hint, {
    walk: PERCENT - power.walkPacePct,
    attack: PERCENT - power.attackPacePct,
    shots: power.shotLossPct,
    kinWalk: PERCENT - power.kin.walkPacePct,
    kinAttack: PERCENT - power.kin.attackPacePct,
    kinShots: power.kin.shotLossPct,
    gather: power.gatherSeconds,
    seconds: power.seconds,
    core: power.coreRadius,
    radius: power.radius,
    wander: power.wanderRadius,
    near: power.callRadius,
    prayers: power.chargeFull,
    cost: prayerCost,
  });
}
