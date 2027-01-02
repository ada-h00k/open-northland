import { parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  aiControlEntity,
  ComputerStrategy,
  Stockpile,
  setStockAmount,
} from '../../../../../src/components/index.js';
import type { Entity } from '../../../../../src/ecs/world.js';
import type { Simulation } from '../../../../../src/index.js';
import { homeBuildings } from '../../../../../src/systems/ai-shared/home-roster.js';
import { towerFocusSite } from '../../../../../src/systems/computer-player/build-order/towers/tower-focus.js';
import { minutesToTicks } from '../../../../../src/systems/computer-player/game-phase.js';
import { ASSUMED_PEACE_TICKS } from '../../../../../src/systems/computer-player/military/deadline.js';
import { aiContent } from '../../../../fixtures/ai-content.js';
import { placing } from '../../../../fixtures/buildings.js';
import { withLooks } from '../../../../fixtures/content/looks.js';
import {
  aiSim,
  BOWMAN,
  ctxOf,
  entityOfBuilding,
  HQ_TYPE,
  HQ_X,
  HQ_Y,
  makeAiSeat,
  placeHq,
  SEAT,
  STONE,
  seatEconomy,
  VIKING,
} from '../../support.js';

const LOWER_TOWER_TYPE = 99;
const TOWER_STONE = 6;
/** Where the first tower site stands east of the headquarters, and how far on the next, in cells. */
const SITE_DX = 10;
const SITE_APART = 12;

const base = aiContent();
const content = parseContentSet(
  withLooks({
    ...base,
    buildings: [
      ...base.buildings,
      {
        typeId: LOWER_TOWER_TYPE,
        id: 'tower_00',
        kind: 'tower',
        workers: [{ jobType: BOWMAN, count: 5 }],
        construction: [{ goodType: STONE, amount: TOWER_STONE }],
      },
    ],
  }),
);

/** A seat whose base stores `stone`, with a tower site for each of `delivered`, that much stone on it. */
function seat(stone: number, delivered: readonly number[]): { sim: Simulation; sites: Entity[] } {
  const sim = aiSim(1, content);
  placeHq(sim);
  makeAiSeat(sim, SEAT);
  sim.step();
  const hq = entityOfBuilding(sim, HQ_TYPE);
  if (sim.world.has(hq, Stockpile)) sim.world.remove(hq, Stockpile);
  sim.world.add(hq, Stockpile, { amounts: new Map([[STONE, stone]]) });
  const known = new Set(homeBuildings(sim.world, ctxOf(sim, sim.tick), SEAT));
  delivered.forEach((_, i) => {
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, LOWER_TOWER_TYPE, VIKING),
      x: HQ_X + SITE_DX + i * SITE_APART,
      y: HQ_Y,
      owner: SEAT,
      underConstruction: true,
    });
  });
  sim.step();
  const sites = homeBuildings(sim.world, ctxOf(sim, sim.tick), SEAT).filter((e) => !known.has(e));
  if (sites.length !== delivered.length) throw new Error('setup: a tower site found no room');
  for (const [i, units] of delivered.entries()) setStockAmount(sim.world, sites[i] as Entity, STONE, units);
  return { sim, sites };
}

function focus(sim: Simulation, tick = sim.tick): Entity | null {
  const ctx = { ...ctxOf(sim, tick), content };
  return towerFocusSite(sim.world, ctx, homeBuildings(sim.world, ctx, SEAT));
}

describe('the tower all builders go to', () => {
  it('is the first tower once all it lacks lies in store', () => {
    const { sim, sites } = seat(TOWER_STONE - 2, [2]);
    expect(focus(sim)).toBe(sites[0]);
  });

  it('is none while the store holds too little of it', () => {
    expect(focus(seat(TOWER_STONE - 3, [2]).sim)).toBeNull();
  });

  it('counts no stone that lies on another site', () => {
    expect(focus(seat(1, [0, TOWER_STONE]).sim)).toBeNull();
  });

  it('is a further tower after the peace while the seat wants more, also under a scripted attack', () => {
    const { sim, sites } = seat(TOWER_STONE, [0, 0]);
    const [standing, site] = sites;
    if (standing === undefined || site === undefined) throw new Error('setup: two tower sites');
    sim.enqueueSetup({ kind: 'debugCompleteConstruction', target: standing });
    sim.step();
    seatEconomy(sim, 'standard');
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no computer carrier');
    sim.world.mut(carrier, ComputerStrategy).military.plan = 'defensive';
    const INTO_THE_WAR = ASSUMED_PEACE_TICKS + minutesToTicks(30);
    expect(focus(sim, INTO_THE_WAR)).toBe(site);
    sim.world.mut(carrier, ComputerStrategy).military.threatInTicks = minutesToTicks(10);
    expect(focus(sim, INTO_THE_WAR)).toBe(site);
  });
});
