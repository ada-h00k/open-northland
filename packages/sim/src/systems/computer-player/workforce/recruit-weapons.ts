import type { ContentSet } from '@open-northland/data';
import {
  type AssistantRecruitIntent,
  assistantWeaponOrder,
  Building,
  computerModuleRuns,
} from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { nationLine } from '../../equipment/nation-line.js';
import { heldWeaponGood, weaponGoodsByStrength } from '../../readviews/index.js';
import { INTENT_WEAPON_CLASS } from '../../settlers/atomics/effects/goods/weapon-class.js';
import { armingGoodPreference } from '../../settlers/planner/recruit-arming.js';
import type { ComputerProfile } from '../difficulty.js';
import type { ReachableStockUnits } from '../military/outfit.js';
import { type FieldClass, type NationLean, seatNationLean } from '../strategy/nation-lean.js';

// Which weapon of his class a recruit of the seat takes: the weaker goods the seat vetoes, and the order its
// recruits shop the rest in.

/** The army's armed classes; publication order breaks a draft tie, leaving the odd man in reach. */
export const GARRISON_WEAPON_INTENTS = [
  'trainSword',
  'trainBow',
  'trainSpear',
] as const satisfies readonly FieldClass[];

const PERCENT = 100;

/** The percent of short weapons among each class the seat fields in two kinds (`strategy/nation-lean.ts`).
 *  Every other class is armed with its best weapon alone while one is in stock
 *  ({@link weaponVetoChanges}). */
const SHORT_SHARE_PCT = {
  trainSword: (lean) => lean.shortSwordPct,
  trainBow: (lean) => lean.shortBowPct,
} as const satisfies Partial<Record<FieldClass, (lean: NationLean) => number>>;
type MixedClass = keyof typeof SHORT_SHARE_PCT;
const MIXED_CLASSES: readonly MixedClass[] = ['trainSword', 'trainBow'];

export function isMixedClass(intent: FieldClass): intent is MixedClass {
  return intent in SHORT_SHARE_PCT;
}

export function isWeaponIntent(intent: AssistantRecruitIntent): intent is FieldClass {
  return (GARRISON_WEAPON_INTENTS as readonly AssistantRecruitIntent[]).includes(intent);
}

/** One weapon good to veto or to release on the seat. */
export interface WeaponVetoChange {
  readonly goodType: number;
  readonly vetoed: boolean;
}

/** How many of a class's best weapons beyond its recruits waiting for one the seat holds before it vetoes
 *  the class's weaker ones (authored): a few in hand, so the next draft finds them. On magiczny_las a
 *  veto at the first long sword was lifted again as soon as a recruit took it, up to ten veto commands a
 *  seat in 83 game minutes. */
export const WEAPON_VETO_STOCK_MARGIN = 3;

/** Below this stock of a class's best weapon a standing veto on its weaker ones is lifted (authored): the
 *  last one gone, so the class is armed with what the seat has rather than not at all. */
const WEAPON_VETO_LIFT_STOCK = 1;

/**
 * The AI arms a class it does not mix ({@link SHORT_SHARE_PCT}) only with its best weapon (authored): a
 * wooden spear would field a weak man, and it is the iron spear's input. A weaker good ({@link
 * weakerWeaponGoods}) is vetoed once the seat's recruits can fetch enough of a best weapon it ranks below
 * (`stock`) to arm that class's `waiting` recruits and {@link WEAPON_VETO_STOCK_MARGIN} more, and
 * the veto is lifted only when no best weapon above it is left ({@link WEAPON_VETO_LIFT_STOCK}), so the veto
 * does not flip with every weapon forged and taken. A seat whose smiths have yet to forge the iron spear arms
 * with the wooden one meanwhile. A mixed class's weapons are never vetoed. The changes from the seat's
 * `vetoed` goods; none while the military module is off, and an easy seat ({@link
 * ComputerProfile.weakerWeapons}) wants no veto.
 */
export function weaponVetoChanges(
  world: World,
  ctx: SystemContext,
  player: number,
  vetoed: readonly number[],
  profile: ComputerProfile,
  stock: ReachableStockUnits,
  waiting: () => ReadonlyMap<AssistantRecruitIntent, number>,
): readonly WeaponVetoChange[] {
  if (!computerModuleRuns(world, player, 'military')) return [];
  const marks = profile.weakerWeapons ? null : bestWeaponMarks(ctx, stock, waiting());
  const changes: WeaponVetoChange[] = [];
  for (const goodType of weakerWeaponGoods(ctx.content)) {
    const held = vetoed.includes(goodType);
    const want = marks === null ? false : held ? !marks.lift.has(goodType) : marks.veto.has(goodType);
    if (want !== held) changes.push({ goodType, vetoed: want });
  }
  return changes;
}

