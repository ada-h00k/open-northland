import type { ContentSet } from '@open-northland/data';
import { systems } from '@open-northland/sim';
import type { AssistantStandardLines } from '../../hud/dom/assistant-window/index.js';
import { NO_LINE, switchGoodOf } from './gear-lines.js';

/** The gear lines a game starts with for a seat building as `nations`. */
export function standardLines(content: ContentSet, nations: () => readonly number[]): AssistantStandardLines {
  const byNation = (goods: readonly number[]) => systems.nationLineOf(content, nations(), goods);
  return {
    weapons: (intent) => ({
      order: byNation(systems.weaponGoodsByStrength(content, systems.INTENT_WEAPON_CLASS[intent])),
      off: [],
    }),
    armor: () => ({ order: systems.armorGoodsByProtection(content), off: [] }),
    weaponLine: (id) => {
      const goodType = switchGoodOf(content, id);
      if (goodType === undefined) return NO_LINE;
      const { order, off } = systems.defaultWeaponLine(content, goodType);
      return { order: byNation(order), off };
    },
  };
}
