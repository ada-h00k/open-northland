import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { BUILDING_WAREHOUSE_00 } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER } from '@open-northland/content/catalog/jobs';
import { components, type Entity, type Simulation, TICKS_PER_SECOND } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  CIVILIAN,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import { hire } from '../setting.js';
import type { SceneDefinition } from '../types.js';

/**
 * Byzantine homes from one family to seven, each a few seconds short of its next coin, and a warehouse whose
 * porters fetch the coins.
 */

const MAP_W = 36;
const MAP_H = 26;
/** Near enough to every home for its porters to fetch there. */
const STORE_AT = { x: 18, y: 15 } as const;
const PORTERS = 2;
interface TaxedHome {
  readonly ref: string;
  readonly x: number;
  readonly y: number;
  readonly families: number;
  /** Game seconds until its first coin. */
  readonly dueIn: number;
}
const HOMES: readonly TaxedHome[] = [
  { ref: 'home_level_04', x: 11, y: 7, families: 7, dueIn: 4 },
  { ref: 'home_level_04', x: 18, y: 7, families: 5, dueIn: 9 },
  { ref: 'home_level_03', x: 25, y: 7, families: 4, dueIn: 14 },
  { ref: 'home_level_02', x: 11, y: 19, families: 3, dueIn: 19 },
  { ref: 'home_level_00', x: 25, y: 19, families: 1, dueIn: 24 },
];
const PEOPLE_BELOW = 4;
const PEOPLE_COLUMNS = 5;
/** Long enough for every home's coin to fall and to reach the warehouse. */
const RUN_TICKS = 150 * TICKS_PER_SECOND;
const INITIAL_ZOOM = 0.75;

const { FULL_HOME_TAX, HomeTax, Lodgings, Marriage, Residence, Stockpile } = components;

function settle(sim: Simulation, home: Entity, at: TaxedHome): void {
  const own = { tribe: BYZANTINE };
  for (let i = 0; i < at.families; i++) {
    const x = at.x - 2 + (i % PEOPLE_COLUMNS);
    const y = at.y + PEOPLE_BELOW + Math.floor(i / PEOPLE_COLUMNS);
    const husband = spawnSandboxSettlerDirect(sim, JOB_CARRIER, x, y, HUMAN_PLAYER, own);
    const wife = spawnSandboxSettlerDirect(sim, CIVILIAN.woman, x, y, HUMAN_PLAYER, own);
    sim.world.add(wife, Marriage, { spouse: husband, child: null });
    sim.world.add(husband, Marriage, { spouse: wife, child: null });
    for (const e of [husband, wife]) sim.world.add(e, Residence, { home, since: 0 });
  }
}

function build(sim: Simulation): void {
  sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: HUMAN_PLAYER, tribes: [BYZANTINE] });
  const own = { tribe: BYZANTINE };
  const store = placeBuiltSandboxBuilding(
    sim,
    BUILDING_WAREHOUSE_00,
    STORE_AT.x,
    STORE_AT.y,
    HUMAN_PLAYER,
    own,
  );
  for (let i = 0; i < PORTERS; i++) {
    const x = STORE_AT.x + 2 * i;
    const porter = spawnSandboxSettlerDirect(
      sim,
      JOB_CARRIER,
      x,
      STORE_AT.y + PEOPLE_BELOW,
      HUMAN_PLAYER,
      own,
    );
    hire(sim, porter, store, BUILDING_WAREHOUSE_00);
  }
  const rule = sim.content.tribes.find((tribe) => tribe.typeId === BYZANTINE)?.homeTax;
  const furniture = sim.content.goods.find((good) => good.homeQuality?.effect === 'lodging')?.homeQuality;
  if (rule === undefined || furniture === undefined) throw new Error('byzantine-tax scene: no home tax');
  for (const at of HOMES) {
    const home = placeBuiltSandboxBuilding(sim, at.ref, at.x, at.y, HUMAN_PLAYER, own);
    const size = sim.content.buildings.find((row) => row.id === at.ref)?.homeSize ?? 0;
    const lodgers = Math.max(0, at.families - size);
    if (lodgers > 0)
      sim.world.add(home, Lodgings, {
        pieces: Array.from({ length: lodgers }, () => furniture.deliveryValue),
      });
    settle(sim, home, at);
    const seconds = rule.seconds[at.families - 1] ?? 1;
    sim.world.add(home, HomeTax, {
      payers: at.families,
      filled: Math.max(0, FULL_HOME_TAX - Math.ceil(FULL_HOME_TAX / seconds) * at.dueIn),
    });
  }
}

export const byzantineTaxScene: SceneDefinition = {
  id: 'byzantine-tax',
  seed: 74,
  terrain: grassTerrain(MAP_W, MAP_H),
  graphicTribes: [BYZANTINE],
  initialZoom: INITIAL_ZOOM,
  progression: false,
  build,
  runTicks: RUN_TICKS,
  stages: [{ id: 'homes', focus: { x: 18, y: 13 }, zoom: INITIAL_ZOOM, actions: [] }],
  checks: [
    {
      label: 'every home brought its coin, and the bars fill anew',
      predicate: (sim) =>
        [...sim.world.query(HomeTax)].every((e) => sim.world.get(e, HomeTax).filled < FULL_HOME_TAX / 2),
    },
    {
      label: 'the porters took the coins to the warehouse',
      predicate: (sim) => {
        const coin = goodBySlug(sim, 'coin');
        return [...sim.world.query(Stockpile)].some(
          (e) => !sim.world.has(e, HomeTax) && sim.world.get(e, Stockpile).amounts.get(coin) === HOMES.length,
        );
      },
    },
  ],
};
