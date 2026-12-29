import { type ContentSet, hexDistanceBetween, type SandstormPower } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  actionPacePct,
  addPerson,
  Building,
  Health,
  Owner,
  Position,
  SandBlown,
  Sandstorm,
  Stockpile,
  StormCharge,
  UnderConstruction,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import {
  exportSaveGame,
  fx,
  ONE,
  parseSaveGame,
  playerCommand,
  restoreSimulation,
  Simulation,
  serializeSaveGame,
  TICKS_PER_SECOND,
} from '../../../src/index.js';
import { positionOfNode } from '../../../src/nav/halfcell.js';
import { stormCentreAt } from '../../../src/systems/conflict/storm-hold.js';
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

/** The nation of the house that calls the storms, and another. */
const VIKING = 1;
const FRANK = 2;
const WOODCUTTER = 1;
const SOLDIER = 31;
const SAWMILL = 2;
const PLANK = 2;
const CALLER = 0;
const RIVAL = 1;
const BYSTANDER = 2;
const ROW = 2;
const POWER: SandstormPower = {
  chargeGood: PLANK,
  chargeFull: 10,
  radius: 12,
  coreRadius: 7,
  callRadius: 4,
  gatherSeconds: 2,
  seconds: 5,
  walkPacePct: 50,
  attackPacePct: 40,
  shotLossPct: 100,
  kin: { walkPacePct: 80, attackPacePct: 70, shotLossPct: 20 },
  wanderRadius: 0,
  wanderPace: 120,
};
const FULL_PACE = 100;
/** The storm's centre, the edge of its reach on the row, and how far off its caller's fighter may stand. */
const CENTRE = 40;
const EDGE = CENTRE + POWER.radius;
const CALL_EDGE = CENTRE + POWER.callRadius;
const MAP = grassNodeMap(128, 8);

function stormContent(power = POWER): ContentSet {
  const base = testContent();
  return {
    ...base,
    buildings: base.buildings.map((b) => (b.typeId === SAWMILL ? { ...b, sandstorm: power } : b)),
  };
}

function fresh(power = POWER, map = MAP): Simulation {
  return new Simulation({ seed: 1, content: stormContent(power), map });
}

function chargedHouse(sim: Simulation, amount = POWER.chargeFull): Entity {
  const e = sim.world.create();
  sim.world.add(e, Building, { ...standingHouse(sim.content, SAWMILL, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Position, positionOfNode(4, ROW));
  sim.world.add(e, Stockpile, { amounts: new Map() });
  sim.world.add(e, Owner, { player: CALLER });
  if (amount > 0) sim.world.add(e, StormCharge, { amount });
  return e;
}

function person(sim: Simulation, hx: number, player: number, jobType = SOLDIER, tribe = FRANK): Entity {
  const e = sim.world.create();
  const sated = fx.fromInt(0);
  sim.world.add(e, Position, positionOfNode(hx, ROW));
  addPerson(sim.world, e, {
    tribe,
    jobType,
    hunger: sated,
    fatigue: sated,
    piety: sated,
    enjoyment: sated,
  });
  sim.world.add(e, Owner, { player });
  sim.world.add(e, Health, { hitpoints: 1000, max: 1000 });
  return e;
}

function call(sim: Simulation, building: Entity, x = CENTRE, player = CALLER): void {
  sim.enqueue(playerCommand(player, { kind: 'callSandstorm', building, x, y: ROW }));
  sim.step();
}

/** The storm looks who stands in it twice a second, so its grip is felt within this many ticks. */
const FELT_TICKS = TICKS_PER_SECOND / 2;

/** Call the storm and let it gather to its full strength. */
function raise(sim: Simulation, building: Entity): void {
  call(sim, building);
  sim.run(POWER.gatherSeconds * TICKS_PER_SECOND + FELT_TICKS);
}

const storms = (sim: Simulation): Entity[] => [...sim.world.query(Sandstorm)];

describe('callSandstorm', () => {
  it('spends a full charge on a storm where a fighter of the seat stands', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    person(sim, CALL_EDGE, CALLER);
    call(sim, house);
    expect(storms(sim)).toHaveLength(1);
    expect(sim.world.has(house, StormCharge)).toBe(false);
    call(sim, house);
    expect(storms(sim)).toHaveLength(1);
  });

  it.each([
    [
      'a charge one unit short',
      (sim: Simulation) => chargedHouse(sim, POWER.chargeFull - 1),
      SOLDIER,
      CENTRE,
    ],
    ['a fighter one point too far off', (sim: Simulation) => chargedHouse(sim), SOLDIER, CALL_EDGE + 1],
    ['a civilian alone nearby', (sim: Simulation) => chargedHouse(sim), WOODCUTTER, CENTRE],
  ])('is refused with %s', (_, houseOf, job, hx) => {
    const sim = fresh();
    const house = houseOf(sim);
    const held = sim.world.get(house, StormCharge).amount;
    person(sim, hx, CALLER, job);
    person(sim, CENTRE, RIVAL);
    call(sim, house);
    expect(storms(sim)).toHaveLength(0);
    expect(sim.world.get(house, StormCharge).amount).toBe(held);
  });

  it('is refused to another seat and to a house still going up', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    person(sim, CENTRE, RIVAL);
    call(sim, house, CENTRE, RIVAL);
    expect(storms(sim)).toHaveLength(0);
    sim.world.add(house, UnderConstruction, { delivered: new Map(), progress: fx.fromInt(0) } as never);
    call(sim, house);
    expect(storms(sim)).toHaveLength(0);
  });

  it('names the caller and every seat with a fighter under the storm', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    person(sim, CENTRE + 2, RIVAL);
    person(sim, EDGE + 4, BYSTANDER);
    sim.enqueue(playerCommand(CALLER, { kind: 'callSandstorm', building: house, x: CENTRE, y: ROW }));
    sim.step();
    const called = sim.events.current().filter((event) => event.kind === 'sandstormCalled');
    expect(called).toEqual([
      expect.objectContaining({ player: CALLER, at: { hx: CENTRE, hy: ROW }, seats: [CALLER, RIVAL] }),
    ]);
  });
});

