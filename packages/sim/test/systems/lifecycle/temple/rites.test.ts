import { describe, expect, it } from 'vitest';
import {
  BlessingOil,
  Building,
  Carrying,
  Chat,
  CurrentAtomic,
  DivineCare,
  Health,
  JobAssignment,
  Owner,
  Poison,
  Position,
  PRIEST_TASKS,
  type PriestTask,
  PriestTasks,
  Resting,
  type Rite,
  removeCurrentAtomic,
  runningRite,
  SettlerNeeds,
  Stockpile,
  seatGraceOf,
  setNeedsEnabled,
  setSeatGrace,
  setStockAmount,
  TempleRites,
} from '../../../../src/components/index.js';
import { fx, ONE } from '../../../../src/core/fixed.js';
import { TICKS_PER_SECOND } from '../../../../src/core/loop.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { Simulation } from '../../../../src/index.js';
import { nodeOfPosition, positionOfNode } from '../../../../src/nav/halfcell.js';
import { poison } from '../../../../src/systems/conflict/effects/poison.js';
import {
  goldenAgeTenths,
  OIL_HITPOINTS,
  RITE_BURN_TICKS,
  riteCost,
} from '../../../../src/systems/lifecycle/temple/index.js';
import { HUMAN_HITPOINTS } from '../../../../src/systems/lifecycle/unit-health.js';
import { takeHitpoints } from '../../../../src/systems/lifecycle/wound.js';
import { resolveCombatHit } from '../../../../src/systems/settlers/atomics/effects/combat/hit/resolution.js';
import { mayFetchGoodFrom, stockCapacity } from '../../../../src/systems/stores/index.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import {
  COIN_SHELF,
  PRIEST,
  RITE_COIN,
  RITE_MINT,
  RITE_OIL,
  RITE_PORTER,
  RITE_TEMPLE,
  RITES,
  riteContent,
} from '../../../fixtures/content/rites.js';
import { ctxOf } from '../../../fixtures/context.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';

const VIKING = 1;
const PLAYER = 0;
const RIVAL = 1;
const HEADQUARTERS_TYPE = 1;
const SOLDIER = 31;
const WOODCUTTER = 1;
/** The units that fill the pool from nothing. */
const FULL_UNITS = RITES.graceMax / RITES.gracePerUnit;

function fresh(content = riteContent()): Simulation {
  const sim = new Simulation({ seed: 1, content, map: grassNodeMap(120, 120) });
  setNeedsEnabled(sim.world, false);
  return sim;
}

function houseAt(sim: Simulation, type: number, hx: number, hy: number, coins: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(hx, hy));
  sim.world.add(e, Building, { ...standingHouse(sim.content, type, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Owner, { player: PLAYER });
  sim.world.add(e, Stockpile, { amounts: new Map([[RITE_COIN, coins]]) });
  return e;
}

function heapAt(sim: Simulation, hx: number, hy: number, coins: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(hx, hy));
  sim.world.add(e, Stockpile, { amounts: new Map([[RITE_COIN, coins]]) });
  return e;
}

function personAt(
  sim: Simulation,
  jobType: number,
  hx: number,
  opts: { player?: number; workplace?: Entity } = {},
): Entity {
  const e = settlerAt(sim, { jobType, position: positionOfNode(hx, 64) });
  sim.world.add(e, Owner, { player: opts.player ?? PLAYER });
  sim.world.add(e, Health, { hitpoints: HUMAN_HITPOINTS, max: HUMAN_HITPOINTS });
  if (opts.workplace !== undefined) sim.world.add(e, JobAssignment, { workplace: opts.workplace });
  return e;
}

const coinsIn = (sim: Simulation, store: Entity): number =>
  sim.world.get(store, Stockpile).amounts.get(RITE_COIN) ?? 0;
const run = (sim: Simulation, seconds: number): void => {
  for (let tick = 0; tick < seconds * TICKS_PER_SECOND; tick++) sim.step();
};
const setTasks = (sim: Simulation, entity: Entity, ...tasks: PriestTask[]): void => {
  for (const task of PRIEST_TASKS)
    sim.enqueueSetup({ kind: 'setPriestTask', entity, task, order: tasks.includes(task) ? 'on' : 'off' });
};
/** A priest on `temple`'s staff who is nowhere on the map, so only the others carry and burn. */
function absentPriest(sim: Simulation, temple: Entity): Entity {
  const e = personAt(sim, PRIEST, 60, { workplace: temple });
  sim.world.remove(e, Position);
  return e;
}
const call = (sim: Simulation, rite: Rite): void =>
  sim.enqueueSetup({ kind: 'callRite', player: PLAYER, rite });
