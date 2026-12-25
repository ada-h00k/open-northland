import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  Health,
  MoveGoal,
  Owner,
  PathFollow,
  Position,
  rootWalk,
  Stance,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { nodeOfPosition, positionOfNode, Simulation } from '../../../src/index.js';
import type { HalfCellNode } from '../../../src/nav/halfcell.js';
import { combatSystem } from '../../../src/systems/index.js';
import { onNodeCentre } from '../../../src/systems/movement/nav-state.js';
import { MILITARY_MODE } from '../../../src/systems/readviews/index.js';
import {
  combatCadenceContent,
  ctxOf,
  fighterAtNode,
  grass,
  SAXON,
  SOLDIER_BOW,
  SOLDIER_SWORD_LONG,
  SOLDIER_SWORD_SHORT,
  startSwing,
  VIKING,
} from './combat-cadence/support.js';

const P0 = 0;
const P1 = 1;
const HERE: HalfCellNode = { hx: 12, hy: 10 };
/** Ticks enough for one step and the start of a blow. */
const STEP_AND_BLOW_TICKS = 24;
const ROOT_TICKS = 100;

function field(): Simulation {
  return new Simulation({ seed: 1, content: combatCadenceContent(), map: grass(15, 12) });
}

/** A short-sword man of `owner` on `at`, tough enough to outlast the test. */
function swordsman(sim: Simulation, at: HalfCellNode, owner: number): Entity {
  const e = fighterAtNode(sim, at.hx, at.hy, owner === P0 ? VIKING : SAXON, SOLDIER_SWORD_SHORT);
  sim.world.add(e, Owner, { player: owner });
  sim.world.add(e, Stance, { mode: MILITARY_MODE.ATTACK, anchorCell: null });
  sim.world.add(e, Health, { hitpoints: 100_000, max: 100_000 });
  return e;
}

const strikes = (sim: Simulation, e: Entity): boolean =>
  sim.world.tryGet(e, CurrentAtomic)?.effect.kind === 'attack';

