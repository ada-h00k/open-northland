import { bcp47Tag, countText, formatMessage, messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import type { SocketModel } from '@open-northland/ui/parts/socket';
import type { CarriedUses, EquipGroup, EquipRow, EquipSlotRef } from '../../details-panel/model/index.js';

/** The worn slots in their fixed order; a person shows only the ones it has, a hero only the arms it
 *  carries. */
const WORN_ORDER: readonly EquipGroup[] = ['weapon', 'armor', 'tool', 'boots'];
const HERO_ORDER: readonly EquipGroup[] = ['weapon', 'armor'];

/** The ghost glyph an empty worn slot shows: what goes there. */
const GHOST: Readonly<Record<Exclude<EquipGroup, 'misc'>, string>> = {
  weapon: GLYPH.blade,
  armor: GLYPH.armor,
  tool: GLYPH.tool,
  boots: GLYPH.boot,
};

/** A condition below this is a part-used item, which taking off destroys. */
const FULL_CONDITION_PCT = 100;

/** One socket beside the portrait: its slot address and its look; an inert one (a hero's locked arms, a
 *  fighter's stray tool) opens no picker. */
export interface SocketSpec {
  readonly ref: EquipSlotRef;
  readonly fixed: boolean;
  readonly bag: boolean;
  readonly model: SocketModel;
}

/** The two socket rows: the worn slots in order, then the bag's cells. */
export interface EquipmentSockets {
  readonly worn: readonly SocketSpec[];
  readonly bag: readonly SocketSpec[];
}

/** "2 of 3 sips": a carried good's uses left; empty without a count. */
function usesText(uses: CarriedUses | undefined): string {
  if (uses === undefined) return '';
  const copy = messages().hud.settlerPanel;
  const left = { sips: copy.sipsLeft, portions: copy.portionsLeft, throws: copy.throwsLeft }[uses.unit];
  return countText(left, uses.rated, bcp47Tag(), {
    left: uses.left,
  });
}

/** What an unused good formed in a bag splits back into when taken off. */
function splitsText(parts: readonly string[]): string {
  const goods = new Intl.ListFormat(bcp47Tag(), { type: 'conjunction' }).format(parts);
  return formatMessage(messages().hud.settlerPanel.takeOffSplits, { goods });
}

function socketOf(row: EquipRow, slot: number, label: string, hero: boolean): SocketSpec {
  const copy = messages().hud;
  const ref = { group: row.group, slot };
  const cell = row.slots[slot];
  const bag = row.group === 'misc';
  const fixed = hero && !row.wearable;
  if (cell === undefined || !cell.occupied) {
    return {
      ref,
      fixed,
      bag,
      model: {
        kind: 'empty',
        ghost: row.group === 'misc' ? null : GHOST[row.group],
        inert: !row.wearable,
        label: formatMessage(copy.settlerPanel.equipLabel, { slot: label }),
        tooltip: row.wearable
          ? formatMessage(copy.settlerPanel.equip, { slot: label })
          : formatMessage(copy.settlerPanel.cannotWear, { slot: label }),
      },
    };
  }
  const good = cell.label ?? label;
  const values = { slot: label, good, percent: cell.conditionPct ?? 0, uses: usesText(cell.uses) };
  const head = !row.wearable
    ? formatMessage(copy.settlerPanel.fixedSlot, values)
    : cell.uses !== undefined
      ? formatMessage(copy.settlerPanel.swapUses, values)
      : cell.conditionPct === null
        ? formatMessage(copy.settlerPanel.swap, values)
        : formatMessage(copy.settlerPanel.swapWorn, values);
  const effect = cell.effect ?? '';
  const described = effect === '' ? head : `${head}\n${effect}`;
  const tooltip =
    cell.cooldown === undefined
      ? described
      : `${described}\n${formatMessage(copy.settlerPanel.throwWait, { seconds: cell.cooldown.secondsLeft })}`;
  const takeOff = formatMessage(copy.settlerPanel.takeOff, { good });
  const discards = cell.conditionPct !== null && cell.conditionPct < FULL_CONDITION_PCT;
  const fate = discards
    ? copy.usedItemDiscardHint
    : cell.formedFrom === undefined
      ? null
      : splitsText(cell.formedFrom);
  return {
    ref,
    fixed,
    bag,
    model: {
      kind: 'item',
      inert: !row.wearable,
      goodId: cell.goodId,
      wearPct: cell.conditionPct,
      cooldownPct: cell.cooldown?.leftPct ?? null,
      label: formatMessage(copy.settlerPanel.swapLabel, { good }),
      tooltip,
      removeLabel: fixed ? null : fate === null ? takeOff : `${takeOff}\n${fate}`,
    },
  };
}

/** A socket while the seat's orders are refused: it opens no picker and its item stays on. */
function refusedSocket(model: SocketModel, reason: string): SocketModel {
  const tooltip = model.kind === 'item' ? `${model.tooltip} · ${reason}` : reason;
  return model.kind === 'item'
    ? { ...model, inert: true, tooltip, removeLabel: null }
    : { ...model, inert: true, tooltip };
}

/** The sockets a person's equipment rows show: a hero's arms are locked and inert, a worn slot its class
 *  leaves empty is not shown, and its bag stays open. */
export function equipmentSockets(
  rows: readonly EquipRow[],
  hero: boolean,
  refused?: string,
): EquipmentSockets {
  const held = (spec: SocketSpec): SocketSpec =>
    refused === undefined ? spec : { ...spec, model: refusedSocket(spec.model, refused) };
  const worn = (hero ? HERO_ORDER : WORN_ORDER).flatMap((group) => {
    const row = rows.find((candidate) => candidate.group === group);
    if (row === undefined || (hero && row.slots[0]?.occupied !== true)) return [];
    return [held(socketOf(row, 0, row.slotLabel, hero))];
  });
  const misc = rows.find((row) => row.group === 'misc');
  const bagLabel = messages().hud.settlerPanel.bag;
  const bag =
    misc === undefined ? [] : misc.slots.map((_, slot) => held(socketOf(misc, slot, bagLabel, hero)));
  return { worn, bag };
}

/** What decides the sockets' elements: a change rebuilds them, anything else patches in place. */
export function socketsKey(sockets: EquipmentSockets): string {
  return [...sockets.worn, ...sockets.bag]
    .map((spec) => `${spec.ref.group}${spec.ref.slot}${spec.fixed ? 'f' : ''}`)
    .join(',');
}
