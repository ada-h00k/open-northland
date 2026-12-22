import { type ContentSet, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { FOG_MODE, Livestock, Position } from '../../../../src/components/index.js';
import { positionOfNode, Simulation, type TerrainMap } from '../../../../src/index.js';
import { nextLivestockCatch } from '../../../../src/systems/computer-player/index.js';
import { LACKED_SPECIES_PULL_NODES } from '../../../../src/systems/computer-player/scout/livestock-catch.js';
import type { SystemContext } from '../../../../src/systems/index.js';
import { cellOfNode } from '../../../../src/systems/vision/gates.js';
import type { FogState } from '../../../../src/systems/vision/state.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { settlerAt } from '../../../fixtures/settler.js';
import { grassNodeMap, waterColumnMap } from '../../../fixtures/terrain.js';
import {
  CATTLE,
  ctxOf,
  husbandryContent,
  makeAiSeat,
  placeAnimal,
  placeHq,
  SEAT,
  VIKING,
} from '../support.js';

const HOME = { x: 64, y: 64 };
const HERD_START = { x: 110, y: 64 };
const HERD_LATER = { x: 64, y: 120 };
const SIGHT_RADIUS = 2;

/** The map's edge in cells, two nodes each. */
const MAP_CELLS = 128;
/** A column of water cells between {@link HOME} and {@link HERD_START}. */
const STRAIT_CELL = 45;

/** A computer seat whose map brief saw one wild cow at {@link HERD_START}, under fog of war with nothing
 *  in its sight. */
function herdSim(map: TerrainMap = grassNodeMap(2 * MAP_CELLS, 2 * MAP_CELLS)): {
  sim: Simulation;
  fog: FogState;
  cow: ReturnType<typeof placeAnimal>;
} {
  const sim = new Simulation({ seed: 1, content: aiContent(), map });
  makeAiSeat(sim, SEAT);
  placeHq(sim, HOME.x, HOME.y);
  const cow = placeAnimal(sim, HERD_START.x, HERD_START.y);
  sim.step();
  const fog = sim.fog;
  if (fog === undefined) throw new Error('setup: a mapped sim has fog');
  fog.activeMode = FOG_MODE.CLASSIC_FOG_OF_WAR;
  return { sim, fog, cow };
}

function look(fog: FogState, at: { x: number; y: number }): void {
  const { cx, cy } = cellOfNode(at.x, at.y);
  fog.stampSight(SEAT, cx, cy, SIGHT_RADIUS);
}

const fogCtx = (sim: Simulation, fog: FogState): SystemContext => ({ ...ctxOf(sim, sim.tick), fog });

describe('the round-up under fog of war', () => {
  it('goes after the animal once the seat sees it', () => {
    const { sim, fog, cow } = herdSim();
    look(fog, HERD_START);
    expect(nextLivestockCatch(sim.world, fogCtx(sim, fog), SEAT)).toEqual({ kind: 'claim', animal: cow });
  });

  it('forgets a start spot it saw empty: where the herd moved is found only by seeing it', () => {
    const { sim, fog, cow } = herdSim();
    sim.world.mut(cow, Position).x = positionOfNode(HERD_LATER.x, HERD_LATER.y).x;
    sim.world.mut(cow, Position).y = positionOfNode(HERD_LATER.x, HERD_LATER.y).y;
    look(fog, HERD_START);
    expect(nextLivestockCatch(sim.world, fogCtx(sim, fog), SEAT)).toBeNull();
    look(fog, HERD_LATER);
    expect(nextLivestockCatch(sim.world, fogCtx(sim, fog), SEAT)).toEqual({ kind: 'claim', animal: cow });
  });

  it('goes for no herd over the water: neither its start spot nor an animal seen there', () => {
    const { sim, fog } = herdSim(waterColumnMap(MAP_CELLS, MAP_CELLS, STRAIT_CELL));
    expect(nextLivestockCatch(sim.world, fogCtx(sim, fog), SEAT)).toBeNull();
    look(fog, HERD_START);
    expect(nextLivestockCatch(sim.world, fogCtx(sim, fog), SEAT)).toBeNull();
  });
});

describe('the round-up by the seat nation', () => {
  /** The sheep's animal tribe, beside the fixture's cow. */
  const SHEEP_TRIBE = 14;

  function twoSpeciesContent(): ContentSet {
    const base = husbandryContent();
    return parseContentSet({
      ...base,
      tribes: [...base.tribes, { typeId: SHEEP_TRIBE, id: 'sheep', kind: 'animal' }],
      animals: [
        ...base.animals,
        { id: 'sheep', tribeType: SHEEP_TRIBE, catchable: true, warrantable: true, hitpointsAdult: 1000 },
      ],
    });
  }

  /** A seat of {@link VIKING} that sees one wild cow, its nation keeping cattle or not. */
  function catchOf(keepsCattle: boolean): ReturnType<typeof nextLivestockCatch> {
    const base = husbandryContent();
    const permissions = {
      job: base.jobs.map((j) => j.typeId),
      house: base.buildings.map((b) => b.typeId),
      good: base.goods.map((g) => g.typeId).filter((good) => keepsCattle || good !== CATTLE),
    };
    const content = {
      ...base,
      tribes: base.tribes.map((t) => (t.typeId === VIKING ? { ...t, permissions } : t)),
    };
    const sim = new Simulation({ seed: 1, content, map: grassNodeMap(256, 256) });
    makeAiSeat(sim, SEAT);
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    placeHq(sim, HOME.x, HOME.y);
    placeAnimal(sim, HERD_START.x, HERD_START.y);
    sim.step();
    return nextLivestockCatch(sim.world, { ...ctxOf(sim, sim.tick), content }, SEAT);
  }

  it('prefers the species it keeps no pair of among the animals near it, not across the map', () => {
    /** The seat's pick between a cow at {@link HERD_START} and a sheep `further` nodes past it. */
    const pick = (cowsOwned: number, further: number): 'cow' | 'sheep' => {
      const content = twoSpeciesContent();
      const sim = new Simulation({ seed: 1, content, map: grassNodeMap(256, 256) });
      makeAiSeat(sim, SEAT);
      placeHq(sim, HOME.x, HOME.y);
      for (let i = 0; i < cowsOwned; i++) placeAnimal(sim, HOME.x + 2 * i, HOME.y + 8, SEAT);
      const cow = placeAnimal(sim, HERD_START.x, HERD_START.y);
      const sheep = settlerAt(sim, {
        jobType: null,
        tribe: SHEEP_TRIBE,
        position: positionOfNode(HERD_START.x + further, HERD_START.y),
      });
      sim.world.add(sheep, Livestock, {});
      sim.step();
      const next = nextLivestockCatch(sim.world, { ...ctxOf(sim, sim.tick), content }, SEAT);
      return next?.kind === 'claim' && next.animal === cow ? 'cow' : 'sheep';
    };
    expect(pick(0, 10)).toBe('cow');
    expect(pick(2, 10)).toBe('sheep');
    expect(pick(2, LACKED_SPECIES_PULL_NODES + 10)).toBe('cow');
  });

  it('rounds up only a species its nation keeps', () => {
    expect(catchOf(true)?.kind).toBe('claim');
    expect(catchOf(false)).toBeNull();
  });
});
