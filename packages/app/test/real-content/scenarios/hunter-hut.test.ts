import { FRANK } from '@open-northland/content/catalog/civilizations';
import { JOB_IDLE } from '@open-northland/content/catalog/jobs';
import { TERRAIN_OPEN } from '@open-northland/content/catalog/terrain';
import {
  cellAnchorNode,
  components,
  type Entity,
  playerCommand,
  Simulation,
  systems,
} from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { assignmentPriorityFor } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { placing } from '../../../../sim/test/fixtures/buildings.js';
import { hasRealIr, loadContentUnderTest, uniformMap } from '../helpers.js';

/**
 * The Franks' hunter's hut over the REAL merged content: the game its ground draws, its hunters' way with
 * a whole body and what the hut dresses out of it.
 */

const { Building, Carrying, Settler, Stockpile } = components;

const SEED = 11;
const MAP_CELLS = 64;
const HUT = { x: 32, y: 32 } as const;
/** Headroom over the measured run: the first body dressed by tick 2400. */
const HUNT_TICKS = 5_000;
const TICK_CHUNK = 10;

function idIn(rows: readonly { readonly typeId: number; readonly id: string }[], id: string): number {
  const row = rows.find((r) => r.id === id);
  if (row === undefined) throw new Error(`real content ships no ${id}`);
  return row.typeId;
}

describe.runIf(hasRealIr())('the hunter`s hut over real content', () => {
  it('only the Franks build it', async () => {
    const { content } = (await loadContentUnderTest()).merge;
    const hut = idIn(content.buildings, 'work_hunter_hut');
    const builders = content.tribes.filter((tribe) => tribe.permissions?.house.includes(hut));
    expect(builders.map((tribe) => tribe.typeId)).toEqual([FRANK]);
  });

  it('makes a hunter of a civilian the player sends there', async () => {
    const { content } = (await loadContentUnderTest()).merge;
    const sim = new Simulation({ seed: SEED, content, map: uniformMap(MAP_CELLS, TERRAIN_OPEN) });
    sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    const type = idIn(content.buildings, 'work_hunter_hut');
    const at = cellAnchorNode(HUT.x, HUT.y);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(content, type, FRANK),
      x: at.hx,
      y: at.hy,
      owner: HUMAN_PLAYER,
      force: true,
    });
    const beside = cellAnchorNode(HUT.x, HUT.y + 4);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: JOB_IDLE,
      x: beside.hx,
      y: beside.hy,
      tribe: FRANK,
      owner: HUMAN_PLAYER,
    });
    sim.step();
    const [hut] = [...sim.world.query(Building)];
    const [civilian] = [...sim.world.query(Settler)];
    if (hut === undefined || civilian === undefined) throw new Error('the hut or the civilian is missing');
    const jobPriority = assignmentPriorityFor(
      JOB_IDLE,
      content.buildings.find((b) => b.typeId === type),
    );
    sim.enqueue(
      playerCommand(HUMAN_PLAYER, { kind: 'assignWorker', entity: civilian, building: hut, jobPriority }),
    );
    sim.step();
    expect(sim.world.get(civilian, Settler).jobType).toBe(idIn(content.jobs, 'hunter'));
  });

  it('draws game to an empty map, which its hunter carries home whole and dresses there', async () => {
    const { content } = (await loadContentUnderTest()).merge;
    const sim = new Simulation({ seed: SEED, content, map: uniformMap(MAP_CELLS, TERRAIN_OPEN) });
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
    const type = idIn(content.buildings, 'work_hunter_hut');
    const at = cellAnchorNode(HUT.x, HUT.y);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(content, type, FRANK),
      x: at.hx,
      y: at.hy,
      owner: HUMAN_PLAYER,
      force: true,
    });
    const hunterJob = idIn(content.jobs, 'hunter');
    const beside = cellAnchorNode(HUT.x, HUT.y + 4);
    sim.enqueueSetup({
      kind: 'spawnSettler',
      jobType: hunterJob,
      x: beside.hx,
      y: beside.hy,
      tribe: FRANK,
      owner: HUMAN_PLAYER,
    });
    sim.step();
    const [hut] = [...sim.world.query(Building)];
    const [hunter] = [...sim.world.query(Settler)];
    if (hut === undefined || hunter === undefined) throw new Error('the hut or its hunter is missing');
    sim.enqueue(
      playerCommand(HUMAN_PLAYER, {
        kind: 'assignWorker',
        entity: hunter,
        building: hut,
        jobPriority: [hunterJob],
      }),
    );

    const [recipe] = content.buildings.find((b) => b.typeId === type)?.recipes ?? [];
    const outputs = recipe?.outputs ?? [];
    expect(outputs.length).toBeGreaterThan(1);
    const stockOf = (e: Entity, good: number): number => sim.world.get(e, Stockpile).amounts.get(good) ?? 0;
    const carried = new Set<number>();
    const made = (): boolean => outputs.every((o) => stockOf(hut, o.goodType) >= o.amount);
    for (let ran = 0; ran < HUNT_TICKS && !made(); ran += TICK_CHUNK) {
      sim.run(TICK_CHUNK);
      const load = sim.world.tryGet(hunter, Carrying);
      if (load !== undefined) carried.add(load.goodType);
    }
    expect(made()).toBe(true);
    expect([...carried]).toEqual([idIn(content.goods, 'game')]);
    expect(systems.playedJobOf(sim.world, content, hunter)).toBe(hunterJob);
  });
});
