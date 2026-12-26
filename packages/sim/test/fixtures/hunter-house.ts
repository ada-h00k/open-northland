import { type ContentSet, type HouseGame, parseContentSet } from '@open-northland/data';
import { Building, Health, JobAssignment, Owner, Position, Stockpile } from '../../src/components/index.js';
import type { Entity } from '../../src/ecs/world.js';
import { ONE, positionOfNode, Simulation, type TerrainMap } from '../../src/index.js';
import { HEX_NEIGHBOUR_OFFSETS } from '../../src/nav/halfcell.js';
import { stampResourceFootprintData } from '../../src/systems/index.js';
import { standingHouse } from './buildings.js';
import { combatContent } from './content/combat.js';
import { economyContent } from './content/economy.js';
import { TEST_MANIFEST } from './content/index.js';
import { withLooks } from './content/looks.js';
import { societyContent } from './content/societies.js';
import { settlerAt } from './settler.js';
import { grassCellMap } from './terrain.js';

// The hunters' house over the shared synthetic content: a house that draws the passive `test_cow` and
// whose one recipe dresses a body into the fixture's meat and leather.

export const VIKING = 1;
export const HUNTER = 15;
export const HARVEST_CADAVER = 33;
const HUNTER_ATTACK = 81;
/** The fixture's passive prey (tribe 13), whose `maximumcadaversize` of 4 lays two leather and two meat. */
export const COW = 13;
export const COW_PLUCKS = 4;
export const MEAT = 21;
export const LEATHER = 22;
/** The whole body's good. */
export const GAME = 84;
export const HUNTER_HOUSE = 61;
/** A store that takes both of the house's wares. */
export const STORE = 62;
const STORE_CAPACITY = 50;
/** The fixture's general store. */
export const WAREHOUSE = 7;
/** How far (nodes) a {@link townRound} house stands from the next. */
export const TOWN_STEP = 10;
export const HUNTER_GENERAL_TRACK = 37;
/** What one body dresses into, of each ware. */
export const DRESSED = 2;
export const WARE_CAPACITY = 6;
/** The bodies its shelf takes. */
export const GAME_CAPACITY = 5;
const DRESS_ATOMIC = 49;
const DRESS_CLIP = 'viking_hunter_dress_game';
export const DRESS_TICKS = 12;
const MAP_CELLS = 48;

const SNARE_LANDSCAPE = 106;
export const TRACK_LANDSCAPE = 107;
/** The `[GfxLandscape]` records of the fixture's one snare and one track. */
export const SNARE_GFX = 906;
export const TRACK_GFX = 907;
/** The prey of desert ground (the fixture's deer). */
export const DESERT_PREY = 14;

export const HOUSE_GAME: HouseGame = {
  good: GAME,
  signsPerAnimal: 4,
  skillPct: 100,
  signs: [
    { landscapeType: SNARE_LANDSCAPE, atomic: HARVEST_CADAVER, times: 2, headings: [] },
    { landscapeType: TRACK_LANDSCAPE, atomic: HARVEST_CADAVER, times: 1, headings: [] },
  ],
  tribes: [COW],
  grounds: [{ climate: 'desert', tribes: [DESERT_PREY] }],
  hunterSharePct: [100, 50, 20],
};

