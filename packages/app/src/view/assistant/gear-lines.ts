import type { AssistantArmorOrder, PlayerCommand } from '@open-northland/sim';
import type { GiveSwitchId } from '@open-northland/world/game/assistant-grant-ids';
import { GIVE_SWITCH_GOODS } from '@open-northland/world/game/assistant-grant-ids';
import type { SessionHost } from '@open-northland/world/session/index';
import type { AssistantDraughtSeam, AssistantGearSeam } from '../../hud/dom/assistant-window/index.js';

/** The line of a seat or a switch that has none. */
export const NO_LINE: AssistantArmorOrder = { order: [], off: [] };

/** Live armor-line seam for the seat `player` names, read on every call so a spectator's window follows
 *  its watched seat; no seat reads an empty line. A read-only session rejects every write. */
export function assistantArmorSeam(
  host: Pick<SessionHost, 'assistantArmorOrder'>,
  player: () => number | null,
  enqueue: (command: PlayerCommand) => void,
  writable: () => boolean = () => true,
): AssistantGearSeam {
  return {
    read: (intent) => {
      const seat = player();
      return seat === null ? NO_LINE : host.assistantArmorOrder(seat, intent);
    },
    set: (intent, choice) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      enqueue({ kind: 'setAssistantArmorOrder', player: seat, intent, order: choice.order, off: choice.off });
      return true;
    },
  };
}

/** The weapon line's twin of {@link assistantArmorSeam}: the order is the class's weapon order, and a
 *  weapon is off while the seat vetoes it. A change sends the whole line, the order and every good's
 *  veto, so a second press made before the first lands still wins. */
export function assistantWeaponSeam(
  host: Pick<SessionHost, 'assistantWeaponOrder' | 'assistantWeaponVetoes'>,
  player: () => number | null,
  enqueue: (command: PlayerCommand) => void,
  writable: () => boolean = () => true,
): AssistantGearSeam {
  return {
    read: (intent) => {
      const seat = player();
      if (seat === null) return NO_LINE;
      const order = host.assistantWeaponOrder(seat, intent);
      const vetoed = host.assistantWeaponVetoes(seat);
      return { order, off: order.filter((good) => vetoed.includes(good)) };
    },
    set: (intent, choice) => {
      const seat = player();
      if (!writable() || seat === null) return false;
      enqueue({ kind: 'setAssistantWeaponOrder', player: seat, intent, order: choice.order });
      for (const goodType of choice.order) {
        enqueue({
          kind: 'setAssistantWeaponVeto',
          player: seat,
          goodType,
          vetoed: choice.off.includes(goodType),
        });
      }
      return true;
    },
  };
}

type DraughtOrdersHost = Pick<SessionHost, 'assistantDraughtOrders'>;
type GoodsById = { readonly goods: ReadonlyArray<{ readonly typeId: number; readonly id: string }> };

/** The content's first good of a give switch. */
export const switchGoodOf = (content: GoodsById, id: GiveSwitchId): number | undefined =>
  content.goods.find((good) => GIVE_SWITCH_GOODS[id].includes(good.id))?.typeId;

/** `seat`'s weapon line of a give switch whose good has one, by the switch's first good the content has;
 *  empty for any other switch. */
export function switchWeaponLine(
  host: DraughtOrdersHost,
  content: GoodsById,
  seat: number,
  id: GiveSwitchId,
): AssistantArmorOrder {
  const goodType = switchGoodOf(content, id);
  if (goodType === undefined) return NO_LINE;
  return host.assistantDraughtOrders(seat).find((line) => line.goodType === goodType) ?? NO_LINE;
}

/** The {@link switchWeaponLine} of the seat `player` names, and the command that sets it. */
export function assistantDraughtSeam(
  host: DraughtOrdersHost,
  content: GoodsById,
  player: () => number | null,
  enqueue: (command: PlayerCommand) => void,
  writable: () => boolean = () => true,
): AssistantDraughtSeam {
  return {
    read: (id) => {
      const seat = player();
      return seat === null ? NO_LINE : switchWeaponLine(host, content, seat, id);
    },
    set: (id, choice) => {
      const seat = player();
      const goodType = switchGoodOf(content, id);
      if (!writable() || seat === null || goodType === undefined) return false;
      enqueue({
        kind: 'setAssistantDraughtOrder',
        player: seat,
        goodType,
        order: choice.order,
        off: choice.off,
      });
      return true;
    },
  };
}
