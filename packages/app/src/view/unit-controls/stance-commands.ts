import { systems } from '@open-northland/sim';
import type { ActionOrderId } from '../../hud/action-ring/index.js';

/** The military mode each stance order sets. */
export const STANCE_OF_COMMAND = {
  attackMode: systems.MILITARY_MODE.ATTACK,
  defenceMode: systems.MILITARY_MODE.DEFEND,
  ignorantMode: systems.MILITARY_MODE.IGNORE,
  holdFireMode: systems.MILITARY_MODE.HOLD_FIRE,
} as const satisfies Partial<Record<ActionOrderId, number>>;
