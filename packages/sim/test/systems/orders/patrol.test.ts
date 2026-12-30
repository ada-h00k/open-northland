import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  Engagement,
  Health,
  LostWay,
  MealBreak,
  MealBreakRetry,
  ORDER_QUEUE_LIMIT,
  OrderQueue,
  ownerOf,
  PlayerOrder,
  Position,
  RouteMarch,
  SettlerNeeds,
  setMissionBehaviour,
} from '../../../src/components/index.js';
import type { PlayerCommand } from '../../../src/core/commands/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { ONE, playerCommand, Simulation } from '../../../src/index.js';
import { type HalfCellNode, nodeOfPosition, positionOfNode } from '../../../src/nav/halfcell.js';
import { commandSystem } from '../../../src/systems/command/index.js';
import { missionObjects } from '../../../src/systems/missions/index.js';
import { PATROL_POINT_LIMIT } from '../../../src/systems/orders/route-march.js';
import { aiContent } from '../../fixtures/ai-content.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { grassNodeMap, waterColumnMap } from '../../fixtures/terrain.js';
import { fighterAt } from '../conflict/engagement/support.js';
import { firingMission, runLoadPass, SOLDIER, scriptedSim, spawn } from '../missions/support.js';

const HUMAN_PLAYER = 0;
const RIVAL = 1;
/** The mission fixture's player and the script id of its man. */
const OLD_OWNER = 2;
const GUARD = 77;
const VIKING = 1;
const WOODCUTTER = 1;
/** The armed fighter class of the computer player's fixture content. */
const SPEARMAN = 32;
const ATTACK_ATOMIC = 81;
const SWING_TICKS = 5;
const MAP = { width: 80, height: 40 };
const POST = { hx: 10, hy: 10 };
const GATE = { hx: 40, hy: 10 };
const FORD = { hx: 40, hy: 30 };
/** Points nearer each other than a scripted march's reach of its points. */
const NEARBY = { hx: 14, hy: 10 };
/** Long enough to walk the longest leg here several times over. */
const WALK_BUDGET = 3000;

function freshSim(map = grassNodeMap(MAP.width, MAP.height)): Simulation {
  return new Simulation({ seed: 1, content: testContent(), map });
}

function soldier(sim: Simulation, at: HalfCellNode = POST, owner = HUMAN_PLAYER, job = SOLDIER): Entity {
  const e = fighterAt(sim, 0, 0, VIKING, job, { owner });
  sim.world.add(e, Position, positionOfNode(at.hx, at.hy));
  return e;
}

function nodeOf(sim: Simulation, e: Entity): HalfCellNode {
  const at = sim.world.get(e, Position);
  return nodeOfPosition(at.x, at.y);
}

function patrol(entity: Entity, to: HalfCellNode, queued = false): PlayerCommand {
  return {
    kind: 'attackMoveUnit',
    entity,
    x: to.hx,
    y: to.hy,
    patrol: true,
    ...(queued ? { queued } : {}),
  };
}

/** Put the fighter in the middle of a blow no order cuts short. */
function swing(sim: Simulation, e: Entity): void {
  addCurrentAtomic(sim.world, e, {
    atomicId: ATTACK_ATOMIC,
    duration: SWING_TICKS,
    effect: { kind: 'idle' },
    targetEntity: null,
    targetTile: null,
  });
}

function order(sim: Simulation, command: PlayerCommand): void {
  sim.enqueue(playerCommand(HUMAN_PLAYER, command));
  sim.step();
}

/** The points of `among` the unit steps on, in turn, until it stepped on `count` of them. */
function visits(sim: Simulation, e: Entity, among: readonly HalfCellNode[], count: number): HalfCellNode[] {
  const seen: HalfCellNode[] = [];
  for (let tick = 0; tick < WALK_BUDGET && seen.length < count; tick++) {
    sim.step();
    const at = nodeOf(sim, e);
    const point = among.find(({ hx, hy }) => hx === at.hx && hy === at.hy);
    if (point !== undefined && seen.at(-1) !== point) seen.push(point);
  }
  return seen;
}

