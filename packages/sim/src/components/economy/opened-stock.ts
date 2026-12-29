import { type Fixed, fx, ONE, ZERO } from '../../core/fixed.js';
import { defineComponent, type Entity, type World } from '../../ecs/world.js';

/**
 * The part-used units among a store's or a ground heap's goods: good type -> degree of use, inside
 * `(0, ONE)`. At most one unit of a good is opened in one place and it counts as a unit of the stock's
 * amount; whole units leave first, and two opened ones add up what they have left ({@link joinUnits}).
 */
export const OpenedStock = defineComponent<{ degrees: Map<number, Fixed> }>('OpenedStock', 'economy');

/** Units of one good lying or carried together; `degreeOfUse` is that of the one opened unit among them,
 *  `ZERO` when all are whole. */
export interface GoodUnits {
  readonly amount: number;
  readonly degreeOfUse: Fixed;
}

/** What two joined units may miss of a whole or a spent one and still count as it: a rated use's wear step is
 *  rounded up, which over a tool's 100 uses adds up to a thousandth of a unit. */
const JOIN_TOLERANCE = fx.div(ONE, fx.fromInt(512));

/** A part-used unit with less than this percent of its rated uses left is lost once it leaves its bearer or is
 *  what two joined ones leave over: our rule, so nobody walks for scraps. */
export const KEPT_USES_PCT = 20;
const PERCENT = 100;

/** The degree of use past which what two joined units leave over is lost. */
const MOST_USED_KEPT = fx.add(
  fx.sub(ONE, fx.div(fx.fromInt(KEPT_USES_PCT), fx.fromInt(PERCENT))),
  JOIN_TOLERANCE,
);

/** `have` and `more` as one lot. Two opened units become one whole unit and what is left over, unless that is
 *  lost ({@link KEPT_USES_PCT}), or a single opened one when they do not fill a whole. */
export function joinUnits(have: GoodUnits, more: GoodUnits): GoodUnits {
  const amount = have.amount + more.amount;
  if (have.degreeOfUse === ZERO || more.degreeOfUse === ZERO) {
    return { amount, degreeOfUse: have.degreeOfUse === ZERO ? more.degreeOfUse : have.degreeOfUse };
  }
  const used = fx.add(have.degreeOfUse, more.degreeOfUse);
  if (used <= MOST_USED_KEPT) return { amount, degreeOfUse: used };
  const over = fx.sub(used, ONE);
  return { amount: amount - 1, degreeOfUse: over <= JOIN_TOLERANCE ? ZERO : over };
}

/** The degree of use of the opened unit of `goodType` in `store`, `ZERO` when every unit there is whole. */
export function openedDegreeAt(world: World, store: Entity, goodType: number): Fixed {
  return world.tryGet(store, OpenedStock)?.degrees.get(goodType) ?? ZERO;
}

/** The opened units of `goodType` in `store`, 0 or 1: what a taker of whole units alone leaves out. */
export function openedUnitsAt(world: World, store: Entity, goodType: number): number {
  return openedDegreeAt(world, store, goodType) === ZERO ? 0 : 1;
}

/** Name the opened unit of `goodType` in `store`, or with `ZERO` that it holds none. */
export function setOpenedDegree(world: World, store: Entity, goodType: number, degreeOfUse: Fixed): void {
  const held = world.tryGet(store, OpenedStock);
  if (degreeOfUse === ZERO) {
    if (held?.degrees.has(goodType) !== true) return;
    if (held.degrees.size === 1) world.remove(store, OpenedStock);
    else world.mut(store, OpenedStock).degrees.delete(goodType);
    return;
  }
  if (held === undefined) world.add(store, OpenedStock, { degrees: new Map([[goodType, degreeOfUse]]) });
  else world.mut(store, OpenedStock).degrees.set(goodType, degreeOfUse);
}
