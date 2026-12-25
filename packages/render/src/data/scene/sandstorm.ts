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

/** One sandstorm as it is drawn. */
export interface DrawnSandstorm {
  readonly id: number;
  /** Its centre, a half-cell node. */
  readonly hx: number;
  readonly hy: number;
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
  readonly hx?: unknown;
  readonly hy?: unknown;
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
  const { hx, hy, radius, coreRadius, startedAt, fullAt, until } = (entity.components.Sandstorm ??
    {}) as StormState;
  if (
    typeof hx !== 'number' ||
    typeof hy !== 'number' ||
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
  return {
    id: entity.id,
    hx,
    hy,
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
  storm: Pick<DrawnSandstorm, 'hx' | 'hy'>,
  weatherStorms: readonly StormSand[],
): SandAlpha {
  const blown = weatherStorms.find(({ hx, hy }) => hx === storm.hx && hy === storm.hy)?.strength ?? 0;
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
export function stormEllipse(storm: Pick<DrawnSandstorm, 'hx' | 'hy' | 'radius'>): StormEllipse {
  return {
    x: halfCellToScreenX(storm.hx, storm.hy),
    y: halfCellToScreenY(storm.hy),
    radiusX: storm.radius * TILE_HALF_W * HEX_WIDTH_SHARE,
    radiusY: storm.radius * NODE_ROW_PX,
  };
}
