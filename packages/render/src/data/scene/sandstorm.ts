import { type EntitySnapshot, entitiesWith, TICKS_PER_SECOND, type WorldSnapshot } from '@open-northland/sim';
import { lerp, smoothstep } from '../math.js';
import { halfCellToScreenX, halfCellToScreenY, TILE_HALF_H, TILE_HALF_W } from '../projection/index.js';
import type { StormSand } from '../weather/field.js';

/** Game seconds a storm takes to settle before it ends. Tuned by eye. */
export const STORM_SETTLE_SECONDS = 4;
/** The share of its full speed the wind sets out with when the storm is called. Tuned by eye. */
const FIRST_WIND = 0.25;

/** A storm drawn in full right to its edge would end in a hard line. */
const WIDEST_CORE = 0.9;

interface StormNode {
  readonly hx: number;
  readonly hy: number;
}

/** One sandstorm as it is drawn. */
export interface DrawnSandstorm {
  readonly id: number;
  /** The half-cell node nearest its centre. */
  readonly hx: number;
  readonly hy: number;
  /** The nodes of the leg it wanders, and the share of it its centre has gone. */
  readonly from: StormNode;
  readonly to: StormNode;
  readonly gone: number;
  /** Map points (hex distance). */
  readonly radius: number;
  /** The share of the radius it holds in full; from there it thins out to nothing at the radius. */
  readonly core: number;
  /** How far its wind has blown, in game seconds of full wind: it picks up speed while the storm gathers. */
  readonly blown: number;
  /** 0 just called or settled, 1 at full strength. The sand shows a little ahead of its hold on the
   *  fighters, as a warning. */
  readonly strength: number;
}

interface StormState {
  readonly fromHx?: unknown;
  readonly fromHy?: unknown;
  readonly toHx?: unknown;
  readonly toHy?: unknown;
  readonly legFrom?: unknown;
  readonly legUntil?: unknown;
  readonly radius?: unknown;
  readonly coreRadius?: unknown;
  readonly startedAt?: unknown;
  readonly fullAt?: unknown;
  readonly until?: unknown;
}

/** The game seconds of full wind behind a storm `age` seconds old that gathered for `gather` of them. */
function windBlown(age: number, gather: number): number {
  const rising = Math.min(age, gather);
  const gained = gather > 0 ? ((1 - FIRST_WIND) * rising * rising) / (2 * gather) : 0;
  return FIRST_WIND * rising + gained + (age - rising);
}

function stormOf(entity: EntitySnapshot, renderTime: number): DrawnSandstorm | null {
  const state = (entity.components.Sandstorm ?? {}) as StormState;
  const { fromHx, fromHy, toHx, toHy, legFrom, legUntil, radius, coreRadius, startedAt, fullAt, until } =
    state;
  if (
    typeof fromHx !== 'number' ||
    typeof fromHy !== 'number' ||
    typeof toHx !== 'number' ||
    typeof toHy !== 'number' ||
    typeof legFrom !== 'number' ||
    typeof legUntil !== 'number' ||
    typeof radius !== 'number' ||
    typeof coreRadius !== 'number' ||
    typeof startedAt !== 'number' ||
    typeof fullAt !== 'number' ||
    typeof until !== 'number'
  )
    return null;
  const age = renderTime - startedAt;
  const gather = fullAt - startedAt;
  const left = (until - renderTime) / (STORM_SETTLE_SECONDS * TICKS_PER_SECOND);
  // The sim's own path (`stormCentreAt`), between its ticks too.
  const leg = legUntil - legFrom;
  const gone = leg > 0 ? Math.min(1, Math.max(0, renderTime - legFrom) / leg) : 1;
  return {
    id: entity.id,
    hx: Math.round(lerp(fromHx, toHx, gone)),
    hy: Math.round(lerp(fromHy, toHy, gone)),
    from: { hx: fromHx, hy: fromHy },
    to: { hx: toHx, hy: toHy },
    gone,
    radius,
    core: Math.min(WIDEST_CORE, coreRadius / radius),
    blown: windBlown(age, gather) / TICKS_PER_SECOND,
    strength: smoothstep(0, 1, Math.min(age < gather ? age / gather : 1, left)),
  };
}