it('names a seat its storm may yet wander over', () => {
  const sim = fresh({ ...POWER, wanderRadius: 10 });
  const house = chargedHouse(sim);
  person(sim, CENTRE, CALLER);
  person(sim, EDGE + 10, RIVAL);
  person(sim, EDGE + 11, BYSTANDER);
  call(sim, house);
  const called = sim.events.current().filter((event) => event.kind === 'sandstormCalled');
  expect(called).toEqual([expect.objectContaining({ seats: [CALLER, RIVAL] })]);
});

describe('a sandstorm', () => {
  it('holds the fighters of the nation that called it by their own grip, whoever they fight for', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const kin = [CALLER, RIVAL].map((player) => person(sim, CENTRE, player, SOLDIER, VIKING));
    raise(sim, house);
    for (const e of kin) {
      expect(actionPacePct(sim.world, e, 'walk')).toBe(POWER.kin.walkPacePct);
      expect(actionPacePct(sim.world, e, 'attack')).toBe(POWER.kin.attackPacePct);
      expect(sim.world.get(e, SandBlown).shotLossPct).toBe(POWER.kin.shotLossPct);
    }
  });

  it('wanders at random within its radius of the spot it was called on, at its pace', () => {
    const wanderRadius = 20;
    const seconds = 60;
    const wayOf = (seed: number) => {
      const power = { ...POWER, wanderRadius, seconds };
      const sim = new Simulation({ seed, content: stormContent(power), map: grassNodeMap(128, 64) });
      person(sim, CENTRE, CALLER);
      call(sim, chargedHouse(sim));
      sim.run(POWER.gatherSeconds * TICKS_PER_SECOND);
      const way: { hx: number; hy: number }[] = [];
      for (let second = 0; second < seconds; second++) {
        const storm = sim.world.get(storms(sim)[0] as Entity, Sandstorm);
        way.push(stormCentreAt(storm, sim.tick));
        sim.run(TICKS_PER_SECOND);
      }
      return way;
    };
    const way = wayOf(1);
    const off = way.map(({ hx, hy }) => hexDistanceBetween(hx, hy, CENTRE, ROW));
    const steps = way.slice(1).map((to, i) => {
      const from = way[i] ?? to;
      return hexDistanceBetween(from.hx, from.hy, to.hx, to.hy);
    });
    expect(Math.max(...off)).toBeLessThanOrEqual(wanderRadius);
    expect(Math.max(...off)).toBeGreaterThan(wanderRadius / 2);
    // Two points a second, and a point more where the row's half column rounds.
    expect(Math.max(...steps)).toBeLessThanOrEqual(POWER.wanderPace / 60 + 1);
    expect(steps.reduce((sum, step) => sum + step, 0)).toBeGreaterThan(seconds);
    expect(wayOf(1)).toEqual(way);
    expect(wayOf(2)).not.toEqual(way);
  });

  it('slows every fighter under it, whatever his side, and nobody else', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const own = person(sim, CENTRE, CALLER);
    const rival = person(sim, CENTRE + 2, RIVAL);
    const outside = person(sim, EDGE + 4, RIVAL);
    const civilian = person(sim, CENTRE - 2, RIVAL, WOODCUTTER);
    raise(sim, house);
    for (const e of [own, rival]) {
      expect(actionPacePct(sim.world, e, 'walk')).toBe(POWER.walkPacePct);
      expect(actionPacePct(sim.world, e, 'attack')).toBe(POWER.attackPacePct);
      expect(actionPacePct(sim.world, e, 'work')).toBe(FULL_PACE);
    }
    for (const e of [outside, civilian]) expect(actionPacePct(sim.world, e, 'walk')).toBe(FULL_PACE);
  });

  it('takes less and less of the pace from its core out to its edge', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const row = Array.from({ length: POWER.radius + 2 }, (_, step) => person(sim, CENTRE + step, CALLER));
    raise(sim, house);
    const paces = row.map((e) => actionPacePct(sim.world, e, 'walk'));
    expect(new Set(paces.slice(0, POWER.coreRadius + 1))).toEqual(new Set([POWER.walkPacePct]));
    const fading = paces.slice(POWER.coreRadius);
    expect(fading).toEqual([...fading].sort((a, b) => a - b));
    expect(new Set(fading).size).toBe(fading.length);
    expect(paces[POWER.radius]).toBeLessThan(FULL_PACE);
    expect(paces[POWER.radius + 1]).toBe(FULL_PACE);
  });

  it('grips harder and harder while it gathers', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const caught = person(sim, CENTRE, RIVAL);
    person(sim, CENTRE, CALLER);
    call(sim, house);
    expect(actionPacePct(sim.world, caught, 'walk')).toBe(FULL_PACE);
    sim.run(POWER.gatherSeconds * (TICKS_PER_SECOND / 2));
    const halfway = actionPacePct(sim.world, caught, 'walk');
    expect(halfway).toBeLessThan(FULL_PACE);
    expect(FULL_PACE - halfway).toBeLessThan((FULL_PACE - POWER.walkPacePct) / 2);
    sim.run(POWER.gatherSeconds * (TICKS_PER_SECOND / 2) + FELT_TICKS);
    expect(actionPacePct(sim.world, caught, 'walk')).toBe(POWER.walkPacePct);
  });

  it('lets go of one who leaves it, and of everyone when it ends', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const leaver = person(sim, CENTRE, CALLER);
    const stayer = person(sim, CENTRE + 2, CALLER);
    raise(sim, house);
    Object.assign(sim.world.mut(leaver, Position), positionOfNode(EDGE + 6, ROW));
    sim.run(TICKS_PER_SECOND);
    expect(sim.world.has(leaver, SandBlown)).toBe(false);
    expect(sim.world.has(stayer, SandBlown)).toBe(true);
    sim.run(POWER.seconds * TICKS_PER_SECOND);
    expect(storms(sim)).toHaveLength(0);
    expect(sim.world.has(stayer, SandBlown)).toBe(false);
  });

  it('blows on through a save, and the charge its house gathers with it', () => {
    const wandering = { ...POWER, wanderRadius: 6 };
    const sim = fresh(wandering);
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    person(sim, CENTRE + 2, RIVAL);
    raise(sim, house);
    sim.world.add(house, StormCharge, { amount: 1 });
    sim.run(TICKS_PER_SECOND);
    const saved = serializeSaveGame(exportSaveGame(sim, {}));
    const restored = restoreSimulation(parseSaveGame(JSON.parse(saved)), {
      content: stormContent(wandering),
      map: MAP,
    });
    const past = POWER.seconds * TICKS_PER_SECOND;
    for (const run of [sim, restored]) run.run(past);
    expect(storms(restored)).toHaveLength(0);
    expect(restored.hashState()).toBe(sim.hashState());
  });
});