const graceIn = (sim: Simulation): number => seatGraceOf(sim.world, PLAYER)?.amount ?? 0;
function setGrace(sim: Simulation, amount: number): void {
  const held = seatGraceOf(sim.world, PLAYER);
  if (held === undefined) throw new Error('no grace');
  setSeatGrace(sim.world, { ...held, amount });
}

/** A temple, tended once, whose owner holds `grace`. */
function gracedTemple(sim: Simulation, grace = RITES.graceMax): Entity {
  const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
  sim.step();
  setGrace(sim, grace);
  return temple;
}

describe('riteCost - a larger seat pays more, by less than its size', () => {
  it.each([
    [0, 70],
    [10, 70],
    [11, 120],
    [50, 240],
    [100, 400],
    [300, 900],
    [3000, 2500],
  ])('costs %i people %i grace, at most the whole pool', (people, grace) => {
    expect(riteCost(70, 2500, people)).toBe(grace);
  });
});

describe('planPriest - priests burn units for grace', () => {
  it('burns until the pool is full, and leaves the rest on the shelf', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, FULL_UNITS + 3);
    for (const at of [60, 62, 64]) personAt(sim, PRIEST, at, { workplace: temple });
    run(sim, 90);
    expect(graceIn(sim)).toBe(RITES.graceMax);
    expect(coinsIn(sim, temple)).toBe(3);
    expect(sim.checkInvariants()).toEqual([]);
  });

  it('takes a whole prayer over each unit, and burns none by a priest told only to bless', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 5);
    const priest = personAt(sim, PRIEST, 60, { workplace: temple });
    sim.step();
    setTasks(sim, priest, 'bless');
    run(sim, 60);
    expect(coinsIn(sim, temple)).toBe(5);

    setTasks(sim, priest, 'bless', 'grace');
    const burntAt: number[] = [];
    for (let i = 0; i < 90 * TICKS_PER_SECOND && burntAt.length < 2; i++) {
      sim.step();
      if (coinsIn(sim, temple) < 5 - burntAt.length) burntAt.push(sim.tick);
    }
    expect((burntAt[1] ?? 0) - (burntAt[0] ?? 0)).toBeGreaterThanOrEqual(RITE_BURN_TICKS);
  });

  it.each([
    ['both tasks', ['bless', 'grace'], ['bless', 'burnForGrace']],
    ['the blessing alone', ['bless'], ['bless']],
    ['the grace alone', ['grace'], ['burnForGrace']],
    ['no task', [], []],
  ] as const)('told %s, does that and nothing else, the blessing first', (_, tasks, done) => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, FULL_UNITS);
    setStockAmount(sim.world, temple, RITE_OIL, 5);
    const priest = personAt(sim, PRIEST, 60, { workplace: temple });
    sim.step();
    setTasks(sim, priest, ...tasks);
    sim.step();
    sim.world.mut(personAt(sim, SOLDIER, 70), Health).hitpoints = 1;
    const seen: string[] = [];
    for (let i = 0; i < 300 * TICKS_PER_SECOND; i++) {
      sim.step();
      const effect = sim.world.tryGet(priest, CurrentAtomic)?.effect.kind;
      if ((effect === 'bless' || effect === 'burnForGrace') && !seen.includes(effect)) seen.push(effect);
    }
    expect(seen).toEqual(done);
  });

  it('lets one priest of a temple bless while the others gather grace', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, FULL_UNITS);
    const priests = [60, 62, 64].map((at) => personAt(sim, PRIEST, at, { workplace: temple }));
    const [blessing, ...gathering] = priests;
    sim.step();
    if (blessing !== undefined) setTasks(sim, blessing, 'bless');
    for (const e of gathering) setTasks(sim, e, 'grace');
    const burnt = new Set<Entity>();
    for (let i = 0; i < 40 * TICKS_PER_SECOND; i++) {
      sim.step();
      for (const e of priests)
        if (sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'burnForGrace') burnt.add(e);
    }
    expect([...burnt].sort((a, b) => a - b)).toEqual(gathering);
  });

  it("does not take a gatherer's walk, oil left on him or not, for a walk to the hurt", () => {
    const firstBlessing = (oilLeft: number): number => {
      const sim = fresh();
      const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
      houseAt(sim, HEADQUARTERS_TYPE, 100, 60, 10);
      setStockAmount(sim.world, temple, RITE_OIL, 5);
      const blessing = personAt(sim, PRIEST, 60, { workplace: temple });
      const gathering = personAt(sim, PRIEST, 62, { workplace: temple });
      if (oilLeft > 0) sim.world.add(gathering, BlessingOil, { hitpointsLeft: oilLeft });
      sim.step();
      setTasks(sim, blessing, 'bless');
      setTasks(sim, gathering, 'grace');
      while (!sim.world.has(gathering, Carrying)) sim.step();
      sim.world.mut(personAt(sim, SOLDIER, 64), Health).hitpoints = 1;
      const hurtAt = sim.tick;
      while (sim.world.tryGet(blessing, CurrentAtomic)?.effect.kind !== 'bless') sim.step();
      return sim.tick - hurtAt;
    };
    expect(firstBlessing(OIL_HITPOINTS)).toBe(firstBlessing(0));
  });

  it('counts the units now burning into a full pool when it tells why another gatherer rests', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 5);
    const priests = [60, 62].map((at) => personAt(sim, PRIEST, at, { workplace: temple }));
    sim.step();
    for (const e of priests) setTasks(sim, e, 'grace');
    setGrace(sim, RITES.graceMax - RITES.gracePerUnit);
    run(sim, 10);
    expect(priests.map((e) => sim.workStatus(e)?.kind)).toContain('graceFull');
  });

  it.each([
    ['grace, with nothing to burn,', ['grace'], 0, { kind: 'noGraceOffering', goodType: RITE_COIN }],
    ['grace, with a full pool,', ['grace'], RITES.graceMax, { kind: 'graceFull' }],
    ['nothing', [], 0, { kind: 'noPriestTask' }],
    ['both, with nothing to burn,', PRIEST_TASKS, 0, { kind: 'noGraceOffering', goodType: RITE_COIN }],
    ['both, with a full pool,', PRIEST_TASKS, RITES.graceMax, { kind: 'nobodyToBless' }],
  ] as const)('tells why a priest set to %s rests', (_, tasks, grace, status) => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
    setStockAmount(sim.world, temple, RITE_OIL, 5);
    const priest = personAt(sim, PRIEST, 60, { workplace: temple });
    sim.step();
    setTasks(sim, priest, ...tasks);
    setGrace(sim, grace);
    run(sim, 10);
    expect(sim.workStatus(priest)).toEqual(status);
  });

  it('takes the tasks off with the trade, and refuses them to anyone but a priest of rites', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
    const priest = personAt(sim, PRIEST, 60, { workplace: temple });
    const porter = personAt(sim, RITE_PORTER, 62, { workplace: temple });
    const unposted = personAt(sim, PRIEST, 64);
    sim.step();
    for (const entity of [priest, porter, unposted])
      sim.enqueueSetup({ kind: 'setPriestTask', entity, task: 'grace', order: 'only' });
    sim.step();
    expect(sim.world.get(priest, PriestTasks)).toEqual({ bless: false, grace: true });
    expect([priest, porter, unposted].map((e) => sim.world.has(e, PriestTasks))).toEqual([
      true,
      false,
      false,
    ]);
    sim.enqueueSetup({ kind: 'setJob', entity: priest, jobType: WOODCUTTER });
    sim.step();
    expect(sim.world.has(priest, PriestTasks)).toBe(false);
  });

  it('keeps the tasks on a move between temples, and starts a newly posted priest on both', () => {
    const sim = fresh();
    const [first, second] = [60, 80].map((at) => houseAt(sim, RITE_TEMPLE, at, 60, 0));
    if (first === undefined || second === undefined) throw new Error('no temples');
    const priest = personAt(sim, PRIEST, 60, { workplace: first });
    const post = (building: Entity): void => {
      sim.enqueueSetup({ kind: 'assignWorker', entity: priest, building, jobPriority: [PRIEST] });
      sim.step();
      expect(sim.world.get(priest, JobAssignment).workplace).toBe(building);
    };
    sim.step();
    sim.enqueueSetup({ kind: 'setPriestTask', entity: priest, task: 'grace', order: 'only' });
    post(second);
    expect(sim.world.get(priest, PriestTasks)).toEqual({ bless: false, grace: true });

    sim.enqueueSetup({ kind: 'unassignWorker', entity: priest });
    sim.step();
    post(first);
    expect(sim.world.has(priest, PriestTasks)).toBe(false);
  });

  it.each([
    ['a priest', PRIEST],
    ['the porter', RITE_PORTER],
  ])('has %s bring the units the pool takes, and none while no priest gathers grace', (_, job) => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
    const store = houseAt(sim, HEADQUARTERS_TYPE, 70, 60, 10);
    const carrier = personAt(sim, job, 60, { workplace: temple });
    const priest = job === PRIEST ? carrier : absentPriest(sim, temple);
    sim.step();
    setTasks(sim, priest, 'bless');
    run(sim, 40);
    expect(coinsIn(sim, store)).toBe(10);

    setTasks(sim, priest, 'bless', 'grace');
    run(sim, 300);
    expect(coinsIn(sim, store)).toBe(10 - FULL_UNITS);
    expect(coinsIn(sim, temple) * RITES.gracePerUnit + graceIn(sim)).toBe(RITES.graceMax);
  });

  it.each([
    ['a mint', (sim: Simulation) => houseAt(sim, RITE_MINT, 66, 60, 12)],
    ['a heap on the ground', (sim: Simulation) => heapAt(sim, 64, 66, 5)],
  ])('has the porter take from %s only what the pool takes', (_, place) => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
    const source = place(sim);
    const held = coinsIn(sim, source);
    personAt(sim, RITE_PORTER, 60, { workplace: temple });
    absentPriest(sim, temple);
    run(sim, 240);
    expect(coinsIn(sim, source)).toBe(held - FULL_UNITS);
    expect(coinsIn(sim, temple)).toBe(FULL_UNITS);
  });

  it('gathers one pool from every temple of the owner', () => {
    const sim = fresh();
    for (const at of [40, 80]) {
      const temple = houseAt(sim, RITE_TEMPLE, at, 60, 1);
      personAt(sim, PRIEST, at, { workplace: temple });
    }
    run(sim, 40);
    expect(graceIn(sim)).toBe(2 * RITES.gracePerUnit);
  });

  it('burns no unit past a full pool, however many temples burn at once', () => {
    const sim = fresh();
    const held = [40, 60, 80].map((at) => {
      const temple = houseAt(sim, RITE_TEMPLE, at, 60, FULL_UNITS);
      for (const beside of [0, 2, 4]) personAt(sim, PRIEST, at + beside, { workplace: temple });
      return temple;
    });
    run(sim, 90);
    expect(graceIn(sim)).toBe(RITES.graceMax);
    const left = held.reduce((sum, temple) => sum + coinsIn(sim, temple), 0);
    expect(left).toBe(held.length * FULL_UNITS - FULL_UNITS);
  });

  it('tells the owner once that a unit burnt covers a rite, and nothing of one a smaller seat came to cover', () => {
    const toldTo = (people: number): Rite[] => {
      const sim = fresh();
      const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 2);
      const crowd = Array.from({ length: people }, (_, i) => personAt(sim, WOODCUTTER, 20 + i * 2));
      personAt(sim, PRIEST, 60, { workplace: temple });
      const rites: Rite[] = [];
      const listen = (seconds: number): void => {
        for (let i = 0; i < seconds * TICKS_PER_SECOND; i++) {
          sim.step();
          for (const event of sim.events.current()) if (event.kind === 'riteReady') rites.push(event.rite);
        }
      };
      listen(60);
      expect(graceIn(sim)).toBe(2 * RITES.gracePerUnit);
      for (const e of crowd) sim.world.destroy(e);
      listen(5);
      return rites;
    };
    expect(toldTo(0)).toEqual(['divineCare', 'goldenAge']);
    // Eleven people pay for two steps of ten, which two units do not cover.
    expect(toldTo(10)).toEqual([]);
  });

  it('tells of a rite still at work only as it ends', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, FULL_UNITS);
    personAt(sim, PRIEST, 60, { workplace: temple });
    sim.step();
    setGrace(sim, RITES.goldenAge.graceAtTen);
    call(sim, 'goldenAge');
    sim.step();
    const endsAt = runningRite(sim.world, PLAYER, 'goldenAge', sim.tick)?.until ?? 0;
    const told: number[] = [];
    while (sim.tick < endsAt + 2 * TICKS_PER_SECOND) {
      sim.step();
      for (const event of sim.events.current())
        if (event.kind === 'riteReady' && event.rite === 'goldenAge') told.push(sim.tick);
    }
    expect(graceIn(sim)).toBe(RITES.graceMax);
    expect(told).toEqual([endsAt]);
  });

  it('wants a unit in one temple whatever the priests of another are burning, so no porter sleeps past it', () => {
    const sim = fresh();
    const [first, second] = [40, 80].map((at) => houseAt(sim, RITE_TEMPLE, at, 60, 0));
    if (first === undefined || second === undefined) throw new Error('no temples');
    const store = houseAt(sim, HEADQUARTERS_TYPE, 46, 60, 0);
    absentPriest(sim, first);
    personAt(sim, RITE_PORTER, 40, { workplace: first });
    setStockAmount(sim.world, second, RITE_COIN, 1);
    const burning = personAt(sim, PRIEST, 80, { workplace: second });
    sim.step();
    setGrace(sim, RITES.graceMax - RITES.gracePerUnit);
    run(sim, 3);
    setStockAmount(sim.world, store, RITE_COIN, 1);
    run(sim, 3);
    expect(sim.world.tryGet(burning, CurrentAtomic)?.effect.kind).toBe('burnForGrace');
    removeCurrentAtomic(sim.world, burning);
    expect(sim.checkInvariants()).toEqual([]);
  });

  it('has a priest who stops to chat between two units come out for it', () => {
    const sim = fresh();
    setNeedsEnabled(sim.world, true);
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, FULL_UNITS);
    const priest = personAt(sim, PRIEST, 60, { workplace: temple });
    while (sim.world.tryGet(priest, CurrentAtomic)?.effect.kind !== 'burnForGrace') sim.step();
    const { x, y } = sim.world.get(priest, Position);
    const door = nodeOfPosition(x, y);
    const friend = settlerAt(sim, { jobType: WOODCUTTER, position: positionOfNode(door.hx + 1, door.hy) });
    sim.world.add(friend, Owner, { player: PLAYER });
    sim.world.mut(priest, SettlerNeeds).enjoyment = fx.div(fx.fromInt(6), fx.fromInt(10));
    while (!sim.world.has(priest, Chat) && sim.tick < 100 * TICKS_PER_SECOND) sim.step();
    expect(sim.world.has(priest, Chat)).toBe(true);
    expect(sim.world.has(priest, Resting)).toBe(false);
  });

  it('keeps its units from every other carrier', () => {
    const sim = fresh();
    const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 5);
    expect(mayFetchGoodFrom(sim.world, ctxOf(sim), temple, RITE_COIN)).toBe(false);
  });

  it('gives a nation without rites neither the shelf nor the grace', () => {
    const shelfOf = (held: boolean): readonly [number, boolean] => {
      const sim = fresh(riteContent(held));
      const temple = houseAt(sim, RITE_TEMPLE, 60, 60, 0);
      run(sim, 1);
      expect(sim.world.has(temple, TempleRites)).toBe(held);
      return [
        stockCapacity(sim.world, ctxOf(sim), temple, RITE_COIN),
        seatGraceOf(sim.world, PLAYER) !== undefined,
      ];
    };
    expect(shelfOf(true)).toEqual([COIN_SHELF, true]);
    expect(shelfOf(false)).toEqual([0, false]);
  });
});

