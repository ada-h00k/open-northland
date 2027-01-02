import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Building,
  Carrying,
  FULL_HOME_TAX,
  HomeTax,
  Marriage,
  Residence,
  Settler,
  Stockpile,
  setStockAmount,
} from '../../../src/components/index.js';
import { TICKS_PER_SECOND } from '../../../src/core/loop.js';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import { placing } from '../../fixtures/buildings.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { TEST_MANIFEST } from '../../fixtures/content.js';
import { WOMAN_FIELDS } from '../../fixtures/settler.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

/** The home tax: who pays, how fast, one unit at a time, and how it leaves the home. */

const VIKING = 1;
const PLAYER = 0;
const COIN = 8;
const WOMAN = 5;
const CIVILIAN = 6;
const COLLECTOR = 8;
const SOLDIER = 31;
const HOME = 2;
const STORE = 7;
const ROW = 4;
const HOME_X = 8;
const STORE_X = 24;
const OTHER_HOME_X = 16;
const CARRIER = 24;
const SECONDS = [60, 20, 10];
const TAX = { goodType: COIN, seconds: SECONDS };
/** Ticks for a porter to fetch the unit from the home to the store beside it. */
const ERRAND_TICKS = 1200;

function taxContent(): ContentSet {
  return parseContentSet(
    withLooks({
      manifest: TEST_MANIFEST,
      goods: [
        { typeId: 0, id: 'none' },
        { typeId: COIN, id: 'coin' },
      ],
      jobs: [
        { typeId: 0, id: 'idle' },
        { typeId: WOMAN, id: 'woman', plays: { profession: CIVILIAN, female: true } },
        { typeId: CIVILIAN, id: 'civilian', plays: { profession: CIVILIAN } },
        { typeId: COLLECTOR, id: 'collector' },
        { typeId: CARRIER, id: 'carrier' },
        { typeId: SOLDIER, id: 'soldier_unarmed' },
      ],
      landscape: [{ typeId: 0, id: 'grass', walkable: true, buildable: true }],
      buildings: [
        { typeId: HOME, id: 'home_level_04', kind: 'home', homeSize: 5, stock: [] },
        {
          typeId: STORE,
          id: 'warehouse',
          kind: 'storage',
          workers: [{ jobType: CARRIER, count: 1 }],
          stock: [{ goodType: COIN, capacity: 10 }],
        },
      ],
      tribes: [{ typeId: VIKING, id: 'viking', kind: 'civilization', homeTax: TAX }],
    }),
  );
}

interface Town {
  readonly sim: Simulation;
  readonly home: Entity;
  /** Move a new couple into the home, the husband in `job`. */
  readonly settle: (job: number, into?: Entity) => { readonly husband: Entity; readonly wife: Entity };
  /** Place a finished building of `type` at column `x`. */
  readonly place: (type: number, x: number) => Entity;
}

function town(): Town {
  const sim = new Simulation({ seed: 5, content: taxContent(), map: grassNodeMap(40, 8) });
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  const place: Town['place'] = (type, x) => {
    const before = new Set(sim.world.query(Building));
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, type, VIKING),
      x,
      y: ROW,
      owner: PLAYER,
    });
    sim.step();
    const placed = [...sim.world.query(Building)].find((e) => !before.has(e));
    if (placed === undefined) throw new Error(`setup: building ${type} missing`);
    return placed;
  };
  const home = place(HOME, HOME_X);
  const spawn = (fields: { jobType: number }, into = home): Entity => {
    const before = new Set(sim.world.query(Settler));
    sim.enqueueSetup({ kind: 'spawnSettler', ...fields, x: 2, y: ROW, tribe: VIKING, owner: PLAYER });
    sim.step();
    const e = [...sim.world.query(Settler)].find((one) => !before.has(one));
    if (e === undefined) throw new Error('setup: settler missing');
    sim.world.add(e, Residence, { home: into, since: 0 });
    return e;
  };
  const settle: Town['settle'] = (job, into) => {
    const husband = spawn({ jobType: job }, into);
    const wife = spawn(WOMAN_FIELDS, into);
    sim.world.add(husband, Marriage, { spouse: wife, child: null });
    sim.world.add(wife, Marriage, { spouse: husband, child: null });
    return { husband, wife };
  };
  return { sim, home, settle, place };
}

const looseCoins = (sim: Simulation): number =>
  [...sim.world.query(Stockpile)]
    .filter((e) => !sim.world.has(e, Building))
    .reduce((sum, e) => sum + coinsAt(sim, e), 0);

const coinsAt = (sim: Simulation, house: Entity): number =>
  sim.world.tryGet(house, Stockpile)?.amounts.get(COIN) ?? 0;

function runSeconds(sim: Simulation, seconds: number): void {
  for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) sim.step();
}

