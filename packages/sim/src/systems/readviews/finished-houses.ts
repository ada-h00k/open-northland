import { Building, Position, UnderConstruction } from '../../components/index.js';
import { includesSortedId, insertSortedById, removeSortedById } from '../../core/sorted-id.js';
import type { ChangeFeed, Entity, World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';

const byId = (e: Entity): number => e;

/** Whether `house` belongs in a roster: a fact of its type, its nation and its construction alone. */
type HouseTest = (world: World, ctx: SystemContext, house: Entity) => boolean;

/** The houses one test takes in ascending id, kept from a change feed so a pass over them reads no other
 *  building. Wounds, owners and stock are read by the caller, since they move without changing the list. */
class HouseRoster {
  private readonly houses: Entity[] = [];
  private readonly feed: ChangeFeed;
  private readonly refreshEntity = (e: Entity): void => this.refresh(e);

  constructor(
    private readonly world: World,
    private ctx: SystemContext,
    private readonly name: string,
    private readonly takes: HouseTest,
  ) {
    this.feed = world.watchChanges([Building, UnderConstruction], [Building]);
    this.rebuild();
  }

  listed(): readonly Entity[] {
    if (this.feed.pending && this.feed.drain(this.refreshEntity)) this.rebuild();
    return this.houses;
  }

  retarget(ctx: SystemContext): void {
    const contentChanged = ctx.content !== this.ctx.content;
    this.ctx = ctx;
    if (contentChanged) this.rebuild();
  }

  private refresh(e: Entity): void {
    const wanted = this.wants(e);
    if (wanted === includesSortedId(this.houses, e, byId)) return;
    if (wanted) insertSortedById(this.houses, e, byId);
    else removeSortedById(this.houses, e, byId);
  }

  private rebuild(): void {
    this.houses.length = 0;
    for (const e of this.world.canonicalQuery(Building, Position)) if (this.wants(e)) this.houses.push(e);
  }

  private wants(e: Entity): boolean {
    return this.world.isAlive(e) && this.world.has(e, Position) && this.takes(this.world, this.ctx, e);
  }

  verify(): string[] {
    const held = [...this.listed()];
    const fresh = this.world.canonicalQuery(Building, Position).filter((e) => this.wants(e));
    const same = held.length === fresh.length && held.every((e, i) => fresh[i] === e);
    return same ? [] : [`${this.name} diverge from a fresh scan`];
  }
}

/** A reader of every player's houses that `takes` admits, in ascending id. Call it every tick, so a busy
 *  tick's building writes never pile past the feed's limit. The list is shared: never mutate it. */
export function houseRoster(
  name: string,
  takes: HouseTest,
): (world: World, ctx: SystemContext) => readonly Entity[] {
  const rosters = new WeakMap<World, HouseRoster>();
  return (world, ctx) => {
    let held = rosters.get(world);
    if (held === undefined) {
      const created = new HouseRoster(world, ctx, name, takes);
      world.registerCacheVerifier(name, () => created.verify());
      rosters.set(world, created);
      held = created;
    } else {
      held.retarget(ctx);
    }
    return held.listed();
  };
}
