import { components, systems, type WorldSnapshot } from '@open-northland/sim';
import { homeFamiliesOf, liveAmounts, type SnapshotEntity } from '@open-northland/world/game/snapshot/index';
import {
  type BuildingDef,
  goodDef,
  goodLabel,
  houseNationOf,
  type UnitPanelModelContext,
} from './context.js';

const PERCENT = 100;
const SECONDS_PER_MINUTE = 60;

/** The good a home's working families pay their owner. */
export interface HomeTaxModel {
  readonly goodId?: string;
  readonly label: string;
  /** Whether a unit lies in the home. Nothing gathers toward the next one until somebody takes it. */
  readonly lies: boolean;
  /** Whole percent of the way to the next unit. */
  readonly pct: number;
  /** Minutes until the next unit is due, rounded up, once no unit lies there and as long as as many families
   *  pay; null while none does. */
  readonly minutesLeft: number | null;
  /** The families living there, and those of them that pay. */
  readonly families: number;
  readonly payers: number;
}

/** What the finished home `ent` pays; null for any other house and for a home of a nation without the tax. */
export function homeTaxModel(
  ctx: Pick<UnitPanelModelContext, 'goods' | 'tribes' | 'houseNation'>,
  snapshot: WorldSnapshot,
  def: BuildingDef | undefined,
  ent: SnapshotEntity,
): HomeTaxModel | null {
  const nation = houseNationOf(ctx, ent);
  const rule = ctx.tribes.find((tribe) => tribe.typeId === nation)?.homeTax;
  if (def?.kind !== 'home' || rule === undefined) return null;
  const bar = ent.components.HomeTax as { payers: number; filled: number } | undefined;
  const { payers, filled } = bar ?? { payers: 0, filled: 0 };
  const goodId = goodDef(ctx, rule.goodType)?.id;
  const perSecond = systems.taxPerSecond(rule, payers);
  return {
    ...(goodId !== undefined ? { goodId } : {}),
    label: goodLabel(ctx, rule.goodType),
    lies: (liveAmounts(ent.components.Stockpile).get(rule.goodType) ?? 0) > 0,
    pct: Math.floor((filled * PERCENT) / components.FULL_HOME_TAX),
    minutesLeft:
      perSecond === 0
        ? null
        : Math.ceil((components.FULL_HOME_TAX - filled) / perSecond / SECONDS_PER_MINUTE),
    families: homeFamiliesOf(snapshot, ent.id)?.length ?? 0,
    payers,
  };
}
