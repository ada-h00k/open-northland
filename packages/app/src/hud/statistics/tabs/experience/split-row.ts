import { formatMessage, formatNumber, messages } from '@open-northland/i18n';
import { element, setClass, setHidden, setStyleVar, setTip, write } from '@open-northland/ui/parts/dom';
import { percentOf } from '../../percent.js';
import { type EarnedSource, SOURCE_LAYER, type Split, splitTotal, type UnitSource } from './model.js';

/** One source of a split as its row names it. */
export interface SourceLabel {
  readonly label: string;
  readonly tip: string;
  /** Named while it gave nothing too, so the player learns it exists. */
  readonly always?: boolean;
}

export interface SplitRowSpec<K extends string> {
  readonly title: string;
  readonly tip: string;
  readonly sources: Readonly<Record<K, SourceLabel>>;
  /** A part's figure beside its share; absent, the share stands alone. */
  readonly format?: (value: number) => string;
  /** A figure beside the total that is no part of it. */
  readonly aside?: HTMLElement;
}

/** A total with a bar cut by what it came from and a key under it naming each part with its figure and
 *  share. The parts wear the chart's tones, so the row of the extra units is the chart's legend
 *  too. */
export interface SplitRow<K extends string> {
  readonly element: HTMLElement;
  update(split: Split<K>, total: string, note: string): void;
}

export function createSplitRow<K extends EarnedSource | UnitSource>(
  sources: readonly K[],
  spec: SplitRowSpec<K>,
): SplitRow<K> {
  const root = element('div', 'on-stats-split');
  const head = element('div', 'on-stats-split__head');
  const sum = element('div', 'on-stats-split__sum');
  const title = element('span', 'on-stats-split__title');
  write(title, spec.title);
  const total = element('b', 'on-stats-split__total');
  const note = element('span', 'on-stats-split__note');
  sum.append(title, total, note);
  setTip(sum, spec.tip);
  head.append(sum);
  if (spec.aside !== undefined) head.append(spec.aside);
  const bar = element('div', 'on-stats-split__bar');
  bar.setAttribute('aria-hidden', 'true');
  const keys = element('div', 'on-stats-split__keys');
  const parts = sources.map((source) => {
    const layer = `on-chart__swatch--layer-${SOURCE_LAYER[source]}`;
    const part = element('span', `on-stats-split__part ${layer}`);
    bar.append(part);
    const key = element('span', 'on-stats-split__key');
    const swatch = element('span', `on-stats-split__swatch ${layer}`);
    const words = element('span', '');
    write(words, spec.sources[source].label);
    const value = element('b', '');
    const share = element('span', 'on-stats-split__note');
    key.append(swatch, words, value, share);
    setTip(key, spec.sources[source].tip);
    keys.append(key);
    return { source, part, key, value, share };
  });
  root.append(head, bar, keys);
  return {
    element: root,
    update(split, totalText, noteText) {
      const whole = splitTotal(split);
      write(total, totalText);
      write(note, noteText);
      setClass(bar, 'on-stats-split__bar--empty', whole <= 0);
      for (const { source, part, key, value, share } of parts) {
        const amount = split[source];
        const percent = whole <= 0 ? 0 : percentOf(amount / whole);
        setStyleVar(part, '--share', `${percent}%`);
        setHidden(key, amount === 0 && spec.sources[source].always !== true);
        const shareText = formatNumber(percent);
        write(value, spec.format === undefined ? `${shareText}%` : spec.format(amount));
        write(
          share,
          spec.format !== undefined && amount > 0
            ? formatMessage(messages().hud.statisticsExperience.shareOf, { percent: shareText })
            : '',
        );
      }
    },
  };
}
