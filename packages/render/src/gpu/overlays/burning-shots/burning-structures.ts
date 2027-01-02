import { type EntitySnapshot, entityById, type WorldSnapshot } from '@open-northland/sim';
import {
  caughtStructure,
  easeStructure,
  type FirePuff,
  type FireSeat,
  firePuff,
  frac,
  ROOF_CHAR_CELL,
  ROOF_FIRE_FOOT,
  ROOF_FIRE_FRAME_H,
  ROOF_FIRE_FRAME_W,
  ROOF_FIRE_TEXEL,
  ROOF_GLOW_CELL,
  type RoofFire,
  roofFireCell,
  roofFireFrame,
  roofSeats,
  type StructureBlaze,
  seatLit,
  spreadOrder,
  structureFall,
  structureFlare,
} from '../../../data/effects/index.js';
import { clamp, clamp01, cycle, lerp } from '../../../data/math.js';
import { aabbIntersects } from '../../../data/projection/index.js';
import { readAblaze } from '../../../data/scene/snapshot-readers/index.js';
import type { AtlasFrame } from '../../../data/sprites/index.js';
import type { BurnPicture, BurnSite } from '../../sprite-pool/index.js';
import { readFrameRgba } from '../../textures/recoloured-pages.js';
import type { BakedFireArt } from './baked-fire-art.js';
import { EMBER_ALPHA, type FireBrush, FLAME_DEPTH_EPS, type SheetStand } from './fire-brush.js';
import type { BurningShotFrame } from './frame.js';

/** The structures on screen that burn with light, smoke and embers, and those burned out that smoke: past this
 *  many of either, one shows its flames and its black alone. */
const MAX_FULL_STRUCTURES = 14;
/** A fire's smoke, light and embers reach about this far round its structure, world px. */
const FIRE_REACH_PX = 200;

/** Flames keep their own light at night; the black they leave darkens with the rest. */
const FLAME: SheetStand = { footY: ROOF_FIRE_FOOT, nightLit: 1 };
const GLOW: SheetStand = { footY: 0.5, nightLit: 1 };
const CHAR: SheetStand = { footY: 0.5, nightLit: 0 };

/** Where the parts of a fire lie about their structure, in steps of depth: the light on the ground and the
 *  flames along the ridge behind it, so the roof hides their feet; the rest over it. */
const LAYER = { pool: -2, ridge: -1, char: 1, halo: 2, face: 3, smoke: 4 } as const;

/** The width of a structure its flames are drawn at their baked size on, and the sizes they take. */
const PLAIN_WIDTH_PX = 150;
const LEAST_SIZE = 0.74;
const MOST_SIZE = 1.35;
/** Against its full height: a flame just catching, and the fire of a small blaze. */
const CATCHING_HEIGHT = 0.3;
const COOL_HEIGHT = 0.62;
const HOT_HEIGHT = 1.12;
const FLARE_GROWTH = 0.28;
/** One ridge seat in so many throws a tall tongue out of the wall of fire, and one in so many on the face. */
const TONGUE_EVERY = 3;
const FACE_TONGUE_EVERY = 4;
const FACE_TONGUE_SIZE = 0.5;
/** The fire burns from under a ridge's edge, px. */
const RIDGE_SINK_PX = 5;
/** Radians a full wind lays the flames over. */
const WIND_LEAN = 0.5;
const FRONT_ALPHA = 0.95;

const HALO_ALPHA = 0.5;
const POOL_ALPHA = 0.3;
const POOL_FLATTENED = 0.42;
const GLOW_FLICKER = 0.22;

const CHAR_PX = { width: 40, height: 24 };
const CHAR_ALPHA = 0.62;
/** A ridge is charred on its near side, px under its edge. */
const RIDGE_CHAR_DOWN_PX = 9;

/** How many seats smoke over a small and a big fire, each with its own column. */
const COLUMNS = { small: 2, big: 5 } as const;
/** Narrower than this, a structure smokes as one on a small fire does. */
const WIDE_PX = 120;
const PUFFS_PER_COLUMN = 10;
const SMOKE_ALPHA = 0.72;
/** The smoke of a roof that is black but no longer burns, against a fire's. */
const SMOULDER = 0.3;
/** Smoke leaves the flames this far over its seat, px. */
const SMOKE_UP_PX = 24;
/** The smoke art's radius in texels, for a puff of a given world radius. */
const SMOKE_RADIUS_TEXELS = 26;
/** Tints over the art's light grey: the smoke lit by the flames under it, black over them and grey where it
 *  thins out. */
