import { formatMessage, messages } from '@open-northland/i18n';
import {
  button,
  element,
  onPress,
  setAttribute,
  setClass,
  setDisabled,
  setHidden,
  setStyleVar,
  setTip,
  write,
} from '@open-northland/ui/parts/dom';
import { goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import { createSection } from '@open-northland/ui/parts/section';
import type {
  BuildingPanelModel,
  MarketDealKind,
  MarketModel,
  MarketRow,
} from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createMinimumRow } from './minimum.js';

/** Design px of a good's icon in its well (foundation.css `.on-good-well`). */
const ICON_PX = 18;
/** Design px of one line (foundation.css `.on-cargo-row`), and the lines a squeezed list still shows. */
const LINE_PX = 25;
const LINES_LEAST = 3;

/** Trade: the value a market holds for purchases, then a line per good it may trade with the shelf, and
 *  the sell and the buy price as the two switches that set it. The good picked on the list gets the
 *  owner's storage minimum, which a sale never goes below. */
export interface MarketSection {
  readonly element: HTMLElement;
  /** `fresh` is another house: no good is picked and the list starts at its top. */
  update(model: BuildingPanelModel, fresh: boolean): void;
  /** Shorten the list by `overflow` design px, down to a few lines; it scrolls in place. */
  fit(overflow: number): void;
  unfit(): void;
}

interface MarketLine {
  readonly element: HTMLLIElement;
  update(model: MarketModel, row: MarketRow, picked: boolean): void;
}

