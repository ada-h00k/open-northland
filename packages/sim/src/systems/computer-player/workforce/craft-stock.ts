import type { AssistantCounterKind } from '../../../components/index.js';
import { WAVE_MIN_SOLDIERS } from '../military/muster.js';
import type { BagUse } from './bag-users.js';
import { sameGoods } from './craft-goods.js';
import type { CraftSeat } from './craft-plans.js';

/** The army demand a want's target follows: the recruits the seat's assistant counters still have to arm
 *  in a weapon class, or for armour in every class. */
export type ArmyNeed = 'armour' | 'sword' | 'spear' | 'bow';

/** The kind of a weapon class's arms a target is for: the weaker short one or the best, long one. */
export type WeaponKind = 'short' | 'long';

/** What a want holds its stock to. */
export type StockTarget =
  /** The recruits still to arm ({@link ArmyNeed}), for armour the soldiers without any too
   *  ({@link StockReads.bareSoldiers}), plus {@link ARMY_RESERVE_UNITS}, or plus `readyStock` once the seat
   *  readies its army for its deadline ({@link StockReads.readying}). With a `weapon` only that kind's share
   *  of the men ({@link StockReads.shortPct}), beside a whole reserve of its own, which the draft needs in
   *  store before it turns to the kind. */
  | {
      readonly kind: 'army';
      readonly need: ArmyNeed;
      readonly readyStock?: number;
      readonly weapon?: WeaponKind;
    }
  /** A unit for each soldier still to dress ({@link StockReads.bareSoldiers}). */
  | { readonly kind: 'bareSoldiers' }
  /** A unit for each of the seat's men the good serves who carries none ({@link StockReads.bag}), counting
   *  at most `most` of them at once, so a large army's want does not outgrow the others, plus `spare`
   *  units. With `pct` only that share of the men is to carry one. */
  | {
      readonly kind: 'bagged';
      readonly pct?: number;
      readonly most?: number;
      readonly spare?: number;
    }
  /** The shelf each `building` the seat owns declares, or a site's bill, by its stable content id. */
  | { readonly kind: 'fuel'; readonly building: string }
  /** One bill of the yard the seat builds the vehicle good with this stable content id on. */
  | { readonly kind: 'yardBill'; readonly vehicle: string }
  /** `perConsumer` units per planned operator of the seat's built workshops that consume the good. */
  | { readonly kind: 'consumers'; readonly perConsumer: number }
  | { readonly kind: 'units'; readonly units: number };

/** One good, or goods worked together in rotation, a stock-driven type makes while their stock lies under
 *  its target. */
export interface StockWant {
  readonly goods: readonly string[];
  readonly target: StockTarget;
  /** The goods whose stock the target reads, by default `goods`: armour reads every armour in store, since a
   *  recruit takes whichever there is. */
  readonly counts?: readonly string[];
  /** A good whose earning ends the want: a weaker product made only while the better one is unearned. */
  readonly until?: string;
  /** A better good the want fills in for: worked only while the type cannot make that one now, unearned or
   *  kept from its inputs ({@link StockCraftPlan.sparing}). */
  readonly insteadOf?: string;
  /** One operator in so many, rounded, works the want ahead of every other, in authored order, one per
   *  {@link OPERATOR_SHARE_UNITS} it lacks at most. A crew too small for one leaves it to its turn. */
  readonly oneIn?: number;
  /** The share {@link oneIn} gives, ahead of every other want's, while the seat's enemies are mostly archers
   *  ({@link StockReads.facesArchers}). Against any others the good serves little, so the want ranks last. */
  readonly oneInAgainstArchers?: number;
}

/**
 * A workplace type whose crew is shared out over its wants by stock each decision. The wants with a share of
 * the crew ({@link StockWant.oneIn}) take it first. Every other want under its
 * target takes one operator, the most lacking army want first, then each spare operator goes to the want
 * that lacks the most beyond {@link OPERATOR_SHARE_UNITS} per operator it already has. Operators past every
 * want work the `overflow` seats in turn; one whose overflow seat rests works a surplus want instead
 * ({@link StockSeats.surplus}), and rests only while none of those has its inputs.
 */
export interface StockCraftPlan {
  readonly wants: readonly StockWant[];
  readonly overflow: readonly CraftSeat[];
  /** The goods made only from inputs the sites and the other workshops can spare (`inputsSpare`). */
  readonly sparing?: readonly string[];
  /** A stock plan has no sink: its wants size the crew's work. */
  readonly sink?: never;
}