const SMOKE_LIT = [0xb0, 0x5a, 0x2c] as const;
const SMOKE_BLACK = [0x46, 0x3e, 0x3b] as const;
const SMOKE_THIN = [0xa6, 0xa0, 0x9a] as const;
const LIT_UNTIL = 0.16;

const EMBERS = { small: 6, big: 20 } as const;
const FLARE_EMBERS = 14;
const EMBER_RISE_TICKS = 26;
const EMBER_RISE_PX = 92;
const EMBER_SWAY_PX = 5;
const EMBER_WIND_PX = 64;
const EMBER_PX = 1.7;
const EMBER_DRAW = 40;
const EMBER_PATH_DRAW = 80;
/** Keeps the seeds of one structure's seats apart from the next one's. */
const SEATS_PER_STRUCTURE = 64;

/** A gap in the draws up to this long, in ticks, is a dropped frame: a fire new after it has just caught. */
const WATCHED_TICKS = 12;

/** One burning structure: its fire, and where the flames stood when it was last drawn. */
interface Burning {
  readonly blaze: StructureBlaze;
  seats: readonly FireSeat[];
  order: readonly number[];
  /** The seats that smoke over a small and a big fire. */
  smoking: Readonly<Record<keyof typeof COLUMNS, readonly number[]>>;
  /** A vehicle's size, eased, so a beam that swings does not pump its fire, and when it was last read. */
  extent: { readonly width: number; readonly height: number; readonly at: number } | undefined;
  /** The world px of the seats' origin, the structure's top and floor, its middle and width, and its depth. */
  place: Place | undefined;
}

interface Place {
  readonly x: number;
  readonly y: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly top: number;
  readonly floor: number;
  readonly middle: number;
  readonly width: number;
  readonly depth: number;
  /** A ship's keel from its anchor, (x, y) pairs its seats lie along. */
  readonly keel: readonly number[] | undefined;
}

/**
 * The fire on buildings and vehicles a fiery blow set alight: it catches at one place, spreads over the roof
 * as it grows, leaves the roof black for a while, and goes down with a structure that falls. One the player
 * does not see, or only remembers, shows none.
 */
