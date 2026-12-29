import type { SandstormPower } from '@open-northland/data';
import { num, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import { type BuildingDef, goodDef, goodLabel, type UnitPanelModelContext } from './context.js';

const PERCENT = 100;

/** What a house has stirred up toward its next sandstorm. */
export interface StormChargeModel {
  readonly goodId?: string;
  /** The charge's name, its good's. */
  readonly label: string;
  /** Whole percent of a full charge; 100 only once it is full. */
  readonly pct: number;
  /** Whether the storm can be called. */
  readonly ready: boolean;
  readonly power: SandstormPower;
  /** The goods one prayer takes, in words. */
  readonly prayerCost: string;
}

/** The charge of a finished house that calls sandstorms; null for every other. */
export function stormChargeModel(
  ctx: Pick<UnitPanelModelContext, 'goods'>,
  def: BuildingDef | undefined,
  ent: SnapshotEntity,
): StormChargeModel | null {
  const power = def?.sandstorm;
  if (power === undefined) return null;
  const units = num((ent.components.StormCharge as { amount?: unknown } | undefined)?.amount) ?? 0;
  const good = goodDef(ctx, power.chargeGood);
  const goodId = good?.id;
  return {
    ...(goodId !== undefined ? { goodId } : {}),
    label: goodLabel(ctx, power.chargeGood),
    pct: Math.min(PERCENT, Math.floor((units * PERCENT) / power.chargeFull)),
    ready: units >= power.chargeFull,
    power,
    prayerCost: (good?.productionInputs ?? [])
      .map(({ goodType, amount }) => `${amount} ${goodLabel(ctx, goodType)}`)
      .join(', '),
  };
}
