import type { ContentSet, SandstormPower } from '@open-northland/data';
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
import { standingHouse } from '../../fixtures/buildings.js';
import { testContent } from '../../fixtures/content.js';
import { grassNodeMap } from '../../fixtures/terrain.js';

const VIKING = 1;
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
  driftPoints: 0,
  ownLossPct: 50,
};
const FULL_PACE = 100;
/** What the storm leaves its caller's own men of their paces: they lose half of what the others do. */
const OWN_PACE = { walk: 75, attack: 70 } as const;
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

function fresh(power = POWER): Simulation {
  return new Simulation({ seed: 1, content: stormContent(power), map: MAP });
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

function person(sim: Simulation, hx: number, player: number, jobType = SOLDIER, row = ROW): Entity {
  const e = sim.world.create();
  const sated = fx.fromInt(0);
  sim.world.add(e, Position, positionOfNode(hx, row));
  addPerson(sim.world, e, {
    tribe: VIKING,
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

/** How far the drifting storm goes: its core comes over who stood just out of its reach. */
const DRIFT = 10;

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

it('names the seats a drifting storm comes over only on its way or at its end', () => {
  const drift = 2 * POWER.radius;
  const sim = fresh({ ...POWER, driftPoints: drift });
  const house = chargedHouse(sim);
  person(sim, CENTRE, CALLER);
  // Five rows off the middle of the way, past the reach of a storm at either end of it.
  person(sim, CENTRE + drift / 2, RIVAL, SOLDIER, ROW + 5);
  person(sim, EDGE + drift - 1, BYSTANDER);
  call(sim, house);
  const called = sim.events.current().filter((event) => event.kind === 'sandstormCalled');
  expect(called).toEqual([expect.objectContaining({ seats: [CALLER, RIVAL, BYSTANDER] })]);
});

describe('a sandstorm', () => {
  it('slows every fighter under it, its caller’s own less, and nobody else', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    const own = person(sim, CENTRE, CALLER);
    const rival = person(sim, CENTRE + 2, RIVAL);
    const outside = person(sim, EDGE + 4, RIVAL);
    const civilian = person(sim, CENTRE - 2, RIVAL, WOODCUTTER);
    raise(sim, house);
    expect(actionPacePct(sim.world, rival, 'walk')).toBe(POWER.walkPacePct);
    expect(actionPacePct(sim.world, rival, 'attack')).toBe(POWER.attackPacePct);
    expect(actionPacePct(sim.world, own, 'walk')).toBe(OWN_PACE.walk);
    expect(actionPacePct(sim.world, own, 'attack')).toBe(OWN_PACE.attack);
    for (const e of [own, rival]) expect(actionPacePct(sim.world, e, 'work')).toBe(FULL_PACE);
    for (const e of [outside, civilian]) expect(actionPacePct(sim.world, e, 'walk')).toBe(FULL_PACE);
  });

  it('takes less and less of the pace from its core out to its edge', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    const row = Array.from({ length: POWER.radius + 2 }, (_, step) => person(sim, CENTRE + step, RIVAL));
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

  it('drifts away from its house while it blows, over those ahead and off those behind', () => {
    const sim = fresh({ ...POWER, driftPoints: DRIFT });
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    const behind = person(sim, CENTRE - POWER.radius, RIVAL);
    const ahead = person(sim, CENTRE + POWER.radius + 2, RIVAL);
    raise(sim, house);
    expect(sim.world.has(behind, SandBlown)).toBe(true);
    sim.run((POWER.seconds - 1) * TICKS_PER_SECOND);
    expect(sim.world.has(behind, SandBlown)).toBe(false);
    expect(actionPacePct(sim.world, ahead, 'walk')).toBe(POWER.walkPacePct);
  });

  it('blows on through a save, and the charge its house gathers with it', () => {
    const sim = fresh();
    const house = chargedHouse(sim);
    person(sim, CENTRE, CALLER);
    person(sim, CENTRE + 2, RIVAL);
    raise(sim, house);
    sim.world.add(house, StormCharge, { amount: 1 });
    sim.run(TICKS_PER_SECOND);
    const saved = serializeSaveGame(exportSaveGame(sim, {}));
    const restored = restoreSimulation(parseSaveGame(JSON.parse(saved)), {
      content: stormContent(),
      map: MAP,
    });
    const past = POWER.seconds * TICKS_PER_SECOND;
    for (const run of [sim, restored]) run.run(past);
    expect(storms(restored)).toHaveLength(0);
    expect(restored.hashState()).toBe(sim.hashState());
  });
});
