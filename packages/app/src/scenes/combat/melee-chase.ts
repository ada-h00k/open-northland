import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { FRANK } from '@open-northland/content/catalog/civilizations';
import { cellAnchorNode, components, type Entity, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SoldierSpawn, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { makeTarget } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Health } = components;

const CHASERS: readonly SoldierSpawn[] = [ARMED.shortSword, ARMED.ironSpear];
const CHASER_X = 4;
/** Where a bowman walks to; the run ends before he gets there, so every blow lands on one walking away. */
const FLIGHT_X = 36;
const FIRST_LANE_Y = 3;
const LANE_STEP = 4;
const ENDURANCE = 1_000_000;
const RUN_TICKS = 300;

const runners = new WeakMap<Simulation, readonly Entity[]>();

function build(sim: Simulation): void {
  runners.set(
    sim,
    CHASERS.map((who, lane) => {
      const y = FIRST_LANE_Y + lane * LANE_STEP;
      const at = cellAnchorNode(CHASER_X, y);
      const chaser = spawnSettlerAtNode(sim, who, at, HUMAN_PLAYER, VIKING);
      const beside = { hx: at.hx + 1, hy: at.hy };
      const bowman = spawnSettlerAtNode(sim, ARMED.longBow, beside, ENEMY_PLAYER, FRANK);
      sim.world.mut(bowman, Health).hitpoints = ENDURANCE;
      makeTarget(sim, bowman);
      const away = cellAnchorNode(FLIGHT_X, y);
      sim.enqueueSetup({ kind: 'moveUnit', entity: bowman, x: away.hx, y: away.hy });
      sim.enqueueSetup({ kind: 'attackUnit', entity: chaser, target: bowman });
      return bowman;
    }),
  );
}

/** A Viking swordsman and a spearman beside Frank long bowmen who walk away as the swings begin, a lane each. */
export const meleeChaseScene: SceneDefinition = {
  id: 'melee-chase',
  seed: 45,
  terrain: grassTerrain(40, 14),
  graphicTribes: [VIKING, FRANK],
  initialZoom: 1,
  runTicks: RUN_TICKS,
  build,
  checks: [
    {
      label: 'the swing begun beside a bowman lands on him after his first step away',
      predicate: (sim) =>
        runners.get(sim)?.every((e) => sim.world.get(e, Health).hitpoints < ENDURANCE) ?? false,
    },
  ],
};
