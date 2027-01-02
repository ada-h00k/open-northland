import type { EquipBundle, EquipCategory, EquipClass } from '@open-northland/data';
import { messages } from '@open-northland/i18n';
import { components, type Fixed, systems, TICKS_PER_SECOND } from '@open-northland/sim';
import { type BagUnit, bagUnitsAt, heldJobType, num } from '@open-northland/world/game/snapshot/index';
import { remainingPct } from './bars.js';
import { type Comp, goodDef, goodLabel, type UnitPanelModelContext } from './context.js';
import { countedUsesOf, eatenInPortions, goodEffectText, weaponEffectText } from './good-effect.js';

/** A good of one use says no count: it is gone once used. */
const SINGLE_USE = 1;

/** The equipment slot groups the sim `Equipment` component carries. Aliasing the content category makes
 *  a category added to the data schema a compile error here. */
export type EquipGroup = EquipCategory;

/** Which sim `Equipment` slot an order addresses: the group, and the index within it (only the misc
 *  group holds more than one). */
export interface EquipSlotRef {
  readonly group: EquipGroup;
  readonly slot: number;
}

/** One equipment slot's contents. Empty (`occupied` false, `conditionPct` null) for an unworn slot. */
export interface EquipSlotModel {
  /** Whether the slot holds a good - true even when the good's def failed to resolve (no icon/label),
   *  so the action buttons still read the slot as worn. */
  readonly occupied: boolean;
  /** The worn good's string id (the icon key); undefined when the slot is empty. */
  readonly goodId?: string;
  /** The worn good's display name (the action buttons' tooltip line) - undefined when empty. */
  readonly label?: string;
  /** How much of an occupied wearing item is left, as a percent: a fresh item reads 100 and drains with
   *  use, the inverse of the sim's rising `degreeOfUse`. Null for an empty slot or a permanent good. */
  readonly conditionPct: number | null;
  /** A carried good's uses left of more than one rated; absent otherwise. */
  readonly uses?: CarriedUses;
  /** A carried good's one-line effect without its rated count; empty when it has none. */
  readonly effect?: string;
  /** What a bundle in the slot holds, good by good; absent for any other good. */
  readonly packs?: readonly PackedGood[];
  /** Taking the unit off destroys it: it is nearly spent. */
  readonly lostWhenTakenOff?: true;
  /** A thrown good still waiting out its bearer's pause between throws; absent when it is ready. */
  readonly cooldown?: SlotCooldown;
}

/** One good a bundle has room for. */
export interface PackedGood {
  readonly goodId: string;
  readonly label: string;
  /** The bundle's main good: a soldier's food. */
  readonly base: boolean;
  /** Its one-line effect without its rated count; empty when it has none. */
  readonly effect: string;
  /** What is left of it: the units of a good it takes several of, else the uses of the one; 0 for none. */
  readonly uses: CarriedUses;
  /** The percent left of the unit in each of its places, 0 for an empty one. */
  readonly leftPcts: readonly number[];
}

export interface SlotCooldown {
  /** The share of the pause still to run, 0..100. */
  readonly leftPct: number;
  readonly secondsLeft: number;
}

export interface CarriedUses {
  readonly left: number;
  readonly rated: number;
  readonly unit: UseUnit;
}

/** What one use of a carried good is: a sip of a draught, an eaten portion, a throw or a pinch of
 *  seasoning. */
export type UseUnit = 'sips' | 'portions' | 'throws' | 'pinches';

function useUnitOf(equip: EquipClass): UseUnit {
  if (equip.thrown !== undefined) return 'throws';
  if (equip.mealBonusPct !== undefined) return 'pinches';
  return eatenInPortions(equip) ? 'portions' : 'sips';
}

/** One labeled equipment row. The base rows carry one slot; the misc row carries
 *  {@link components.MISC_EQUIP_SLOTS}. */
export interface EquipRow {
  readonly slotLabel: string;
  /** Which sim `Equipment` field this row shows - the slot address its action buttons order against. */
  readonly group: EquipGroup;
  readonly slots: readonly EquipSlotModel[];
  /** Whether this settler may still put something in the row; false for a fighter's stray tool, which
   *  the sim refuses to re-equip. */
  readonly wearable: boolean;
}

/** A cloned `Equipment` slot as it appears in the snapshot (`{ degreeOfUse, goodType, holds }`), or empty. */
type RawEquipSlot =
  | { readonly goodType?: unknown; readonly degreeOfUse?: unknown; readonly holds?: unknown }
  | null
  | undefined;

