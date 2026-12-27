import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  Building,
  ComputerOperations,
  ComputerStrategy,
  SiteAssignment,
  UnderConstruction,
} from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { ownedSettlers } from '../../../../src/systems/ai-shared/seat-roster.js';
import { builderJobOf, SpareForce } from '../../../../src/systems/ai-shared/workforce/pool.js';
import {
  allocateFortBuilders,
  FORT_SITE_BUILDERS,
} from '../../../../src/systems/computer-player/workforce/fort-builders.js';
import type { SystemContext } from '../../../../src/systems/context.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { CENTRE, HOLD_SCRIPT, RANGE } from '../../../fixtures/hold-map.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { BUILDER, ctxOf, makeAiSeat, SEAT, spawnMen, TOWER_TYPE, VIKING } from '../support.js';

/** A seat whose band is `state` at the area, its tower there unfinished, with five builders at home. */
function seatWithFortSite(state: 'acting' | 'withdrawing') {
  const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(128, 96) });
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, TOWER_TYPE, VIKING),
    x: CENTRE.hx,
    y: CENTRE.hy,
    owner: SEAT,
    underConstruction: true,
  });
  spawnMen(sim, 5, BUILDER);
  makeAiSeat(sim, SEAT);
  sim.step();
  const carrier = aiControlEntity(sim.world, SEAT);
  const strategy = carrier === null ? undefined : sim.world.tryGet(carrier, ComputerStrategy);
  if (carrier === null || strategy === undefined) throw new Error('setup: no strategy');
  sim.world.mut(carrier, ComputerStrategy).military = {
    ...strategy.military,
    challenger: null,
    evidence: ['holdAimed'],
  };
  sim.world.add(carrier, ComputerOperations, {
    nextId: 2,
    operations: [
      {
        id: 1,
        kind: 'hold',
        state,
        since: 0,
        members: [],
        target: { hx: CENTRE.hx, hy: CENTRE.hy, entity: null, owner: null },
        reason: null,
        range: RANGE,
        post: CENTRE,
        sentMen: 0,
      },
    ],
    readyAt: { assault: 0, hold: 0, landing: 0, raid: 0, rescue: 0, seaScout: 0 },
  });
  const site = [...sim.world.query(Building, UnderConstruction)][0];
  if (site === undefined) throw new Error('setup: no site');
  const ctx: SystemContext = { ...ctxOf(sim, sim.tick), missions: HOLD_SCRIPT };
  const force = new SpareForce(ownedSettlers(sim.world, SEAT));
  const orders = () => allocateFortBuilders(sim.world, ctx, SEAT, force, builderJobOf(ctx));
  return { sim, site, force, orders };
}

describe('the builders of a tower on held ground', () => {
  it('pins a small crew to it while the army stands there', () => {
    const { site, force, orders } = seatWithFortSite('acting');
    const commands = orders();
    expect(commands).toHaveLength(FORT_SITE_BUILDERS);
    expect(commands.every((c) => c.kind === 'assignBuilder' && c.site === site)).toBe(true);
    expect(force.remaining()).toHaveLength(5 - FORT_SITE_BUILDERS);
  });

  it('lets them go once it does not', () => {
    const { sim, site, orders } = seatWithFortSite('withdrawing');
    const [builder] = ownedSettlers(sim.world, SEAT);
    if (builder === undefined) throw new Error('setup: no builder');
    sim.world.add(builder, SiteAssignment, { site, pinned: true });
    expect(orders()).toEqual([{ kind: 'unassignBuilder', entity: builder }]);
  });
});
