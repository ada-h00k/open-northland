import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { isHiding, num, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import type { UnitPanelModelContext } from '../context.js';
import { type ActiveEffect, effect } from './effect.js';

const PERCENT = 100;
const FACTOR_DIGITS = 1;

/** What a good that hides its bearer (`Hiding`) does to him: he is hidden, or he has come out a moment ago and
 *  his first blow still counts as struck from hiding. */
export function hidingEffect(
  ctx: UnitPanelModelContext,
  ent: SnapshotEntity,
  tick: number,
): ActiveEffect | null {
  const hiding = ent.components.Hiding as { ambushUntil?: unknown } | undefined;
  if (hiding === undefined) return null;
  const copy = messages().hud.effects;
  const carried = carriedGoods(ctx, ent);
  const pct = carried.find((good) => good.equip?.ambush !== undefined)?.equip?.ambush?.damagePct;
  const factor = pct === undefined ? undefined : formatNumber(pct / PERCENT, FACTOR_DIGITS);
  if (isHiding(ent)) {
    const { title, text, blow, until } = copy.hidden;
    const raised = factor === undefined ? '' : ` ${formatMessage(blow, { factor })}`;
    return effect('hidden', { title, text: `${text}${raised}` }, { until });
  }
  const left = (num(hiding.ambushUntil) ?? tick) - tick;
  if (left <= 0 || factor === undefined) return null;
  // A bow has to be drawn in hiding, so the moment after it serves a bowman for a throw alone.
  const weapon = weaponGood(ent);
  const draws = ctx.weapons?.some((row) => row.goodType === weapon && systems.isRangedWeapon(row)) ?? false;
  if (draws && !carried.some((good) => good.equip?.thrown !== undefined)) return null;
  const { title, text } = copy.ambush;
  return effect(
    'ambush',
    { title, text: formatMessage(text, { factor }) },
    { secondsLeft: left / TICKS_PER_SECOND },
  );
}

interface WornSlots {
  readonly weapon?: { readonly goodType?: unknown } | null;
  readonly misc?: readonly ({ readonly goodType?: unknown } | null)[];
}

const wornBy = (ent: SnapshotEntity): WornSlots | undefined =>
  ent.components.Equipment as WornSlots | undefined;

const weaponGood = (ent: SnapshotEntity): number | undefined => num(wornBy(ent)?.weapon?.goodType);

function carriedGoods(ctx: UnitPanelModelContext, ent: SnapshotEntity): UnitPanelModelContext['goods'] {
  const carried = new Set((wornBy(ent)?.misc ?? []).map((slot) => num(slot?.goodType)));
  return ctx.goods.filter((good) => carried.has(good.typeId));
}
