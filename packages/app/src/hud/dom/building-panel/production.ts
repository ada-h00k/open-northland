import { formatMessage, messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import { amountText } from '@open-northland/ui/parts/amount';
import { button, element, setAttribute, setHidden, setTip, write } from '@open-northland/ui/parts/dom';
import { meterFill } from '@open-northland/ui/parts/meter-row';
import { createSection } from '@open-northland/ui/parts/section';
import type { BuildingPanelModel, ProductionRow } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { createGoodLine, type GoodLine, syncLines, withEffect } from './good-line.js';

/** A list of this many products or more folds to the batches in flight behind "show". */
export const PRODUCTION_FOLD_FROM = 4;

/** Production: one line per product (or bred species) with its ingredients as "have/need" beside the
 *  name and the running cycle's progress on its rule, or a farm's one line of fields with the ripe share
 *  on the rule. A farm of several species also says how many animals share its room. A house with a bonus
 *  of its own has a mark beside the title that tells in its tooltip what it adds to a cycle. A long list
 *  shows only the batches in flight until unfolded, so Storage stays in view; the choice holds for the next
 *  house. A farm's species always stand in full, beside the room they share. What each worker makes is set in
 *  the worker's own panel. */
export interface ProductionSection {
  readonly element: HTMLElement;
  update(model: BuildingPanelModel): void;
}

export function createProductionSection(deps: Pick<BuildingPanelDeps, 'icons'>): ProductionSection {
  const toggle = button('on-more');
  const title = createSection(toggle);
  const list = element('ul', 'on-manifest');
  const idle = element('p', 'on-building-empty on-ledger--muted');
  const herd = element('p', 'on-building-empty on-ledger--muted');
  const bonus = element('span', 'on-section__mark', GLYPH.bonus);
  bonus.tabIndex = 0;
  setAttribute(bonus, 'role', 'img');
  title.element.append(bonus);
  const root = element('div', '');
  root.append(title.element, list, idle, herd);
  const lines = new Map<string, GoodLine>();
  const make = (): GoodLine => createGoodLine(deps.icons);
  let open = false;
  let shown: BuildingPanelModel | null = null;
  toggle.addEventListener('click', () => {
    open = !open;
    if (shown !== null) paint(shown);
  });

  /** Offer the fold for `count` products; true while the list is folded. */
  const paintToggle = (count: number): boolean => {
    const copy = messages().hud.buildingPanel;
    const foldable = count >= PRODUCTION_FOLD_FROM;
    setHidden(toggle, !foldable);
    write(toggle, open ? copy.productionFold : formatMessage(copy.productionUnfold, { count }));
    setAttribute(toggle, 'aria-expanded', String(open));
    return foldable && !open;
  };
  const paint = (model: BuildingPanelModel): void => {
    shown = model;
    const production = model.production;
    setHidden(root, production === null);
    if (production === null) return;
    const hud = messages().hud;
    const copy = hud.buildingPanel;
    title.update(copy.production);
    const shared = production.kind === 'recipe' ? production.herd : undefined;
    setHidden(herd, shared === undefined);
    write(herd, shared === undefined ? '' : formatMessage(copy.herdTotal, shared));
    const added = production.kind === 'recipe' ? (production.bonus ?? '') : '';
    setHidden(bonus, added === '');
    setAttribute(bonus, 'aria-label', added);
    setTip(bonus, added);
    if (production.kind === 'fields') {
      paintToggle(0);
      setHidden(idle, true);
      const [line] = syncLines(list, lines, ['fields'], make);
      line?.update({
        goodId: production.goodId,
        label: production.label,
        value: formatMessage(copy.fields, { sown: production.sown, ripe: production.ripe }),
        fill: meterFill(production.ripe, production.sown),
        tooltip: formatMessage(hud.fieldCounters, production),
      });
      return;
    }
    const folded = paintToggle(shared === undefined ? production.rows.length : 0);
    const kept = syncLines(
      list,
      lines,
      production.rows.map((row) => `${row.goodType}`),
      make,
    );
    const quiet = folded && !production.rows.some((row) => row.running);
    setHidden(idle, !quiet);
    write(idle, copy.productionIdle);
    production.rows.forEach((row, index) => {
      const line = kept[index];
      if (line === undefined) return;
      setHidden(line.element, folded && !row.running);
      line.update({
        goodId: row.goodId,
        label: row.label,
        value: `${row.pct}%`,
        fill: `${row.pct}%`,
        tooltip: withEffect(recipeTooltip(row), row.effect),
        muted: row.pct === 0,
        needs: row.inputs.map((input) => ({
          goodId: input.goodId,
          text: `${amountText(input.have)}/${amountText(input.need)}`,
          short: input.have < input.need,
          tooltip: formatMessage(input.have < input.need ? copy.needShort : copy.need, {
            good: input.label,
            have: amountText(input.have),
            need: amountText(input.need),
            missing: amountText(input.need - input.have),
          }),
        })),
      });
    });
  };

  return { element: root, update: paint };
}

/** The product, its recipe, and what the shelf lacks for the next cycle: the line may have no room for
 *  its ingredients. */
function recipeTooltip(row: ProductionRow): string {
  if (row.inputs.length === 0) return row.label;
  const copy = messages().hud.buildingPanel;
  const amounts = (list: readonly { label: string; amount: number }[]): string =>
    list.map(({ label, amount }) => `${label} ×${amountText(amount)}`).join(', ');
  const recipe = formatMessage(copy.needs, {
    good: row.label,
    inputs: amounts(row.inputs.map(({ label, need }) => ({ label, amount: need }))),
  });
  const lacking = row.inputs.filter((input) => input.have < input.need);
  if (lacking.length === 0) return recipe;
  const lacks = amounts(lacking.map(({ label, have, need }) => ({ label, amount: need - have })));
  return `${recipe}\n${formatMessage(copy.lacks, { inputs: lacks })}`;
}
