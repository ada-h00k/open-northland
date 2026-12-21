import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { FRANK } from '@open-northland/content/catalog/civilizations';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { goodBySlug, yardGood } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

const { Health, Position, Stance, ThrowCooldown, writeEquipSlot } = components;

interface Lane {
  readonly who: (typeof ARMED)[keyof typeof ARMED];
  readonly flees: boolean;
  readonly javelin: boolean;
}
const LANES: readonly Lane[] = [
  { who: ARMED.longSword, flees: false, javelin: false },
  { who: ARMED.ironSpear, flees: false, javelin: false },
  { who: ARMED.shortSword, flees: true, javelin: false },
  { who: ARMED.longSword, flees: true, javelin: false },
  { who: ARMED.ironSpear, flees: true, javelin: false },
  { who: ARMED.woodenSpear, flees: true, javelin: false },
  { who: ARMED.longSword, flees: false, javelin: true },
  { who: ARMED.ironSpear, flees: false, javelin: true },
];
const THROWER_X = 3;
/** Three cells east is six map points, the far end of the axe's band. A bowman who walks away starts a
 *  cell nearer: a chaser walks no faster than he does, so one who starts at the band's end stays out of
 *  it after a miss. */
const TARGET_AHEAD_CELLS = 3;
const FLEEING_AHEAD_CELLS = 2;
/** Where a fleeing bowman walks to, at the map's far side, and the cell he never gets past while the roots
 *  hold him for the blows. */
const FLIGHT_X = 34;
const HELD_SHORT_X = FLIGHT_X / 2;
const FIRST_LANE_Y = 3;
const LANE_STEP = 3;
const ENDURANCE = 1_000_000;
/** The five pile states of the good on the ground, one axe to five. */
const PILES = { x: 6, y: 1, step: 2, states: 5 };
const RUN_TICKS = 300;

/** A soldier sent after a bowman who walks away. */
export interface FleeingLane {
  readonly thrower: Entity;
  readonly bowman: Entity;
}

interface Cast {
  readonly throwers: readonly Entity[];
  readonly dual: readonly Entity[];
  readonly targets: readonly Entity[];
  readonly fleeing: readonly FleeingLane[];
}
const casts = new WeakMap<Simulation, Cast>();

function build(sim: Simulation): void {
  const axe = goodBySlug(sim, 'throwing_axe');
  const javelin = goodBySlug(sim, 'javelin');
  const throwers: Entity[] = [];
  const dual: Entity[] = [];
  const targets: Entity[] = [];
  const fleeing: FleeingLane[] = [];
  for (const [lane, { who, flees, javelin: both }] of LANES.entries()) {
    const y = FIRST_LANE_Y + lane * LANE_STEP;
    const thrower = spawnSettlerAtNode(sim, who, cellAnchorNode(THROWER_X, y), HUMAN_PLAYER, VIKING);
    const carried = both ? [javelin, axe] : [axe];
    for (const [slot, goodType] of carried.entries()) {
      writeEquipSlot(sim.world, thrower, 'misc', slot, { goodType, degreeOfUse: fx.fromInt(0) });
    }
    const target = spawnSettlerAtNode(
      sim,
      ARMED.longBow,
      cellAnchorNode(THROWER_X + (flees ? FLEEING_AHEAD_CELLS : TARGET_AHEAD_CELLS), y),
      ENEMY_PLAYER,
      FRANK,
    );
    sim.world.mut(target, Health).hitpoints = ENDURANCE;
    sim.world.mut(target, Stance).mode = systems.MILITARY_MODE.IGNORE;
    components.setMissionBehaviour(sim.world, target, MISSION_BEHAVIOUR.PASSIVE, true);
    if (flees) {
      const away = cellAnchorNode(FLIGHT_X, y);
      sim.enqueueSetup({ kind: 'moveUnit', entity: target, x: away.hx, y: away.hy });
      fleeing.push({ thrower, bowman: target });
    }
    sim.enqueueSetup({ kind: 'attackUnit', entity: thrower, target });
    throwers.push(thrower);
    if (both) dual.push(thrower);
    targets.push(target);
  }
  for (let amount = 1; amount <= PILES.states; amount++) {
    const node = cellAnchorNode(PILES.x + (amount - 1) * PILES.step, PILES.y);
    sim.enqueueSetup({ kind: 'dropGood', good: axe, x: node.hx, y: node.hy, amount });
  }
  casts.set(sim, { throwers, dual, targets, fleeing });
}

const PILED = (PILES.states * (PILES.states + 1)) / 2;
const BOTH_GOODS = 2;

/** The lanes whose bowman walks away, once the scene is built. */
export function fleeingLanesOf(sim: Simulation): readonly FleeingLane[] {
  return casts.get(sim)?.fleeing ?? [];
}

/**
 * Viking soldiers with throwing axes against Frank long bowmen who never shoot back, a lane each. A bowman
 * stands or walks away; every axe that strikes stuns him and roots him to the spot, so the thrower walks up
 * and lands his blow. The last lanes carry a javelin as well and throw both, each on its own wait.
 */
export const throwingAxeScene: SceneDefinition = {
  id: 'throwing-axe',
  seed: 43,
  terrain: grassTerrain(38, 28),
  graphicTribes: [VIKING, FRANK],
  initialZoom: 1,
  runTicks: RUN_TICKS,
  build,
  checks: [
    {
      label: 'every soldier carrying a throwing axe throws it',
      predicate: (sim) => casts.get(sim)?.throwers.every((e) => sim.world.has(e, ThrowCooldown)) ?? false,
    },
    {
      label: 'a soldier carrying a javelin and an axe throws both, each on its own wait',
      predicate: (sim) =>
        casts.get(sim)?.dual.every((e) => sim.world.tryGet(e, ThrowCooldown)?.waits.length === BOTH_GOODS) ??
        false,
    },
    {
      label: 'every bowman is wounded',
      predicate: (sim) =>
        casts.get(sim)?.targets.every((e) => sim.world.get(e, Health).hitpoints < ENDURANCE) ?? false,
    },
    {
      label: 'no bowman walking away gets far: the roots hold him for the blows',
      predicate: (sim) =>
        casts
          .get(sim)
          ?.fleeing.every(({ bowman }) => sim.world.get(bowman, Position).x < fx.fromInt(HELD_SHORT_X)) ??
        false,
    },
    {
      label: 'throwing axes lie on the ground in piles of one to five',
      predicate: (sim) => yardGood(sim, goodBySlug(sim, 'throwing_axe')) === PILED,
    },
  ],
};
