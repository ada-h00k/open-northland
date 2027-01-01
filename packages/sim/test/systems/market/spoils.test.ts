import { parseContentSet } from '@open-northland/data';
import { expect, it } from 'vitest';
import {
  Age,
  Building,
  FatalBlow,
  Health,
  MarketTrade,
  Owner,
  setDiplomacyStance,
  UnderConstruction,
} from '../../../src/components/index.js';
import { ONE, ZERO } from '../../../src/core/fixed.js';
import { TICKS_PER_MINUTE, TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import { exportSaveGame, Simulation, warSpoilsView } from '../../../src/index.js';
import { reap } from '../../../src/systems/lifecycle/death.js';
import { purseRoom } from '../../../src/systems/market/index.js';
import { armedContent } from '../../fixtures/content/armed.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { ctxOf } from '../../fixtures/context.js';
import {
  buildingAt,
  grassMap,
  settlerAt,
  WOOD,
  WOODCUTTER,
} from '../economy/production/producer-supply/support.js';

// The spoils of war: a market takes trade value for the enemies its owner's side brings down.

const SARACEN_SEAT = 0;
const ENEMY = 1;
const BAZAAR = 95;
/** The fixture's `soldier_unarmed`. */
const SOLDIER = 31;
const FULL_POOL = 100;
/** An enemy house and its full hit points: 35 points of spoils for each 10000. */
const KEEP = 96;
const KEEP_HITPOINTS = 60_000;
const MARKET = {
  purse: 2000,
  pursePerPerson: 10,
  buyPct: 150,
  sellFloorPct: 40,
  buyCeilingPct: 200,
  recoverySeconds: 600,
  talkValue: 5,
  dealSeconds: 2,
  spoils: { soldier: 60, civilian: 30, building: 35, depth: 600 },
  goods: [{ goodType: WOOD, value: 20, depth: 10, sellable: true }],
};

interface War {
  readonly sim: Simulation;
  readonly bazaar: Entity;
}

function war(): War {
  const base = armedContent();
  const content = parseContentSet(
    withLooks({
      ...base,
      buildings: [
        ...base.buildings,
        {
          typeId: BAZAAR,
          id: 'work_bazaar',
          kind: 'workplace',
          stock: [{ goodType: WOOD, capacity: 10, input: true }],
          market: MARKET,
        },
        { typeId: KEEP, id: 'keep', kind: 'storage', hitpoints: KEEP_HITPOINTS },
      ],
    }),
  );
  const sim = new Simulation({ seed: 1, content, map: grassMap(24, 6) });
  const bazaar = buildingAt(sim, BAZAAR, 2, 2);
  sim.world.add(bazaar, Owner, { player: SARACEN_SEAT });
  return { sim, bazaar };
}

/** Strike `victim` of `owner` dead by a blow of `striker`, reaped with the next step. */
function strike(
  { sim }: War,
  victim: Entity,
  owner: number | null = ENEMY,
  striker: number = SARACEN_SEAT,
): void {
  const { world } = sim;
  if (owner !== null) world.add(victim, Owner, { player: owner });
  if (world.has(victim, Health)) world.mut(victim, Health).hitpoints = 0;
  else world.add(victim, Health, { hitpoints: 0, max: FULL_POOL });
  world.add(victim, FatalBlow, { player: striker });
}

const soldier = ({ sim }: War): Entity => settlerAt(sim, 12, 2, SOLDIER);
const settler = ({ sim }: War): Entity => settlerAt(sim, 14, 2, WOODCUTTER);
const earned = ({ sim, bazaar }: War) => {
  const { total: spoils } = warSpoilsView(sim.snapshot(), SARACEN_SEAT);
  return { value: sim.world.tryGet(bazaar, MarketTrade)?.value ?? 0, spoils };
};

it('pays for an enemy soldier, settler and house, each at the rate the spoils before it leave', () => {
  const field = war();
  strike(field, soldier(field));
  field.sim.step();
  expect(earned(field)).toEqual({ value: 60, spoils: 60 });
  // 30 x 600 / 660, then 210 x 600 / 690, to the nearest point.
  strike(field, settler(field));
  field.sim.step();
  const keep = buildingAt(field.sim, KEEP, 18, 2);
  field.sim.world.add(keep, Health, { hitpoints: KEEP_HITPOINTS, max: KEEP_HITPOINTS });
  strike(field, keep);
  field.sim.step();
  expect(earned(field).spoils).toBe(60 + 27 + 183);
});

it('pays nothing for a child, an unfinished site, an ally or a man of no player', () => {
  const field = war();
  const { world } = field.sim;
  const child = settler(field);
  world.add(child, Age, { ticks: 0, asOf: null, stage: 'child' });
  strike(field, child);
  const site = buildingAt(field.sim, KEEP, 18, 2);
  world.add(site, UnderConstruction, { labor: ZERO });
  strike(field, site);
  strike(field, soldier(field), null);
  field.sim.step();
  setDiplomacyStance(world, SARACEN_SEAT, ENEMY, 'friend');
  setDiplomacyStance(world, ENEMY, SARACEN_SEAT, 'friend');
  strike(field, soldier(field));
  field.sim.step();
  expect(earned(field)).toEqual({ value: 0, spoils: 0 });
});

it('pays for the crew of an enemy ship sunk', () => {
  const field = war();
  const aboard = soldier(field);
  field.sim.world.add(aboard, Owner, { player: ENEMY });
  reap(field.sim.world, ctxOf(field.sim), aboard, { sunkBy: SARACEN_SEAT });
  expect(earned(field).spoils).toBe(60);
});

it('counts nothing while the market is not finished', () => {
  const field = war();
  const { world } = field.sim;
  world.mut(field.bazaar, Building).built = ZERO;
  strike(field, soldier(field));
  field.sim.step();
  world.mut(field.bazaar, Building).built = ONE;
  expect(earned(field).spoils).toBe(0);
  strike(field, soldier(field));
  field.sim.step();
  expect(earned(field).spoils).toBe(60);
});

it('saves with the markets of two players paid and no good set to trade', () => {
  const field = war();
  const { sim } = field;
  sim.world.add(buildingAt(sim, BAZAAR, 8, 2), Owner, { player: ENEMY });
  strike(field, soldier(field));
  strike(field, settlerAt(sim, 20, 4, SOLDIER), SARACEN_SEAT, ENEMY);
  sim.step();
  expect([...sim.world.query(MarketTrade)]).toHaveLength(2);
  expect(() => exportSaveGame(sim)).not.toThrow();
});

it('tells the spoils of the last minute from those of the whole game, which outlast the market', () => {
  const field = war();
  const { sim, bazaar } = field;
  const spoils = () => warSpoilsView(sim.snapshot(), SARACEN_SEAT);
  strike(field, soldier(field));
  sim.step();
  expect(spoils()).toEqual({ total: 60, lastMinute: 60 });
  sim.run(TICKS_PER_MINUTE / 2);
  strike(field, settler(field));
  sim.step();
  const both = spoils();
  expect(both.lastMinute).toBe(both.total);
  sim.run(TICKS_PER_MINUTE / 2);
  expect(spoils()).toEqual({ total: both.total, lastMinute: both.total - 60 });
  sim.run(TICKS_PER_MINUTE / 2);
  sim.world.destroy(bazaar);
  expect(spoils()).toEqual({ total: both.total, lastMinute: 0 });
  expect(warSpoilsView(sim.snapshot(), ENEMY)).toEqual({ total: 0, lastMinute: 0 });
});

it('recovers the rate in quiet minutes', () => {
  const field = war();
  for (let i = 0; i < 10; i++) strike(field, soldier(field));
  field.sim.step();
  const atOnce = earned(field).spoils;
  field.sim.run(MARKET.recoverySeconds * TICKS_PER_SECOND);
  strike(field, soldier(field));
  field.sim.step();
  // Ten soldiers halve the rate to 30; a third of them is still remembered, so 60 x 600 / (600 + 220).
  const later = earned(field).spoils - atOnce;
  expect(later).toBeGreaterThan(40);
  expect(later).toBeLessThan(50);
});

it('holds more for a larger settlement, loses spoils past that and keeps what it holds', () => {
  const field = war();
  const { sim, bazaar } = field;
  const people = Array.from({ length: 4 }, (_, i) => settlerAt(sim, 4 + i, 4, WOODCUTTER));
  for (const e of people) sim.world.add(e, Owner, { player: SARACEN_SEAT });
  const limit = MARKET.purse + people.length * MARKET.pursePerPerson;
  sim.world.add(bazaar, MarketTrade, { deals: [], value: limit - 5, agreed: 0 });
  expect(purseRoom(sim.world, bazaar, MARKET)).toBe(5);
  strike(field, soldier(field));
  sim.step();
  expect(earned(field)).toEqual({ value: limit, spoils: 5 });
  for (const e of people) sim.world.destroy(e);
  expect(purseRoom(sim.world, bazaar, MARKET)).toBe(0);
  expect(earned(field).value).toBe(limit);
});
