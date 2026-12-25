import { hexDistanceBetween } from '@open-northland/data';
import { Sandstorm } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';

export type StormData = NonNullable<(typeof Sandstorm)['__value']>;

interface NodeAt {
  readonly hx: number;
  readonly hy: number;
}

/** What `storm` takes at `tick`, `distance` map points from its centre, of a full loss of `lossPct`: all of
 *  it in the core, and from there a share that falls evenly to nothing one point past its radius. While it
 *  gathers its strength grows with the square of its age, so the call comes well before the grip. */
export function stormLossAt(
  storm: Pick<StormData, 'radius' | 'coreRadius' | 'startedAt' | 'fullAt'>,
  lossPct: number,
  distance: number,
  tick: number,
): number {
  const fade = storm.radius + 1 - storm.coreRadius;
  const held = Math.max(0, Math.min(fade, storm.radius + 1 - distance));
  const gather = storm.fullAt - storm.startedAt;
  const age = tick - storm.startedAt;
  if (age >= gather) return Math.floor((lossPct * held) / fade);
  return Math.floor((lossPct * held * age * age) / (fade * gather * gather));
}

/** A shot the wind takes strays at least this many nodes, so even a short one leaves its mark. */
const LEAST_BLOWN_SPREAD = 2;
/** Its spread grows with the range as a novice's worst shot does: a quarter of it. */
const BLOWN_RANGE_DIVISOR = 4;
const PERCENT = 100;

/**
 * The spread, in nodes, the sandstorms give a shot over `distance` nodes from `from` to its mark `to`, 0 for
 * one they let fly. A storm blows its share of the shots off that leave from it, cross it or come down in
 * it, going by where it holds the flight hardest: its start, middle or end. Our rule. Draws from the stream
 * only for a shot a storm reaches.
 */
export function blownSpread(
  world: World,
  ctx: Pick<SystemContext, 'rng' | 'tick'>,
  from: NodeAt,
  to: NodeAt,
  distance: number,
): number {
  let lossPct = 0;
  for (const e of world.query(Sandstorm)) {
    const storm = world.get(e, Sandstorm);
    const offCentre = (hx: number, hy: number): number => hexDistanceBetween(hx, hy, storm.hx, storm.hy);
    const nearest = Math.min(
      offCentre(from.hx, from.hy),
      offCentre(to.hx, to.hy),
      offCentre(Math.floor((from.hx + to.hx) / 2), Math.floor((from.hy + to.hy) / 2)),
    );
    lossPct = Math.max(lossPct, stormLossAt(storm, storm.shotLossPct, nearest, ctx.tick));
  }
  if (lossPct === 0 || ctx.rng.int(PERCENT) >= lossPct) return 0;
  return Math.max(LEAST_BLOWN_SPREAD, Math.floor(distance / BLOWN_RANGE_DIVISOR));
}
