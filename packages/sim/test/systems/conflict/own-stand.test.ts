import { hexDistanceBetween } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  CurrentAtomic,
  Health,
  MoveGoal,
  Owner,
  Position,
  rootWalk,
  Stance,
} from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { nodeOfPosition, positionOfNode, Simulation } from '../../../src/index.js';
import type { HalfCellNode } from '../../../src/nav/halfcell.js';
import { combatSystem } from '../../../src/systems/index.js';
import { MILITARY_MODE } from '../../../src/systems/readviews/index.js';
import {
  combatCadenceContent,
  ctxOf,
  fighterAtNode,
  grass,
  SAXON,
  SOLDIER_SWORD_SHORT,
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
});
