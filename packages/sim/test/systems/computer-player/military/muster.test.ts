import { describe, expect, it } from 'vitest';
import { Owner, Settler, Stance } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { gatherAt, rallyAt } from '../../../../src/systems/computer-player/military/muster.js';
import { MILITARY_MODE } from '../../../../src/systems/readviews/index.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { ctxOf, SEAT, VIKING } from '../support.js';

const BOWMAN = 40;
const RALLY = { x: 40, y: 20 };
const FAR = { x: 90, y: 20 };

describe('gatherAt', () => {
  it('puts the men at the rally in the stance they wait in and calls the others in ready to fight', () => {
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(120, 40) });
    for (const at of [RALLY, FAR])
      sim.enqueueSetup({ kind: 'spawnSettler', jobType: BOWMAN, ...at, tribe: VIKING, owner: SEAT });
    sim.step();
    const men = [...sim.world.query(Settler, Owner)].sort((a, b) => a - b);
    const { world, terrain } = sim;
    if (terrain === undefined) throw new Error('setup: no terrain');
    const ctx = ctxOf(sim);
    for (const e of men) world.mut(e, Stance).mode = MILITARY_MODE.IGNORE;
    const rally = rallyAt(world, ctx, terrain, terrain.nodeAt(RALLY.x, RALLY.y), men);
    const orders = gatherAt(world, ctx, terrain, men, rally, true, MILITARY_MODE.DEFEND);
    expect(orders).toEqual([
      { kind: 'setStance', entity: men[0], mode: MILITARY_MODE.DEFEND },
      { kind: 'setStance', entity: men[1], mode: MILITARY_MODE.ATTACK },
      expect.objectContaining({ kind: 'attackMoveUnit', entity: men[1] }),
    ]);
  });
});
