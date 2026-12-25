import type { VehicleGraphics } from '@open-northland/data';
import type { SpriteLayer, TextureSource } from '@open-northland/render';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentIr } from '../../src/ir/rows.js';

/** The vehicle sheet loads the bodies of the world's nations alone, and those of another nation once a
 *  vehicle of it comes. */

const VIKING = 1;
const FRANK = 2;
const SARACEN = 4;
const EGYPT = 7;
const SHIP = 3;
const WAIT = 2;
const PALETTE = 'human_ship01';

/** The layers asked for, and those the stub cannot decode. */
const served = vi.hoisted(() => ({ asked: [] as string[], broken: new Set<string>() }));

vi.mock('../../src/ir/load.js', () => {
  class MissingAtlasError extends Error {}
  return {
    MissingAtlasError,
    loadLayer: async (layer: string): Promise<SpriteLayer> => {
      served.asked.push(layer);
      if (served.broken.has(layer)) throw new Error(`${layer} does not decode`);
      const frame = { x: 0, y: 0, width: 1, height: 1, offsetX: 0, offsetY: 0 };
      return {
        source: {} as TextureSource,
        atlas: { width: 1, height: 1, frames: new Map([[0, frame]]) },
      };
    },
  };
});

// Test files share one module registry, so the fake above only reaches the sheet loader when that
// module is imported into a registry cleared of the real IR loader.
vi.resetModules();
const { loadVehicleSheet } = await import('../../src/vehicle-gfx/load.js');

const shipOf = (tribe: number, body: string): VehicleGraphics => ({
  tribe,
  vehicleType: SHIP,
  job: 52,
  body: `data/engine2d/bin/bobs/${body}.bmd`,
  bodyPalette: PALETTE,
  clips: [{ action: WAIT, dirFrames: [[0]] }],
  gaits: [],
});
const shipsOf = (...tribes: number[]) => tribes.map((tribe) => ({ tribe, vehicleType: SHIP }));
const layerOf = (body: string): string => `${body}.${PALETTE}`;
const ir = {
  vehicleGraphics: [shipOf(VIKING, 'drakkar'), shipOf(FRANK, 'cog'), shipOf(SARACEN, 'dhow')],
} as unknown as ContentIr;

beforeEach(() => {
  served.asked.length = 0;
  served.broken.clear();
});

describe('loadVehicleSheet', () => {
  it('asks for the bodies of the nations it is given and of no other', async () => {
    const sheet = await loadVehicleSheet(ir, [VIKING, FRANK]);
    expect(served.asked).toEqual([layerOf('drakkar'), layerOf('cog')]);
    expect(sheet.binding.fallbackTribe).toBe(VIKING);
    expect(sheet.binding.byTribe[FRANK]?.[SHIP]?.layer).toBe(layerOf('cog'));
    expect(sheet.binding.byTribe[SARACEN]).toBeUndefined();
  });

  it('binds a nation that joins its own bodies in place, each loaded once', async () => {
    const sheet = await loadVehicleSheet(ir, [VIKING]);
    const { binding, families } = sheet;
    // Egypt has no vehicles of its own here, so it keeps the base tribe's.
    const bound = vi.fn();
    await Promise.all([
      sheet.grow(shipsOf(SARACEN, EGYPT), bound),
      sheet.grow(shipsOf(VIKING, SARACEN), bound),
    ]);
    await sheet.grow(shipsOf(VIKING, SARACEN, EGYPT), bound);
    expect(bound).toHaveBeenCalledTimes(1);
    expect(binding.byTribe[SARACEN]?.[SHIP]?.layer).toBe(layerOf('dhow'));
    expect(binding.byTribe[EGYPT]).toBeUndefined();
    expect(Object.keys(families)).toEqual([layerOf('drakkar'), layerOf('dhow')]);
    expect(served.asked).toEqual([layerOf('drakkar'), layerOf('dhow')]);
  });

  it('keeps the one nation whose body failed on the base looks, and takes it at the next ask', async () => {
    const sheet = await loadVehicleSheet(ir, [VIKING]);
    served.broken.add(layerOf('dhow'));
    const bound = vi.fn();
    await expect(sheet.grow(shipsOf(SARACEN, FRANK), bound)).rejects.toThrow(layerOf('dhow'));
    expect(bound).toHaveBeenCalledTimes(1);
    expect(sheet.binding.byTribe[SARACEN]).toBeUndefined();
    expect(sheet.binding.byTribe[FRANK]?.[SHIP]?.layer).toBe(layerOf('cog'));
    served.broken.clear();
    await sheet.grow(shipsOf(SARACEN), bound);
    expect(bound).toHaveBeenCalledTimes(2);
    expect(sheet.binding.byTribe[SARACEN]?.[SHIP]).toBeDefined();
  });

  it('brings the art of a type only another nation binds', async () => {
    const CARAVAN = 8;
    const caravan = { ...shipOf(SARACEN, 'camel'), vehicleType: CARAVAN };
    const lent = { vehicleGraphics: [...(ir.vehicleGraphics ?? []), caravan] } as ContentIr;
    const sheet = await loadVehicleSheet(lent, [VIKING]);
    await sheet.grow([{ tribe: VIKING, vehicleType: SHIP }], () => {});
    expect(sheet.binding.byTribe[SARACEN]).toBeUndefined();
    await sheet.grow([{ tribe: VIKING, vehicleType: CARAVAN }], () => {});
    expect(sheet.binding.byTribe[SARACEN]?.[CARAVAN]?.layer).toBe(layerOf('camel'));
  });
});
