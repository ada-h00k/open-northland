import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { carry, makeTarget, toughen } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Agility, Equipment, Health, Position, Stance } = components;
const POTION = 'potion_agility';
const POTION_SLOT = 0;
const VIEW = { focus: { x: 11, y: 10 }, zoom: 1.2 };
/** Long enough for the first arrows to land, so the scene opens on a body already under the potion. */
const RUN_TICKS = 90;
/** Two rows: a swordsman who carries the potion and a plain one, each under two bowmen. */
const AGILE_ROW = 4;
const PLAIN_ROW = 8;
const TARGET_X = 6;
const BOWMEN_X = [11, 12] as const;
/** Below them two more walk east side by side, one with the potion, each under two bowmen of its own. */
const WALK = { fromX: 2, toX: 52, agileRow: 14, plainRow: 17, archersX: 9 };
/** Hit points that outlast the volleys, so the potion can be watched through its sips. */
const ENDURANCE = 1_000_000;

interface Cast {
  readonly agile: Entity;
  readonly plain: Entity;
  readonly agileWalker: Entity;
  readonly plainWalker: Entity;
}
const casts = new WeakMap<Simulation, Cast>();

/** A swordsman who never strikes back under fire, with the potion when `potion` is set. */
function target(sim: Simulation, x: number, y: number, potion: boolean): Entity {
  const e = spawnSettlerAtNode(sim, ARMED.longSword, cellAnchorNode(x, y), HUMAN_PLAYER);
  toughen(sim, e, ENDURANCE);
  makeTarget(sim, e);
  if (potion) carry(sim, e, [POTION]);
  return e;
}

function walker(sim: Simulation, y: number, potion: boolean): Entity {
  const e = target(sim, WALK.fromX, y, potion);
  const to = cellAnchorNode(WALK.toX, y);
  sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: to.hx, y: to.hy });
  return e;
}

function bowmen(sim: Simulation, xs: readonly number[], y: number, at: Entity): void {
  for (const x of xs) {
    const e = spawnSettlerAtNode(sim, ARMED.longBow, cellAnchorNode(x, y), ENEMY_PLAYER);
    sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
    sim.enqueueSetup({ kind: 'attackUnit', entity: e, target: at });
  }
}

function build(sim: Simulation): void {
  const agile = target(sim, TARGET_X, AGILE_ROW, true);
  const plain = target(sim, TARGET_X, PLAIN_ROW, false);
  bowmen(sim, BOWMEN_X, AGILE_ROW, agile);
  bowmen(sim, BOWMEN_X, PLAIN_ROW, plain);
  const agileWalker = walker(sim, WALK.agileRow, true);
  const plainWalker = walker(sim, WALK.plainRow, false);
  bowmen(sim, [WALK.archersX, WALK.archersX + 1], WALK.agileRow - 2, agileWalker);
  bowmen(sim, [WALK.archersX, WALK.archersX + 1], WALK.plainRow + 2, plainWalker);
  casts.set(sim, { agile, plain, agileWalker, plainWalker });
}

export const agilityScene: SceneDefinition = {
  id: 'agility',
  seed: 31,
  terrain: grassTerrain(56, 24),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [{ id: 'volley', focus: VIEW.focus, zoom: VIEW.zoom, actions: [] }],
  checks: [
    {
      label: 'a swordsman an arrow is about to wound drinks the potion and is agile',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const held = sim.world.tryGet(cast.agile, Equipment)?.misc[POTION_SLOT];
        const drunk = held == null || held.degreeOfUse > fx.fromInt(0);
        return drunk && sim.world.has(cast.agile, Agility);
      },
    },
    {
      label: 'a swordsman without the potion takes the arrows as they come',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const struck = sim.world.get(cast.plain, Health).hitpoints < ENDURANCE;
        return struck && !sim.world.has(cast.plain, Agility);
      },
    },
    {
      label: 'the walker with the potion has pulled ahead of the plain one',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const x = (e: Entity) => sim.world.get(e, Position).x;
        return x(cast.agileWalker) > x(cast.plainWalker);
      },
    },
  ],
};
