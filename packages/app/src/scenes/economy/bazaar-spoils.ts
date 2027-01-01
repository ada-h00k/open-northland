import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { SARACEN } from '@open-northland/content/catalog/civilizations';
import { BUILDING_HOME_00 } from '@open-northland/content/catalog/ids/index';
import { JOB_CIVILIST, JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { cellAnchorNode, components, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSettlerAtNode,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { makeTarget, toughen } from '../staging.js';
import type { SceneDefinition } from '../types.js';
import { marketTypeOf, standBazaar } from './bazaar.js';

/**
 * Saracens raid a small Viking camp east of their bazaar: its soldiers, its settlers and its home each bring the
 * bazaar trade value, every one at a lower rate than the last. The merchants save it up, set to buy iron. Only
 * the extracted content has the bazaar; the committed catalogue shows the raid alone.
 */

const MAP_W = 52;
const MAP_H = 30;
const BAZAAR_AT = { x: 12, y: 13 } as const;
const RAIDERS = 6;
const RAIDERS_AT = { x: 22, y: 12 } as const;
const GUARDS = 12;
const GUARDS_AT = { x: 32, y: 10 } as const;
const GUARDS_A_ROW = 4;
const SETTLERS = 5;
const SETTLERS_AT = { x: 38, y: 17 } as const;
const HOME_AT = { x: 44, y: 13 } as const;
/** Enough for a raider to outlast the camp, and little enough for the home to fall within the run. */
const RAIDER_HITPOINTS = 100_000;
const HOME_HITPOINTS = 4000;
const BOUGHT = ['iron'] as const;
/** About three minutes: the raid and the quiet after it. */
const RUN_TICKS = 2200;

const { Building, Health, MarketTrade, Owner } = components;

function build(sim: Simulation): void {
  const type = marketTypeOf(sim);
  if (type !== undefined) standBazaar(sim, type, BAZAAR_AT, { sold: [], bought: BOUGHT });
  const home = placeBuiltSandboxBuilding(sim, BUILDING_HOME_00, HOME_AT.x, HOME_AT.y, ENEMY_PLAYER, {
    tribe: VIKING,
  });
  sim.world.mut(home, Health).hitpoints = HOME_HITPOINTS;
  const camp = [
    ...Array.from({ length: GUARDS }, (_, i) =>
      spawnSettlerDirect(
        sim,
        JOB_SOLDIER,
        GUARDS_AT.x + (i % GUARDS_A_ROW),
        GUARDS_AT.y + 2 * Math.floor(i / GUARDS_A_ROW),
        ENEMY_PLAYER,
        VIKING,
      ),
    ),
    ...Array.from({ length: SETTLERS }, (_, i) =>
      spawnSettlerDirect(sim, JOB_CIVILIST, SETTLERS_AT.x + i, SETTLERS_AT.y, ENEMY_PLAYER, VIKING),
    ),
  ];
  for (const e of camp) makeTarget(sim, e);
  for (let i = 0; i < RAIDERS; i++) {
    const at = cellAnchorNode(RAIDERS_AT.x, RAIDERS_AT.y + i);
    const raider = spawnSettlerAtNode(sim, ARMED.longSword, at, HUMAN_PLAYER, SARACEN);
    toughen(sim, raider, RAIDER_HITPOINTS);
    for (const [step, target] of [...camp.filter((_, n) => n % RAIDERS === i), home].entries())
      sim.enqueueSetup({ kind: 'attackUnit', entity: raider, target, ...(step > 0 ? { queued: true } : {}) });
  }
}

const enemiesLeft = (sim: Simulation): number =>
  [...sim.world.query(Health, Owner)].filter((e) => sim.world.get(e, Owner).player === ENEMY_PLAYER).length;

/** What the raid brought the bazaar; undefined without one. */
function spoilsOf(sim: Simulation): number | undefined {
  const type = marketTypeOf(sim);
  for (const e of sim.world.query(Building))
    if (sim.world.get(e, Building).buildingType === type)
      return sim.world.tryGet(e, MarketTrade)?.spoils ?? 0;
  return undefined;
}

export const bazaarSpoilsScene: SceneDefinition = {
  id: 'bazaar-spoils',
  seed: 47,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  graphicTribes: [VIKING, SARACEN],
  initialZoom: 0.8,
  needs: false,
  progression: false,
  runTicks: RUN_TICKS,
  checks: [
    { label: 'the camp is wiped out', predicate: (sim) => enemiesLeft(sim) === 0 },
    {
      label: 'a bazaar, where the content has one, has earned by the raid',
      predicate: (sim) => spoilsOf(sim) !== 0,
    },
  ],
};