/** The weaker weapon goods some armed class may veto now ({@link WEAPON_VETO_STOCK_MARGIN}), and those every
 *  class ranking them below its best has run out of ({@link WEAPON_VETO_LIFT_STOCK}). */
interface BestWeaponMarks {
  readonly veto: ReadonlySet<number>;
  readonly lift: ReadonlySet<number>;
}

function bestWeaponMarks(
  ctx: SystemContext,
  stock: ReachableStockUnits,
  waiting: ReadonlyMap<AssistantRecruitIntent, number>,
): BestWeaponMarks {
  const weaker = new Set(weakerWeaponGoods(ctx.content));
  const veto = new Set<number>();
  const kept = new Set<number>();
  for (const tribe of weaponTribes(ctx.content)) {
    for (let i = 0; i < GARRISON_WEAPON_INTENTS.length; i++) {
      const intent = GARRISON_WEAPON_INTENTS[i];
      if (intent === undefined || isMixedClass(intent)) continue;
      const [strongest, ...rest] = armingGoodPreference(ctx.content, tribe, intent, []);
      if (strongest === undefined) continue;
      const units = stock.units(strongest);
      const covers = units >= (waiting.get(intent) ?? 0) + WEAPON_VETO_STOCK_MARGIN;
      for (let j = 0; j < rest.length; j++) {
        const good = rest[j] as number;
        if (!weaker.has(good)) continue;
        if (covers) veto.add(good);
        if (units >= WEAPON_VETO_LIFT_STOCK) kept.add(good);
      }
    }
  }
  return { veto, lift: new Set([...weaker].filter((good) => !kept.has(good))) };
}

/** The order one mixed class's recruits are to shop its weapons in from now on. */
export interface WeaponOrderChange {
  readonly intent: MixedClass;
  readonly order: readonly number[];
}

/** How many men a mixed class's short weapons may stand off their share of the field before the seat turns
 *  to the kind it lacks (authored), so the order does not flip with every man armed. */
const WEAPON_MIX_SLACK_MEN = 2;

/** The units of a kind in reach before the seat's recruits turn to it (authored). */
export const WEAPON_ORDER_STOCK_MARGIN = 3;

/** The units of a mixed class's weapon the draft leaves in store for a standing workshop that takes it as
 *  an input, such as the mint for its amulets (authored). */
export const SHOP_INPUT_RESERVE = 2;

/** One kind of a mixed class's weapons, short (its weakest) or long (every stronger one): the units the
 *  recruits can fetch, and those of them past what each good leaves a workshop ({@link SHOP_INPUT_RESERVE}). */
interface WeaponKind {
  readonly units: number;
  readonly free: number;
}

/**
 * The weapon orders that keep each mixed class near the share of short weapons its nation leans to (owner
 * ruling, `strategy/nation-lean.ts`): the recruits shop first for the kind the men in the `field` are short
 * of ({@link shortKindFirst}). Without its own order a class shops the strongest first, which is the long
 * weapon, and an easy seat ({@link ComputerProfile.weakerWeapons}) keeps to that. The changes from the
 * seat's standing orders; none while the military module is off.
 */
export function weaponOrderChanges(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
  stock: ReachableStockUnits,
  shopInputs: () => ReadonlySet<number>,
  field: () => readonly Entity[],
): readonly WeaponOrderChange[] {
  if (!computerModuleRuns(world, player, 'military')) return [];
  const lean = seatNationLean(world, ctx, player);
  const kindOf = (goods: readonly number[]): WeaponKind => {
    let units = 0;
    let free = 0;
    for (const good of goods) {
      const held = stock.units(good);
      units += held;
      free += shopInputs().has(good) ? Math.max(0, held - SHOP_INPUT_RESERVE) : held;
    }
    return { units, free };
  };
  const changes: WeaponOrderChange[] = [];
  for (const intent of MIXED_CLASSES) {
    const byStrength = weaponGoodsByStrength(ctx.content, INTENT_WEAPON_CLASS[intent]);
    const long = byStrength.slice(0, -1);
    const short = byStrength.slice(-1);
    if (long.length === 0) continue;
    const standing = assistantWeaponOrder(world, player, intent);
    const isShortFirst = standing !== undefined && standing[0] === short[0];
    let wantShortFirst = false;
    if (!profile.weakerWeapons) {
      const kinds = { long: kindOf(long), short: kindOf(short) };
      // With one kind out of stock the recruits take the other, whatever the order.
      if (kinds.long.units === 0 || kinds.short.units === 0) continue;
      const lack = shortWeaponsLack(world, ctx, field(), long, short, SHORT_SHARE_PCT[intent](lean));
      wantShortFirst = shortKindFirst(isShortFirst, lack, kinds);
    }
    if (wantShortFirst !== isShortFirst) {
      const line = nationLine(world, ctx.content, player, byStrength);
      const rest = line.filter((good) => !short.includes(good));
      changes.push({ intent, order: wantShortFirst ? [...short, ...rest] : line });
    }
  }
  return changes;
}

