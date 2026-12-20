import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { BYZANTINE, EGYPTIAN, FRANK, SARACEN } from '@open-northland/content/catalog/civilizations';
import { JOB_SOLDIER } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { goodBySlug, yardGood } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

const { Health, Stance, ThrowCooldown, writeEquipSlot } = components;

/** One lane a nation, a spearman's and a swordsman's side by side: each walks at a target that stands
 *  still, throws on the way in and closes to melee. */
const NATIONS = [VIKING, FRANK, BYZANTINE, SARACEN, EGYPTIAN] as const;
const THROWERS = [
  { who: ARMED.ironSpear, x: 3 },
  { who: ARMED.longSword, x: 16 },
];
const TARGET_AHEAD_CELLS = 7;
const FIRST_LANE_Y = 3;
const LANE_STEP = 3;
const ENDURANCE = 1_000_000;
/** The five pile states of the good on the ground, one javelin to five. */
const PILES = { x: 3, y: 19, step: 2, states: 5 };
const RUN_TICKS = 150;

interface Cast {
  readonly throwers: readonly Entity[];
  readonly targets: readonly Entity[];
}
const casts = new WeakMap<Simulation, Cast>();

function build(sim: Simulation): void {
  const javelin = goodBySlug(sim, 'javelin');
  const throwers: Entity[] = [];
  const targets: Entity[] = [];
  for (const [lane, tribe] of NATIONS.entries()) {
    const y = FIRST_LANE_Y + lane * LANE_STEP;
    for (const { who, x } of THROWERS) {
      const thrower = spawnSettlerAtNode(sim, who, cellAnchorNode(x, y), HUMAN_PLAYER, tribe);
      writeEquipSlot(sim.world, thrower, 'misc', 0, { goodType: javelin, degreeOfUse: fx.fromInt(0) });
      const target = spawnSettlerAtNode(
        sim,
        JOB_SOLDIER,
        cellAnchorNode(x + TARGET_AHEAD_CELLS, y),
        ENEMY_PLAYER,
        tribe,
      );
      sim.world.mut(target, Health).hitpoints = ENDURANCE;
      sim.world.mut(target, Stance).mode = systems.MILITARY_MODE.IGNORE;
      components.setMissionBehaviour(sim.world, target, MISSION_BEHAVIOUR.PASSIVE, true);
      sim.enqueueSetup({ kind: 'attackUnit', entity: thrower, target });
      throwers.push(thrower);
      targets.push(target);
    }
  }
  for (let amount = 1; amount <= PILES.states; amount++) {
    const node = cellAnchorNode(PILES.x + (amount - 1) * PILES.step, PILES.y);
    sim.enqueueSetup({ kind: 'dropGood', good: javelin, x: node.hx, y: node.hy, amount });
  }
  casts.set(sim, { throwers, targets });
}

const PILED = (PILES.states * (PILES.states + 1)) / 2;

export const javelinScene: SceneDefinition = {
  id: 'javelin',
  seed: 41,
  terrain: grassTerrain(28, 23),
  graphicTribes: NATIONS,
  initialZoom: 1,
  runTicks: RUN_TICKS,
  build,
  checks: [
    {
      label: 'every soldier carrying a javelin throws it on the way in',
      predicate: (sim) => casts.get(sim)?.throwers.every((e) => sim.world.has(e, ThrowCooldown)) ?? false,
    },
    {
      label: 'every target is wounded',
      predicate: (sim) =>
        casts.get(sim)?.targets.every((e) => sim.world.get(e, Health).hitpoints < ENDURANCE) ?? false,
    },
    {
      label: 'javelins lie on the ground in piles of one to five',
      predicate: (sim) => yardGood(sim, goodBySlug(sim, 'javelin')) === PILED,
    },
  ],
};