/** The `Equipment` component as the snapshot serializes it (slots + the misc array). */
interface RawEquipment {
  readonly boots?: RawEquipSlot;
  readonly tool?: RawEquipSlot;
  readonly weapon?: RawEquipSlot;
  readonly armor?: RawEquipSlot;
  readonly misc?: unknown;
}

/** The boots slot with the wear of the walk under way, which the sim keeps in `PathFollow` until it ends. */
function wornBoots(eq: RawEquipment | undefined, comps: Comp): RawEquipSlot {
  const walked = (comps.PathFollow as { bootsDegree?: unknown } | undefined)?.bootsDegree;
  const boots = eq?.boots;
  return boots == null || walked === undefined ? boots : { goodType: boots.goodType, degreeOfUse: walked };
}

const PERCENT = 100;

/** One equipment slot → its panel model; only a good with `equip.wears` carries a condition percent.
 *  `throwWaitTicks` is what is left of the bearer's pause before the slot's good is thrown again. */
function slotModel(ctx: UnitPanelModelContext, slot: RawEquipSlot, throwWaitTicks = 0): EquipSlotModel {
  if (slot == null) return { occupied: false, conditionPct: null };
  const goodType = num(slot.goodType);
  if (goodType === undefined) return { occupied: false, conditionPct: null };
  const def = goodDef(ctx, goodType);
  const equip = def?.equip;
  const wears = equip?.wears ?? false;
  const pauseTicks = (equip?.thrown?.cooldownSeconds ?? 0) * TICKS_PER_SECOND;
  const degreeOfUse = num(slot.degreeOfUse);
  const used = (degreeOfUse ?? 0) as Fixed;
  const lost =
    equip?.bundle === undefined ? !systems.keepsUses(equip?.uses, used) : loneUnitLost(ctx, bagUnitsAt(slot));
  const weaponEffect = equip?.category === 'weapon' ? weaponEffectText(ctx.weapons, goodType) : '';
  return {
    occupied: true,
    conditionPct: wears && equip?.bundle === undefined ? remainingPct(degreeOfUse) : null,
    ...(throwWaitTicks > 0 && pauseTicks > 0
      ? {
          cooldown: {
            leftPct: Math.min(PERCENT, Math.round((throwWaitTicks * PERCENT) / pauseTicks)),
            secondsLeft: Math.ceil(throwWaitTicks / TICKS_PER_SECOND),
          },
        }
      : {}),
    ...(def?.id !== undefined ? { goodId: def.id } : {}),
    label: goodLabel(ctx, goodType),
    ...(weaponEffect === '' ? {} : { effect: weaponEffect }),
    ...(lost ? { lostWhenTakenOff: true } : {}),
    ...(equip?.category === 'misc' ? carriedFacts(equip, used) : {}),
    ...(equip?.bundle === undefined ? {} : { packs: packedGoods(ctx, equip.bundle, bagUnitsAt(slot)) }),
  };
}

/** Whether a bundle holds nothing but one unit too spent to leave its bearer. */
function loneUnitLost(ctx: UnitPanelModelContext, units: readonly BagUnit[]): boolean {
  const [unit, ...others] = units;
  if (unit === undefined || others.length > 0) return false;
  return !systems.keepsUses(goodDef(ctx, unit.goodType)?.equip?.uses, (unit.degreeOfUse ?? 0) as Fixed);
}

/** What a bundle holding `units` has of each good it has room for. */
function packedGoods(
  ctx: UnitPanelModelContext,
  bundle: EquipBundle,
  units: readonly BagUnit[],
): PackedGood[] {
  return bundle.holds.flatMap(({ good: goodId, units: room }) => {
    const def = ctx.goods.find((good) => good.id === goodId);
    if (def === undefined) return [];
    const held = units.filter((unit) => unit.goodType === def.typeId);
    const leftPcts = Array.from({ length: room }, (_, i) => {
      const unit = held[i];
      return unit === undefined ? 0 : remainingPct(unit.degreeOfUse);
    });
    const [only] = held;
    const rated = def.equip?.uses ?? SINGLE_USE;
    const uses: CarriedUses =
      room > SINGLE_USE || def.equip === undefined
        ? { left: held.length, rated: room, unit: 'portions' }
        : {
            left: only === undefined ? 0 : systems.usesLeftOf(rated, (only.degreeOfUse ?? 0) as Fixed),
            rated,
            unit: useUnitOf(def.equip),
          };
    return [
      {
        goodId,
        label: goodLabel(ctx, def.typeId),
        base: goodId === bundle.base,
        effect: goodEffectText(def.equip, false),
        uses,
        leftPcts,
      },
    ];
  });
}