describe('a fighter strikes from a node of his own', () => {
  it.each([
    { on: "a friend's", owner: P0 },
    { on: "an enemy's", owner: P1 },
  ])('steps off $on node before he strikes, and the one there first strikes at once', ({ owner }) => {
    const sim = field();
    const first = swordsman(sim, HERE, P0);
    const second = swordsman(sim, HERE, owner);
    const besideFirst = swordsman(sim, { hx: HERE.hx - 1, hy: HERE.hy }, P1);
    const beside = owner === P0 ? besideFirst : swordsman(sim, { hx: HERE.hx + 1, hy: HERE.hy }, P0);
    // One combat pass, before an idle man's own step off a shared node.
    combatSystem(sim.world, ctxOf(sim));

    expect(strikes(sim, first)).toBe(true);
    expect(strikes(sim, second)).toBe(false);
    const stand = sim.terrain?.coordsOf(sim.world.get(second, MoveGoal).cell);
    if (stand === undefined) throw new Error('mapless sim');
    expect(hexDistanceBetween(HERE.hx, HERE.hy, stand.x, stand.y)).toBe(1);
    const enemyAt = nodeOfPosition(sim.world.get(beside, Position).x, sim.world.get(beside, Position).y);
    expect(hexDistanceBetween(enemyAt.hx, enemyAt.hy, stand.x, stand.y)).toBe(1);
  });

  it('leaves the node to the man in the middle of a blow', () => {
    const sim = field();
    const first = swordsman(sim, HERE, P0);
    const second = swordsman(sim, HERE, P0);
    const enemy = swordsman(sim, { hx: HERE.hx - 1, hy: HERE.hy }, P1);
    startSwing(sim, second, { target: enemy, damage: 1 }, STEP_AND_BLOW_TICKS);
    combatSystem(sim.world, ctxOf(sim));

    expect(strikes(sim, first)).toBe(false);
    expect(sim.world.has(first, MoveGoal)).toBe(true);
    expect(strikes(sim, second)).toBe(true);
  });

  it('ends the step under way once the enemy he was walking up to is gone', () => {
    const sim = field();
    const e = swordsman(sim, HERE, P0);
    const enemy = swordsman(sim, { hx: HERE.hx + 8, hy: HERE.hy }, P1);
    const between = (): boolean => !onNodeCentre(sim.world, e);
    for (let tick = 0; tick < 40 && !between(); tick++) sim.step();
    expect(between()).toBe(true);
    sim.world.destroy(enemy);
    sim.run(STEP_AND_BLOW_TICKS);

    expect(between()).toBe(false);
    expect(sim.world.has(e, PathFollow)).toBe(false);
  });

  it('strikes from a shared node while he is rooted to it', () => {
    const sim = field();
    swordsman(sim, HERE, P0);
    const rooted = swordsman(sim, HERE, P0);
    swordsman(sim, { hx: HERE.hx - 1, hy: HERE.hy }, P1);
    rootWalk(sim.world, rooted, ROOT_TICKS);
    combatSystem(sim.world, ctxOf(sim));

    expect(strikes(sim, rooted)).toBe(true);
  });

  it('walks to the middle of the node he was stopped beside before he strikes', () => {
    const sim = field();
    const e = swordsman(sim, HERE, P0);
    swordsman(sim, { hx: HERE.hx + 1, hy: HERE.hy }, P1);
    // A quarter of a step short, as a walk cut between two nodes leaves him.
    const centre = positionOfNode(HERE.hx, HERE.hy);
    const before = positionOfNode(HERE.hx - 1, HERE.hy);
    const at = sim.world.mut(e, Position);
    at.x = (centre.x - ((centre.x - before.x) >> 2)) as typeof at.x;

    for (let tick = 0; tick < STEP_AND_BLOW_TICKS && !strikes(sim, e); tick++) sim.step();

    expect(strikes(sim, e)).toBe(true);
    expect(sim.world.get(e, Position)).toEqual(centre);
  });

  it('strikes an enemy he was rooted in reach of on his way up', () => {
    const sim = field();
    const e = swordsman(sim, HERE, P0);
    const enemy = swordsman(sim, { hx: HERE.hx + 5, hy: HERE.hy }, P1);
    sim.world.mut(enemy, Stance).mode = MILITARY_MODE.IGNORE;
    const nodeNow = (man: Entity): HalfCellNode => {
      const { x, y } = sim.world.get(man, Position);
      return nodeOfPosition(x, y);
    };
    const gap = (): number =>
      hexDistanceBetween(nodeNow(e).hx, nodeNow(e).hy, nodeNow(enemy).hx, nodeNow(enemy).hy);
    for (let tick = 0; tick < 100 && gap() > 1; tick++) sim.step();
    expect(sim.world.has(e, PathFollow)).toBe(true);
    rootWalk(sim.world, e, sim.tick + ROOT_TICKS);
    for (let tick = 0; tick < STEP_AND_BLOW_TICKS && !strikes(sim, e); tick++) sim.step();

    expect(strikes(sim, e)).toBe(true);
  });

  it('strikes the enemy who is at him rather than walk between two of them', () => {
    const sim = new Simulation({ seed: 5, content: combatCadenceContent(), map: grass(16, 14) });
    // He holds the one enemy a friend stands at too, while another comes within a step of him.
    swordsman(sim, { hx: 13, hy: 11 }, P0);
    const e = fighterAtNode(sim, 11, 12, VIKING, SOLDIER_SWORD_LONG);
    sim.world.add(e, Owner, { player: P0 });
    sim.world.add(e, Stance, { mode: MILITARY_MODE.DEFEND, anchorCell: null });
    sim.run(6);
    const bowman = fighterAtNode(sim, 8, 13, SAXON, SOLDIER_BOW);
    sim.world.add(bowman, Owner, { player: P1 });
    sim.world.add(bowman, Stance, { mode: MILITARY_MODE.ATTACK, anchorCell: null });
    sim.run(2);
    const idler = swordsman(sim, { hx: 13, hy: 12 }, P1);
    sim.world.mut(idler, Stance).mode = MILITARY_MODE.IGNORE;
    sim.run(10);
    swordsman(sim, { hx: 11, hy: 11 }, P1);
    const TICKS = 200;
    let striking = 0;
    for (let tick = 0; tick < TICKS; tick++) {
      sim.step();
      if (strikes(sim, e)) striking++;
    }
    expect(striking).toBeGreaterThan(TICKS / 2);
  });
});