/** The seat's reads a stock plan takes, each once per decision. */
export interface StockReads {
  /** The good type of a stable content id, or undefined where the content has no such good. */
  typeOf(id: string): number | undefined;
  units(good: number): number;
  /** The {@link units} a recipe or a yard may use up, the part-used ones left out. */
  wholeUnits(good: number): number;
  /** The planned operators of the seat's built workshops whose recipes consume the good. */
  consumers(good: number): number;
  /** The recruits the seat's assistant counters still have to arm for `need`. */
  recruits(need: ArmyNeed): number;
  /** The seat's armed soldiers without armour who would put it on. */
  bareSoldiers(): number;
  /** Whether the seat may make the good with this content id (its experience gates). */
  earned(id: string): boolean;
  /** Whether the seat readies its army for its military deadline: the arms go into stock ahead of it. */
  readying(): boolean;
  /** The percent of short weapons among the arms made for `need`: all while the long one is unearned. */
  shortPct(need: ArmyNeed): number;
  /** Whether the enemies the seat knows of are mostly archers. */
  facesArchers(): boolean;
  /** How the seat's men stand to the good in their bags. */
  bag(good: number): BagUse;
  /** The units of the good the seat's buildings of the type with this stable content id shelve, a site
   *  what its bill takes. */
  fuel(building: string, good: number): number;
  /** The units of the good one yard of the vehicle takes, 0 while no plan of the seat builds it. */
  yardBill(vehicle: string, good: number): number;
}

/** The arms a stock-driven type keeps in hand beyond the recruits still to arm (authored): a wave's draft,
 *  so the next draft finds them. */
export const ARMY_RESERVE_UNITS = WAVE_MIN_SOLDIERS;

const PERCENT = 100;

/** The units one operator counts for against a want's lack once every want has one (authored): the crew's
 *  spare men follow the larger lack, a few cycles each. */
export const OPERATOR_SHARE_UNITS = 4;

/** A want held by an operator keeps him to its target; one nobody holds is taken up again only under its
 *  target by this share of the target, at least a unit (authored), so a stock at the line does not flip
 *  the crew with every unit made. */
export const STOCK_BAND_DIVISOR = 4;

/** The assistant counters each army need reads. */
const NEED_COUNTERS: Readonly<Record<ArmyNeed, readonly AssistantCounterKind[]>> = {
  sword: ['trainSword'],
  spear: ['trainSpear'],
  bow: ['trainBow'],
  armour: ['trainSword', 'trainSpear', 'trainBow'],
};

/** The counters an army need reads. */
export function needCounters(need: ArmyNeed): readonly AssistantCounterKind[] {
  return NEED_COUNTERS[need];
}

/** A want live this decision: its goods the type may make, by type id ascending, and its stock's lack. */
interface LiveWant {
  readonly want: StockWant;
  readonly goods: readonly number[];
  readonly army: boolean;
  readonly lack: number;
  /** The share of the crew it takes ahead of the others ({@link StockWant.oneIn}), if any. */
  readonly oneIn: number | undefined;
  /** Its place in the plan, or ahead of all of it. */
  readonly order: number;
}

/** The units `target` asks for this decision. */
function targetUnits(reads: StockReads, target: StockTarget, goods: readonly number[]): number {
  switch (target.kind) {
    case 'army': {
      const pct = weaponPct(reads, target);
      const ready = target.readyStock !== undefined && reads.readying() ? target.readyStock : 0;
      const bare = target.need === 'armour' ? reads.bareSoldiers() : 0;
      const men = shareOf(reads.recruits(target.need) + bare, pct);
      return pct === 0 ? 0 : men + Math.max(ARMY_RESERVE_UNITS, shareOf(ready, pct));
    }
    case 'bareSoldiers':
      return reads.bareSoldiers();
    case 'bagged':
      return (target.spare ?? 0) + sumOver(goods, (good) => bagsLacking(reads, target, good));
    case 'fuel':
      return sumOver(goods, (good) => reads.fuel(target.building, good));
    case 'yardBill':
      return sumOver(goods, (good) => reads.yardBill(target.vehicle, good));
    case 'consumers': {
      let consumers = 0;
      for (const good of goods) consumers = Math.max(consumers, reads.consumers(good));
      return consumers * target.perConsumer;
    }
    case 'units':
      return target.units;
  }
}

type BaggedTarget = Extract<StockTarget, { kind: 'bagged' }>;

/** The men a bagged `target` still wants a unit of `good` for. */
function bagsLacking(reads: StockReads, target: BaggedTarget, good: number): number {
  const { users, carrying } = reads.bag(good);
  const lacking = Math.max(0, shareOf(users, target.pct ?? PERCENT) - carrying);
  return target.most === undefined ? lacking : Math.min(lacking, target.most);
}

/** A bagged `want` for those of its goods alone that the type may make and whose stock falls short of the men
 *  lacking them and the spare, so a glut of one brew neither hides the lack of another nor grows with it.
 *  Any other want stands as planned. */