/** The sandstorms over the map at `renderTime` ticks. A match has a storm a seat at most, so a frame walks
 *  them all. */
export function sandstormsOf(snapshot: WorldSnapshot, renderTime: number): readonly DrawnSandstorm[] {
  const storms: DrawnSandstorm[] = [];
  for (const entity of entitiesWith(snapshot, 'Sandstorm')) {
    const storm = stormOf(entity, renderTime);
    if (storm !== null) storms.push(storm);
  }
  return storms;
}

const SIGHT_SIDES = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
] as const;

/** The share of a storm's core in sight, read at its centre and halfway to the core's edge on four sides, so the
 *  weather's sand thins out as the storm wanders out of sight. A side past the edge of the map, `nodes` across,
 *  does not count. */
export function stormInSight(
  { hx, hy, radius, core }: Pick<DrawnSandstorm, 'hx' | 'hy' | 'radius' | 'core'>,
  sees: (hx: number, hy: number) => boolean,
  nodes: { readonly width: number; readonly height: number },
): number {
  const off = Math.round((radius * core) / 2);
  let onMap = 0;
  let seen = 0;
  for (const [dx, dy] of SIGHT_SIDES) {
    const [x, y] = [hx + dx * off, hy + dy * off];
    if (x < 0 || y < 0 || x >= nodes.width || y >= nodes.height) continue;
    onMap++;
    if (sees(x, y)) seen++;
  }
  return onMap === 0 ? 0 : seen / onMap;
}

/** How strongly a storm's sand on the ground and in the air is drawn at full strength, less where the
 *  weather's own sand blows as well. Tuned by eye. */
export interface SandAlpha {
  readonly ground: number;
  readonly air: number;
}
const SAND_ALPHA: SandAlpha = { ground: 0.8, air: 0.75 };
const SAND_ALPHA_UNDER_WEATHER: SandAlpha = { ground: 0.6, air: 0.35 };

/** The {@link SandAlpha} of `storm` while the weather blows the sand of `weatherStorms`: a storm the weather
 *  leaves out, as one whose centre lies out of sight, keeps its full own. */
export function sandAlphaOf(
  storm: Pick<DrawnSandstorm, 'id'>,
  weatherStorms: readonly StormSand[],
): SandAlpha {
  const blown = weatherStorms.find(({ id }) => id === storm.id)?.strength ?? 0;
  return {
    ground: lerp(SAND_ALPHA.ground, SAND_ALPHA_UNDER_WEATHER.ground, blown),
    air: lerp(SAND_ALPHA.air, SAND_ALPHA_UNDER_WEATHER.air, blown),
  };
}

/** A storm's ground ellipse in world px, its centre unlifted. */
export interface StormEllipse {
  readonly x: number;
  readonly y: number;
  readonly radiusX: number;
  readonly radiusY: number;
}

/** Half the width of a map-point range's hexagon, which its ellipse spans east-west: √3/2 of its corners'. */
const HEX_WIDTH_SHARE = Math.sqrt(3) / 2;
/** World px between two rows of half-cell nodes. */
const NODE_ROW_PX = TILE_HALF_H / 2;

/** The largest ellipse inside a storm's reach, so the picture never covers ground the storm does not. */
export function stormEllipse({
  from,
  to,
  gone,
  radius,
}: Pick<DrawnSandstorm, 'from' | 'to' | 'gone' | 'radius'>): StormEllipse {
  return {
    x: lerp(halfCellToScreenX(from.hx, from.hy), halfCellToScreenX(to.hx, to.hy), gone),
    y: lerp(halfCellToScreenY(from.hy), halfCellToScreenY(to.hy), gone),
    radiusX: radius * TILE_HALF_W * HEX_WIDTH_SHARE,
    radiusY: radius * NODE_ROW_PX,
  };
}
