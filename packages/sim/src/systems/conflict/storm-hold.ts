import { hexDistanceBetween } from '@open-northland/data';
import { Sandstorm } from '../../components/index.js';
import type { World } from '../../ecs/world.js';
import type { SystemContext } from '../context.js';

export type StormData = NonNullable<(typeof Sandstorm)['__value']>;

const PERCENT = 100;

export interface NodeAt {
  readonly hx: number;
  readonly hy: number;
}

/** Where the centre of `storm` is at `tick`: it gathers where it was called, then drifts evenly to its end. */
export function stormCentreAt(
  storm: Pick<StormData, 'hx' | 'hy' | 'toHx' | 'toHy' | 'fullAt' | 'until'>,
  tick: number,
): NodeAt {
  const span = Math.max(1, storm.until - storm.fullAt);
  const gone = Math.max(0, Math.min(span, tick - storm.fullAt));
  return {
    hx: storm.hx + Math.trunc(((storm.toHx - storm.hx) * gone) / span),
    hy: storm.hy + Math.trunc(((storm.toHy - storm.hy) * gone) / span),
  };
}

/** Where a storm called from `house` on `at` ends: `points` map points on, straight away from the house, or
 *  as far on that line as the map reaches. One called on the house itself stays there. */
export function stormDriftEnd(
  house: NodeAt,
  at: NodeAt,
  points: number,
  inBounds: (hx: number, hy: number) => boolean,
): NodeAt {
  const away = hexDistanceBetween(house.hx, house.hy, at.hx, at.hy);
  if (away === 0) return at;
  const across = halfColumns(at) - halfColumns(house);
  for (let gone = points; gone > 0; gone--) {
    const hy = at.hy + Math.trunc(((at.hy - house.hy) * gone) / away);
    const hx = (halfColumns(at) + Math.trunc((across * gone) / away) - (hy & 1)) >> 1;
    if (inBounds(hx, hy)) return { hx, hy };
  }
  return at;
}

/** How far east a node lies, in half columns: an odd row stands half a column further east. */
const halfColumns = ({ hx, hy }: NodeAt): number => 2 * hx + (hy & 1);

/** What a storm whose caller's fighters take `ownLossPct` of its losses takes of them, of a full loss of
 *  `lossPct`. */
export function ownStormLossPct(lossPct: number, ownLossPct: number): number {
  return Math.floor((lossPct * ownLossPct) / PERCENT);
}

/** What of a full loss of `lossPct` the storm may take of a fighter of `player`: less of its caller's own. */
export function stormLossFor(
  storm: Pick<StormData, 'player' | 'ownLossPct'>,
  lossPct: number,
  player: number | undefined,
): number {
  return player === storm.player ? ownStormLossPct(lossPct, storm.ownLossPct) : lossPct;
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

/**
 * The spread, in nodes, the sandstorms give a shot `player`'s fighter looses over `distance` nodes from `from`
 * to its mark `to`, 0 for one they let fly. A storm blows its share of the shots off that leave from it, cross
 * it or come down in it, going by where it holds the flight hardest: its start, middle or end. Our rule. Draws
 * from the stream only for a shot a storm reaches.
 */
export function blownSpread(
  world: World,
  ctx: Pick<SystemContext, 'rng' | 'tick'>,
  player: number | undefined,
  from: NodeAt,
  to: NodeAt,
  distance: number,
): number {
  let lossPct = 0;
  for (const e of world.query(Sandstorm)) {
    const storm = world.get(e, Sandstorm);
    const centre = stormCentreAt(storm, ctx.tick);
    const offCentre = (hx: number, hy: number): number => hexDistanceBetween(hx, hy, centre.hx, centre.hy);
    const nearest = Math.min(
      offCentre(from.hx, from.hy),
      offCentre(to.hx, to.hy),
      offCentre(Math.floor((from.hx + to.hx) / 2), Math.floor((from.hy + to.hy) / 2)),
    );
    const fullLoss = stormLossFor(storm, storm.shotLossPct, player);
    lossPct = Math.max(lossPct, stormLossAt(storm, fullLoss, nearest, ctx.tick));
  }
  if (lossPct === 0 || ctx.rng.int(PERCENT) >= lossPct) return 0;
  return Math.max(LEAST_BLOWN_SPREAD, Math.floor(distance / BLOWN_RANGE_DIVISOR));
}
