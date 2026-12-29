import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { EGYPTIAN } from '@open-northland/content/catalog/civilizations';
import { BUILDING_WAREHOUSE_00 } from '@open-northland/content/catalog/ids/index';
import { JOB_CARRIER, JOB_PRIEST } from '@open-northland/content/catalog/jobs';
import {
  cellAnchorNode,
  components,
  type Entity,
  entitiesWith,
  fx,
  type Simulation,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER, PRIMARY_TRIBE } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSettlerAtNode,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { placedPositionOf, positionOf } from '@open-northland/world/game/snapshot/index';
import { goodBySlug } from '../sandbox-queries.js';
import { toughen } from '../staging.js';
import type { SceneDefinition, StageOrder } from '../types.js';

/**
 * Two equal skirmishes, the west one under a wandering sandstorm: its fighters walk and strike more slowly, so
 * they lose far less health than the open one's. Further east two squads stand ready to march side by side,
 * one of your nation's and one of the enemy's. The extracted content also stands a charged pyramid with its
 * priests at hand, to call a storm from, and makes your fighters Egyptians, whom the storm slows less; the
 * committed catalogue has neither.
 */

const MAP_W = 184;
const MAP_H = 76;
const ROW_SIZE = 6;
const ROW_Y = 30;
const GAP = 6;
const SKIRMISHES = { stormed: 30, open: 92 } as const;
/** Long enough to outlast any look at the fights. */
const ENDURANCE = 1_000_000;
const RUN_TICKS = 480;
/** The pyramid's own storm. */
const STORM = {
  radius: 60,
  coreRadius: 30,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
  kin: { walkPacePct: 65, attackPacePct: 65, shotLossPct: 35 },
  wanderRadius: 30,
  wanderPace: 90,
} as const;
const GATHER_TICKS = 15 * TICKS_PER_SECOND;
const FULL_TICKS = 30 * TICKS_PER_SECOND;
const PYRAMID_AT = { x: 64, y: 58 } as const;
/** The middle of its picture, which rises north of its door. */
const PYRAMID_VIEW = { x: 65, y: 53 } as const;
const PRIESTS = 3;
/** A store beside it with the oil and the coins of several more charges. */
const STORE_AT = { x: 52, y: 58 } as const;
const STORED_OFFERINGS = 40;
/** Cells south of the pyramid its crew starts, clear of its front. */
const CREW_ROW = 6;
/** How much of the open fight's losses the stormed one may take at most: half the blows, and a slower
 *  walk up to them. */
const MOST_LOSS_SHARE = 0.75;
/** The two squads' ground: the columns they march between, and the first row of each. The rows span no more
 *  than one march's front keeps abreast, or the outer men would trail behind the others. */
const MARCH = {
  fromX: 140,
  toX: 170,
  eastOf: 124,
  rows: { own: 24, foreign: 28 },
  men: 3,
  files: [0, 2],
} as const;
const VIEW = { focus: { x: 35, y: 33 }, zoom: 0.6 } as const;
const MARCH_VIEW = { x: (MARCH.fromX + MARCH.toX) / 2, y: 28 } as const;

const { Health, SandBlown, Sandstorm, SettlerProgress, setStockAmount, Stance } = components;

interface Cast {
  readonly stormed: readonly Entity[];
  readonly open: readonly Entity[];
}
const casts = new WeakMap<Simulation, Cast>();

const stormHouse = (sim: Simulation) => sim.content.buildings.find((house) => house.sandstorm !== undefined);

const ownTribeOf = (sim: Simulation): number => (stormHouse(sim) === undefined ? PRIMARY_TRIBE : EGYPTIAN);

function skirmish(sim: Simulation, x: number): Entity[] {
  const fighters: Entity[] = [];
  const ownTribe = ownTribeOf(sim);
  for (let i = 0; i < ROW_SIZE; i++) {
    for (const [cellX, player, tribe] of [
      [x, HUMAN_PLAYER, ownTribe],
      [x + GAP, ENEMY_PLAYER, PRIMARY_TRIBE],
    ] as const) {
      const fighter = spawnSettlerAtNode(
        sim,
        ARMED.shortSword,
        cellAnchorNode(cellX, ROW_Y + i),
        player,
        tribe,
      );
      toughen(sim, fighter, ENDURANCE);
      sim.world.mut(fighter, Stance).mode = systems.MILITARY_MODE.ATTACK;
      fighters.push(fighter);
    }
  }
  return fighters;
}

function standSquads(sim: Simulation): void {
  for (const [row, tribe] of [
    [MARCH.rows.own, ownTribeOf(sim)],
    [MARCH.rows.foreign, PRIMARY_TRIBE],
  ] as const)
    for (const file of MARCH.files)
      for (let i = 0; i < MARCH.men; i++)
        spawnSettlerAtNode(
          sim,
          ARMED.shortSword,
          cellAnchorNode(MARCH.fromX + file, row + i),
          HUMAN_PLAYER,
          tribe,
        );
}