describe('callRite - a rite works for its owner everywhere', () => {
  it('saves each soldier of the owner from one deadly blow, and nobody else', () => {
    const sim = fresh();
    const temple = gracedTemple(sim);
    const soldier = personAt(sim, SOLDIER, 100);
    const civilian = personAt(sim, WOODCUTTER, 102);
    const rival = personAt(sim, SOLDIER, 20, { player: RIVAL });
    call(sim, 'divineCare');
    sim.step();
    expect(sim.events.current()).toContainEqual({
      kind: 'riteCalled',
      player: PLAYER,
      rite: 'divineCare',
      temples: [temple],
    });
    expect(sim.world.has(civilian, DivineCare)).toBe(false);
    expect(sim.world.has(rival, DivineCare)).toBe(false);

    const hitpoints = (): number => sim.world.get(soldier, Health).hitpoints;
    takeHitpoints(sim.world, ctxOf(sim), soldier, HUMAN_HITPOINTS * 3, 'combat');
    expect(hitpoints()).toBe((HUMAN_HITPOINTS * RITES.divineCare.leftPct) / 100);
    takeHitpoints(sim.world, ctxOf(sim), soldier, HUMAN_HITPOINTS, 'combat');
    expect(hitpoints()).toBe(0);
  });

  it('spends the care on no wound but one of combat', () => {
    const sim = fresh();
    gracedTemple(sim);
    const soldier = personAt(sim, SOLDIER, 100);
    call(sim, 'divineCare');
    sim.step();
    takeHitpoints(sim.world, ctxOf(sim), soldier, HUMAN_HITPOINTS);
    expect(sim.world.get(soldier, Health).hitpoints).toBe(0);
    expect(sim.world.has(soldier, DivineCare)).toBe(true);
  });

  it('lets no poison finish the man it saved, neither the one in him nor that of the blow', () => {
    const sim = fresh();
    gracedTemple(sim);
    const poisoned = personAt(sim, SOLDIER, 100);
    const struck = personAt(sim, SOLDIER, 104);
    const rival = personAt(sim, SOLDIER, 20, { player: RIVAL });
    call(sim, 'divineCare');
    sim.step();
    const deadly = HUMAN_HITPOINTS * 2;
    const dose = { damagePct: 50, seconds: 4, healingPct: 50 };
    poison(sim.world, poisoned, deadly, { ...dose, seconds: 1 }, null, RIVAL);
    const shot = { damage: deadly, side: RIVAL, poison: dose };
    resolveCombatHit(sim.world, ctxOf(sim), rival, struck, shot, [], 'projectile');
    run(sim, 2 * dose.seconds);
    for (const e of [poisoned, struck]) {
      expect(sim.world.has(e, DivineCare)).toBe(false);
      expect(sim.world.has(e, Poison)).toBe(false);
      expect(sim.world.get(e, Health).hitpoints).toBeGreaterThan(0);
    }
  });

  it('ends the care when its time is up', () => {
    const sim = fresh();
    gracedTemple(sim);
    const soldier = personAt(sim, SOLDIER, 100);
    call(sim, 'divineCare');
    run(sim, RITES.divineCare.seconds - 1);
    expect(sim.world.has(soldier, DivineCare)).toBe(true);
    run(sim, 2);
    expect(sim.world.has(soldier, DivineCare)).toBe(false);
  });

  it('adds the golden age to every good but the one it burns, for its time', () => {
    const sim = fresh();
    gracedTemple(sim);
    const tenths = (player: number, good: number): number =>
      goldenAgeTenths(sim.world, ctxOf(sim), player, good);
    call(sim, 'goldenAge');
    sim.step();
    expect(tenths(PLAYER, RITE_OIL)).toBe(RITES.goldenAge.bonusTenths);
    expect(tenths(PLAYER, RITE_COIN)).toBe(0);
    expect(tenths(RIVAL, RITE_OIL)).toBe(0);
    run(sim, RITES.goldenAge.seconds);
    expect(tenths(PLAYER, RITE_OIL)).toBe(0);
  });

  it('takes its cost, and is refused short of it, while it still works, and without a temple', () => {
    const sim = fresh();
    const temple = gracedTemple(sim, RITES.goldenAge.graceAtTen - 1);
    const works = (): boolean => runningRite(sim.world, PLAYER, 'goldenAge', sim.tick) !== undefined;
    call(sim, 'goldenAge');
    sim.step();
    expect(works()).toBe(false);

    setGrace(sim, RITES.graceMax);
    call(sim, 'goldenAge');
    call(sim, 'goldenAge');
    sim.step();
    expect(works()).toBe(true);
    expect(graceIn(sim)).toBe(RITES.graceMax - RITES.goldenAge.graceAtTen);

    sim.world.destroy(temple);
    setGrace(sim, RITES.graceMax);
    run(sim, RITES.goldenAge.seconds);
    call(sim, 'goldenAge');
    sim.step();
    expect(works()).toBe(false);
    expect(graceIn(sim)).toBe(RITES.graceMax);
  });

  it('asks more of a seat that has grown', () => {
    const sim = fresh();
    gracedTemple(sim, RITES.divineCare.graceAtTen);
    for (let i = 0; i < 20; i++) personAt(sim, WOODCUTTER, 20 + i * 2);
    run(sim, 1);
    expect(seatGraceOf(sim.world, PLAYER)?.costs.divineCare).toBe(
      riteCost(RITES.divineCare.graceAtTen, RITES.graceMax, 20),
    );
    call(sim, 'divineCare');
    sim.step();
    expect(graceIn(sim)).toBe(RITES.divineCare.graceAtTen);
  });
});
