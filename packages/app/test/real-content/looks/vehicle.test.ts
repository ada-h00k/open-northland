import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import type { ContentIr } from '@open-northland/content/ir/rows';
import {
  buildVehicleBinding,
  type DrawableFrames,
  vehicleAtlasStems,
  vehicleAttackClipTicks,
  vehicleGraphicsRows,
} from '@open-northland/content/vehicle-gfx/index';
import { VEHICLE_SHOT_CLIP_TICK } from '@open-northland/render';
import { systems } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import {
  contentDir,
  hasRealIr,
  loadContentUnderTest,
  rawIrUnderTest,
  servedAtlasManifest,
} from '../helpers.js';

/**
 * The shipped `vehicleGraphics` rows over the REAL baked atlases: every row binds a look, and the data
 * holes docs/formats/VEHICLES.md names resolve the way the renderer expects (every big ship sails
 * on the viking empty hull, the byzantine carts stand while moving, Egypt draws the saracen warship and
 * viking vehicles otherwise).
 */

const VIKING = 1;
const FRANK = 2;
const BYZANTINE = 3;
const SARACEN = 4;
const EGYPT = 7;
const OXCART = 2;
const SHIP_SMALL = 3;
const SHIP_BIG = 4;
const CATAPULT = 5;
const CART_NO_OX = 6;
const CARAVAN = 8;
const CARAVAN_NO_CAMEL = 9;

describe.runIf(hasRealIr())('the vehicle looks over the decoded content', () => {
  const ir = rawIrUnderTest() as ContentIr;
  const bobs = resolve(contentDir(), 'bobs');
  if (!existsSync(bobs)) return;

  const rows = vehicleGraphicsRows(ir);
  const { stems } = vehicleAtlasStems(rows);
  const loaded = new Set<string>();
  const frames: DrawableFrames = new Map(
    [...stems].flatMap((stem) => {
      const manifest = servedAtlasManifest(stem);
      if (manifest === undefined) return [];
      loaded.add(stem);
      const drawable = new Set<number>();
      for (const { bobId, rect } of manifest.frames)
        if (rect.width > 0 && rect.height > 0) drawable.add(bobId);
      return [[stem, drawable] as const];
    }),
  );
  const binding = buildVehicleBinding(rows, loaded, frames, VIKING, {
    attackTicks: vehicleAttackClipTicks(ir),
  });

  it('binds a look for every row that authors a wait or a drive', () => {
    expect(binding).toBeDefined();
    for (const row of rows) {
      const authored = row.clips.length > 0 || row.gaits.length > 0;
      expect(
        binding?.byTribe[row.tribe]?.[row.vehicleType] !== undefined,
        `${row.tribe}/${row.vehicleType}`,
      ).toBe(authored);
    }
  });

  it("sails every nation's big ship on the viking empty hull, its loaded hull having no baked frames", () => {
    for (const tribe of [VIKING, FRANK, BYZANTINE, SARACEN]) {
      const look = binding?.byTribe[tribe]?.[SHIP_BIG];
      expect(look?.layer, `${tribe}`).toBe('ve_test_ship.human_ship01');
      expect(look?.moving, `${tribe}`).toBeDefined();
      expect(look?.loadedMoving, `${tribe}`).toBeUndefined();
    }
  });

  it("drives the byzantine ox cart on the viking drive, fires the viking catapult and sails Egypt's warship as the saracen one", () => {
    expect(binding?.byTribe[BYZANTINE]?.[OXCART]?.moving).toBe(binding?.byTribe[VIKING]?.[OXCART]?.moving);
    expect(binding?.byTribe[VIKING]?.[CATAPULT]?.attack).toBeDefined();
    expect(Object.keys(binding?.byTribe[EGYPT] ?? {})).toEqual([String(SHIP_SMALL)]);
    expect(binding?.byTribe[EGYPT]?.[SHIP_SMALL]).toEqual(binding?.byTribe[SARACEN]?.[SHIP_SMALL]);
    expect(binding?.fallbackTribe).toBe(VIKING);
  });

  it('gives the byzantine catapult a body of its own and an unlit picture for its building site', async () => {
    const { real } = await loadContentUnderTest();
    const own = real.vehicles.find((vehicle) => vehicle.id === 'catapult_byzantine')?.typeId;
    expect(own).toBeDefined();
    for (const type of [CATAPULT, own ?? CATAPULT]) {
      const look = binding?.byTribe[BYZANTINE]?.[type];
      expect(look?.layer, `${type}`).toBe('cr_veh_body_byzantine.goods_bow');
      expect([look?.moving, look?.attack, look?.mooredIdle].every((clip) => clip !== undefined)).toBe(true);
    }
  });

  it('draws the saracen caravan with its camel and, before one comes, as the ox-less cart', () => {
    const looks = binding?.byTribe[SARACEN];
    expect(looks?.[CARAVAN]?.layer).toBe('cr_veh_body_camel.camelcart');
    expect(looks?.[CARAVAN]?.moving).toBeDefined();
    expect(looks?.[CARAVAN_NO_CAMEL]?.layer).toBe(binding?.byTribe[VIKING]?.[CART_NO_OX]?.layer);
  });

  it('plays each shot over the attack clip the simulation times that shot by', async () => {
    const { real } = await loadContentUnderTest();
    const shooting = rows.filter(
      (row) => binding?.byTribe[row.tribe]?.[row.vehicleType]?.attack !== undefined,
    );
    expect(shooting.length).toBeGreaterThan(0);
    for (const row of shooting) {
      const crew = systems.playedIdentity(row.tribe, row.job);
      const clip = systems.atomicDuration(real, crew, ATTACK_ATOMIC);
      const attack = binding?.byTribe[row.tribe]?.[row.vehicleType]?.attack;
      const ticks = typeof attack === 'object' && 'ticks' in attack ? attack.ticks : undefined;
      expect(ticks, `${row.tribe}/${row.vehicleType}`).toBe(clip);
      const { shotAt } = systems.attackClipTiming(real, crew);
      expect(shotAt, `${row.tribe}/${row.vehicleType}`).toBe(VEHICLE_SHOT_CLIP_TICK);
    }
  });
});
