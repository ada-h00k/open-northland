import { Building, Stockpile, setStockAmount, UnderConstruction, Upgrading } from '../../components/index.js';
import { includesSortedId, insertSortedById, removeSortedById } from '../../core/sorted-id.js';
import type { ChangeFeed, Entity, World } from '../../ecs/world.js';
import type { System, SystemContext } from '../context.js';
import { buildingProduces, recordUnstaffedOutput, refillingGoodsOf, stockCapacity } from '../stores/index.js';

const byId = (e: Entity): number => e;

/**
 * Fills the shelf of a self-filling house (the well, the hive) the tick it is finished; from then on every
 * unit taken is made good on the spot (`takeOffShelf`), so the shelf never stands empty. Owner's rule. The
 * fill is no craft, so it emits no `goodProduced`.
 */
export const selfFillingStockSystem: System = (world, ctx) => {
  // A copy: filling a shelf takes the house off the kept list.
  for (const e of [...selfFillingStoresOf(world, ctx).belowCapacity()]) {
    const amounts = world.get(e, Stockpile).amounts;
    for (const good of buildingProduces(world, ctx, e)) {
      const missing = stockCapacity(world, ctx, e, good) - (amounts.get(good) ?? 0);
      if (missing <= 0) continue;
      setStockAmount(world, e, good, (amounts.get(good) ?? 0) + missing);
      recordUnstaffedOutput(world, ctx, e, good, missing);
    }
  }
};

/** The finished self-filling houses short of a produced good, in ascending id, kept from a change feed so
 *  the pass touches only the ones that were drawn from. */
class SelfFillingStores {
  private readonly below: Entity[] = [];
  private readonly feed: ChangeFeed;
  private readonly refreshEntity = (e: Entity): void => this.refresh(e);

  constructor(
    private readonly world: World,
    private ctx: SystemContext,
  ) {
    this.feed = world.watchChanges(
      [Building, Stockpile, UnderConstruction, Upgrading],
      [Building, Stockpile],
    );
    this.rebuild();
  }

  belowCapacity(): readonly Entity[] {
    if (this.feed.pending && this.feed.drain(this.refreshEntity)) this.rebuild();
    return this.below;
  }

  retarget(ctx: SystemContext): void {
    const contentChanged = ctx.content !== this.ctx.content;
    this.ctx = ctx;
    if (contentChanged) this.rebuild();
  }

  private refresh(e: Entity): void {
    const wanted = needsRefill(this.world, this.ctx, e);
    if (wanted === includesSortedId(this.below, e, byId)) return;
    if (wanted) insertSortedById(this.below, e, byId);
    else removeSortedById(this.below, e, byId);
  }

  private rebuild(): void {
    this.below.length = 0;
    for (const e of this.world.canonicalQuery(Building, Stockpile)) {
      if (needsRefill(this.world, this.ctx, e)) this.below.push(e);
    }
  }

  verify(): string[] {
    const held = [...this.belowCapacity()];
    const fresh = this.world
      .canonicalQuery(Building, Stockpile)
      .filter((e) => needsRefill(this.world, this.ctx, e));
    const same = held.length === fresh.length && held.every((e, i) => fresh[i] === e);
    return same ? [] : ['selfFillingStores diverge from a fresh scan'];
  }
}

function needsRefill(world: World, ctx: SystemContext, e: Entity): boolean {
  const amounts = world.tryGet(e, Stockpile)?.amounts;
  if (amounts === undefined) return false;
  return refillingGoodsOf(world, ctx, e).some(
    (good) => (amounts.get(good) ?? 0) < stockCapacity(world, ctx, e, good),
  );
}

const stores = new WeakMap<World, SelfFillingStores>();

function selfFillingStoresOf(world: World, ctx: SystemContext): SelfFillingStores {
  let held = stores.get(world);
  if (held === undefined) {
    const created = new SelfFillingStores(world, ctx);
    world.registerCacheVerifier('selfFillingStores', () => created.verify());
    stores.set(world, created);
    held = created;
  } else {
    held.retarget(ctx);
  }
  return held;
}
