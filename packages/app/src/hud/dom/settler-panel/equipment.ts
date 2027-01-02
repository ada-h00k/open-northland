import { bcp47Tag, countText, formatMessage, messages } from '@open-northland/i18n';
import { GLYPH } from '@open-northland/ui/icons';
import type { SocketBundle, SocketModel } from '@open-northland/ui/parts/socket';
import type {
  CarriedUses,
  EquipGroup,
  EquipRow,
  EquipSlotRef,
  PackedGood,
} from '../../details-panel/model/index.js';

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
  const left = {
    sips: copy.sipsLeft,
    portions: copy.portionsLeft,
    throws: copy.throwsLeft,
    blows: copy.blowsLeft,
    shots: copy.shotsLeft,
    pinches: copy.pinchesLeft,
    balms: copy.balmLeft,
  }[uses.unit];
  return countText(left, uses.rated, bcp47Tag(), {
    left: uses.left,
  });
}

/** What is left of a packed good: "3 of 4 sips", or that there is none. */
const packedLeft = ({ uses }: PackedGood): string =>
  uses.left === 0 ? messages().hud.settlerPanel.packedNone : usesText(uses);

/** What a bundle holds, a line a good: "Mead: 3 of 4 sips". */
function packedText(packs: readonly PackedGood[]): string {
  const line = messages().hud.settlerPanel.packed;
  return packs.map((pack) => formatMessage(line, { good: pack.label, left: packedLeft(pack) })).join('\n');
}

const SINGLE_PLACE = 1;

/** What one place of a bundle says: the uses left there, for a good it takes one of, and the good's effect. */
function placeLines({ uses, effect, leftPcts }: PackedGood, leftPct: number): string[] {
  if (leftPct === 0) return [messages().hud.settlerPanel.packedNone];
  return [leftPcts.length > SINGLE_PLACE ? '' : usesText(uses), effect].filter((line) => line !== '');
}

/** Whether a bundle holds more than one unit, which are set down apart when it is taken off. */
const holdsSeveral = (packs: readonly PackedGood[] = []): boolean =>
  packs.flatMap(({ leftPcts }) => leftPcts.filter((leftPct) => leftPct > 0)).length > 1;

/** A bundle in a socket: its food, the good beside it that has the most left, and its card of places. */
function bundleOf(packs: readonly PackedGood[]): SocketBundle {
  const mean = (pcts: readonly number[]): number => pcts.reduce((sum, pct) => sum + pct, 0) / pcts.length;
  const food = packs.find((pack) => pack.base);
  return {
    foodPct: food === undefined ? 0 : mean(food.leftPcts),
    besidePct: Math.max(0, ...packs.flatMap((pack) => (pack.base ? [] : pack.leftPcts))),
    card: {
      cells: packs.flatMap((pack) =>
        pack.leftPcts.map((leftPct) => ({
          goodId: pack.goodId,
          label: pack.label,
          lines: placeLines(pack, leftPct),
          leftPct,
        })),
      ),
    },
  };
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
  const effect = cell.packs === undefined ? (cell.effect ?? '') : packedText(cell.packs);
  const described = effect === '' ? head : `${head}\n${effect}`;
  const tooltip =
    cell.cooldown === undefined
      ? described
      : `${described}\n${formatMessage(copy.settlerPanel.throwWait, { seconds: cell.cooldown.secondsLeft })}`;
  const takeOff = formatMessage(copy.settlerPanel.takeOff, { good });
  const fate = cell.lostWhenTakenOff
    ? copy.usedItemDiscardHint
    : holdsSeveral(cell.packs)
      ? copy.settlerPanel.takeOffUnpacks
      : null;
  return {
    ref,
    fixed,
    bag,
    model: {
      kind: 'item',
      inert: !row.wearable,
      goodId: cell.goodId,
      wearPct: cell.conditionPct,
      bundle: cell.packs === undefined ? undefined : bundleOf(cell.packs),
      cooldownPct: cell.cooldown?.leftPct ?? null,
      label: formatMessage(copy.settlerPanel.swapLabel, { good }),
      tooltip,
      removeLabel: fixed ? null : fate === null ? takeOff : `${takeOff}\n${fate}`,
    },
  };
}

/** A socket while the seat's orders are refused: it opens no picker and its item stays on. */
function refusedSocket(model: SocketModel, reason: string): SocketModel {
  if (model.kind !== 'item') return { ...model, inert: true, tooltip: reason };
  return { ...model, inert: true, tooltip: `${model.tooltip} · ${reason}`, removeLabel: null };
}

/** The bag's places as they are shown: a bundle leftmost wherever it lies, the others in their own order. */
function bagOrder({ slots }: EquipRow): number[] {
  const places = [...slots.keys()];
  const isBundle = (slot: number): boolean => slots[slot]?.packs !== undefined;
  return [...places.filter(isBundle), ...places.filter((slot) => !isBundle(slot))];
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
    misc === undefined ? [] : bagOrder(misc).map((slot) => held(socketOf(misc, slot, bagLabel, hero)));
  return { worn, bag };
}

/** What decides the sockets' elements: a change rebuilds them, anything else patches in place. */
export function socketsKey(sockets: EquipmentSockets): string {
  return [...sockets.worn, ...sockets.bag]
    .map((spec) => `${spec.ref.group}${spec.ref.slot}${spec.fixed ? 'f' : ''}`)
    .join(',');
}