/** What a bag good's slot says beyond its name: the uses left and its effect. */
function carriedFacts(equip: EquipClass, degreeOfUse: Fixed): Pick<EquipSlotModel, 'uses' | 'effect'> {
  const rated = equip.wears ? countedUsesOf(equip) : undefined;
  return {
    effect: goodEffectText(equip, false),
    ...(rated !== undefined && rated > SINGLE_USE
      ? {
          uses: {
            left: systems.usesLeftOf(rated, degreeOfUse),
            rated,
            unit: useUnitOf(equip),
          },
        }
      : {}),
  };
}

/** What is left of the bearer's pause before the next throw of each thrown good he has thrown. */
function throwWaitsOf(comps: Comp, tick: number): Map<number, number> {
  const waits = new Map<number, number>();
  const stamps = (comps.ThrowCooldown as { waits?: unknown } | undefined)?.waits;
  if (!Array.isArray(stamps)) return waits;
  for (const stamp of stamps as ({ goodType?: unknown; readyAt?: unknown } | null)[]) {
    const goodType = num(stamp?.goodType);
    const readyAt = num(stamp?.readyAt);
    if (goodType !== undefined && readyAt !== undefined) waits.set(goodType, Math.max(0, readyAt - tick));
  }
  return waits;
}

/**
 * The settler's equipment as labeled rows, combat gear first, from the sim `Equipment` component; a
 * settler without one shows every base slot empty. Which rows a trade offers follows the job, a monster's
 * the one its species is played as: Weapon/Armor are the original's soldier-only equip slots (`tribetypes`
 * `allowequip`) and a fighter keeps no tool. A row the job would not offer still shows while something is
 * worn in it, so worn gear stays reachable. A woman and a child show a worker's rows with nothing wearable,
 * so the panel keeps its shape: the sim's `mayChangeEquipSlot` lets them wear nothing, where a hero shows
 * the fixed arms of its class and fills only its bag.
 */
export function equipmentRows(ctx: UnitPanelModelContext, comps: Comp, tick: number): EquipRow[] {
  const slots = messages().hud.equipmentSlots;
  const eq = comps.Equipment as RawEquipment | undefined;
  const rows: EquipRow[] = [];
  const jobType = heldJobType(ctx.people, { components: comps });
  const job = jobType === undefined ? undefined : ctx.jobs.find((j) => j.typeId === jobType);
  const fighter = job !== undefined && systems.isFighterJobOfRows(ctx.jobs, job.typeId);
  const hero = job !== undefined && systems.isHeroJobOfRows(ctx.jobs, job.typeId);
  const wearsNothing = hero || 'Female' in comps || 'Age' in comps;
  if (fighter || eq?.weapon != null || eq?.armor != null) {
    rows.push({
      slotLabel: slots.weapon,
      group: 'weapon',
      slots: [slotModel(ctx, eq?.weapon)],
      wearable: !hero,
    });
    rows.push({
      slotLabel: slots.armor,
      group: 'armor',
      slots: [slotModel(ctx, eq?.armor)],
      wearable: !hero,
    });
  }
  rows.push({
    slotLabel: slots.boots,
    group: 'boots',
    slots: [slotModel(ctx, wornBoots(eq, comps))],
    wearable: !wearsNothing,
  });
  if (!fighter || eq?.tool != null) {
    rows.push({
      slotLabel: slots.tools,
      group: 'tool',
      slots: [slotModel(ctx, eq?.tool)],
      wearable: !fighter && !wearsNothing,
    });
  }
  const misc = Array.isArray(eq?.misc) ? (eq.misc as RawEquipSlot[]) : [];
  const miscSlots: EquipSlotModel[] = [];
  const waits = throwWaitsOf(comps, tick);
  for (let i = 0; i < components.MISC_EQUIP_SLOTS; i++) {
    const slot = misc[i] ?? null;
    const goodType = slot == null ? undefined : num(slot.goodType);
    miscSlots.push(slotModel(ctx, slot, goodType === undefined ? 0 : (waits.get(goodType) ?? 0)));
  }
  rows.push({
    slotLabel: slots.misc,
    group: 'misc',
    slots: miscSlots,
    wearable: hero ? systems.heroMayChangeSlot('misc') : !wearsNothing,
  });
  return rows;
}