/** How far the `field` men armed with one of `long` and `short` fall short of `sharePct` percent short
 *  weapons, in hundredths of a man; negative past it. */
function shortWeaponsLack(
  world: World,
  ctx: SystemContext,
  field: readonly Entity[],
  long: readonly number[],
  short: readonly number[],
  sharePct: number,
): number {
  let longs = 0;
  let shorts = 0;
  for (let i = 0; i < field.length; i++) {
    const good = heldWeaponGood(world, ctx.content, field[i] as Entity);
    if (good === undefined) continue;
    if (long.includes(good)) longs++;
    else if (short.includes(good)) shorts++;
  }
  return sharePct * (longs + shorts) - PERCENT * shorts;
}

/** Whether a mixed class's recruits are to shop its short weapons first: as they do now (`shortFirst`) until
 *  the short ones' `lack` leaves {@link WEAPON_MIX_SLACK_MEN} either way and the kind to turn to is stocked
 *  past its reserve by {@link WEAPON_ORDER_STOCK_MARGIN}. A kind down to a workshop's reserve is left to the
 *  workshop while the other kind is stocked that far. */
function shortKindFirst(
  shortFirst: boolean,
  lack: number,
  kinds: { readonly long: WeaponKind; readonly short: WeaponKind },
): boolean {
  const slack = WEAPON_MIX_SLACK_MEN * PERCENT;
  const [first, other] = shortFirst ? [kinds.short, kinds.long] : [kinds.long, kinds.short];
  if (other.free < WEAPON_ORDER_STOCK_MARGIN) return shortFirst;
  const turned = shortFirst ? lack < -slack : lack > slack;
  const leftToShop = first.free === 0;
  return turned || leftToShop ? !shortFirst : shortFirst;
}

const weaponInputsByContent = new WeakMap<ContentSet, ReadonlyMap<number, readonly number[]>>();

/** The weapon goods each building type's recipes take as an input. */
function weaponInputTypes(content: ContentSet): ReadonlyMap<number, readonly number[]> {
  const known = weaponInputsByContent.get(content);
  if (known !== undefined) return known;
  const weapons = new Set(content.weapons.flatMap((w) => (w.goodType === undefined ? [] : [w.goodType])));
  const inputs = new Map<number, readonly number[]>();
  for (const type of content.buildings) {
    const taken = type.recipes.flatMap((recipe) => recipe.inputs.map((input) => input.goodType));
    const goods = taken.filter((good) => weapons.has(good));
    if (goods.length > 0) inputs.set(type.typeId, goods);
  }
  weaponInputsByContent.set(content, inputs);
  return inputs;
}

/** The weapon goods the seat's finished workshops take as an input: none on a `profile` that arms its men
 *  with either kind, whose mint makes no amulets. */
export function weaponsShopsTake(
  world: World,
  ctx: SystemContext,
  player: number,
  profile: ComputerProfile,
): ReadonlySet<number> {
  const inputs = weaponInputTypes(ctx.content);
  const taken = new Set<number>();
  if (inputs.size === 0 || profile.weakerWeapons) return taken;
  for (const b of homeBuildings(world, ctx, player)) {
    const goods = inputs.get(world.get(b, Building).buildingType);
    if (goods !== undefined && isBuilt(world, b)) for (const good of goods) taken.add(good);
  }
  return taken;
}

const weakerWeaponsByContent = new WeakMap<ContentSet, readonly number[]>();

/** The weapon goods, ascending, that some tribe's armed class ranks below its best and none ranks best. */
function weakerWeaponGoods(content: ContentSet): readonly number[] {
  const known = weakerWeaponsByContent.get(content);
  if (known !== undefined) return known;
  const best = new Set<number>();
  const weaker = new Set<number>();
  for (const tribe of weaponTribes(content)) {
    for (const intent of GARRISON_WEAPON_INTENTS) {
      const [strongest, ...rest] = armingGoodPreference(content, tribe, intent, []);
      if (strongest !== undefined) best.add(strongest);
      for (const good of rest) weaker.add(good);
    }
  }
  const goods = [...weaker].filter((good) => !best.has(good)).sort((a, b) => a - b);
  weakerWeaponsByContent.set(content, goods);
  return goods;
}

/** The tribes some weapon row names. */
export function weaponTribes(content: ContentSet): ReadonlySet<number> {
  return new Set(content.weapons.flatMap((w) => (w.tribeType === undefined ? [] : [w.tribeType])));
}
