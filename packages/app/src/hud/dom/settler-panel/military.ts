import { messages } from '@open-northland/i18n';
import { systems } from '@open-northland/sim';
import { element, setHidden, write } from '@open-northland/ui/parts/dom';
import { createSection } from '@open-northland/ui/parts/section';
import { createSegmented, type SegmentedOption } from '@open-northland/ui/parts/segmented';
import type { GroupStance, SettlerPanelModel } from '../../details-panel/model/index.js';
import { orderOption } from '../refused-orders.js';
import { stanceOption } from '../stance-option.js';
import type { SettlerPanelDeps } from './actions.js';

type Regeneration = 'allowed' | 'forbidden';

/** The stances the panel offers, the ring's three and our own HOLD_FIRE; flight is the sim's own state. */
const STANCE_MODE: Readonly<Record<GroupStance, number>> = {
  attack: systems.MILITARY_MODE.ATTACK,
  defend: systems.MILITARY_MODE.DEFEND,
  ignore: systems.MILITARY_MODE.IGNORE,
  holdFire: systems.MILITARY_MODE.HOLD_FIRE,
};
const STANCES: readonly GroupStance[] = ['attack', 'defend', 'ignore', 'holdFire'];

/** The segment a stance lights; null for flight or a unit the sim has not stamped yet. */
function stanceSegment(mode: number | null): GroupStance | null {
  return STANCES.find((stance) => STANCE_MODE[stance] === mode) ?? null;
}

/** Military: the stance as a choice of one and the eat-and-sleep permission as allowed or prohibited. */
export interface MilitarySection {
  readonly element: HTMLElement;
  update(model: SettlerPanelModel): void;
}

export function createMilitarySection(deps: SettlerPanelDeps, entity: () => number): MilitarySection {
  const copy = (): ReturnType<typeof messages>['hud'] => messages().hud;
  const root = element('div', '');
  const title = createSection();
  const row = (segmented: HTMLElement): { element: HTMLElement; label: HTMLElement } => {
    const line = element('div', 'on-ledger on-ledger--ctl', '<span></span>');
    const label = line.firstElementChild;
    if (!(label instanceof HTMLElement)) throw new Error('military: row');
    line.append(segmented);
    return { element: line, label };
  };
  const stance = createSegmented(STANCES, copy().settlerPanel.stance, (key) =>
    deps.actions.setStance(entity(), STANCE_MODE[key]),
  );
  const regeneration = createSegmented<Regeneration>(
    ['allowed', 'forbidden'],
    copy().settlerPanel.regeneration,
    (key) => deps.actions.setRegeneration(entity(), key === 'allowed'),
  );
  const stanceRow = row(stance.element);
  const regenerationRow = row(regeneration.element);
  root.append(title.element, stanceRow.element, regenerationRow.element);
  return {
    element: root,
    update(model): void {
      const military = model.military;
      setHidden(root, military === null);
      if (military === null) return;
      const hud = copy();
      title.update(hud.settlerPanel.military);
      write(stanceRow.label, hud.settlerPanel.stance);
      write(regenerationRow.label, hud.settlerPanel.regeneration);
      const option = (label: string): SegmentedOption => orderOption({ label }, model.ordersRefused);
      const offered = (key: GroupStance): SegmentedOption =>
        orderOption(stanceOption(key), model.ordersRefused);
      stance.update(
        {
          attack: offered('attack'),
          defend: offered('defend'),
          ignore: offered('ignore'),
          holdFire: offered('holdFire'),
        },
        stanceSegment(military.stance),
      );
      regeneration.update(
        {
          allowed: option(hud.settlerPanel.allowed),
          forbidden: option(hud.settlerPanel.forbidden),
        },
        military.regeneration ? 'allowed' : 'forbidden',
      );
    },
  };
}