export function hunterHouseContent(game: HouseGame = HOUSE_GAME): ContentSet {
  return parseContentSet(
    withLooks({
      manifest: TEST_MANIFEST,
      ...economyContent,
      ...combatContent,
      ...societyContent,
      tribes: societyContent.tribes.map((t) =>
        t.typeId === VIKING
          ? {
              ...t,
              atomicBindings: [
                ...(t.atomicBindings ?? []),
                { jobType: HUNTER, atomicId: DRESS_ATOMIC, animation: DRESS_CLIP },
              ],
            }
          : t,
      ),
      atomicAnimations: [
        ...societyContent.atomicAnimations,
        { id: DRESS_CLIP, name: DRESS_CLIP, length: DRESS_TICKS, events: [] },
      ],
      landscape: [
        ...economyContent.landscape,
        { typeId: SNARE_LANDSCAPE, id: 'snare' },
        { typeId: TRACK_LANDSCAPE, id: 'game_track' },
      ],
      landscapeGfx: [
        { index: SNARE_GFX, editName: 'snare', logicType: SNARE_LANDSCAPE },
        { index: TRACK_GFX, editName: 'track', logicType: TRACK_LANDSCAPE },
      ],
      goods: [
        ...economyContent.goods.map((g) =>
          g.typeId === MEAT ? { ...g, atomics: { harvest: HARVEST_CADAVER, produce: DRESS_ATOMIC } } : g,
        ),
        { typeId: GAME, id: 'game' },
      ],
      jobs: economyContent.jobs.map((j) =>
        j.typeId === HUNTER ? { ...j, allowedAtomics: [HARVEST_CADAVER, HUNTER_ATTACK, DRESS_ATOMIC] } : j,
      ),
      buildings: [
        ...economyContent.buildings,
        {
          typeId: HUNTER_HOUSE,
          id: 'hunter_house',
          kind: 'workplace',
          workers: [{ jobType: HUNTER, count: 2 }],
          stock: [
            { goodType: GAME, capacity: GAME_CAPACITY, input: true },
            { goodType: MEAT, capacity: WARE_CAPACITY, input: false },
            { goodType: LEATHER, capacity: WARE_CAPACITY, input: false },
          ],
          produces: [MEAT, LEATHER],
          recipes: [
            {
              inputs: [{ goodType: GAME, amount: 1 }],
              outputs: [
                { goodType: MEAT, amount: DRESSED },
                { goodType: LEATHER, amount: DRESSED },
              ],
            },
          ],
          game,
        },
        {
          typeId: STORE,
          id: 'wares_store',
          kind: 'storage',
          stock: [MEAT, LEATHER].map((goodType) => ({ goodType, capacity: STORE_CAPACITY, input: false })),
        },
      ],
    }),
  );
}

export function hunterHouseSim(
  game?: HouseGame,
  map: TerrainMap = grassCellMap(MAP_CELLS, MAP_CELLS),
): Simulation {
  return new Simulation({ seed: 3, content: hunterHouseContent(game), map });
}

/** A finished house of `player` anchored on half-cell node `(hx, hy)`, the hunters' house by default. */
export function houseAt(
  sim: Simulation,
  hx: number,
  hy: number,
  player: number,
  buildingType = HUNTER_HOUSE,
): Entity {
  const e = sim.world.create();
  sim.world.add(e, Building, { ...standingHouse(sim.content, buildingType, VIKING), built: ONE, level: 0 });
  sim.world.add(e, Position, positionOfNode(hx, hy));
  sim.world.add(e, Stockpile, { amounts: new Map() });
  sim.world.add(e, Owner, { player });
  return e;
}

/** A hunter posted at `house`, standing on half-cell node `(hx, hy)`. */
export function hunterAt(sim: Simulation, hx: number, hy: number, house: Entity): Entity {
  const e = settlerAt(sim, { jobType: HUNTER, tribe: VIKING, position: positionOfNode(hx, hy) });
  sim.world.add(e, Health, { hitpoints: 1000, max: 1000 });
  sim.world.add(e, Owner, { player: sim.world.get(house, Owner).player });
  sim.world.add(e, JobAssignment, { workplace: house });
  return e;
}

/** A passive cow on half-cell node `(hx, hy)` that neither fights back nor wanders. */
export function preyAt(sim: Simulation, hx: number, hy: number): Entity {
  const e = settlerAt(sim, { jobType: null, tribe: COW, position: positionOfNode(hx, hy) });
  sim.world.add(e, Health, { hitpoints: 1000, max: 1000 });
  return e;
}

/** A town of `player`'s warehouses round node `(hx, hy)`, as far as `reach` and never off the map's west or
 *  north edge, whose houses stand close enough that no ground among them is clear of buildings but where
 *  `missing` leaves one out. */
export function townRound(
  sim: Simulation,
  hx: number,
  hy: number,
  player: number,
  reach: number,
  missing: readonly { readonly hx: number; readonly hy: number }[] = [],
): void {
  for (let x = hx - reach; x <= hx + reach; x += TOWN_STEP)
    for (let y = hy - reach; y <= hy + reach; y += TOWN_STEP)
      if ((x !== hx || y !== hy) && x >= 0 && y >= 0 && !missing.some((at) => at.hx === x && at.hy === y))
        houseAt(sim, x, y, player, WAREHOUSE);
}

/** Block the six nodes round `(hx, hy)`, so no way leads in or out. */
export function wallRound(sim: Simulation, hx: number, hy: number): void {
  const wall = sim.world.create();
  sim.world.add(wall, Position, positionOfNode(hx, hy));
  stampResourceFootprintData(sim.world, wall, {
    walk: HEX_NEIGHBOUR_OFFSETS.map(({ dx, dy }) => ({ dx, dy })),
    build: [],
    work: [],
  });
}
