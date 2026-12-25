import { describe, expect, it } from 'vitest';
import { CurrentAtomic, Owner, Stance } from '../../../src/components/index.js';
import type { Entity } from '../../../src/ecs/world.js';
import { playerCommand, Simulation } from '../../../src/index.js';
import { MILITARY_MODE, type MilitaryMode } from '../../../src/systems/readviews/index.js';
import { grassNodeMap } from '../../fixtures/terrain.js';
import {
  combatCadenceContent,
  fighterAtNode,
  SAXON,
  SOLDIER_BOW,
  SOLDIER_SPEAR,
  VIKING,
  WOMAN,
} from './combat-cadence/support.js';

const P0 = 0;
const P1 = 1;
const PALISADE = 691;
const PALISADE_LANDSCAPE = {
  typeId: PALISADE,
  walk: [{ dx: 0, dy: 0 }],
  build: [{ dx: 0, dy: 0 }],
  groups: [],
  wall: { maxHitpoints: 10_000, repairPerStrike: 3, construction: [{ goodType: 35, amount: 1 }] },
};

interface Ordered {
  readonly job: number;
  readonly size: { readonly width: number; readonly height: number };
  /** Whether an enemy palisade stands on a node. */
  readonly wall: (x: number, y: number) => boolean;
  readonly from: { readonly hx: number; readonly hy: number };
  readonly target: { readonly hx: number; readonly hy: number };
}

/** Whom a man ordered at an enemy woman strikes first within `ticks`; null when nobody. */
function firstStruck(setup: Ordered, ticks: number): 'the enemy' | 'the wall' | null {
  const { width, height } = setup.size;
  const map = {
    ...grassNodeMap(width, height),
    landscapes: { types: [PALISADE_LANDSCAPE], placements: [] },
  };
  const sim = new Simulation({ seed: 1, content: combatCadenceContent(), map });
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (setup.wall(x, y))
        sim.enqueueSetup({ kind: 'placePalisade', gfxIndex: PALISADE, x, y, tribe: SAXON, owner: P1 });
  sim.step();
  const add = (
    owner: number,
    at: { hx: number; hy: number },
    jobType: number,
    mode: MilitaryMode,
  ): Entity => {
    const e = fighterAtNode(sim, at.hx, at.hy, owner === P0 ? VIKING : SAXON, jobType);
    sim.world.add(e, Owner, { player: owner });
    sim.world.add(e, Stance, { mode, anchorCell: null });
    return e;
  };
  const man = add(P0, setup.from, setup.job, MILITARY_MODE.ATTACK);
  const enemy = add(P1, setup.target, WOMAN, MILITARY_MODE.IGNORE);
  sim.enqueue(playerCommand(P0, { kind: 'attackUnit', entity: man, target: enemy }));
  for (let tick = 0; tick < ticks; tick++) {
    sim.step();
    const effect = sim.world.tryGet(man, CurrentAtomic)?.effect;
    if (effect?.kind === 'attack') return effect.target === enemy ? 'the enemy' : 'the wall';
  }
  return null;
}

/** Past sight and the reach of the bow of every target here, so the man marches on it first. */
const START_ROW = 20;

describe('a man ordered at an enemy far off', () => {
  it.each([
    { weapon: 'bow', job: SOLDIER_BOW, behind: 4 },
    { weapon: 'spear', job: SOLDIER_SPEAR, behind: 1 },
  ])('walks up and strikes him over a wall with a $weapon', ({ job, behind }) => {
    const WALL_ROW = 64;
    const setup: Ordered = {
      job,
      size: { width: 24, height: 90 },
      wall: (_, y) => y === WALL_ROW,
      from: { hx: 12, hy: START_ROW },
      target: { hx: 12, hy: WALL_ROW + behind },
    };
    expect(firstStruck(setup, 300)).toBe('the enemy');
  });

  it('walks round a walled town with his bow to one who stands beyond it', () => {
    const TOWN = { left: 24, right: 56, top: 60, bottom: 90 };
    const setup: Ordered = {
      job: SOLDIER_BOW,
      size: { width: 80, height: 130 },
      wall: (x, y) =>
        x >= TOWN.left &&
        x <= TOWN.right &&
        y >= TOWN.top &&
        y <= TOWN.bottom &&
        (x === TOWN.left || x === TOWN.right || y === TOWN.top || y === TOWN.bottom),
      from: { hx: 40, hy: START_ROW },
      target: { hx: 40, hy: TOWN.bottom + 9 },
    };
    expect(firstStruck(setup, 700)).toBe('the enemy');
  });
});
