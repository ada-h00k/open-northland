import { SARACEN } from '@open-northland/content/catalog/civilizations';
import { TERRAIN_OPEN } from '@open-northland/content/catalog/terrain';
import type { ContentSet } from '@open-northland/data';
import {
  cellAnchorNode,
  components,
  type Entity,
  playerCommand,
  Simulation,
  systems,
} from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { spawnAnimalHerdDirect } from '@open-northland/world/game/sandbox/index';
import { describe, expect, it } from 'vitest';
import { placing } from '../../../../sim/test/fixtures/buildings.js';
import { hasRealIr, loadContentUnderTest, uniformMap } from '../helpers.js';

/**
 * The Saracens' camels over the REAL merged content: their joiner raises a caravan that harnesses a spare
 * camel, and their farm breeds all four species.
 */

const { Building, FarmAnimal, Settler, YoungAnimal } = components;

const SEED = 11;
const MAP_CELLS = 32;
const JOINERY = { x: 9, y: 12 } as const;
const DEPOT = { x: 4, y: 20 } as const;
const FARM = { x: 22, y: 12 } as const;
const STOCK = 60;
const PAIR = 2;
const JOINERS = 3;
const SPECIES = ['sheep', 'cattle', 'goats', 'camels'] as const;
/** Headroom over the measured runs: a caravan harnessed by tick 1900, young of all four by tick 700. */
const CARAVAN_TICKS = 4_000;
const BREEDING_TICKS = 2_500;
/** Long enough to fill the farm, and short of the first young growing up. */
const FILLING_TICKS = 2_600;
const TICK_CHUNK = 100;

function idIn(rows: readonly { readonly typeId: number; readonly id: string }[], id: string): number {
  const row = rows.find((r) => r.id === id);
  if (row === undefined) throw new Error(`real content ships no ${id}`);
  return row.typeId;
}

function speciesTribe(content: ContentSet, species: string): number {
  const tribe = systems.livestockTribeOfGood(content, idIn(content.goods, species));
  if (tribe === null) throw new Error(`${species} joins no animal`);
  return tribe;
}

function place(
  sim: Simulation,
  house: string,
  at: { readonly x: number; readonly y: number },
  stock: readonly string[] = [],
): Entity {
  const buildingType = idIn(sim.content.buildings, house);
  const node = cellAnchorNode(at.x, at.y);
  sim.enqueueSetup({
    kind: 'placeBuilding',
    ...placing(sim.content, buildingType, SARACEN),
    x: node.hx,
    y: node.hy,
    owner: HUMAN_PLAYER,
    force: true,
    initialGoods: stock.map((good) => ({ good: idIn(sim.content.goods, good), amount: STOCK })),
  });
  sim.step();
  const placed = [...sim.world.query(Building)].find(
    (e) => sim.world.get(e, Building).buildingType === buildingType,
  );
  if (placed === undefined) throw new Error(`${house} was not placed`);
  return placed;
}

/** A settler of `trade` beside `workplace`, posted to it and set to make `goods`. */
function hire(sim: Simulation, trade: string, workplace: Entity, goods: readonly string[]): void {
  const jobType = idIn(sim.content.jobs, trade);
  const at = cellAnchorNode(MAP_CELLS / 2, MAP_CELLS / 2 + 4);
  const before = new Set(sim.world.query(Settler));
  sim.enqueueSetup({
    kind: 'spawnSettler',
    jobType,
    x: at.hx,
    y: at.hy,
    tribe: SARACEN,
    owner: HUMAN_PLAYER,
  });
  sim.step();
  const entity = [...sim.world.query(Settler)].find((e) => !before.has(e));
  if (entity === undefined) throw new Error(`no ${trade} was spawned`);
  sim.enqueue(
    playerCommand(HUMAN_PLAYER, {
      kind: 'assignWorker',
      entity,
      building: workplace,
      jobPriority: [jobType],
    }),
  );
  sim.step();
  const made = goods.map((good) => idIn(sim.content.goods, good));
  sim.enqueue(playerCommand(HUMAN_PLAYER, { kind: 'setProductionGoods', entity, goods: made }));
}

function herdOf(sim: Simulation, species: string, count: number): readonly Entity[] {
  return spawnAnimalHerdDirect(sim, speciesTribe(sim.content, species), FARM.x - 3, FARM.y + 4, {
    count,
    owner: HUMAN_PLAYER,
  });
}

async function saracenSim(): Promise<Simulation> {
  const { merge } = await loadContentUnderTest();
  const sim = new Simulation({
    seed: SEED,
    content: merge.content,
    map: uniformMap(MAP_CELLS, TERRAIN_OPEN),
  });
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  sim.enqueueSetup({ kind: 'setProfessionProgression', enabled: false });
  return sim;
}

describe.runIf(hasRealIr())('camels over real content', () => {
  it('a Saracen joiner builds a caravan, which harnesses the camel beyond the pair', async () => {
    const sim = await saracenSim();
    const joinery = place(sim, 'work_joinery_02', JOINERY);
    place(sim, 'stock_00', DEPOT, ['wood']);
    const farm = place(sim, 'work_animal_farm', FARM);
    for (const camel of herdOf(sim, 'camels', PAIR + 1))
      sim.world.add(camel, FarmAnimal, { farm, summoner: null });
    for (let i = 0; i < JOINERS; i++) hire(sim, 'joiner', joinery, ['caravan']);
    const caravan = idIn(sim.content.vehicles, 'caravan');
    const harnessed = () =>
      sim.vehiclesOf(HUMAN_PLAYER).filter((v) => v.vehicleType === caravan && v.harnessed).length;
    for (let ran = 0; ran < CARAVAN_TICKS && harnessed() === 0; ran += TICK_CHUNK) sim.run(TICK_CHUNK);
    expect(harnessed()).toBe(1);
    const camel = speciesTribe(sim.content, 'camels');
    const left = [...sim.world.query(Settler)].filter((e) => sim.world.get(e, Settler).tribe === camel);
    expect(left).toHaveLength(PAIR);
  });

  it('a Saracen farm breeds all four species, and holds no more than its limit', async () => {
    const sim = await saracenSim();
    const farm = place(sim, 'work_animal_farm', FARM, ['water', 'wheat']);
    for (const species of SPECIES) herdOf(sim, species, PAIR);
    hire(sim, 'breeder', farm, SPECIES);
    const young = () =>
      new Set([...sim.world.query(YoungAnimal)].map((e) => sim.world.get(e, Settler).tribe));
    for (let ran = 0; ran < BREEDING_TICKS && young().size < SPECIES.length; ran += TICK_CHUNK)
      sim.run(TICK_CHUNK);
    expect(young()).toEqual(new Set(SPECIES.map((species) => speciesTribe(sim.content, species))));
    const limit = sim.content.tribes.find((t) => t.typeId === SARACEN)?.mixedHerd?.limit;
    sim.run(FILLING_TICKS);
    expect([...sim.world.query(FarmAnimal)]).toHaveLength(limit ?? 0);
  });
});
