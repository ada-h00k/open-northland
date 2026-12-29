import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { FRANK } from '@open-northland/content/catalog/civilizations';
import { cellAnchorNode, components, type Entity, fx, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SoldierSpawn, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import { makeTarget } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { ensureEquipment, Health, writeEquipSlot } = components;

interface Lane {
  readonly who: SoldierSpawn;
  /** Map points the bowman stands ahead as he sets off. */
  readonly ahead: number;
  /** In boots and chain, a tick a step faster than the bowman. */
  readonly dressed?: true;
}

const BESIDE = 1;
const LANES: readonly Lane[] = [
  { who: ARMED.shortSword, ahead: BESIDE },
  { who: ARMED.ironSpear, ahead: BESIDE },
  { who: ARMED.shortSword, ahead: 3, dressed: true },
];
const CHASER_X = 4;
/** Where a bowman walks to; the run ends before he gets there, so every blow lands on one walking away. */
const FLIGHT_X = 36;
const FIRST_LANE_Y = 3;
const LANE_STEP = 4;
const ENDURANCE = 1_000_000;
const RUN_TICKS = 300;

const runners = new WeakMap<Simulation, readonly Entity[]>();

function wear(sim: Simulation, e: Entity, group: 'armor' | 'boots', slug: string): void {
  writeEquipSlot(sim.world, e, group, 0, { goodType: goodBySlug(sim, slug), degreeOfUse: fx.fromInt(0) });
}

function build(sim: Simulation): void {
  runners.set(
    sim,
    LANES.map(({ who, ahead, dressed }, lane) => {
      const y = FIRST_LANE_Y + lane * LANE_STEP;
      const at = cellAnchorNode(CHASER_X, y);
      const chaser = spawnSettlerAtNode(sim, who, at, HUMAN_PLAYER, VIKING);
      if (dressed) {
        ensureEquipment(sim.world, chaser);
        wear(sim, chaser, 'boots', 'shoes');
        wear(sim, chaser, 'armor', 'armor_chain');
      }
      const from = { hx: at.hx + ahead, hy: at.hy };
      const bowman = spawnSettlerAtNode(sim, ARMED.longBow, from, ENEMY_PLAYER, FRANK);
      sim.world.mut(bowman, Health).hitpoints = ENDURANCE;
      makeTarget(sim, bowman);
      const away = cellAnchorNode(FLIGHT_X, y);
      sim.enqueueSetup({ kind: 'moveUnit', entity: bowman, x: away.hx, y: away.hy });
      sim.enqueueSetup({ kind: 'attackUnit', entity: chaser, target: bowman });
      return bowman;
    }),
  );
}

/** A Viking swordsman and a spearman beside Frank long bowmen who walk away as the swings begin, and a swordsman
 *  in boots and chain behind a bowman already on his way, a lane each. */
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
      label: 'a bowman who walks away takes the swing begun beside him and the ones of a slightly faster man',
      predicate: (sim) =>
        runners.get(sim)?.every((e) => sim.world.get(e, Health).hitpoints < ENDURANCE) ?? false,
    },
  ],
};
