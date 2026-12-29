import {
  addStockUnits,
  Building,
  type EquipmentSlot,
  GroundDrop,
  Position,
  Stockpile,
  setOpenedDegree,
  setStockAmount,
} from '../../../../../components/index.js';
import { type Fixed, ZERO } from '../../../../../core/fixed.js';
import type { Entity, World } from '../../../../../ecs/world.js';
import {
  hexRingHx,
  hexRingHy,
  hexRingLength,
  nodeOfPosition,
  positionOfNode,
} from '../../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../../nav/terrain/index.js';
import { stockpilesAtNode } from '../../../../spatial/stockpiles.js';
import { isYardHeap, lowestStockedGood, MAX_GROUND_STACK } from '../../../../stores/index.js';

/**
 * Create a haulable ground pile: a {@link Stockpile} plus {@link Position} plus {@link GroundDrop}. The
 * {@link GroundDrop} marker is what the pickup, porter, and delivery machinery keys off, so every drop
 * site assembles the shape here rather than by hand.
 */
export function dropGroundPile(world: World, x: Fixed, y: Fixed, goodType: number, amount: number): Entity {
  const pile = world.create();
  world.add(pile, Position, { x, y });
  world.add(pile, Stockpile, { amounts: new Map([[goodType, amount]]) });
  world.add(pile, GroundDrop, { goodType });
  return pile;
}

/**
 * Drop `amount` of `goodType` as a loose ground pile, stacking onto an existing loose pile of the same
 * good on that tile up to {@link MAX_GROUND_STACK}. A loose pile carries no {@link GroundDrop} or
 * {@link Building} marker, so it is neither a pickup source nor a delivery sink and simply rests there.
 *
 * The pile to stack onto is the first {@link isYardHeap} in ascending id order, a which-entity-wins pick
 * that must be canonical; the predicate is shared with {@link stackOntoTile}, so a drop beside a store or
 * a vehicle starts a ground pile. A heap of a different good is left alone, so no good is ever overwritten.
 */
export function dropOrStackGood(world: World, x: Fixed, y: Fixed, goodType: number, amount: number): Entity {
  const at = nodeOfPosition(x, y);
  for (const e of stockpilesAtNode(world, at.hx, at.hy)) {
    if (!isYardHeap(world, e)) continue;
    const stock = world.get(e, Stockpile); // indexed on (Stockpile, Position), so both are present
    const pos = world.get(e, Position);
    if (pos.x !== x || pos.y !== y) continue; // the same node, a different exact Position
    const have = stock.amounts.get(goodType) ?? 0;
    if (have <= 0 && stock.amounts.size > 0) continue;
    setStockAmount(world, e, goodType, Math.min(MAX_GROUND_STACK, have + amount));
    return e;
  }
  const pile = world.create();
  world.add(pile, Position, { x, y });
  world.add(pile, Stockpile, { amounts: new Map([[goodType, Math.min(MAX_GROUND_STACK, amount)]]) });
  return pile;
}

/**
 * Stack up to `want` units of `good` onto a yard heap at exactly `(x, y)`, capped at
 * {@link MAX_GROUND_STACK}, creating the heap when none is there yet. Returns how many units were placed,
 * which is 0 when every heap on the tile is full or holds a different good; the caller carries the remainder
 * onward. This is the overflow-reporting twin of {@link dropOrStackGood}, which silently drops the remainder.
 * `degreeOfUse` is that of the one opened unit among them, which goes last and joins the heap's own.
 *
 * The heap to stack onto is the first in ascending id order with room for the good, a which-entity-wins pick
 * that must be canonical. Ground goods belong to nobody, so a heap is never owner-stamped.
 */
export function stackOntoTile(
  world: World,
  x: Fixed,
  y: Fixed,
  good: number,
  want: number,
  degreeOfUse: Fixed = ZERO,
): number {
  if (want <= 0) return 0;
  const at = nodeOfPosition(x, y);
  let occupied = false;
  for (const e of stockpilesAtNode(world, at.hx, at.hy)) {
    if (!isYardHeap(world, e)) continue;
    const stock = world.get(e, Stockpile);
    const pos = world.get(e, Position);
    if (pos.x !== x || pos.y !== y) continue; // the same node, a different exact Position
    // Testing the stocked good rather than `amounts.size` keeps a re-fill from livelocking against a
    // heap of our own good that a porter drained to zero and nothing has reaped yet.
    const other = lowestStockedGood(stock);
    const have = stock.amounts.get(good) ?? 0;
    const placed = Math.min(MAX_GROUND_STACK - have, want);
    if ((other !== null && other !== good) || placed <= 0) {
      occupied = true;
      continue;
    }
    addStockUnits(world, e, good, { amount: placed, degreeOfUse: placed === want ? degreeOfUse : ZERO });
    return placed;
  }
  if (occupied) return 0;
  const placed = Math.min(MAX_GROUND_STACK, want);
  startHeap(world, x, y, good, placed, placed === want ? degreeOfUse : ZERO);
  return placed;
}

