import { assistantDraughtOrder } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { nationLine } from '../../equipment/nation-line.js';
import { defaultWeaponLine } from '../../equipment/weapon-line.js';
import { ownedFightersOf } from '../../movement/collision/owned-fighters.js';
import { heldWeaponGood } from '../../readviews/index.js';

/** One good's weapon line as a turn reads it: each listed weapon's place, and the weapons left out. */
interface TurnLine {
  readonly places: ReadonlyMap<number, number>;
  readonly off: readonly number[];
  /** The place of a fighter whose weapon the line does not list, a bare-handed one included: the last. */
  readonly unlisted: number;
}

/**
 * Whose turn it is for a battle draught or a thrown good the assistant hands out, by the weapon line of its
 * player: a fighter takes a unit from a store only once the stock also covers every fighter of an earlier
 * place who still awaits one and could fetch it there. Valid for one tick. The count walks the player's
 * fighters, once per good and store, and only when a fighter of a later place has found that store.
 */
export class DraughtTurns<Spec extends { readonly goodType: number }> {
  private readonly lines = new Map<number, Map<number, TurnLine>>();
  /** Per player, then per good type and store node. */
  private readonly awaiting = new Map<number, Map<string, readonly number[]>>();

  constructor(
    private readonly world: World,
    private readonly ctx: SystemContext,
    /** Whether fighter `e` would take a unit of `spec` lying at `source` if one were his. */
    private readonly awaits: (
      world: World,
      ctx: SystemContext,
      spec: Spec,
      e: Entity,
      source: NodeId,
    ) => boolean,
  ) {}

  /** `e`'s place in `player`'s line for `goodType`, from 0, or null while his weapon is off it. */
  placeOf(player: number, goodType: number, e: Entity): number | null {
    const line = this.lineOf(player, goodType);
    const weapon = heldWeaponGood(this.world, this.ctx.content, e);
    if (weapon === undefined) return line.unlisted;
    if (line.off.includes(weapon)) return null;
    return line.places.get(weapon) ?? line.unlisted;
  }

  /** How many of `player`'s fighters in a place before `place` still await a unit of `spec` they could
   *  fetch at `source`. */
  ahead(player: number, spec: Spec, place: number, source: NodeId): number {
    if (place === 0) return 0;
    const counts = this.awaitingOf(player, spec, source);
    let ahead = 0;
    for (let i = 0; i < place; i++) ahead += counts[i] ?? 0;
    return ahead;
  }

  private awaitingOf(player: number, spec: Spec, source: NodeId): readonly number[] {
    let byGood = this.awaiting.get(player);
    if (byGood === undefined) {
      byGood = new Map();
      this.awaiting.set(player, byGood);
    }
    const key = `${spec.goodType}:${source}`;
    let counts = byGood.get(key);
    if (counts === undefined) {
      const tally: number[] = [];
      const fighters = ownedFightersOf(this.world, this.ctx.content, player);
      for (let i = 0; i < fighters.length; i++) {
        const fighter = fighters[i] as Entity;
        const place = this.placeOf(player, spec.goodType, fighter);
        if (place === null || !this.awaits(this.world, this.ctx, spec, fighter, source)) continue;
        tally[place] = (tally[place] ?? 0) + 1;
      }
      counts = tally;
      byGood.set(key, counts);
    }
    return counts;
  }

  private lineOf(player: number, goodType: number): TurnLine {
    let byGood = this.lines.get(player);
    if (byGood === undefined) {
      byGood = new Map();
      this.lines.set(player, byGood);
    }
    let line = byGood.get(goodType);
    if (line === undefined) {
      const own = assistantDraughtOrder(this.world, player, goodType);
      const { content } = this.ctx;
      const byDefault = defaultWeaponLine(content, goodType);
      const order = own?.order ?? nationLine(this.world, content, player, byDefault.order);
      line = {
        places: new Map(order.map((good, place) => [good, place])),
        off: own?.off ?? byDefault.off,
        unlisted: order.length,
      };
      byGood.set(goodType, line);
    }
    return line;
  }
}
