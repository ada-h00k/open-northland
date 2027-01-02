import { Stockpile, setStockAmount } from '../../components/index.js';
import type { System } from '../context.js';
import { houseRoster } from '../readviews/finished-houses.js';
import { recordUnstaffedOutput, refillingGoodsOf, stockCapacity } from '../stores/index.js';

const selfFillingHouses = houseRoster(
  'selfFillingHouses',
  (world, ctx, e) => refillingGoodsOf(world, ctx, e).length > 0,
);

/**
 * Fills the shelf of a self-filling house (the well, the hive) the tick it is finished; from then on every
 * unit taken is made good on the spot (`takeOffShelf`), so the shelf never stands empty. Our rule. The fill is
 * no craft, so it emits no `goodProduced`.
 */
export const selfFillingStockSystem: System = (world, ctx) => {
  for (const e of selfFillingHouses(world, ctx)) {
    const { amounts } = world.get(e, Stockpile);
    for (const good of refillingGoodsOf(world, ctx, e)) {
      const held = amounts.get(good) ?? 0;
      const capacity = stockCapacity(world, ctx, e, good);
      if (held >= capacity) continue;
      setStockAmount(world, e, good, capacity);
      recordUnstaffedOutput(world, ctx, e, good, capacity - held);
    }
  }
};
