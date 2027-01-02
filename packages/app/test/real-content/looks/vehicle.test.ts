import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ATTACK_ATOMIC } from '@open-northland/content/catalog/atomics';
import { PLAYER_COLOR_COUNT } from '@open-northland/content/catalog/roster';
import type { ContentIr } from '@open-northland/content/ir/rows';
import {
  type DrawableFrames,
  vehicleAtlasStems,
  vehicleAttackClipTicks,
  vehicleGraphicsRows,
  vehicleTribeLooks,
} from '@open-northland/content/vehicle-gfx/index';
import { VEHICLE_SHOT_CLIP_TICK, type VehicleTribeLooks } from '@open-northland/render';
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
 * holes docs/formats/VEHICLES.md names resolve the way the renderer expects (the byzantine carts stand
 * while moving, Egypt draws its own ships and viking vehicles otherwise).
 */

const VIKING = 1;
const FRANK = 2;
const BYZANTINE = 3;
const SARACEN = 4;
const EGYPT = 7;
const NATIONS = [VIKING, FRANK, BYZANTINE, SARACEN, EGYPT];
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
  const frames: DrawableFrames = new Map(
    [...stems].flatMap((stem) => {
      const manifest = servedAtlasManifest(stem);
      if (manifest === undefined) return [];
      const drawable = new Set<number>();
      for (const { bobId, rect } of manifest.frames)
        if (rect.width > 0 && rect.height > 0) drawable.add(bobId);
      return [[stem, drawable] as const];
    }),
  );
  const options = { attackTicks: vehicleAttackClipTicks(ir) };
  const looksOf = (tribe: number, base?: VehicleTribeLooks): VehicleTribeLooks =>
    vehicleTribeLooks(
      rows.filter((row) => row.tribe === tribe),
      frames,
      options,
      base,
    );
  const viking = looksOf(VIKING);
  const byTribe = new Map(
    [...new Set(rows.map((row) => row.tribe))].map((tribe) => [
      tribe,
      tribe === VIKING ? viking : looksOf(tribe, viking),
    ]),
  );

  it('binds a look for every row that authors a wait or a drive', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const authored = row.clips.length > 0 || row.gaits.length > 0;
      expect(byTribe.get(row.tribe)?.[row.vehicleType] !== undefined, `${row.tribe}/${row.vehicleType}`).toBe(
        authored,
      );
    }
  });

  it('gives every nation a warship and a trade ship no other nation sails, each with a sailing and a moored hull', () => {
    const hulls = new Set<string>();
    for (const tribe of NATIONS) {
      for (const type of [SHIP_SMALL, SHIP_BIG]) {
        const look = byTribe.get(tribe)?.[type];
        if (look === undefined) throw new Error(`no look for ship ${type} of tribe ${tribe}`);
        expect(look.moving, `${tribe}/${type}`).toBeDefined();
        expect(look.mooredIdle, `${tribe}/${type}`).toBeDefined();
        hulls.add(look.layer);
      }
    }
    expect(hulls.size).toBe(2 * NATIONS.length);
    expect(byTribe.get(VIKING)?.[SHIP_SMALL]?.layer).toMatch(/^ls_vehicles\./);
  });

  it('drives the byzantine ox cart on the viking drive, fires the viking catapult and gives Egypt only its ships', () => {
    expect(byTribe.get(BYZANTINE)?.[OXCART]?.moving).toBe(byTribe.get(VIKING)?.[OXCART]?.moving);
    expect(byTribe.get(VIKING)?.[CATAPULT]?.attack).toBeDefined();
    expect(Object.keys(byTribe.get(EGYPT) ?? {})).toEqual([String(SHIP_SMALL), String(SHIP_BIG)]);
  });

  it('gives the byzantine catapult a body of its own and an unlit picture for its building site', async () => {
    const { real } = await loadContentUnderTest();
    const own = real.vehicles.find((vehicle) => vehicle.id === 'catapult_byzantine')?.typeId;
    expect(own).toBeDefined();
    for (const type of [CATAPULT, own ?? CATAPULT]) {
      const look = byTribe.get(BYZANTINE)?.[type];
      expect(look?.layer, `${type}`).toBe('cr_veh_body_byzantine.goods_bow');
      expect([look?.moving, look?.attack, look?.mooredIdle].every((clip) => clip !== undefined)).toBe(true);
    }
  });

  it('paints both catapult bodies once per player colour', () => {
    for (const tribe of [VIKING, BYZANTINE]) {
      const look = byTribe.get(tribe)?.[CATAPULT];
      const own = new Set(look?.ownerLayers);
      expect(own.size, `${tribe}`).toBe(PLAYER_COLOR_COUNT);
      expect(own.has(look?.layer ?? ''), `${tribe}`).toBe(false);
    }
  });

  it('draws the saracen caravan with its camel and, before one comes, as the ox-less cart', () => {
    const looks = byTribe.get(SARACEN);
    expect(looks?.[CARAVAN]?.layer).toBe('cr_veh_body_camel.camelcart');
    expect(looks?.[CARAVAN]?.moving).toBeDefined();
    expect(looks?.[CARAVAN_NO_CAMEL]?.layer).toBe(viking[CART_NO_OX]?.layer);
  });

  it('plays each shot over the attack clip the simulation times that shot by', async () => {
    const { real } = await loadContentUnderTest();
    const shooting = rows.filter((row) => byTribe.get(row.tribe)?.[row.vehicleType]?.attack !== undefined);
    expect(shooting.length).toBeGreaterThan(0);
    for (const row of shooting) {
      const crew = systems.playedIdentity(row.tribe, row.job);
      const clip = systems.atomicDuration(real, crew, ATTACK_ATOMIC);
      const attack = byTribe.get(row.tribe)?.[row.vehicleType]?.attack;
      const ticks = typeof attack === 'object' && 'ticks' in attack ? attack.ticks : undefined;
      expect(ticks, `${row.tribe}/${row.vehicleType}`).toBe(clip);
      const { shotAt } = systems.attackClipTiming(real, crew);
      expect(shotAt, `${row.tribe}/${row.vehicleType}`).toBe(VEHICLE_SHOT_CLIP_TICK);
    }
  });
});
