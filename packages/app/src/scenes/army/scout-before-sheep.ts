import { ANIMAL_TRIBE_SHEEP } from '@open-northland/content/catalog/animal-tribes';
import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_SCOUT } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { components, type Entity, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  isPlayedAs,
  spawnAnimalHerdDirect,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { holdsSometimeDuring } from '../runtime.js';
import { standPalisade } from '../setting.js';
import type { SceneDefinition } from '../types.js';

/**
 * A red soldier picking its own target: a blue sheep herd grazes nearer than a blue scout beyond a
 * palisade wall, and the scout carries a script's invulnerable shield. The soldier goes for the scout,
 * breaks the wall on its way, and strikes the shielded scout without taking a hitpoint, while the sheep
 * stay untouched.
 */

const MAP_W = 30;
const MAP_H = 14;
const SOLDIER_CELL = { x: 10, y: 5 } as const;
/** West of the soldier, out of its path to the wall and still nearer than the scout. */
const SHEEP_CELL = { x: 3, y: 5 } as const;
/** South of the wall row, within sight of the soldier, the one enemy a soldier picks before animals. */
const SCOUT_CELL = { x: 16, y: 10 } as const;
/** Half-cell row of the palisade line: the scene's map is 2W x 2H nodes. */
const WALL_HY = 14;
const SHEEP_COUNT = 2;
const RUN_TICKS = 600;

const { AttackOrder, CurrentAtomic, Engagement, Health, Owner, Palisade, Settler, Stance } = components;

function build(sim: Simulation): void {
  const soldier = spawnSettlerDirect(sim, ARMED.shortSword, SOLDIER_CELL.x, SOLDIER_CELL.y, ENEMY_PLAYER);
  sim.world.mut(soldier, Stance).mode = systems.MILITARY_MODE.ATTACK;
  spawnAnimalHerdDirect(sim, ANIMAL_TRIBE_SHEEP, SHEEP_CELL.x, SHEEP_CELL.y, {
    count: SHEEP_COUNT,
    owner: HUMAN_PLAYER,
  });
  for (let hx = 0; hx < MAP_W * 2; hx++) standPalisade(sim, hx, WALL_HY, HUMAN_PLAYER);
  const scout = spawnSettlerDirect(sim, JOB_SCOUT, SCOUT_CELL.x, SCOUT_CELL.y, HUMAN_PLAYER);
  // DEFEND keeps a non-fighter standing under blows; the shield keeps its hitpoints whole.
  sim.world.mut(scout, Stance).mode = systems.MILITARY_MODE.DEFEND;
  components.setMissionBehaviour(sim.world, scout, MISSION_BEHAVIOUR.INVULNERABLE, true);
}

function soldierOf(sim: Simulation): Entity | undefined {
  return [...sim.world.query(Settler, Owner)].find(
    (e) => sim.world.get(e, Owner).player === ENEMY_PLAYER && isPlayedAs(sim, e, ARMED.shortSword),
  );
}

function scoutOf(sim: Simulation): Entity | undefined {
  return [...sim.world.query(Settler, Owner)].find(
    (e) =>
      sim.world.get(e, Owner).player === HUMAN_PLAYER &&
      systems.playedJobOf(sim.world, sim.content, e) === JOB_SCOUT,
  );
}

function sheepOf(sim: Simulation): Entity[] {
  return [...sim.world.query(Settler, Owner)].filter(
    (e) =>
      sim.world.get(e, Owner).player === HUMAN_PLAYER &&
      sim.world.get(e, Settler).tribe === ANIMAL_TRIBE_SHEEP,
  );
}

function sheepPicked(sim: Simulation): boolean {
  const soldier = soldierOf(sim);
  if (soldier === undefined) return false;
  const sheep = new Set(sheepOf(sim));
  const held = sim.world.tryGet(soldier, Engagement)?.target;
  const ordered = sim.world.tryGet(soldier, AttackOrder)?.target;
  const effect = sim.world.tryGet(soldier, CurrentAtomic)?.effect;
  const struck = effect?.kind === 'attack' ? effect.target : undefined;
  return (
    (held !== undefined && sheep.has(held)) ||
    (ordered !== undefined && sheep.has(ordered)) ||
    (struck !== undefined && sheep.has(struck))
  );
}

function scoutHeld(sim: Simulation): boolean {
  const soldier = soldierOf(sim);
  const scout = scoutOf(sim);
  return (
    soldier !== undefined && scout !== undefined && sim.world.tryGet(soldier, Engagement)?.target === scout
  );
}

function scoutStruck(sim: Simulation): boolean {
  const soldier = soldierOf(sim);
  const scout = scoutOf(sim);
  if (soldier === undefined || scout === undefined) return false;
  const effect = sim.world.tryGet(soldier, CurrentAtomic)?.effect;
  return effect?.kind === 'attack' && effect.target === scout;
}

function wallStruck(sim: Simulation): boolean {
  for (const e of sim.world.query(Palisade, Health)) {
    if (sim.world.get(e, Health).hitpoints < sim.world.get(e, Health).max) return true;
  }
  return false;
}

function sheepWhole(sim: Simulation): boolean {
  const sheep = sheepOf(sim);
  return (
    sheep.length === SHEEP_COUNT &&
    sheep.every((e) => sim.world.get(e, Health).hitpoints === sim.world.get(e, Health).max)
  );
}

export const scoutBeforeSheepScene: SceneDefinition = {
  id: 'scout-before-sheep',
  seed: 13,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: 0.8,
  checks: [
    {
      label: 'the soldier goes for the invulnerable scout, not the nearer sheep',
      predicate: (sim) => scoutHeld(sim) || holdsSometimeDuring(scoutBeforeSheepScene, RUN_TICKS, scoutHeld),
    },
    {
      label: 'no sheep is ever picked, ordered or struck',
      predicate: () => !holdsSometimeDuring(scoutBeforeSheepScene, RUN_TICKS, sheepPicked),
    },
    {
      label: 'the sheep keep every hitpoint',
      predicate: sheepWhole,
    },
    {
      label: 'the palisade wall blocking the way is struck',
      predicate: (sim) =>
        wallStruck(sim) || holdsSometimeDuring(scoutBeforeSheepScene, RUN_TICKS, wallStruck),
    },
    {
      label: 'the soldier strikes the shielded scout, whose hitpoints stay whole',
      predicate: (sim) => {
        const scout = scoutOf(sim);
        if (scout === undefined) return false;
        const pool = sim.world.get(scout, Health);
        return (
          pool.hitpoints === pool.max &&
          (scoutStruck(sim) || holdsSometimeDuring(scoutBeforeSheepScene, RUN_TICKS, scoutStruck))
        );
      },
    },
  ],
};
