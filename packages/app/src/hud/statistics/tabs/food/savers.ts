import { formatMessage, messages } from '@open-northland/i18n';
import { element, setClass, setTip, write } from '@open-northland/ui/parts/dom';
import { type GoodIconPainter, goodIconMarkup } from '@open-northland/ui/parts/good-slot';
import { createKeyedList } from '../../keyed-list.js';
import { formatRate } from '../economy/format.js';
import { ROW_ICON_PX } from '../economy/table.js';
import type { FoodSaverRow } from './model.js';
import { shareText } from './tables.js';

/** One good that spares food, named. */
export interface SaverLine extends FoodSaverRow {
  readonly name: string;
  readonly goodId: string | undefined;
  /** What a use of it does. */
  readonly tip: string;
}

export interface SaversList {
  readonly element: HTMLElement;
  update(rows: readonly SaverLine[]): void;
}

/** What each good that spares food gave, said in a sentence a good; a line saying nobody used any while
 *  there is none. */
export function createSaversList(paintGood: GoodIconPainter | undefined): SaversList {
  const copy = messages().hud.statisticsFood;
  const list = element('div', 'on-stats-savers');
  const keyed = createKeyedList(list);
  const build = (row: SaverLine, gain: string, detail: string): HTMLElement => {
    const node = element('div', 'on-stats-saver');
    setClass(node, 'on-stats-saver--idle', row.perMinute === 0 && row.saved === 0);
    const icon = element('span', 'on-stats-saver__icon');
    icon.innerHTML = goodIconMarkup(ROW_ICON_PX);
    const frame = icon.querySelector('.on-good__frame');
    if (frame instanceof HTMLElement && row.goodId !== undefined) paintGood?.(frame, row.goodId, ROW_ICON_PX);
    const name = element('b', 'on-stats-saver__name');
    write(name, row.name);
    const value = element('b', 'on-stats-saver__gain');
    write(value, gain);
    const words = element('span', 'on-stats-saver__detail');
    write(words, detail);
    node.append(icon, name, value, words);
    setTip(node, row.tip);
    return node;
  };
  return {
    element: list,
    update(rows) {
      if (rows.length === 0) {
        const none = (): HTMLElement => {
          const node = element('p', 'on-stats-savers__none');
          write(node, copy.saversEmpty);
          return node;
        };
        keyed.write([{ key: 'none', shows: copy.saversEmpty, build: none }]);
        return;
      }
      keyed.write(
        rows.map((row) => {
          const idle = row.perMinute === 0 && row.saved === 0;
          const gain = formatMessage(copy.saverGain, { food: formatRate(row.saved) });
          const detail = formatMessage(idle ? copy.saverIdle : copy.saverDetail, {
            percent: shareText(row.less),
            each: formatRate(row.each),
          });
          const shows = `${row.name}|${gain}|${detail}`;
          return { key: String(row.goodType), shows, build: () => build(row, gain, detail) };
        }),
      );
    },
  };
}