/** Both squads to the far column, or back once every man has passed the middle. */
function marchOrders(snapshot: WorldSnapshot): StageOrder[] {
  const marchers = entitiesWith(snapshot, 'Settler').flatMap((ent) => {
    const at = positionOf(ent, snapshot.tick);
    return at !== undefined && at.x > fx.fromInt(MARCH.eastOf) ? [{ entity: ent.id as Entity, at }] : [];
  });
  const back = marchers.every(({ at }) => at.x > fx.fromInt(MARCH_VIEW.x));
  return marchers.map(({ entity, at }) => {
    const way = MARCH.toX - MARCH.fromX;
    const x = fx.toInt(at.x) + (back ? -way : way);
    const to = cellAnchorNode(Math.min(x, MAP_W - 1), fx.toInt(at.y));
    return { by: 'admin', command: { kind: 'moveUnit', entity, x: to.hx, y: to.hy } };
  });
}

/** The pyramid stands east of its store, the scene's only other house. */
function chargeOrders(snapshot: WorldSnapshot): StageOrder[] {
  return entitiesWith(snapshot, 'Building')
    .filter((ent) => (placedPositionOf(ent)?.x ?? fx.fromInt(0)) > fx.fromInt(STORE_AT.x + CREW_ROW))
    .map((ent) => ({ by: 'admin', command: { kind: 'debugFillStockpile', target: ent.id as Entity } }));
}

const CHARGE = { label: 'charge', kind: 'orders', orders: chargeOrders } as const;
const GO = { label: 'go', kind: 'orders', orders: marchOrders } as const;

function standPyramid(sim: Simulation): void {
  const type = stormHouse(sim);
  if (type?.sandstorm === undefined) return;
  const { chargeGood } = type.sandstorm;
  const pyramid = placeBuiltSandboxBuilding(sim, type.typeId, PYRAMID_AT.x, PYRAMID_AT.y, HUMAN_PLAYER, {
    tribe: EGYPTIAN,
  });
  sim.enqueueSetup({ kind: 'debugFillStockpile', target: pyramid });
  const store = placeBuiltSandboxBuilding(sim, BUILDING_WAREHOUSE_00, STORE_AT.x, STORE_AT.y, HUMAN_PLAYER, {
    tribe: EGYPTIAN,
  });
  for (const offering of ['holy_oil', 'coin'])
    setStockAmount(sim.world, store, goodBySlug(sim, offering), STORED_OFFERINGS);
  for (let i = 0; i <= PRIESTS; i++) {
    const job = i < PRIESTS ? JOB_PRIEST : JOB_CARRIER;
    const person = spawnSettlerDirect(
      sim,
      job,
      PYRAMID_AT.x + i,
      PYRAMID_AT.y + CREW_ROW,
      HUMAN_PLAYER,
      EGYPTIAN,
    );
    if (job === JOB_PRIEST)
      sim.world.mut(person, SettlerProgress).learned = { job: [JOB_PRIEST], good: [chargeGood] };
    sim.enqueueSetup({ kind: 'assignWorker', entity: person, building: pyramid, jobPriority: [job] });
  }
}

function build(sim: Simulation): void {
  const cast = { stormed: skirmish(sim, SKIRMISHES.stormed), open: skirmish(sim, SKIRMISHES.open) };
  casts.set(sim, cast);
  const { hx, hy } = cellAnchorNode(SKIRMISHES.stormed + GAP / 2, ROW_Y + ROW_SIZE / 2);
  const fullAt = sim.tick + GATHER_TICKS;
  sim.world.add(sim.world.create(), Sandstorm, {
    player: HUMAN_PLAYER,
    tribe: EGYPTIAN,
    hx,
    hy,
    fromHx: hx,
    fromHy: hy,
    toHx: hx,
    toHy: hy,
    legFrom: sim.tick,
    legUntil: fullAt,
    startedAt: sim.tick,
    fullAt,
    until: fullAt + FULL_TICKS,
    ...STORM,
  });
  standSquads(sim);
  standPyramid(sim);
}

const lost = (sim: Simulation, fighters: readonly Entity[]): number =>
  fighters.reduce((sum, e) => sum + ENDURANCE - (sim.world.tryGet(e, Health)?.hitpoints ?? 0), 0);

export const sandstormScene: SceneDefinition = {
  id: 'sandstorm',
  seed: 17,
  terrain: grassTerrain(MAP_W, MAP_H),
  graphicTribes: [PRIMARY_TRIBE, EGYPTIAN],
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [
    { id: 'fights', focus: VIEW.focus, zoom: VIEW.zoom, actions: [CHARGE] },
    { id: 'march', focus: MARCH_VIEW, zoom: VIEW.zoom, actions: [GO, CHARGE] },
    { id: 'pyramid', focus: PYRAMID_VIEW, zoom: VIEW.zoom, actions: [CHARGE] },
  ],
  checks: [
    {
      label: 'the storm holds every fighter under it and no other',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const blown = (e: Entity): boolean => sim.world.has(e, SandBlown);
        return cast.stormed.every(blown) && !cast.open.some(blown);
      },
    },
    {
      label: 'the fighters in the storm lose far less health than those outside it',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const open = lost(sim, cast.open);
        return open > 0 && lost(sim, cast.stormed) < open * MOST_LOSS_SHARE;
      },
    },
  ],
};