/** Seconds until a unit lies in the home. */
function secondsToCoin({ sim, home }: Town): number {
  for (let second = 1; second <= 2 * (SECONDS[0] ?? 0); second++) {
    runSeconds(sim, 1);
    if (coinsAt(sim, home) > 0) return second;
  }
  throw new Error('no tax fell');
}

describe('home tax', () => {
  it.each([1, 2, 3, 4])(
    'brings a unit in the time %i families take, the last time for any more',
    (families) => {
      const held = town();
      for (let i = 0; i < families; i++) held.settle(COLLECTOR);
      held.sim.world.remove(held.home, HomeTax);

      const time = SECONDS[Math.min(families, SECONDS.length) - 1] ?? 0;
      expect(Math.abs(secondsToCoin(held) - time)).toBeLessThanOrEqual(1);
    },
  );

  it('takes nothing from a soldier, a man without a trade or a man living alone', () => {
    const { sim, home, settle } = town();
    settle(SOLDIER);
    settle(CIVILIAN);
    const { husband, wife } = settle(COLLECTOR);
    sim.world.remove(wife, Residence);
    runSeconds(sim, 2);
    expect(sim.world.tryGet(home, HomeTax)?.payers ?? 0).toBe(0);
    expect(sim.world.has(husband, Residence)).toBe(true);
  });

  it('holds one unit, and nothing gathers toward the next until somebody takes it', () => {
    const held = town();
    const { sim, home, settle } = held;
    for (let i = 0; i < SECONDS.length; i++) settle(COLLECTOR);
    const time = SECONDS.at(-1) ?? 0;
    runSeconds(sim, 5 * time);
    expect(coinsAt(sim, home)).toBe(1);
    expect(sim.world.get(home, HomeTax)).toEqual({ payers: SECONDS.length, filled: 0 });

    setStockAmount(sim.world, home, COIN, 0);
    expect(Math.abs(secondsToCoin(held) - time)).toBeLessThanOrEqual(1);
  });

  it('keeps the bar when families move out and in, and only its pace changes', () => {
    const { sim, home, settle } = town();
    const families = [settle(COLLECTOR), settle(COLLECTOR)];
    runSeconds(sim, 5);
    const filled = sim.world.get(home, HomeTax).filled;
    expect(filled).toBeGreaterThan(0);

    for (const { husband, wife } of families) {
      sim.world.remove(husband, Residence);
      sim.world.remove(wife, Residence);
    }
    runSeconds(sim, 60);
    expect(sim.world.get(home, HomeTax)).toEqual({ payers: 0, filled });

    settle(COLLECTOR);
    const back = sim.world.get(home, HomeTax).filled;
    runSeconds(sim, 6);
    const perSecond = (sim.world.get(home, HomeTax).filled - back) / 6;
    expect(perSecond).toBeCloseTo(FULL_HOME_TAX / (SECONDS[0] ?? 0), -2);
  });

  it('spills the unit of a home torn down, and the other homes go on', () => {
    const { sim, home, settle, place } = town();
    const other = place(HOME, OTHER_HOME_X);
    settle(COLLECTOR, other);
    setStockAmount(sim.world, home, COIN, 1);
    runSeconds(sim, 2);
    const { filled } = sim.world.get(other, HomeTax);

    sim.enqueueSetup({ kind: 'demolish', building: home });
    runSeconds(sim, 2);
    expect(sim.world.has(home, Building)).toBe(false);
    expect(looseCoins(sim)).toBe(1);
    expect(sim.world.get(other, HomeTax).filled).toBeGreaterThan(filled);
  });

  it('waits for a porter to fetch it, and no woman carries it', () => {
    const { sim, home, settle, place } = town();
    const warehouse = place(STORE, STORE_X);
    const { wife } = settle(COLLECTOR);
    setStockAmount(sim.world, home, COIN, 1);
    for (let i = 0; i < ERRAND_TICKS; i++) {
      sim.step();
      expect(sim.world.has(wife, Carrying)).toBe(false);
    }
    expect(coinsAt(sim, home)).toBe(1);

    const before = new Set(sim.world.query(Settler));
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: CARRIER,
      x: STORE_X,
      y: ROW,
      tribe: VIKING,
      owner: PLAYER,
    });
    sim.step();
    const porter = [...sim.world.query(Settler)].find((e) => !before.has(e));
    if (porter === undefined) throw new Error('setup: porter missing');
    sim.enqueueSetup({ kind: 'assignWorker', entity: porter, building: warehouse, jobPriority: [CARRIER] });
    for (let i = 0; i < ERRAND_TICKS && coinsAt(sim, warehouse) === 0; i++) sim.step();
    expect(coinsAt(sim, warehouse)).toBe(1);
  });
});
