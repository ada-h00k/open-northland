import type { ContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  AiControl,
  type ComputerDifficulty,
  computerModuleEnables,
  Hiding,
  Settler,
  setDiplomacyStance,
  Vehicle,
} from '../../../../../src/components/index.js';
import { CommandQueue } from '../../../../../src/core/command-queue.js';
import { PersonalNames } from '../../../../../src/core/personal-names.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import { EventBuffer, playerCommand, Rng, Simulation } from '../../../../../src/index.js';
import { catapultAimOrders } from '../../../../../src/systems/computer-player/military/tactics/catapult-aim.js';
import type { SystemContext } from '../../../../../src/systems/context.js';
import { boardRider, createVehicle } from '../../../../../src/systems/vehicles/index.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { CATAPULT, withCatapult } from '../../../../fixtures/content/catapult.js';
import { hide } from '../../../../fixtures/hiding.js';
import { grassNodeMap } from '../../../../fixtures/terrain.js';

/** Where a seat that aims its catapults by hand puts their stones. */

const VIKING = 1;
const SEAT = 2;
const FOE = 3;
const ALLY = 4;
const FIST = 31;
const SPEARMAN = 32;
const BOWMAN = 40;
const CONTENT: ContentSet = withCatapult(aiContent(), [FIST, SPEARMAN, BOWMAN]);

interface At {
  readonly x: number;
  readonly y: number;
}

/** The catapult's spot, and two inside its band of 8 to 26 map points, the first the nearer. */
const YARD: At = { x: 40, y: 40 };
const NEAR: At = { x: 54, y: 40 };
const FAR: At = { x: 60, y: 46 };
/** Steps from a node to four of the six a stone on it strikes too. */
const BESIDE: readonly At[] = [
  { x: 0, y: 0 },
  { x: -1, y: 0 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
];

function ctxOf(sim: Simulation): SystemContext {
  return {
    content: CONTENT,
    rng: new Rng(1),
    names: new PersonalNames(1, []),
    tick: sim.tick,
    events: new EventBuffer(),
    commands: new CommandQueue(),
    ...(sim.terrain !== undefined ? { terrain: sim.terrain } : {}),
  };
}

function field(difficulty: ComputerDifficulty = 'hard'): Simulation {
  const sim = new Simulation({ seed: 1, content: CONTENT, map: grassNodeMap(128, 96) });
  sim.world.add(sim.world.create(), AiControl, {
    player: SEAT,
    computerEnabled: false,
    modules: computerModuleEnables(),
    mapAiEnabled: false,
    difficulty,
  });
  return sim;
}

function spawn(sim: Simulation, spots: readonly At[], jobType: number, owner: number): Entity[] {
  const before = new Set(sim.world.query(Settler));
  for (const { x, y } of spots)
    sim.enqueueSetup({ kind: 'spawnSettler', jobType, x, y, tribe: VIKING, owner });
  sim.step();
  return [...sim.world.query(Settler)].filter((e) => !before.has(e));
}

/** `count` men on `at` and the nodes a stone on it strikes too, the one on `at` first. */
function group(sim: Simulation, at: At, count: number, jobType = BOWMAN, owner = FOE): Entity[] {
  const spots = BESIDE.slice(0, count).map((step) => ({ x: at.x + step.x, y: at.y + step.y }));
  return spawn(sim, spots, jobType, owner);
}

/** A catapult of the seat's at `at` with its driver aboard. */
function catapult(sim: Simulation, at: At): Entity {
  const vehicle = createVehicle(sim.world, ctxOf(sim), {
    vehicleType: CATAPULT,
    ...at,
    tribe: VIKING,
    owner: SEAT,
  });
  const [driver] = spawn(sim, [{ x: at.x, y: at.y + 4 }], FIST, SEAT);
  if (vehicle === null || driver === undefined) throw new Error('setup: no crewed catapult');
  sim.enqueue(playerCommand(SEAT, { kind: 'attachToVehicle', entity: driver, vehicle }));
  sim.step();
  boardRider(sim.world, driver, vehicle);
  return vehicle;
}

/** The man each catapult is clicked on now. */
function clicks(sim: Simulation): Map<Entity, Entity> {
  if (sim.terrain === undefined) throw new Error('setup: no terrain');
  const on = new Map<Entity, Entity>();
  for (const command of catapultAimOrders(sim.world, ctxOf(sim), sim.terrain, SEAT, [])) {
    if (command.kind === 'attackWithVehicle' && command.target.kind === 'entity')
      on.set(command.vehicle, command.target.entity);
  }
  return on;
}

describe('catapults aimed by hand', () => {
  it('go for the thick of the archers past a lone one nearer by', () => {
    const sim = field();
    const vehicle = catapult(sim, YARD);
    group(sim, NEAR, 1);
    const [middle] = group(sim, FAR, BESIDE.length);
    expect(clicks(sim)).toEqual(new Map([[vehicle, middle]]));
  });

  it('share two groups out between them', () => {
    const sim = field();
    const vehicles = [catapult(sim, YARD), catapult(sim, { x: YARD.x, y: YARD.y + 12 })];
    const targets = [...group(sim, NEAR, BESIDE.length), ...group(sim, FAR, BESIDE.length)];
    const on = clicks(sim);
    const groups = vehicles.map((v) => Math.floor(targets.indexOf(on.get(v) as Entity) / BESIDE.length));
    expect(groups.sort()).toEqual([0, 1]);
  });

  it('see nobody who hides, and no order turns one from its way onto him', () => {
    const sim = field();
    const vehicle = catapult(sim, YARD);
    const archers = group(sim, FAR, BESIDE.length);
    const [middle] = archers;
    if (middle === undefined) throw new Error('setup: no archers');
    const aim = { kind: 'attackWithVehicle', vehicle, target: { kind: 'entity', entity: middle } } as const;
    for (const e of archers) hide(sim.world, e, FOE);
    expect(clicks(sim).size).toBe(0);
    sim.enqueue(playerCommand(SEAT, aim));
    sim.step();
    expect(sim.world.get(vehicle, Vehicle).attack).toBeNull();
    for (const e of archers) sim.world.remove(e, Hiding);
    sim.enqueue(playerCommand(SEAT, aim));
    sim.step();
    expect(sim.world.get(vehicle, Vehicle).attack?.target).toEqual(aim.target);
  });

  it('spare a group a man of their own or of an ally stands among', () => {
    for (const owner of [SEAT, ALLY]) {
      const sim = field();
      setDiplomacyStance(sim.world, SEAT, ALLY, 'friend');
      catapult(sim, YARD);
      group(sim, FAR, 2);
      spawn(sim, [{ x: FAR.x, y: FAR.y + 1 }], SPEARMAN, owner);
      expect(clicks(sim).size).toBe(0);
    }
  });

  it('are left to a target already clicked, and to themselves below the hard level', () => {
    const aimed = field();
    const vehicle = catapult(aimed, YARD);
    const [middle] = group(aimed, FAR, BESIDE.length);
    if (middle === undefined) throw new Error('setup: no archer');
    aimed.world.mut(vehicle, Vehicle).attack = { target: { kind: 'entity', entity: middle }, ordered: true };
    expect(clicks(aimed).size).toBe(0);
    const medium = field('medium');
    catapult(medium, YARD);
    group(medium, FAR, BESIDE.length);
    expect(clicks(medium).size).toBe(0);
  });
});
