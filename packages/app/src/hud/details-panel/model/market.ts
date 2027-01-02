import { type MarketGood, type MarketSpoils, SPOILS_HITPOINTS } from '@open-northland/data';
import { hudPeopleOf } from '@open-northland/render';
import {
  components,
  marketGlutsView,
  marketTradeView,
  marketTurnoverView,
  systems,
  type WarSpoilsView,
  type WorldSnapshot,
  warSpoilsView,
} from '@open-northland/sim';
import {
  liveAmounts,
  ownerPlayerOf,
  type SnapshotEntity,
  staffOf,
} from '@open-northland/world/game/snapshot/index';
import { marketCategoryTab } from '../../good-categories.js';
import { type BuildingDef, goodDef, goodLabel, type UnitPanelModelContext } from './context.js';
import type { SeatControl } from './settler-household.js';

export type MarketDealKind = 'sell' | 'buy';

/** One side of a good's trade: what a unit sells or costs for now, and whether the merchants wait for a
 *  better price before they deal in it. */
export interface MarketSideModel {
  readonly price: number;
  readonly on: boolean;
  readonly waits: boolean;
  /** What the owner's markets traded of the good this way over the whole game, and for what trade value. */
  readonly traded: components.TradeSum;
}

export interface MarketRow {
  readonly goodType: number;
  readonly goodId: string | undefined;
  readonly label: string;
  /** The stock category it is listed under, one of `MARKET_CATEGORIES`. */
  readonly category: number;
  readonly amount: number;
  readonly capacity: number;
  /** The price now over the usual one, in whole percent. */
  readonly pricePct: number;
  /** Null for a good that may only be bought. */
  readonly sell: MarketSideModel | null;
  readonly buy: MarketSideModel;
}

const NEVER_TRADED: components.TradeSum = { units: 0, value: 0 };

/** What the owner's war brought a market, and what it pays for the next enemy of each kind. */
export interface MarketSpoilsModel {
  readonly lastMinute: number;
  /** Over the whole game. */
  readonly total: number;
  /** The rate now over the full one, in whole percent. */
  readonly pct: number;
  readonly next: Readonly<Record<'soldier' | 'civilian' | 'building', number>>;
}

/** A market's trade: the value it holds for purchases and every good it may sell or buy. */
export interface MarketModel {
  readonly building: number;
  readonly value: number;
  /** The most it may hold now, which grows with the owner's people. */
  readonly purse: number;
  /** Null for a market no war pays. */
  readonly spoils: MarketSpoilsModel | null;
  readonly sellFloorPct: number;
  readonly buyCeilingPct: number;
  readonly rows: readonly MarketRow[];
  /** True while the viewer may set the house's trade, else the reason. */
  readonly control: SeatControl;
}

/** Whether a merchant of `house` is with a customer, or works inside over a deal. */
export function dealUnderway(snapshot: WorldSnapshot, house: number): boolean {
  return staffOf(snapshot, house).some((worker) => {
    const chat = worker.components.Chat as { kind: components.ChatKind; seeker?: unknown } | undefined;
    const atomic = worker.components.CurrentAtomic as { effect?: { kind?: unknown } } | undefined;
    const attends = chat !== undefined && chat.seeker === true && components.isMerchantChat(chat.kind);
    return attends || atomic?.effect?.kind === 'marketDeal';
  });
}

function spoilsModel(spoils: MarketSpoils, earned: WarSpoilsView, glut: number): MarketSpoilsModel {
  const next = (fallen: systems.Fallen): number => systems.spoilsValue(spoils, fallen, glut);
  return {
    ...earned,
    pct: systems.spoilsPct(spoils, glut),
    next: {
      soldier: next('soldier'),
      civilian: next('civilian'),
      building: next({ hitpoints: SPOILS_HITPOINTS }),
    },
  };
}

/** The trade of a house that runs a market, null for any other. */
export function marketModel(
  ctx: UnitPanelModelContext,
  snapshot: WorldSnapshot,
  def: BuildingDef,
  ent: SnapshotEntity,
  control: (player: number) => SeatControl,
): MarketModel | null {
  const { market } = def;
  const player = ownerPlayerOf(ent);
  if (market === undefined || player === undefined) return null;
  const { value, deals } = marketTradeView(ent);
  const gluts = marketGlutsView(snapshot, player);
  const turnover = marketTurnoverView(snapshot, player);
  const amounts = liveAmounts(ent.components.Stockpile);
  const rowOf = (good: MarketGood): MarketRow => {
    const { goodType } = good;
    const glut = gluts.goods.get(goodType) ?? 0;
    const deal = deals.get(goodType);
    const goodId = goodDef(ctx, goodType)?.id;
    return {
      goodType,
      goodId,
      label: goodLabel(ctx, goodType),
      category: marketCategoryTab(goodId),
      amount: amounts.get(goodType) ?? 0,
      capacity: def.stock.find((slot) => slot.goodType === goodType)?.capacity ?? 0,
      pricePct: systems.marketPricePct(good, glut),
      sell: good.sellable
        ? {
            price: systems.marketSellPrice(good, glut),
            on: deal === 'sell',
            waits: !systems.marketSells(market, good, glut),
            traded: turnover.sell.get(goodType) ?? NEVER_TRADED,
          }
        : null,
      buy: {
        price: systems.marketBuyPrice(market, good, glut),
        on: deal === 'buy',
        waits: !systems.marketBuys(market, good, glut),
        traded: turnover.buy.get(goodType) ?? NEVER_TRADED,
      },
    };
  };
  return {
    building: ent.id,
    value,
    purse: systems.marketPurse(market, hudPeopleOf(snapshot, player).population),
    spoils:
      market.spoils === undefined
        ? null
        : spoilsModel(market.spoils, warSpoilsView(snapshot, player), gluts.spoils),
    sellFloorPct: market.sellFloorPct,
    buyCeilingPct: market.buyCeilingPct,
    rows: market.goods.map(rowOf),
    control: control(player),
  };
}
