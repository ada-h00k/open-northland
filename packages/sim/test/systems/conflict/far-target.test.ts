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
const WIDTH = 24;
const HEIGHT = 90;
const WALL_ROW = 64;
/** Past sight and the reach of the bow, so the man marches on his target first. */
const START_ROW = 20;
const PALISADE = 691;
const PALISADE_LANDSCAPE = {
  typeId: PALISADE,
  walk: [{ dx: 0, dy: 0 }],
  build: [{ dx: 0, dy: 0 }],
  groups: [],
  wall: { maxHitpoints: 10_000, repairPerStrike: 3, construction: [{ goodType: 35, amount: 1 }] },
};

describe('a man ordered at an enemy far behind a wall', () => {
  it.each([
    { weapon: 'bow', job: SOLDIER_BOW, behind: 4 },
    { weapon: 'spear', job: SOLDIER_SPEAR, behind: 1 },
  ])('walks up and strikes him over it with a $weapon', ({ job, behind }) => {
    const map = {
      ...grassNodeMap(WIDTH, HEIGHT),
      landscapes: { types: [PALISADE_LANDSCAPE], placements: [] },
    };
    const sim = new Simulation({ seed: 1, content: combatCadenceContent(), map });
    for (let hx = 0; hx < WIDTH; hx++) {
      sim.enqueueSetup({
        kind: 'placePalisade',
        gfxIndex: PALISADE,
        x: hx,
        y: WALL_ROW,
        tribe: SAXON,
        owner: P1,
      });
    }
    sim.step();
    const add = (owner: number, hy: number, jobType: number, mode: MilitaryMode): Entity => {
      const e = fighterAtNode(sim, WIDTH / 2, hy, owner === P0 ? VIKING : SAXON, jobType);
      sim.world.add(e, Owner, { player: owner });
      sim.world.add(e, Stance, { mode, anchorCell: null });
      return e;
    };
    const man = add(P0, START_ROW, job, MILITARY_MODE.ATTACK);
    const enemy = add(P1, WALL_ROW + behind, WOMAN, MILITARY_MODE.IGNORE);
    sim.enqueue(playerCommand(P0, { kind: 'attackUnit', entity: man, target: enemy }));

    let struck: Entity | null = null;
    for (let tick = 0; tick < 300 && struck === null; tick++) {
      sim.step();
      const effect = sim.world.tryGet(man, CurrentAtomic)?.effect;
      if (effect?.kind === 'attack') struck = effect.target;
    }
    expect(struck).toBe(enemy);
  });
});
