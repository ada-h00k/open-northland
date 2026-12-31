import { formatMessage, messages } from '@open-northland/i18n';
import {
  button,
  element,
  setAttribute,
  setClass,
  setDisabled,
  setHidden,
  setStyleVar,
  setTip,
  write,
} from '@open-northland/ui/parts/dom';
import { attachTipLayer } from '@open-northland/ui/parts/tip-layer';
import type { BuildingPanelModel, UpgradeLevelModel } from '../../details-panel/model/index.js';
import type { BuildingPanelDeps } from './actions.js';
import { withEffect } from './good-line.js';

/** Design px kept between the rail over a building and the screen's edges. */
const EDGE_MARGIN_PX = 6;

/** The Upgrade tile in its grid place, and the level rail hung over it or over the building itself. */
export interface UpgradeLevels {
  /** Wraps the Upgrade tile so the rail shows while the pointer or the focus is on either. */
  slot(tile: HTMLElement): HTMLElement;
  update(model: BuildingPanelModel): void;
  /** Hold the rail open over the building on the map, or let it go; false with fewer than two levels to
   *  pick. */
  toggle(): boolean;
  /** Let go a rail held open; false when none was. */
  close(): boolean;
  /** Once a frame: a held rail follows its building. */
  refresh(): void;
  /** True when this client point is over the rail on the map. */
  claims(clientX: number, clientY: number): boolean;
  dispose(): void;
}

/**
 * The tiers a building can skip to, on a rail over its Upgrade tile: a press on a level raises the
 * building straight to it, while the tile itself keeps raising one tier. The rail exists only when a
 * tier past the next one does, and stays down while Upgrade is refused. Held open by key, it stands on the
 * building, where the pointer that picked it is, or over the tile while the building is off the screen.
 */
export function createUpgradeLevels(
  deps: Pick<BuildingPanelDeps, 'plane' | 'tooltip' | 'buildingSpot'> & {
    readonly building: Pick<BuildingPanelDeps['building'], 'upgrade'>;
  },
  current: () => BuildingPanelModel | null,
): UpgradeLevels {
  const slot = element('div', 'on-order-slot');
  const rail = element('div', 'on-levels');
  rail.setAttribute('role', 'group');
  const bar = element('div', 'on-levels__bar');
  const label = element('span', 'on-levels__label');
  bar.append(label);
  rail.append(bar);
  const chips: HTMLButtonElement[] = [];
  const onMap = element('div', 'on-levels-spot');
  setHidden(onMap, true);
  deps.plane.append(onMap);
  const tips = attachTipLayer(onMap, deps.tooltip);

  const levelsOf = (model: BuildingPanelModel | null): readonly UpgradeLevelModel[] => {
    const upgrade = model?.orders?.upgrade;
    return upgrade == null || upgrade.control !== true ? [] : [upgrade, ...upgrade.further];
  };
  /** The building whose rail {@link UpgradeLevels.toggle} holds open. */
  let heldFor: number | null = null;
  const place = (): void => {
    const spot = heldFor === null ? null : deps.buildingSpot(heldFor);
    const home = spot === null ? slot : onMap;
    if (rail.parentElement !== home) home.append(rail);
    setClass(slot, 'on-order-slot--open', heldFor !== null && spot === null);
    if (setHidden(onMap, spot === null)) tips.hide();
    if (spot === null) return;
    const within = (at: number, size: number, room: number): number =>
      Math.max(EDGE_MARGIN_PX, Math.min(at - size / 2, room - size - EDGE_MARGIN_PX));
    setStyleVar(onMap, '--x', `${within(spot.x, onMap.offsetWidth, deps.plane.clientWidth)}px`);
    setStyleVar(onMap, '--y', `${within(spot.y, onMap.offsetHeight, deps.plane.clientHeight)}px`);
  };
  const hold = (building: number | null): void => {
    heldFor = building;
    place();
  };
  const press = (index: number): void => {
    const shown = current();
    const level = levelsOf(shown)[index];
    if (shown === null || level === undefined || level.control !== true) return;
    hold(null);
    deps.building.upgrade(shown.entityId, level.typeId);
  };

  return {
    slot(tile): HTMLElement {
      slot.replaceChildren(tile);
      place();
      return slot;
    },
    update(model): void {
      const copy = messages().hud.buildingPanel;
      const levels = levelsOf(model);
      const offered = levels.length > 1;
      if (heldFor !== null && (!offered || heldFor !== model.entityId)) hold(null);
      setHidden(rail, !offered);
      setClass(slot, 'on-order-slot--levels', offered);
      if (!offered) return;
      write(label, copy.upgradeLevels);
      setAttribute(rail, 'aria-label', copy.upgradeLevels);
      while (chips.length < levels.length) {
        const index = chips.length;
        const chip = button('on-levels__chip');
        chip.addEventListener('click', () => press(index));
        chips.push(chip);
        bar.append(chip);
      }
      chips.forEach((chip, index) => {
        const level = levels[index];
        setHidden(chip, level === undefined);
        if (level === undefined) return;
        write(chip, String(level.level));
        const cost = level.cost.map((line) => `${line.amount} ${line.label}`).join(', ');
        setTip(
          chip,
          level.control !== true
            ? level.control
            : cost === ''
              ? formatMessage(copy.upgradeTo, { level: level.level })
              : withEffect(formatMessage(copy.upgradeToCost, { level: level.level, cost }), level.bonus),
        );
        setDisabled(chip, level.control !== true);
      });
    },
    toggle(): boolean {
      const shown = current();
      const pickable = levelsOf(shown).filter((level) => level.control === true);
      if (shown === null || pickable.length < 2) return false;
      hold(heldFor === null ? shown.entityId : null);
      return true;
    },
    close(): boolean {
      if (heldFor === null) return false;
      hold(null);
      return true;
    },
    refresh(): void {
      if (heldFor === null) return;
      place();
      tips.refresh();
    },
    claims(clientX, clientY): boolean {
      if (onMap.hidden) return false;
      const hit = document.elementFromPoint(clientX, clientY);
      return hit !== null && onMap.contains(hit);
    },
    dispose(): void {
      tips.dispose();
      onMap.remove();
    },
  };
}