export class BurningStructures {
  private readonly fires = new Map<number, Burning>();
  private readonly alight = new Set<number>();
  /** The seats read off each picture, which every structure that shows it shares. */
  private readonly seatsOf = new WeakMap<AtlasFrame, readonly FireSeat[]>();
  private readonly point: Point = { x: 0, y: 0 };
  private readonly puff: FirePuff = { x: 0, y: 0, radius: 0, alpha: 0, age: 0 };
  private watched = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly brush: FireBrush,
    private readonly art: BakedFireArt,
  ) {}

  /** Bake some of the art ahead of the first fire. */
  warm(): void {
    this.art.ready();
  }

  /** `ablaze` are the snapshot's burning buildings and vehicles. */
  draw(frame: BurningShotFrame, ablaze: readonly EntitySnapshot[]): void {
    const { renderTime, snapshot } = frame;
    const watching = Math.abs(renderTime - this.watched) <= WATCHED_TICKS;
    this.watched = renderTime;
    if (ablaze.length === 0 && this.fires.size === 0) return;
    this.alight.clear();
    for (const entity of ablaze) this.keepAlight(entity, renderTime, !watching);
    if (!this.art.ready()) return;
    let burning = 0;
    let burnedOut = 0;
    for (const [id, fire] of this.fires) {
      if (!this.alight.has(id) && this.burnOut(snapshot, id, fire, renderTime)) {
        this.fires.delete(id);
        continue;
      }
      const place = this.placeOf(frame, id, fire);
      if (place === undefined) continue;
      const full =
        onScreen(frame, place) && (fire.blaze.spread > 0 ? burning++ : burnedOut++) < MAX_FULL_STRUCTURES;
      this.drawFire(frame, id, fire, place, full);
    }
  }

  destroy(): void {
    this.fires.clear();
    this.art.destroy();
  }

  private keepAlight(entity: EntitySnapshot, renderTime: number, standing: boolean): void {
    const ablaze = readAblaze(entity.components);
    if (ablaze === null) return;
    this.alight.add(entity.id);
    let fire = this.fires.get(entity.id);
    if (fire === undefined) {
      const blaze = caughtStructure(ablaze.size, ablaze.pending, renderTime, standing);
      fire = { blaze, seats: [], order: [], smoking: NONE_SMOKING, extent: undefined, place: undefined };
      this.fires.set(entity.id, fire);
    }
    easeStructure(fire.blaze, ablaze.size, ablaze.pending, renderTime);
  }

  /** Let the fire die down, and answer whether nothing of it is left to show. */
  private burnOut(snapshot: WorldSnapshot, id: number, { blaze }: Burning, renderTime: number): boolean {
    if (entityById(snapshot, id) === undefined) blaze.fellAt ??= renderTime;
    easeStructure(blaze, null, 0, renderTime);
    // The black of a roof goes with the roof.
    return blaze.spread <= 0 && (blaze.char <= 0 || blaze.fellAt !== undefined);
  }

  /** Where the structure stands, or stood as it fell; undefined when its fire does not show. */
  private placeOf(frame: BurningShotFrame, id: number, fire: Burning): Place | undefined {
    if (fire.blaze.fellAt === undefined) {
      const site = frame.drawn.burnSiteOf?.(id);
      if (site === undefined) fire.place = undefined;
      else this.settle(fire, id, site, frame.renderTime);
    }
    return fire.seats.length === 0 ? undefined : fire.place;
  }

  /** `full` with its light, smoke and embers. */
  private drawFire(frame: BurningShotFrame, id: number, fire: Burning, place: Place, full: boolean): void {
    const { blaze } = fire;
    const { brush } = this;
    const time = frame.renderTime;
    const wind = frame.wind === undefined ? 0 : frame.wind.direction * frame.wind.strength;
    const size = clamp(Math.sqrt(place.width / PLAIN_WIDTH_PX), LEAST_SIZE, MOST_SIZE);
    brush.source('structure', id);
    if (full) this.drawLight(time, id, fire, place, size);
    if (blaze.char > 0 && blaze.fellAt === undefined) this.drawChar(fire, place, size);
    this.drawFlames(time, id, fire, place, size, wind);
    if (full && frame.detail.fireEmbers) {
      this.drawSmoke(time, id, fire, place, size, wind);
      this.drawEmbers(time, id, fire, place, size, wind);
    }
    if (blaze.spread > 0) brush.light('fire', id, place.middle, place.floor);
  }

  /** Find the seats of the fire on the structure as it is drawn now. */
  private settle(fire: Burning, id: number, site: BurnSite, renderTime: number): void {
    const { picture, depth } = site;
    const seats = picture === undefined ? undefined : this.readSeats(picture);
    if (picture !== undefined && seats !== undefined && seats.length > 0) {
      const { frame, scale, x, y, built } = picture;
      const width = frame.width * scale;
      const floor = y + frame.height * scale;
      seat(fire, seats, id);
      fire.place = {
        x,
        y: floor - frame.height * scale * built,
        scaleX: scale,
        scaleY: scale * built,
        top: y,
        floor,
        middle: x + width / 2,
        width,
        depth,
        keel: undefined,
      };
      return;
    }
    const { x, y, bounds, keel } = site;
    const width = Math.max(1, bounds.maxX - bounds.minX);
    const height = Math.max(1, y - bounds.minY);
    const { extent } = fire;
    const t = extent === undefined ? 1 : clamp01((renderTime - extent.at) / RESIZE_TICKS);
    const eased = {
      width: lerp(extent?.width ?? width, width, t),
      height: lerp(extent?.height ?? height, height, t),
      at: renderTime,
    };
    fire.extent = eased;
    seat(fire, keel === undefined ? CART_SEATS : SHIP_SEATS, id);
    fire.place = {
      x,
      y,
      scaleX: eased.width,
      scaleY: eased.height,
      top: y - eased.height,
      floor: y,
      middle: x,
      width: eased.width,
      depth,
      keel,
    };
  }

  private readSeats({ source, frame, scale }: BurnPicture): readonly FireSeat[] {
    const known = this.seatsOf.get(frame);
    if (known !== undefined) return known;
    const pixels = readFrameRgba(source, frame);
    const seats = pixels === null ? [] : roofSeats(pixels, frame.width, frame.height, scale, PICTURE_SEED);
    this.seatsOf.set(frame, seats);
    return seats;
  }

  /** World px of seat `i`, sunk with the structure if it is falling. */
  private stand({ blaze, seats }: Burning, place: Place, i: number): Point {
    const { point } = this;
    const at = seats[i];
    if (at === undefined) return point;
    point.x = place.x + at.x * place.scaleX;
    point.y = place.y + at.y * place.scaleY;
    if (place.keel !== undefined) {
      const along = (at.x + 0.5) * (place.keel.length / 2 - 1);
      const from = Math.min(place.keel.length / 2 - 2, Math.max(0, Math.floor(along))) * 2;
      const t = along - from / 2;
      const read = (k: number): number => place.keel?.[from + k] ?? 0;
      point.x = place.x + lerp(read(0), read(2), t);
      point.y += lerp(read(1), read(3), t);
    }
    const fallen = structureFall(blaze);
    if (fallen > 0) point.y = lerp(point.y, place.floor - RUIN_UP_PX, fallen);
    return point;
  }

  private drawFlames(
    time: number,
    id: number,
    fire: Burning,
    place: Place,
    size: number,
    wind: number,
  ): void {
    const { brush, art } = this;
    const { blaze, seats, order } = fire;
    const grown =
      size * lerp(COOL_HEIGHT, HOT_HEIGHT, 2 * blaze.heat - 1) * (1 + FLARE_GROWTH * structureFlare(blaze));
    const lean = -wind * WIND_LEAN;
    for (let i = 0; i < seats.length; i++) {
      const at = seats[i];
      const lit = seatLit(order[i] ?? 1, blaze.spread);
      if (at === undefined || lit <= 0) continue;
      const { x, y } = this.stand(fire, place, i);
      const seed = id * SEATS_PER_STRUCTURE + i;
      const tall = grown * at.size * lerp(CATCHING_HEIGHT, 1, lit);
      const wide = size * at.size * lerp(0.6, 1, lit);
      const alpha = Math.min(1, 2 * lit) * FRONT_ALPHA;
      const flame = (kind: RoofFire, layer: number, down: number, width: number, height: number): void => {
        const frame = art.cell(roofFireCell(kind, roofFireFrame(seed + kind.length, time)));
        const across = width * ROOF_FIRE_TEXEL * (frac(seed, kind.length) < 0.5 ? -1 : 1);
        const depth = place.depth + layer * FLAME_DEPTH_EPS;
        const up = height * ROOF_FIRE_TEXEL;
        // A tongue stands on one spot, the others along the roof.
        const slope = kind === 'tongue' ? 0 : Math.atan(at.slope);
        brush.sheetSprite(frame, FLAME, x, y + down, depth, across, up, alpha, lean, slope);
      };
      if (at.on === 'ridge') {
        flame('wall', LAYER.ridge, RIDGE_SINK_PX * size, wide, tall);
        if (i % TONGUE_EVERY === 1) flame('tongue', LAYER.ridge, RIDGE_SINK_PX * size, wide, tall);
      } else {
        flame('creep', LAYER.face, 0, wide, tall);
        if (i % FACE_TONGUE_EVERY === 1)
          flame('tongue', LAYER.face, 0, wide * FACE_TONGUE_SIZE, tall * FACE_TONGUE_SIZE);
      }
    }
  }

  /** The glow on the roof, and the pool of light on the ground round the structure. */
  private drawLight(time: number, id: number, fire: Burning, place: Place, size: number): void {
    const { blaze, seats, order } = fire;
    if (blaze.spread <= 0) return;
    let weight = 0;
    let x = 0;
    let y = 0;
    for (let i = 0; i < seats.length; i++) {
      const lit = seatLit(order[i] ?? 1, blaze.spread);
      const at = this.stand(fire, place, i);
      weight += lit;
      x += at.x * lit;
      y += at.y * lit;
    }
    if (weight <= 0) return;
    const flicker = 1 - GLOW_FLICKER * (0.5 + 0.5 * Math.sin(time * 1.7 + id) * Math.sin(time * 0.71 + id));
    const share = Math.min(1, 2 * blaze.spread) * blaze.heat * flicker * (1 + 0.4 * structureFlare(blaze));
    const across = place.width * lerp(0.7, 1.25, blaze.spread);
    const light = this.art.cell(ROOF_GLOW_CELL);
    const blot = (
      cx: number,
      cy: number,
      width: number,
      height: number,
      layer: number,
      alpha: number,
    ): void =>
      this.brush.sheetSprite(
        light,
        GLOW,
        cx,
        cy,
        place.depth + layer * FLAME_DEPTH_EPS,
        width / ROOF_FIRE_FRAME_W,
        height / ROOF_FIRE_FRAME_H,
        alpha * share,
      );
    blot(x / weight, y / weight, across, across * 0.8, LAYER.halo, HALO_ALPHA);
    const pool = across * 1.5;
    blot(place.middle, place.floor - 12 * size, pool, pool * POOL_FLATTENED, LAYER.pool, POOL_ALPHA);
  }

  private drawChar(fire: Burning, place: Place, size: number): void {
    const { blaze, seats, order } = fire;
    const black = this.art.cell(ROOF_CHAR_CELL);
    for (let i = 0; i < seats.length; i++) {
      const at = seats[i];
      const burned = seatLit(order[i] ?? 1, blaze.char);
      if (at === undefined || burned <= 0) continue;
      const { x, y } = this.stand(fire, place, i);
      const down = at.on === 'ridge' ? RIDGE_CHAR_DOWN_PX * size : 0;
      const grown = size * at.size * lerp(0.6, 1, burned);
      const scaleX = (CHAR_PX.width * grown) / ROOF_FIRE_FRAME_W;
      const scaleY = (CHAR_PX.height * grown) / ROOF_FIRE_FRAME_H;
      const depth = place.depth + LAYER.char * FLAME_DEPTH_EPS;
      const slope = Math.atan(at.slope);
      this.brush.sheetSprite(black, CHAR, x, y + down, depth, scaleX, scaleY, burned * CHAR_ALPHA, 0, slope);
    }
  }

  private drawSmoke(time: number, id: number, fire: Burning, place: Place, size: number, wind: number): void {
    const { brush, puff } = this;
    const { blaze, order, smoking } = fire;
    const strength = Math.max(Math.min(1, 2 * blaze.spread), SMOULDER * Math.min(1, 2 * blaze.char));
    const big = blaze.heat > HEAT_OF_BIG && blaze.spread > 0 && place.width > WIDE_PX;
    const depth = place.depth + LAYER.smoke * FLAME_DEPTH_EPS;
    for (const [c, i] of (big ? smoking.big : smoking.small).entries()) {
      const lit = Math.max(
        seatLit(order[i] ?? 1, blaze.spread),
        SMOULDER * seatLit(order[i] ?? 1, blaze.char),
      );
      if (lit <= 0) continue;
      const { x, y } = this.stand(fire, place, i);
      const up = SMOKE_UP_PX * size * blaze.heat * Math.min(1, 2 * blaze.spread);
      const seed = id * SEATS_PER_STRUCTURE + c;
      for (let k = 0; k < PUFFS_PER_COLUMN; k++) {
        firePuff(seed, k, PUFFS_PER_COLUMN, time, wind, blaze.heat, puff);
        const scale = (puff.radius * size) / SMOKE_RADIUS_TEXELS;
        const alpha = puff.alpha * SMOKE_ALPHA * strength * lit;
        brush.puff(
          seed + k,
          x + puff.x * size,
          y - up + puff.y * size,
          depth,
          scale,
          alpha,
          smokeTint(puff.age, blaze.spread),
        );
      }
    }
  }

  private drawEmbers(
    time: number,
    id: number,
    fire: Burning,
    place: Place,
    size: number,
    wind: number,
  ): void {
    const { blaze, seats, order } = fire;
    if (blaze.spread <= 0) return;
    const flare = structureFlare(blaze);
    const steady = blaze.heat > HEAT_OF_BIG ? EMBERS.big : EMBERS.small;
    const count = steady + (flare > 0 ? FLARE_EMBERS : 0);
    for (let n = 0; n < count; n++) {
      const turn = time / EMBER_RISE_TICKS + frac(id, EMBER_DRAW + n);
      const t = cycle(turn);
      // Each rise starts at another seat and takes another path.
      const path = frac(id + Math.floor(turn) * 7, EMBER_PATH_DRAW + n);
      const i = Math.floor(path * seats.length);
      const lit = seatLit(order[i] ?? 1, blaze.spread);
      if (lit <= 0) continue;
      const at = this.stand(fire, place, i);
      const own = frac(id + n, EMBER_PATH_DRAW + Math.floor(turn));
      const sway = Math.sin(t * 8 + own * 20) * EMBER_SWAY_PX * t;
      const x = at.x + ((own - 0.5) * 18 + sway + wind * EMBER_WIND_PX * t ** 1.3) * size;
      const y = at.y - (10 + t * EMBER_RISE_PX * (0.55 + 0.7 * own)) * size;
      const twinkle = 0.75 + 0.25 * Math.sin(time * 2.9 + n * 2.4);
      const alpha =
        Math.min(1, 6 * t) * (1 - t) ** 0.8 * twinkle * EMBER_ALPHA * lit * (n < steady ? 1 : flare);
      this.brush.ember(n, x, y, EMBER_PX * (1.2 - 0.6 * t), alpha);
    }
  }
}