describe('a patrol', () => {
  it('marches between the stand and the ordered point, each leg out to its end', () => {
    for (const far of [GATE, NEARBY]) {
      const sim = freshSim();
      const e = soldier(sim);
      order(sim, patrol(e, far));
      expect(sim.world.get(e, PlayerOrder).attackMove).toBeDefined();
      expect(visits(sim, e, [POST, far], 4).slice(-3)).toEqual([far, POST, far]);
    }
  });

  it('takes each point queued behind it onto the round, walked in a circle, up to the limit', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    order(sim, patrol(e, FORD, true));
    expect(sim.world.has(e, OrderQueue)).toBe(false);
    expect(visits(sim, e, [POST, GATE, FORD], 6).slice(-5)).toEqual([GATE, FORD, POST, GATE, FORD]);
    order(sim, patrol(e, FORD, true)); // the round ends there already
    expect(sim.world.get(e, RouteMarch).points).toHaveLength(3);
    for (let i = 0; i < PATROL_POINT_LIMIT; i++) order(sim, patrol(e, i % 2 === 0 ? GATE : FORD, true));
    expect(sim.world.get(e, RouteMarch).points).toHaveLength(PATROL_POINT_LIMIT);
  });

  it('goes round from the way back too, and through a last point set on the first', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    visits(sim, e, [GATE], 1);
    for (let tick = 0; tick < SWING_TICKS; tick++) sim.step(); // on the way back
    order(sim, patrol(e, FORD, true));
    order(sim, patrol(e, POST, true));
    expect(visits(sim, e, [POST, GATE, FORD], 6).slice(-5)).toEqual([POST, GATE, FORD, POST, GATE]);
  });

  it('starts from where a queued walk ends, and joins the patrol points queued after it', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, { kind: 'moveUnit', entity: e, x: NEARBY.hx, y: NEARBY.hy });
    const queued = Array.from({ length: ORDER_QUEUE_LIMIT }, (_, i) => (i % 2 === 0 ? GATE : FORD));
    for (const point of queued) sim.enqueue(playerCommand(HUMAN_PLAYER, patrol(e, point, true)));
    for (let tick = 0; tick < WALK_BUDGET && !sim.world.has(e, RouteMarch); tick++) sim.step();
    expect(sim.world.get(e, RouteMarch).points).toEqual([NEARBY, ...queued]);
    expect(sim.world.has(e, OrderQueue)).toBe(false);
  });

  it('fights an enemy it meets and marches on after', () => {
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(MAP.width, MAP.height) });
    const e = soldier(sim, POST, HUMAN_PLAYER, SPEARMAN);
    const enemy = soldier(sim, { hx: 26, hy: 10 }, RIVAL, SPEARMAN);
    order(sim, patrol(e, GATE));
    for (let tick = 0; tick < WALK_BUDGET && !sim.world.has(e, Engagement); tick++) sim.step();
    expect(sim.world.has(e, RouteMarch)).toBe(true);
    sim.world.mut(enemy, Health).hitpoints = 0;
    expect(visits(sim, e, [POST, GATE], 3).slice(-2)).toEqual([GATE, POST]);
  });

  it('breaks off for a meal on the way and takes the round up again', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    sim.run(20);
    sim.world.mut(e, SettlerNeeds).hunger = ONE;
    let broke = false;
    for (let tick = 0; tick < WALK_BUDGET && !broke; tick++) {
      sim.step();
      // A break that finds no meal is put off within its tick.
      broke = sim.world.has(e, MealBreak) || sim.world.has(e, MealBreakRetry);
    }
    expect(broke).toBe(true);
    expect(nodeOf(sim, e).hx).toBeLessThan(GATE.hx);
    expect(visits(sim, e, [POST, GATE], 2)).toEqual([GATE, POST]);
  });

  it('waits for a blow under way and then sets out, with the points and orders queued meanwhile', () => {
    const sim = freshSim();
    const e = soldier(sim);
    swing(sim, e);
    order(sim, patrol(e, GATE));
    order(sim, patrol(e, FORD, true));
    sim.run(SWING_TICKS);
    expect(sim.world.get(e, RouteMarch).points).toEqual([POST, GATE, FORD]);
    expect(sim.world.has(e, OrderQueue)).toBe(false);
  });

  it('gives way to a new one ordered in the middle of a blow, whose points stay off the old round', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, NEARBY));
    swing(sim, e);
    order(sim, patrol(e, GATE));
    order(sim, patrol(e, FORD, true));
    sim.run(SWING_TICKS);
    const [, ...ahead] = sim.world.get(e, RouteMarch).points;
    expect(ahead).toEqual([GATE, FORD]);
  });

  it('only marches when ordered to its own spot', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, POST));
    sim.run(5);
    expect(sim.world.has(e, RouteMarch)).toBe(false);
    expect(sim.world.has(e, PlayerOrder)).toBe(false);
  });

  it('keeps the meal it broke off for when a point joins the round', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    sim.world.mut(e, SettlerNeeds).hunger = ONE;
    sim.world.remove(e, PlayerOrder);
    sim.world.add(e, MealBreak, { hungry: true });
    sim.enqueue(playerCommand(HUMAN_PLAYER, patrol(e, FORD, true)));
    commandSystem(sim.world, ctxOf(sim));
    expect(sim.world.has(e, MealBreak)).toBe(true);
    expect(sim.world.get(e, RouteMarch).points).toEqual([POST, GATE, FORD]);
  });

  it('walks out the leg a meal broke off before an order queued during the meal', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    sim.run(20);
    sim.world.remove(e, PlayerOrder);
    sim.world.add(e, MealBreak, { hungry: true });
    order(sim, { kind: 'moveUnit', entity: e, x: FORD.hx, y: FORD.hy, queued: true });
    expect(sim.world.has(e, RouteMarch)).toBe(false);
    expect(visits(sim, e, [GATE, FORD], 2)).toEqual([GATE, FORD]);
  });

  it('ends when a script takes the fighter out of the hands of the player who ordered it', () => {
    const sim = freshSim();
    const e = soldier(sim);
    order(sim, patrol(e, GATE));
    setMissionBehaviour(sim.world, e, MISSION_BEHAVIOUR.NOT_CONTROLLABLE, true);
    sim.step();
    expect(sim.world.has(e, RouteMarch)).toBe(false);
  });

  it('ends when a script hands the fighter to another player', () => {
    const sim = scriptedSim([
      firingMission([{ opcode: 'ChangeHumanPlayerId', humanId: GUARD, player: RIVAL }]),
    ]);
    spawn(sim, { player: OLD_OWNER, missionId: GUARD, job: SOLDIER, at: POST });
    sim.step();
    const [e] = missionObjects(sim.world, GUARD);
    if (e === undefined) throw new Error('no guard');
    sim.enqueue(playerCommand(OLD_OWNER, patrol(e, NEARBY)));
    sim.step();
    expect(sim.world.has(e, RouteMarch)).toBe(true);
    runLoadPass(sim);
    expect(ownerOf(sim.world, e)).toBe(RIVAL);
    expect(sim.world.has(e, RouteMarch)).toBe(false);
  });

  it('ends on another order, at once or queued behind the leg', () => {
    for (const queued of [false, true]) {
      const sim = freshSim();
      const e = soldier(sim);
      order(sim, patrol(e, GATE));
      sim.run(20);
      order(sim, { kind: 'moveUnit', entity: e, x: FORD.hx, y: FORD.hy, ...(queued ? { queued } : {}) });
      const passed = visits(sim, e, [GATE, FORD], queued ? 2 : 1);
      expect(passed).toEqual(queued ? [GATE, FORD] : [FORD]);
      sim.run(100);
      expect(sim.world.has(e, RouteMarch)).toBe(false);
      expect(nodeOf(sim, e)).toEqual(FORD);
    }
  });

  it('ends lost at a point no way leads to', () => {
    const cells = 24;
    const sim = freshSim(waterColumnMap(cells, cells, cells / 2));
    const e = soldier(sim);
    order(sim, patrol(e, { hx: 40, hy: 10 }));
    sim.run(5);
    expect(sim.world.has(e, RouteMarch)).toBe(false);
    expect(sim.world.has(e, PlayerOrder)).toBe(false);
    expect(sim.world.has(e, LostWay)).toBe(true);
  });

  it('is refused to a civilian', () => {
    const sim = freshSim();
    const e = soldier(sim, POST, HUMAN_PLAYER, WOODCUTTER);
    order(sim, patrol(e, GATE));
    expect(sim.world.has(e, RouteMarch)).toBe(false);
    expect(sim.world.has(e, PlayerOrder)).toBe(false);
  });
});
