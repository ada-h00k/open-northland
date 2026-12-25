import { formatMessage, messages } from '@open-northland/i18n';
import {
  button,
  element,
  onPress,
  setAttribute,
  setClass,
  setHidden,
  setTip,
  write,
} from '@open-northland/ui/parts/dom';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import type { MarketDealKind, MarketModel, MarketRow } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';

/** Design px of a good's icon in its well (foundation.css `.on-good-well`). */
const ICON_PX = 18;
/** The icons one side's line has room for beside its caption and the count of the rest. */
const SHOWN_ORDERS = 8;

const SIDES: readonly MarketDealKind[] = ['sell', 'buy'];

/** What a unit of `row` sells or costs for, and why the merchants wait where they do. */
export function marketPriceWords(market: MarketModel, row: MarketRow, deal: MarketDealKind): string {
  const copy = messages().hud.buildingPanel;
  const side = row[deal];
  if (side === null) return '';
  const price = formatMessage(copy.marketPrice, { price: side.price, pct: row.pricePct });
  if (!side.waits) return price;
  const wait =
    deal === 'sell'
      ? formatMessage(copy.marketTooCheap, { pct: market.sellFloorPct })
      : formatMessage(copy.marketTooDear, { pct: market.buyCeilingPct });
  return `${price}\n${wait}`;
}

/** The goods a market sells and buys now, a line of icons for each side, whatever tab of its list is open. */
export interface MarketOrders {
  readonly element: HTMLElement;
  update(market: MarketModel): void;
}

export function createMarketOrders(
  deps: Pick<BuildingPanelDeps, 'icons'>,
  /** An icon was pressed: show the good on the list. */
  onShow: (goodType: number) => void,
): MarketOrders {
  const root = element('div', 'on-market-orders');
  const sides = SIDES.map((deal) => {
    const line = element(
      'div',
      'on-market-orders__side',
      '<span class="on-market-orders__label"></span><span class="on-market-orders__goods"></span><span class="on-market-orders__rest"></span>',
    );
    const [label, goods, rest] = line.children;
    if (label === undefined || goods === undefined || !(rest instanceof HTMLElement))
      throw new Error('building panel: market orders');
    root.append(line);
    return { deal, label, goods, rest, icons: new Map<number, HTMLButtonElement>() };
  });

  function makeIcon({ goodType, goodId }: MarketRow): HTMLButtonElement {
    const icon = button('on-good-well on-market-order', goodIconMarkup(ICON_PX));
    const frame = icon.querySelector('.on-good__frame');
    if (goodId !== undefined && frame instanceof HTMLElement) deps.icons(frame, goodId, ICON_PX);
    onPress(icon, () => onShow(goodType));
    return icon;
  }

  return {
    element: root,
    update(market): void {
      const copy = messages().hud.buildingPanel;
      for (const { deal, label, goods, rest, icons } of sides) {
        const rows = market.rows.filter((row) => row[deal]?.on === true);
        const shown = rows.slice(0, SHOWN_ORDERS);
        const side = deal === 'sell' ? copy.marketSell : copy.marketBuy;
        write(label, side);
        if (shown.length !== icons.size || shown.some((row) => !icons.has(row.goodType))) {
          const kept = shown.map((row) => [row.goodType, icons.get(row.goodType) ?? makeIcon(row)] as const);
          icons.clear();
          for (const [goodType, icon] of kept) icons.set(goodType, icon);
          goods.replaceChildren(...icons.values());
        }
        for (const row of shown) {
          const icon = icons.get(row.goodType);
          if (icon === undefined) continue;
          const words = `${side}: ${row.label}\n${marketPriceWords(market, row, deal)}`;
          setAttribute(icon, 'aria-label', words);
          setTip(icon, words);
          setClass(icon, 'on-market-order--waits', row[deal]?.waits === true);
        }
        const hidden = rows.slice(SHOWN_ORDERS);
        setHidden(rest, rows.length > 0 && hidden.length === 0);
        write(rest, rows.length === 0 ? copy.marketNothing : `+${hidden.length}`);
        setTip(rest, hidden.map((row) => row.label).join(', '));
      }
    },
  };
}
