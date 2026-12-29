import { hexDistanceBetween } from '@open-northland/data';
import { smoothstep } from '../math.js';
import type { Viewport } from '../projection/viewport.js';
import { WEATHER_NODES_PER_WORLD_X, WEATHER_NODES_PER_WORLD_Y } from './precipitation.js';
import { WEATHER_DENSITY_FULL, WEATHER_KINDS, type WeatherKind, type WeatherRegionInput } from './types.js';

/**
 * Original behaviour: weather lives on a grid of sectors 10 half-cell nodes square. A written rectangle
 * overwrites every sector it covers, and a lookup blends the four sectors around the point bilinearly
 * between sector centres.
 */
export const WEATHER_SECTOR_NODES = 10;
const SECTOR_CENTRE_NODES = WEATHER_SECTOR_NODES / 2;
const KIND_COUNT = WEATHER_KINDS.length;

/** Per-sector amounts 0..1, kind-interleaved (`[rain, snow, sand]` per sector), row-major. */
export interface WeatherField {
  readonly sectorsX: number;
  readonly sectorsY: number;
  readonly amounts: Float32Array;
  /** True when any sector has any weather; lets consumers skip all work on a dry map. */
  readonly any: boolean;
  /** 0..1 snow the ground keeps whatever falls: a winter game's lying snow. Absent is none. */
  readonly lyingSnow?: number;
  /** The sandstorms whose sand it blows. Absent is none. */
  readonly storms?: readonly StormSand[];
}

const kindIndex = (kind: WeatherKind): number => WEATHER_KINDS.indexOf(kind);

function sectorOf(node: number, sectors: number): number {
  return Math.min(sectors - 1, Math.max(0, Math.trunc((node - SECTOR_CENTRE_NODES) / WEATHER_SECTOR_NODES)));
}

/** Replays the regions in write order onto a sector grid for a map `nodesX` by `nodesY` half-cell nodes. */
export function buildWeatherField(
  regions: readonly WeatherRegionInput[],
  nodesX: number,
  nodesY: number,
): WeatherField {
  const sectorsX = Math.max(1, Math.ceil(nodesX / WEATHER_SECTOR_NODES));
  const sectorsY = Math.max(1, Math.ceil(nodesY / WEATHER_SECTOR_NODES));
  const amounts = new Float32Array(sectorsX * sectorsY * KIND_COUNT);
  for (const region of regions) {
    const k = kindIndex(region.weather);
    const amount = Math.min(1, Math.max(0, region.density / WEATHER_DENSITY_FULL));
    const x0 = sectorOf(region.min.hx, sectorsX);
    const x1 = sectorOf(region.max.hx, sectorsX);
    const y0 = sectorOf(region.min.hy, sectorsY);
    const y1 = sectorOf(region.max.hy, sectorsY);
    for (let sy = y0; sy <= y1; sy++) {
      for (let sx = x0; sx <= x1; sx++) amounts[(sy * sectorsX + sx) * KIND_COUNT + k] = amount;
    }
  }
  return { sectorsX, sectorsY, amounts, any: amounts.some((amount) => amount > 0) };
}

/** The amounts past which no weather looks any stronger. A ramp down from a heavier amount would spend
 *  most of its width above them and read as a hard edge, so softening starts here. */
const HEAVIEST_AMOUNT: Readonly<Record<WeatherKind, number>> = { rain: 0.35, snow: 0.5, sand: 0.1 };
/** How often each axis is averaged with its neighbours, tuned by eye: a sector is almost twice as wide
 *  on screen as it is high, so the rows take more to blur as far. */
const SOFTEN_PASSES_X = 2;
const SOFTEN_PASSES_Y = 4;

/**
 * `field` with every border between its sectors spread over the sectors around, so weather thins out over
 * most of a screen instead of ending within one sector. An Open Northland enhancement: the original blends
 * neighbouring sectors alone. The middle of a border stays where the map wrote it.
 */
export function softenedField(field: WeatherField): WeatherField {
  if (!field.any) return field;
  const { sectorsX, sectorsY } = field;
  let from = new Float32Array(field.amounts.length);
  for (let i = 0; i < from.length; i++) {
    const kind = WEATHER_KINDS[i % KIND_COUNT];
    from[i] = Math.min(field.amounts[i] ?? 0, kind === undefined ? 0 : HEAVIEST_AMOUNT[kind]);
  }
  let to = new Float32Array(from.length);
  const average = (stepX: number, stepY: number): void => {
    for (let sy = 0; sy < sectorsY; sy++) {
      const before = Math.max(0, sy - stepY) * sectorsX;
      const after = Math.min(sectorsY - 1, sy + stepY) * sectorsX;
      for (let sx = 0; sx < sectorsX; sx++) {
        const low = (before + Math.max(0, sx - stepX)) * KIND_COUNT;
        const high = (after + Math.min(sectorsX - 1, sx + stepX)) * KIND_COUNT;
        const at = (sy * sectorsX + sx) * KIND_COUNT;
        for (let k = 0; k < KIND_COUNT; k++)
          to[at + k] = ((from[low + k] ?? 0) + 2 * (from[at + k] ?? 0) + (from[high + k] ?? 0)) / 4;
      }
    }
    [from, to] = [to, from];
  };
  for (let pass = 0; pass < SOFTEN_PASSES_X; pass++) average(1, 0);
  for (let pass = 0; pass < SOFTEN_PASSES_Y; pass++) average(0, 1);
  return { ...field, amounts: from };
}