function lackingGoods(reads: StockReads, want: StockWant, products: readonly number[]): StockWant {
  const { target } = want;
  if (target.kind !== 'bagged') return want;
  const goods = want.goods.filter((id) => {
    const good = reads.typeOf(id);
    if (good === undefined || !products.includes(good)) return false;
    return reads.units(good) < bagsLacking(reads, target, good) + (target.spare ?? 0);
  });
  return { ...want, goods };
}

/** The percent of its class's arms an army target is for. */
function weaponPct(reads: StockReads, target: Extract<StockTarget, { kind: 'army' }>): number {
  if (target.weapon === undefined) return PERCENT;
  const short = reads.shortPct(target.need);
  return target.weapon === 'short' ? short : PERCENT - short;
}

/** `pct` percent of `units`, rounded up. */
function shareOf(units: number, pct: number): number {
  return Math.ceil((units * pct) / PERCENT);
}

function sumOver(goods: readonly number[], units: (good: number) => number): number {
  let sum = 0;
  for (const good of goods) sum += units(good);
  return sum;
}

function typesOf(reads: StockReads, ids: readonly string[], products?: readonly number[]): number[] {
  const goods: number[] = [];
  for (const id of ids) {
    const good = reads.typeOf(id);
    if (good !== undefined && (products === undefined || products.includes(good)) && !goods.includes(good))
      goods.push(good);
  }
  return goods.sort((a, b) => a - b);
}

/** Whether `want` is off this decision: a better good than its own is earned, or can be made in its place. */
function superseded(reads: StockReads, want: StockWant, products: readonly number[]): boolean {
  if (want.until !== undefined && reads.earned(want.until)) return true;
  return want.insteadOf !== undefined && typesOf(reads, [want.insteadOf], products).length > 0;
}

/** The place of a want ahead of every one a plan lists. */
const AHEAD_OF_PLAN = -1;

/** The plan's wants the seat lacks this decision, in priority order: the army wants by lack, the most
 *  first, then the rest by lack, authored order on a tie. A want an operator already works (`current`)
 *  reads its target and ranks one share higher, any other its target less the band. A bagged want ranks by
 *  its lack alone: the men empty its stock as it is made, so a man held on it would never leave it. */
function liveWants(
  plan: StockCraftPlan,
  reads: StockReads,
  products: readonly number[],
  current: readonly (readonly number[])[],
): LiveWant[] {
  const live: (LiveWant & { readonly rank: number })[] = [];
  for (const [order, planned] of plan.wants.entries()) {
    const want = lackingGoods(reads, planned, products);
    if (superseded(reads, want, products)) continue;
    const goods = typesOf(reads, want.goods, products);
    if (goods.length === 0) continue;
    const target = targetUnits(reads, want.target, goods);
    if (target <= 0) continue;
    const forYard = want.target.kind === 'yardBill';
    const stock = sumOver(typesOf(reads, want.counts ?? want.goods), (good) =>
      forYard ? reads.wholeUnits(good) : reads.units(good),
    );
    const held = current.some((selected) => sameGoods(selected, goods));
    const band = Math.max(1, Math.ceil(target / STOCK_BAND_DIVISOR));
    // A want for a single unit is taken up at none.
    const line = held ? target : Math.max(1, target - band);
    if (stock >= line) continue;
    const lack = target - stock;
    const army = want.target.kind === 'army';
    const kept = held && want.target.kind !== 'bagged';
    const answers = want.oneInAgainstArchers !== undefined;
    const counters = answers && reads.facesArchers();
    live.push({
      want,
      goods,
      army,
      lack,
      rank: answers && !counters ? 0 : lack + (kept ? OPERATOR_SHARE_UNITS : 0),
      oneIn: counters ? want.oneInAgainstArchers : want.oneIn,
      order: counters ? AHEAD_OF_PLAN : order,
    });
  }
  return live.sort((a, b) => Number(b.army) - Number(a.army) || b.rank - a.rank || a.order - b.order);
}

/** The wants with a share of a crew of `crew` ({@link LiveWant.oneIn}) and the operators each gets, in
 *  order. */
function sharedWants(wants: readonly LiveWant[], crew: number): Map<LiveWant, number> {
  const shares = new Map<LiveWant, number>();
  let left = crew;
  for (const want of [...wants].sort((a, b) => a.order - b.order)) {
    const { oneIn } = want;
    if (oneIn === undefined) continue;
    const share = Math.floor((2 * crew + oneIn) / (2 * oneIn)); // rounded to the nearest, a half up
    const men = Math.min(left, share, Math.ceil(want.lack / OPERATOR_SHARE_UNITS));
    if (men === 0) continue;
    shares.set(want, men);
    left -= men;
  }
  return shares;
}