export function createMarketSection(deps: BuildingPanelDeps): MarketSection {
  const title = createSection();
  const value = element('div', 'on-market-value', '<span></span><b></b>');
  const [valueLabel, valueFigure] = [value.children[0], value.children[1]];
  if (valueLabel === undefined || valueFigure === undefined) throw new Error('building panel: trade value');
  const head = element('div', 'on-market-head', '<span></span><span></span><span></span><span></span>');
  const list = element('ul', 'on-manifest on-manifest--lines on-market-list');
  const minimum = createMinimumRow(deps, () => messages().hud.buildingPanel.marketPick);
  const root = element('div', 'on-building-market');
  root.append(title.element, value, head, list, minimum.element);

  let shown: BuildingPanelModel | null = null;
  let picked: number | null = null;
  const lines = new Map<number, MarketLine>();

  const paint = (model: BuildingPanelModel, market: MarketModel): void => {
    const copy = messages().hud.buildingPanel;
    write(valueLabel, copy.marketValue);
    write(valueFigure, `${market.value}/${market.purse}`);
    setStyleVar(value, '--fill', meterFill(market.value, market.purse));
    setTip(value, formatMessage(copy.marketValueTooltip, { purse: market.purse }));
    [copy.marketGood, copy.marketStock, copy.marketSell, copy.marketBuy].forEach((text, index) => {
      const cell = head.children[index];
      if (cell !== undefined) write(cell, text);
    });
    if (market.rows.length !== lines.size || market.rows.some((row) => !lines.has(row.goodType))) {
      lines.clear();
      for (const row of market.rows) lines.set(row.goodType, makeLine(row));
      list.replaceChildren(...[...lines.values()].map((line) => line.element));
    }
    for (const row of market.rows) lines.get(row.goodType)?.update(market, row, row.goodType === picked);
    const setting = model.storageMinimum;
    setHidden(minimum.element, setting === null);
    if (setting !== null) minimum.update(setting, market.rows.find((row) => row.goodType === picked) ?? null);
  };

  function makeLine(first: MarketRow): MarketLine {
    const { goodType } = first;
    const item = element(
      'li',
      'on-cargo-row on-cargo-row--pickable on-market-row',
      `<span class="on-good-well">${goodIconMarkup(ICON_PX)}</span><span class="on-cargo-row__name"></span><b class="on-cargo-row__now"></b>`,
    );
    const frame = item.querySelector('.on-good__frame');
    const name = item.querySelector('.on-cargo-row__name');
    const stock = item.querySelector('.on-cargo-row__now');
    if (!(frame instanceof HTMLElement) || name === null || !(stock instanceof HTMLElement))
      throw new Error('building panel: market line');
    if (first.goodId !== undefined) deps.icons(frame, first.goodId, ICON_PX);
    const priceOf = (deal: MarketDealKind): HTMLButtonElement => {
      const control = button('on-market-price');
      onPress(control, (event) => {
        // The line under the button picks the good for the minimum.
        event.stopPropagation();
        const market = shown?.market;
        const row = market?.rows.find((candidate) => candidate.goodType === goodType);
        if (market === undefined || market === null || row === undefined || market.control !== true) return;
        deps.building.setMarketDeal(market.building, goodType, row[deal]?.on === true ? 'none' : deal);
      });
      item.append(control);
      return control;
    };
    const buyOnly = element('span', 'on-market-buy-only');
    if (first.sell === null) item.append(buyOnly);
    const prices = { sell: first.sell === null ? null : priceOf('sell'), buy: priceOf('buy') };
    item.addEventListener('click', () => {
      if (shown === null || shown.market === null) return;
      picked = goodType;
      paint(shown, shown.market);
    });

    const paintPrice = (deal: MarketDealKind, market: MarketModel, row: MarketRow): void => {
      const copy = messages().hud.buildingPanel;
      const side = row[deal];
      const control = prices[deal];
      if (side === null || control === null) return;
      const words =
        deal === 'sell'
          ? side.on
            ? copy.marketSellOn
            : copy.marketSellOff
          : side.on
            ? copy.marketBuyOn
            : copy.marketBuyOff;
      const price = formatMessage(copy.marketPrice, { price: side.price, pct: row.pricePct });
      const wait =
        deal === 'sell'
          ? formatMessage(copy.marketTooCheap, { pct: market.sellFloorPct })
          : formatMessage(copy.marketTooDear, { pct: market.buyCeilingPct });
      write(control, String(side.price));
      setAttribute(control, 'aria-pressed', String(side.on));
      setAttribute(
        control,
        'aria-label',
        `${deal === 'sell' ? copy.marketSell : copy.marketBuy}: ${row.label}, ${price}`,
      );
      setClass(control, 'on-market-price--waits', side.waits);
      setDisabled(control, market.control !== true);
      const tip = formatMessage(words, { good: row.label, price: side.waits ? `${price}\n${wait}` : price });
      setTip(control, market.control === true ? tip : market.control);
    };

    return {
      element: item,
      update(market, row, isPicked): void {
        const copy = messages().hud.buildingPanel;
        write(name, row.label);
        write(stock, `${row.amount}/${row.capacity}`);
        setStyleVar(item, '--fill', meterFill(row.amount, row.capacity));
        const words = formatMessage(copy.marketRow, {
          good: row.label,
          amount: row.amount,
          capacity: row.capacity,
        });
        if (name instanceof HTMLElement) setTip(name, words);
        setTip(stock, words);
        setClass(item, 'on-cargo-row--picked', isPicked);
        setClass(item, 'on-cargo-row--out', row.sell?.on !== true && !row.buy.on && row.amount === 0);
        if (row.sell === null) {
          write(buyOnly, copy.marketNoSale);
          setTip(buyOnly, formatMessage(copy.marketNoSaleTooltip, { good: row.label }));
        }
        paintPrice('sell', market, row);
        paintPrice('buy', market, row);
      },
    };
  }

  return {
    element: root,
    update(model, fresh): void {
      shown = model;
      setHidden(root, model.market === null);
      if (fresh) {
        picked = null;
        list.scrollTop = 0;
      }
      if (model.market === null) return;
      title.update(messages().hud.buildingPanel.market);
      paint(model, model.market);
    },
    fit(overflow): void {
      list.style.maxHeight = `${Math.max(LINES_LEAST * LINE_PX, list.clientHeight - overflow)}px`;
    },
    unfit(): void {
      list.style.removeProperty('max-height');
    },
  };
}