interface Point {
  x: number;
  y: number;
}

/** Ticks over which the fire takes on a vehicle's new size. */
const RESIZE_TICKS = 12;
/** How far over the ground the fire of a fallen structure burns out, px. */
const RUIN_UP_PX = 6;
/** Of a fire that has found no seats yet. */
const NONE_SMOKING: Burning['smoking'] = { small: [], big: [] };
/** One seed for every picture, so the seats read off it can be shared. */
const PICTURE_SEED = 5;
/** The heat from which a fire smokes and sparks as the big one. */
const HEAT_OF_BIG = 0.75;

/** The seats of a vehicle, whose frames are too many and too thin to read: shares of its drawn width from its
 *  middle and of its height over its feet, up being negative. */
const spot = (x: number, y: number, size: number, on: FireSeat['on'] = 'face'): FireSeat => ({
  x,
  y,
  slope: 0,
  on,
  size,
});
const CART_SEATS: readonly FireSeat[] = [
  spot(0, -0.5, 0.95, 'ridge'),
  spot(0.06, -0.34, 0.95),
  spot(-0.24, -0.3, 0.85),
  spot(0.27, -0.38, 0.9),
  spot(-0.05, -0.16, 0.7),
];
/** A ship's lie along its keel, the width being a share of that line, and up its sail. */
const SHIP_SEATS: readonly FireSeat[] = [
  spot(0, -0.16, 1),
  spot(-0.2, -0.13, 1),
  spot(0.22, -0.14, 1),
  spot(0.02, -0.5, 1),
  spot(-0.38, -0.14, 0.9),
  spot(0.38, -0.15, 0.9),
];

