import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

const { ArrowWard, Equipment, Health, Stance, writeEquipSlot } = components;
const POTION = 'potion_bark_skin';
const POTION_SLOT = 0;
const VIEW = { focus: { x: 9, y: 6 }, zoom: 1.5 };
/** Long enough for the first arrows to land, so the scene opens on a body already under the ward. */
const RUN_TICKS = 90;
/** Two rows: a swordsman who carries the potion and a plain one, each under two bowmen. */
const WARDED_ROW = 4;
const PLAIN_ROW = 8;
const TARGET_X = 6;
const BOWMEN_X = [11, 12] as const;
/** Hit points that outlast the volleys, so the ward can be watched through its sips. */
const ENDURANCE = 1_000_000;

interface Cast {
  readonly warded: Entity;
  readonly plain: Entity;
}
const casts = new WeakMap<Simulation, Cast>();

/** A swordsman who stands his ground under fire, with the potion when `potion` is set. */
function target(sim: Simulation, y: number, potion: boolean): Entity {
  const node = cellAnchorNode(TARGET_X, y);
  const e = spawnSettlerAtNode(sim, ARMED.longSword, node, HUMAN_PLAYER);
  sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.IGNORE;
  components.setMissionBehaviour(sim.world, e, MISSION_BEHAVIOUR.PASSIVE, true);
  const health = sim.world.mut(e, Health);
  health.hitpoints = ENDURANCE;
  health.max = ENDURANCE;
  const good = sim.content.goods.find((g) => g.id === POTION);
  if (potion && good !== undefined) {
    writeEquipSlot(sim.world, e, 'misc', POTION_SLOT, { goodType: good.typeId, degreeOfUse: fx.fromInt(0) });
  }
  return e;
}

function bowmen(sim: Simulation, y: number, at: Entity): void {
  for (const x of BOWMEN_X) {
    const e = spawnSettlerAtNode(sim, ARMED.longBow, cellAnchorNode(x, y), ENEMY_PLAYER);
    sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
    sim.enqueueSetup({ kind: 'attackUnit', entity: e, target: at });
  }
}

function build(sim: Simulation): void {
  const warded = target(sim, WARDED_ROW, true);
  const plain = target(sim, PLAIN_ROW, false);
  bowmen(sim, WARDED_ROW, warded);
  bowmen(sim, PLAIN_ROW, plain);
  casts.set(sim, { warded, plain });
}

export const barkSkinScene: SceneDefinition = {
  id: 'bark-skin',
  seed: 31,
  terrain: grassTerrain(20, 14),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [{ id: 'volley', focus: VIEW.focus, zoom: VIEW.zoom, actions: [] }],
  checks: [
    {
      label: 'a swordsman an arrow wounds drinks the potion and is warded',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const held = sim.world.tryGet(cast.warded, Equipment)?.misc[POTION_SLOT];
        const drunk = held == null || held.degreeOfUse > fx.fromInt(0);
        return drunk && sim.world.has(cast.warded, ArrowWard);
      },
    },
    {
      label: 'a swordsman without the potion takes the arrows unwarded',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const struck = sim.world.get(cast.plain, Health).hitpoints < ENDURANCE;
        return struck && !sim.world.has(cast.plain, ArrowWard);
      },
    },
  ],
};