function startHeap(world: World, x: Fixed, y: Fixed, good: number, amount: number, degreeOfUse: Fixed): void {
  const pile = world.create();
  world.add(pile, Position, { x, y });
  world.add(pile, Stockpile, { amounts: new Map([[good, amount]]) });
  setOpenedDegree(world, pile, good, degreeOfUse);
}

/**
 * Set one unit taken off its bearer down on `e`'s own tile without ever losing it, starting one more heap when
 * those of the tile are full or hold other goods. Two heaps on one tile is a supported state, so this trades a
 * cosmetic overlap for goods conservation. A positionless settler's unit is lost.
 */
export function setDownAtFeet(world: World, e: Entity, unit: EquipmentSlot): void {
  const pos = world.tryGet(e, Position);
  if (pos === undefined) return;
  const node = nodeOfPosition(pos.x, pos.y);
  const { x, y } = positionOfNode(node.hx, node.hy); // the node's canonical lattice tile, so drops stack
  if (stackOntoTile(world, x, y, unit.goodType, 1, unit.degreeOfUse) > 0) return;
  startHeap(world, x, y, unit.goodType, 1, unit.degreeOfUse);
}

/**
 * The last hexagon ring {@link spillOverRings} walks before giving up. Approximation: the original stops
 * after ring 9 and loses the rest; the wider reach saves a full store's goods in a crowded town.
 */
export const SPILL_MAX_RADIUS = 32;

/**
 * Scatter `amount` units of `good` onto the ground around `from`, nearest tile first, skipping unwalkable
 * tiles, tiles holding a different good, and whatever `accept` rejects. Returns how many units reached the
 * ground, short of `amount` only when every tile within `maxRadius` is saturated.
 *
 * Original behavior: the tiles are walked as a hexagon spiral. Each ring starts one step east of its
 * north-west corner, turns clockwise and takes that corner last.
 */
export function spillOverRings(
  world: World,
  terrain: TerrainGraph,
  from: NodeId,
  good: number,
  amount: number,
  accept?: (node: NodeId) => boolean,
  maxRadius: number = SPILL_MAX_RADIUS,
  /** That of the one opened unit among them, which lands last. */
  degreeOfUse: Fixed = ZERO,
): number {
  let left = amount;
  const { x: cx, y: cy } = terrain.coordsOf(from);
  for (let r = 0; r <= maxRadius && left > 0; r++) {
    const length = hexRingLength(r);
    for (let i = 1; i <= length && left > 0; i++) {
      const hx = hexRingHx(cx, cy, r, i % length);
      const hy = hexRingHy(cy, r, i % length);
      if (!terrain.inBounds(hx, hy)) continue;
      const node = terrain.nodeAt(hx, hy);
      if (!terrain.isWalkable(node)) continue;
      if (accept !== undefined && !accept(node)) continue;
      const at = positionOfNode(hx, hy);
      left -= stackOntoTile(world, at.x, at.y, good, left, degreeOfUse);
    }
  }
  return amount - left;
}

/**
 * Destroy a loose ground pile a pickup or a bite just emptied, so a long game does not accrete a dead heap
 * per felled tree or delivered load. A lingering zero heap would mis-render as a flag and read as free but
 * unfillable to the yard scan. A {@link Building} warehouse is a persistent store and keeps its empty
 * stock. Iterating `amounts` is order-independent because the test is a pure "holds nothing" predicate.
 */
export function reapEmptyLoosePile(world: World, pile: Entity): void {
  if (world.has(pile, Building)) return;
  const stock = world.tryGet(pile, Stockpile);
  if (stock === undefined) return;
  for (const amount of stock.amounts.values()) if (amount > 0) return;
  world.destroy(pile);
}