/** Give `fire` the seats it stands on, and the order in which they catch. */
function seat(fire: Burning, seats: readonly FireSeat[], id: number): void {
  if (fire.seats === seats) return;
  fire.seats = seats;
  fire.order = spreadOrder(seats, id);
  const caught = [...fire.order].sort((a, b) => a - b);
  // Spread along the order, from the seat that catches first.
  const smoking = (columns: number): readonly number[] =>
    Array.from({ length: columns }, (_, c) =>
      fire.order.indexOf(caught[Math.floor((c / columns) * caught.length)] ?? 0),
    );
  fire.smoking = { small: smoking(COLUMNS.small), big: smoking(COLUMNS.big) };
}

/** Whether the fire on a structure at `place` can reach into the frame. */
function onScreen({ screenViewport, viewport }: BurningShotFrame, place: Place): boolean {
  const { middle, width, top, floor } = place;
  const aside = width / 2 + FIRE_REACH_PX;
  return aabbIntersects(screenViewport ?? viewport, {
    minX: middle - aside,
    maxX: middle + aside,
    minY: top - FIRE_REACH_PX,
    maxY: floor + FIRE_REACH_PX,
  });
}

type Rgb = readonly [number, number, number];

function mixed(from: Rgb, to: Rgb, t: number): number {
  const channel = (k: 0 | 1 | 2): number => Math.round(lerp(from[k], to[k], t));
  return (channel(0) << 16) | (channel(1) << 8) | channel(2);
}

/** The colour of smoke `age` of the way up: lit from below while the fire burns, black, then grey. */
function smokeTint(age: number, spread: number): number {
  if (spread > 0 && age < LIT_UNTIL) return mixed(SMOKE_LIT, SMOKE_BLACK, age / LIT_UNTIL);
  return mixed(SMOKE_BLACK, SMOKE_THIN, clamp01((age - LIT_UNTIL) / (1 - LIT_UNTIL)));
}
