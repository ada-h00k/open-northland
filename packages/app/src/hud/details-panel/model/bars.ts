import { formatMessage, messages } from '@open-northland/i18n';
import { type NeedKind, ONE } from '@open-northland/sim';
import {
  ablazeOf,
  healthOf,
  mendingOf,
  poisonOf,
  type SnapshotEntity,
} from '@open-northland/world/game/snapshot/index';

/** One stat bar in the General section. The level is satisfaction (full = content), not the sim's
 *  rising deficit. */
export interface PanelBar {
  readonly label: string;
  /** The level in percent, over 100 while the stat holds more than its full. */
  readonly pct: number;
  /** Tooltip value for the hovered row: raw points for health, a percent for a need. */
  readonly hover: string;
  /** The need the bar shows, whose order a press on it gives; absent for health. */
  readonly need?: NeedKind;
  /** The health of a poisoned body, whose bar is drawn in the poison's colour. */
  readonly poisoned?: true;
  /** The health of a body a potion or a balm heals, whose fill is drawn in the healing's colour. */
  readonly healing?: true;
}

/**
 * Label approximation: the original names a building's equivalent row `housewindow` 20
 * "Zniszczenia"/"Damage", the complement of a bar that fills when healthy.
 */
export function healthBar(ent: SnapshotEntity): PanelBar | null {
  const health = healthOf(ent);
  // A capacity-less pool is no pool: an empty bar hovering "0/0" would read as destroyed.
  if (health === undefined || health.max <= 0) return null;
  const hud = messages().hud;
  const points = `${health.hitpoints}/${health.max}`;
  const poison = poisonOf(ent);
  const fire = ablazeOf(ent);
  // Nothing heals a full pool; a poisoned or burning body can mend at the same time.
  const healing =
    health.hitpoints < health.max ? mendingOf(ent).reduce((sum, { perSecond }) => sum + perSecond, 0) : 0;
  const mended = healthHover(points, healing);
  const burnt =
    fire === undefined
      ? mended
      : formatMessage(hud.burningHealth, { points: mended, damage: fire.perSecond });
  return {
    label: hud.health,
    pct: levelPct(health.hitpoints / health.max),
    hover:
      poison === undefined
        ? burnt
        : formatMessage(hud.poisonedHealth, { points: burnt, damage: poison.perSecond }),
    ...(poison === undefined ? {} : { poisoned: true as const }),
    ...(healing === 0 ? {} : { healing: true as const }),
  };
}

/** The health bar's hover: the points, then what a potion and a balm give back each second. */
function healthHover(points: string, healing: number): string {
  return healing === 0 ? points : formatMessage(messages().hud.mendingHealth, { points, healing });
}

/** A stat's share of its full as a percent, not capped: a temple's blessing lifts health, and a meal or a
 *  sleep at home a need, above 100. */
export function levelPct(share: number): number {
  return Math.max(0, Math.round(share * 100));
}

function clampPct(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

export function pct(fixed: number | undefined): number {
  return fixed === undefined ? 0 : clampPct((fixed / ONE) * 100);
}

/** A share of a whole as a percent bar; 0 without one. */
export function shareToPct(share: number | undefined): number {
  return share === undefined ? 0 : clampPct(share * 100);
}

export function pctRatio(elapsed: number | undefined, duration: number | undefined): number {
  if (elapsed === undefined || duration === undefined || duration <= 0) return 0;
  return clampPct((elapsed / duration) * 100);
}

/** Remaining-life percent of a wearing item, rounded so a wear step a hair over a whole percent (a
 *  five-sip bottle's `divCeil(ONE, 5)`) reads 80 rather than 79. Any wear at all reads at most 99 and a
 *  live item at least 1. */
export function remainingPct(used: number | undefined): number {
  const spent = used ?? 0;
  if (spent <= 0) return 100;
  if (spent >= ONE) return 0;
  return Math.max(1, Math.min(99, Math.round((1 - spent / ONE) * 100)));
}
