import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_COLLECTOR } from '@open-northland/content/catalog/jobs';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  type SandboxPerson,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * Mead is drunk on the way. Four settlers walk east and reach the level mead is drunk at a few steps out: a
 * civilian, a soldier and a soldier whose regeneration is prohibited stop on the road, drink a sip of their
 * mead on the eat clip and walk on, their hunger and fatigue falling slower. A second soldier with regeneration
 * prohibited walks past an enemy soldier, keeps his mead corked and marches on. The enemy's seat holds no
 * grudge, and the soldier ignores combat, so nobody fights; the bottom row sits beyond the battle alert's
 * reach of the others.
 */

const MAP_W = 24;
const MAP_H = 29;
const ROWS = { civilian: 2, allowed: 4, prohibited: 6, guarded: 24 } as const;
const ENEMY = { x: 12, y: 27 } as const;
const ENEMY_SEAT = 1;
const FROM_X = 3;
const TO_X = 20;
/** Need reserve units short of the level mead is drunk at: a few steps of walking first. */
const UNITS_TO_DRINK = 60;
const RUN_TICKS = 1200;
const INITIAL_ZOOM = 0.6;

const { Equipment, Position, Settler, SettlerNeeds, unitsAt } = components;

function build(sim: Simulation): void {
  const mead = { goodType: goodBySlug(sim, 'mead') };
  // A soldier keeps the weapon he spawns with beside the bag.
  const walker = (who: SandboxPerson, y: number): Entity => {
    const e = spawnSandboxSettlerDirect(sim, who, FROM_X, y, HUMAN_PLAYER, {
      equipment: { misc: [mead, null, null, null] },
    });
    const spent = systems.NEED_RESERVE_UNITS - systems.DRAIN_RELIEF_DRINK_UNITS - UNITS_TO_DRINK;
    systems.mutNeeds(sim.world, e, sim.tick).hunger = fx.div(
      fx.fromInt(spent),
      fx.fromInt(systems.NEED_RESERVE_UNITS),
    );
    const goal = cellAnchorNode(TO_X, y);
    sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: goal.hx, y: goal.hy });
    return e;
  };

  walker(JOB_COLLECTOR, ROWS.civilian);
  walker(ARMED.shortSword, ROWS.allowed);
  const prohibited = walker(ARMED.shortSword, ROWS.prohibited);
  sim.enqueueSetup({ kind: 'setRegeneration', entity: prohibited, enabled: false });

  const guarded = walker(ARMED.shortSword, ROWS.guarded);
  sim.enqueueSetup({ kind: 'setRegeneration', entity: guarded, enabled: false });
  sim.enqueueSetup({ kind: 'setStance', entity: guarded, mode: systems.MILITARY_MODE.IGNORE });
  spawnSandboxSettlerDirect(sim, ARMED.shortSword, ENEMY.x, ENEMY.y, ENEMY_SEAT);
  sim.enqueueSetup({ kind: 'setDiplomacy', from: ENEMY_SEAT, to: HUMAN_PLAYER, state: 'neutral' });
}

function settlerOnRow(sim: Simulation, y: number): Entity | undefined {
  for (const e of sim.world.query(Settler, Position)) {
    if (fx.toInt(sim.world.get(e, Position).y) === y) return e;
  }
  return undefined;
}

/** The row's settler stands at the walk's end having drunk `sips` sips of his mead, under a drain relief
 *  unless he drank none. */
function arrivedWith(sim: Simulation, y: number, sips: number): boolean {
  const e = settlerOnRow(sim, y);
  if (e === undefined || fx.toInt(sim.world.get(e, Position).x) !== TO_X) return false;
  const relieved = systems.drainReliefPctAt(sim.world.get(e, SettlerNeeds), sim.tick) > 0;
  const [slot] = sim.world.get(e, Equipment).misc;
  const held = slot == null ? undefined : unitsAt(slot)[0]; // a soldier's lies in his provisions
  const uses = sim.content.goods.find((good) => good.typeId === goodBySlug(sim, 'mead'))?.equip?.uses;
  if (held === undefined || uses === undefined) return false;
  return Math.round(fx.toFloat(held.degreeOfUse) * uses) === sips && relieved === sips > 0;
}

export const meadDrinkScene: SceneDefinition = {
  id: 'mead-drink',
  seed: 7,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  needs: true,
  checks: [
    {
      label: 'the civilian drank one sip of his mead and still reached his goal',
      predicate: (sim) => arrivedWith(sim, ROWS.civilian, 1),
    },
    {
      label: 'the soldier allowed to regenerate drank one sip of his mead and still reached his goal',
      predicate: (sim) => arrivedWith(sim, ROWS.allowed, 1),
    },
    {
      label: 'the soldier with regeneration prohibited, no enemy near, drank one sip of his mead',
      predicate: (sim) => arrivedWith(sim, ROWS.prohibited, 1),
    },
    {
      label: 'the soldier with regeneration prohibited kept his mead corked beside an enemy',
      predicate: (sim) => arrivedWith(sim, ROWS.guarded, 0),
    },
  ],
};