/** A stock plan's seats this decision. */
export interface StockSeats {
  /** Each operator's seat, index for index with the crew: a want's goods, an overflow seat, or rest. */
  readonly seats: readonly CraftSeat[];
  /** What an operator whose seat lacks its inputs turns to: the live wants by rank, then the overflow, then
   *  the surplus wants. */
  readonly fallbacks: readonly CraftSeat[];
  /** The goods an operator past every want makes for stock rather than rest (owner ruling: a surplus beats an
   *  idle crafter): every want the seat may still work and that has a use, met or not, the army wants first,
   *  then in authored order. A want ended by `until` or `insteadOf`, with no target this decision (an input
   *  nobody consumes) or made for its target alone ({@link madeToTarget}) is never listed, so a surplus keeps
   *  to the seat's own rules. */
  readonly surplus: readonly (readonly string[])[];
}

/**
 * The seat each operator of a stock-driven type works this decision, index for index with `current`,
 * the crew's live selections. An operator keeps the want he works while it still has a place for him, so
 * the crew moves only as the wants change.
 */
export function stockSeats(
  plan: StockCraftPlan,
  reads: StockReads,
  products: readonly number[],
  current: readonly (readonly number[])[],
): StockSeats {
  const live = liveWants(plan, reads, products, current);
  const shares = sharedWants(live, current.length);
  const wants = [...shares.keys(), ...live.filter((want) => !shares.has(want))];
  const places = wants.map((want) => shares.get(want) ?? 0);
  let left = current.length - places.reduce((sum, men) => sum + men, 0);
  for (let i = shares.size; i < wants.length && left > 0; i++, left--) places[i] = 1;
  while (left > 0) {
    let best = -1;
    let bestLack = 0;
    for (let i = 0; i < wants.length; i++) {
      const want = wants[i] as LiveWant;
      const lack = want.lack - (places[i] ?? 0) * OPERATOR_SHARE_UNITS;
      if (lack > bestLack) {
        best = i;
        bestLack = lack;
      }
    }
    if (best < 0) break;
    places[best] = (places[best] ?? 0) + 1;
    left--;
  }
  const seats: (CraftSeat | undefined)[] = current.map(() => undefined);
  // First every operator already on a want with a place left keeps it, then the rest fill the places in
  // priority order, and whoever is left over works the overflow.
  for (let op = 0; op < current.length; op++) {
    const selected = current[op] as readonly number[];
    const i = wants.findIndex((want, w) => (places[w] ?? 0) > 0 && sameGoods(want.goods, selected));
    if (i < 0) continue;
    places[i] = (places[i] ?? 0) - 1;
    seats[op] = wants[i]?.want.goods;
  }
  let overflow = 0;
  for (const op of current.keys()) {
    if (seats[op] !== undefined) continue;
    const i = places.findIndex((n) => n > 0);
    if (i >= 0) {
      places[i] = (places[i] ?? 0) - 1;
      seats[op] = wants[i]?.want.goods;
      continue;
    }
    seats[op] = plan.overflow[overflow++ % Math.max(1, plan.overflow.length)] ?? REST_SEAT;
  }
  const surplus = surplusWants(plan, reads, products);
  return {
    seats: seats.map((seat) => seat ?? REST_SEAT),
    fallbacks: [...wants.map((want) => want.want.goods), ...plan.overflow, ...surplus],
    surplus,
  };
}

/** Whether nothing is made past the target: a building's fuel, a yard's bill, and a good only a part of the
 *  men is to carry. */
function madeToTarget(target: StockTarget): boolean {
  return (
    target.kind === 'fuel' ||
    target.kind === 'yardBill' ||
    (target.kind === 'bagged' && target.pct !== undefined)
  );
}

/** The plan's {@link StockSeats.surplus} this decision, each goods list once. */
function surplusWants(
  plan: StockCraftPlan,
  reads: StockReads,
  products: readonly number[],
): (readonly string[])[] {
  const useful = plan.wants.filter((want) => {
    if (madeToTarget(want.target)) return false;
    if (superseded(reads, want, products)) return false;
    const goods = typesOf(reads, want.goods, products);
    return goods.length > 0 && targetUnits(reads, want.target, goods) > 0;
  });
  const army = (want: StockWant): number => Number(want.target.kind === 'army');
  const ranked = [...useful].sort((a, b) => army(b) - army(a));
  const surplus: (readonly string[])[] = [];
  for (const want of ranked)
    if (!surplus.some((goods) => sameIds(goods, want.goods))) surplus.push(want.goods);
  return surplus;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}

/** The seat of an operator with nothing worth making: every product of his stopped. */
export const REST_SEAT = { rest: true } as const;