/** The sand a sandstorm blows over its own ground, a half-cell node and map points (hex distance). */
export interface StormSand {
  /** The storm's own id. */
  readonly id: number;
  readonly hx: number;
  readonly hy: number;
  readonly radius: number;
  /** The share of the radius it blows over in full, from where it thins to nothing at the radius. */
  readonly core: number;
  /** 0 still .. 1 blowing in full. */
  readonly strength: number;
}

/** The sand amount of a full storm, just what the scale reads as a full sandstorm. */
const STORM_SAND_AMOUNT = 0.085;

/** `field` with the sand of `storms` over each sector whose centre lies in one, as much as the storm holds
 *  there, the denser sand winning. */
export function withStormSand(field: WeatherField, storms: readonly StormSand[]): WeatherField {
  const sand = kindIndex('sand');
  const amounts = field.amounts.slice();
  for (let sy = 0; sy < field.sectorsY; sy++) {
    for (let sx = 0; sx < field.sectorsX; sx++) {
      const hx = sx * WEATHER_SECTOR_NODES + SECTOR_CENTRE_NODES;
      const hy = sy * WEATHER_SECTOR_NODES + SECTOR_CENTRE_NODES;
      const at = (sy * field.sectorsX + sx) * KIND_COUNT + sand;
      for (const storm of storms) {
        const reach = hexDistanceBetween(hx, hy, storm.hx, storm.hy) / storm.radius;
        const held = 1 - smoothstep(storm.core, 1, reach);
        amounts[at] = Math.max(amounts[at] ?? 0, storm.strength * held * STORM_SAND_AMOUNT);
      }
    }
  }
  return { ...field, amounts, storms, any: field.any || storms.some((storm) => storm.strength > 0) };
}

/** An inclusive rectangle of sectors. */
export interface SectorSpan {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** The sectors whose bilinear reach touches world px rectangle `viewport` (elevation ignored): those
 *  under it and one more on every side, clamped to the grid, written into `out`. */
export function sectorSpanOf(
  viewport: Viewport,
  sectorsX: number,
  sectorsY: number,
  out: SectorSpan,
): SectorSpan {
  const sector = (world: number, nodesPerWorld: number, sectors: number, edge: number): number =>
    Math.min(sectors - 1, Math.max(0, Math.floor((world * nodesPerWorld) / WEATHER_SECTOR_NODES) + edge));
  out.x0 = sector(viewport.minX, WEATHER_NODES_PER_WORLD_X, sectorsX, -1);
  out.x1 = sector(viewport.maxX, WEATHER_NODES_PER_WORLD_X, sectorsX, 1);
  out.y0 = sector(viewport.minY, WEATHER_NODES_PER_WORLD_Y, sectorsY, -1);
  out.y1 = sector(viewport.maxY, WEATHER_NODES_PER_WORLD_Y, sectorsY, 1);
  return out;
}

/** The bilinear blend at a fractional half-cell node position of a per-sector value `at(sector index)`. */
export function sectorBilinear(
  sectorsX: number,
  sectorsY: number,
  hx: number,
  hy: number,
  at: (sector: number) => number,
): number {
  const fx = Math.min(sectorsX - 1, Math.max(0, (hx - SECTOR_CENTRE_NODES) / WEATHER_SECTOR_NODES));
  const fy = Math.min(sectorsY - 1, Math.max(0, (hy - SECTOR_CENTRE_NODES) / WEATHER_SECTOR_NODES));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(sectorsX - 1, x0 + 1);
  const y1 = Math.min(sectorsY - 1, y0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const top = at(y0 * sectorsX + x0) * (1 - tx) + at(y0 * sectorsX + x1) * tx;
  const bottom = at(y1 * sectorsX + x0) * (1 - tx) + at(y1 * sectorsX + x1) * tx;
  return top * (1 - ty) + bottom * ty;
}

/** The bilinear amount 0..1 of `kind` at a fractional half-cell node position. */
export function weatherAmountAt(field: WeatherField, kind: WeatherKind, hx: number, hy: number): number {
  const k = kindIndex(kind);
  return sectorBilinear(
    field.sectorsX,
    field.sectorsY,
    hx,
    hy,
    (sector) => field.amounts[sector * KIND_COUNT + k] ?? 0,
  );
}

/**
 * RGBA8 texels, one per sector (r rain, g snow, b sand), for a GPU consumer that samples with linear
 * filtering: texel centres sit on sector centres, so hardware filtering reproduces the bilinear lookup.
 */
export function weatherFieldTexels(field: WeatherField): Uint8Array {
  const sectors = field.sectorsX * field.sectorsY;
  const texels = new Uint8Array(sectors * 4);
  const BYTE_MAX = 255;
  for (let i = 0; i < sectors; i++) {
    for (let k = 0; k < KIND_COUNT; k++) {
      texels[i * 4 + k] = Math.round((field.amounts[i * KIND_COUNT + k] ?? 0) * BYTE_MAX);
    }
    texels[i * 4 + 3] = BYTE_MAX;
  }
  return texels;
}
