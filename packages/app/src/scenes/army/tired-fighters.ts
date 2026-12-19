import { grassTerrain } from '@open-northland/content/catalog/buildings';
import {
  components,
  type Entity,
  type Fixed,
  fx,
  nodeHyOfPosition,
  type Simulation,
  systems,
} from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SoldierSpawn, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { holdsSometimeDuring } from '../runtime.js';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * Tired against rested fighters: three fights far apart, alike squads of leather-clad men a side, the blue
 * one rested and the red one worn down. North, swordsmen with red's Stamina just under 20%; in the middle,
 * swordsmen with none left; south, short bowmen with red's Stamina just under 20%. Both squads of a pair
 * march on each other at once. Nothing in the scene restores Stamina while a pair still fights.
 */

/** A pair's red squad: its weapon and the Stamina it starts with, in percent. */
interface Pair {
  readonly weapon: SoldierSpawn;
  readonly redStaminaPct: number;
}

/** Just under the drive level, where the tired malus starts. */
const TIRED_STAMINA_PCT = 19;
const SPENT_STAMINA_PCT = 0;
const FULL_PCT = 100;
/** North to south; the scene summary names them in this order. */
const PAIRS: readonly Pair[] = [
  { weapon: ARMED.shortSword, redStaminaPct: TIRED_STAMINA_PCT },
  { weapon: ARMED.shortSword, redStaminaPct: SPENT_STAMINA_PCT },
  { weapon: ARMED.shortBow, redStaminaPct: TIRED_STAMINA_PCT },
];
const SQUAD_SIZE = 6;

/** Half-cell nodes. Each squad stands in one file, the two fronts a march apart. */
const BLUE_HX = 24;
const RED_HX = 56;
const FILE_STEP_HY = 3;
const FIRST_PAIR_HY = 24;
/** Wider than a bow's reach and a soldier's sight, so no fight draws in a neighbouring pair. */
const PAIR_PITCH_HY = 56;
const MAP_W = 40;
const MAP_H = (2 * FIRST_PAIR_HY + (PAIRS.length - 1) * PAIR_PITCH_HY) / 2;
/** Every pair is decided well inside this. */
const RUN_TICKS = 1000;
const INITIAL_ZOOM = 0.5;

const { Equipment, Health, Owner, Position, Settler, tirednessOf } = components;

const centreHyOf = (pair: number): number => FIRST_PAIR_HY + pair * PAIR_PITCH_HY;

/** The deficit of a bar at `pct` percent. */
function deficitAt(pct: number): Fixed {
  return fx.div(fx.fromInt(FULL_PCT - pct), fx.fromInt(FULL_PCT));
}

/** One squad of `weapon` in leather at `hx`, centred on `centreHy`, every bar full but Stamina at
 *  `staminaPct`, each man bound for `towardHx` on his own row. */
function squad(
  sim: Simulation,
  owner: number,
  weapon: SoldierSpawn,
  staminaPct: number,
  hx: number,
  towardHx: number,
  centreHy: number,
): void {
  const leather = goodBySlug(sim, 'armor_leather');
  const members = Array.from({ length: SQUAD_SIZE }, (_, rank) => {
    const hy = Math.round(centreHy + (rank - (SQUAD_SIZE - 1) / 2) * FILE_STEP_HY);
    const entity = spawnSettlerAtNode(sim, weapon, { hx, hy }, owner);
    sim.world.mut(entity, Equipment).armor = { goodType: leather, degreeOfUse: fx.fromInt(0) };
    const needs = systems.mutNeeds(sim.world, entity, sim.tick);
    needs.hunger = deficitAt(FULL_PCT);
    needs.fatigue = deficitAt(staminaPct);
    needs.piety = deficitAt(FULL_PCT);
    needs.enjoyment = deficitAt(FULL_PCT);
    return { entity, x: towardHx, y: hy };
  });
  sim.enqueueSetup({ kind: 'attackMoveUnitGroup', members });
}

function build(sim: Simulation): void {
  PAIRS.forEach((pair, index) => {
    const centreHy = centreHyOf(index);
    // The worn squad spawns first, so the order a tick serves fighters in favours it, never the rested one.
    squad(sim, ENEMY_PLAYER, pair.weapon, pair.redStaminaPct, RED_HX, BLUE_HX, centreHy);
    squad(sim, HUMAN_PLAYER, pair.weapon, FULL_PCT, BLUE_HX, RED_HX, centreHy);
  });
}

/** The pair a soldier fights in: the one whose row band holds him. */
function pairOf(sim: Simulation, e: Entity): number {
  const p = sim.world.get(e, Position);
  const hy = nodeHyOfPosition(p.x, p.y);
  return Math.min(PAIRS.length - 1, Math.max(0, Math.round((hy - FIRST_PAIR_HY) / PAIR_PITCH_HY)));
}

/** The living soldiers of `owner` in each pair, by pair. */
function standing(sim: Simulation, owner: number): Entity[][] {
  const byPair = PAIRS.map((): Entity[] => []);
  for (const e of sim.world.query(Settler, Owner, Position, Health)) {
    if (sim.world.get(e, Owner).player !== owner || sim.world.get(e, Health).hitpoints <= 0) continue;
    byPair[pairOf(sim, e)]?.push(e);
  }
  return byPair;
}

/** Whether a pair still fighting holds a man off the tiredness he was set up with: a blue one no longer
 *  rested, a red one no longer tired or spent as his squad started. */
function tirednessSlipped(sim: Simulation): boolean {
  const blue = standing(sim, HUMAN_PLAYER);
  const red = standing(sim, ENEMY_PLAYER);
  return PAIRS.some((pair, index) => {
    const blues = blue[index] ?? [];
    const reds = red[index] ?? [];
    if (blues.length === 0 || reds.length === 0) return false;
    const worn = pair.redStaminaPct === SPENT_STAMINA_PCT ? 'spent' : 'tired';
    return (
      blues.some((e) => tirednessOf(sim.world, e) !== 'rested') ||
      reds.some((e) => tirednessOf(sim.world, e) !== worn)
    );
  });
}

/** Whether every pair ended with the rested squad standing and the worn one fallen. */
function restedWinEveryPair(sim: Simulation): boolean {
  const blue = standing(sim, HUMAN_PLAYER);
  const red = standing(sim, ENEMY_PLAYER);
  return PAIRS.every((_, index) => (blue[index]?.length ?? 0) > 0 && (red[index]?.length ?? 0) === 0);
}

export const tiredFightersScene: SceneDefinition = {
  id: 'tired-fighters',
  seed: 5,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  needs: true,
  checks: [
    {
      label: 'the rested squad wins every pair, though the worn one is served first each tick',
      predicate: restedWinEveryPair,
    },
    {
      label: 'while a pair fights, its blue squad stays rested and its red squad as tired as it started',
      predicate: () => !holdsSometimeDuring(tiredFightersScene, RUN_TICKS, tirednessSlipped),
    },
  ],
};
