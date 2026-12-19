import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BUILDING_HEADQUARTERS } from '@open-northland/content/catalog/ids/index';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * A soldier's food. With the Assistant's provisions switch on and no provisions in store, a squad of three
 * soldiers, more than half through their food bar, fetches plain food and mead from the headquarters; the
 * two form provisions in each bag, and each soldier eats one portion on the eat clip. A fourth soldier
 * walks east with plain food in his bag and eats it on the road when his hunger reaches the drive level.
 */

const MAP_W = 28;
const MAP_H = 16;
const HQ_AT = { x: 18, y: 6 } as const;
const SQUAD = [
  { x: 5, y: 4 },
  { x: 5, y: 6 },
  { x: 5, y: 8 },
] as const;
const WALKER_ROW = 13;
const FROM_X = 3;
const TO_X = 22;
/** Need reserve units past half a bar the squad starts at, so a portion is eaten as soon as it forms. */
const SQUAD_UNITS_PAST_HALF = 1500;
/** Need reserve units short of the drive level the walker starts at, drained at one a tick: a few steps
 *  of walking first. */
const WALKER_UNITS_TO_DRIVE = 60;
const RUN_TICKS = 1500;
const INITIAL_ZOOM = 0.7;
const UNUSED = fx.fromInt(0);

const { Equipment, Position, Settler, SettlerNeeds, setStockAmount } = components;

/** A hunger deficit of `units` need reserve units. */
function setHunger(sim: Simulation, e: Entity, units: number): void {
  systems.mutNeeds(sim.world, e, sim.tick).hunger = fx.div(
    fx.fromInt(units),
    fx.fromInt(systems.NEED_RESERVE_UNITS),
  );
}

function build(sim: Simulation): void {
  const hq = placeBuiltSandboxBuilding(sim, BUILDING_HEADQUARTERS, HQ_AT.x, HQ_AT.y);
  setStockAmount(sim.world, hq, goodBySlug(sim, 'food_simple'), SQUAD.length);
  setStockAmount(sim.world, hq, goodBySlug(sim, 'mead'), SQUAD.length);
  for (const { x, y } of SQUAD) {
    const soldier = spawnSandboxSettlerDirect(sim, ARMED.shortSword, x, y, HUMAN_PLAYER);
    setHunger(
      sim,
      soldier,
      systems.NEED_RESERVE_UNITS - systems.DRAIN_RELIEF_DRINK_UNITS + SQUAD_UNITS_PAST_HALF,
    );
  }
  sim.enqueueSetup({
    kind: 'setAssistantGrant',
    player: HUMAN_PLAYER,
    goodType: goodBySlug(sim, 'provisions'),
    enabled: true,
  });

  const walker = spawnSandboxSettlerDirect(sim, ARMED.shortSword, FROM_X, WALKER_ROW, HUMAN_PLAYER, {
    equipment: { misc: [{ goodType: goodBySlug(sim, 'food_simple') }, null, null, null] },
  });
  setHunger(sim, walker, systems.NEED_RESERVE_UNITS - systems.NEED_DRIVE_UNITS - WALKER_UNITS_TO_DRIVE);
  const goal = cellAnchorNode(TO_X, WALKER_ROW);
  sim.enqueueSetup({ kind: 'moveUnit', entity: walker, x: goal.hx, y: goal.hy });
}

/** The soldiers: the walker, who keeps to his row far from the rest, and the squad. */
function soldiers(sim: Simulation): { squad: Entity[]; walker: Entity | undefined } {
  const squad: Entity[] = [];
  let walker: Entity | undefined;
  for (const e of sim.world.query(Settler, Position)) {
    if (fx.toInt(sim.world.get(e, Position).y) === WALKER_ROW) walker = e;
    else squad.push(e);
  }
  return { squad, walker };
}

/** The goods in `e`'s bag, low places first. */
function bagOf(sim: Simulation, e: Entity): { goodType: number; unused: boolean }[] {
  return (sim.world.tryGet(e, Equipment)?.misc ?? []).flatMap((held) =>
    held === null ? [] : [{ goodType: held.goodType, unused: held.degreeOfUse === UNUSED }],
  );
}

export const soldierProvisionsScene: SceneDefinition = {
  id: 'soldier-provisions',
  seed: 11,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  needs: true,
  checks: [
    {
      label: 'every soldier of the squad carries provisions formed from the food and mead he fetched',
      predicate: (sim) => {
        const { squad } = soldiers(sim);
        return (
          squad.length === SQUAD.length &&
          squad.every((e) => {
            const bag = bagOf(sim, e);
            return bag.length === 1 && bag[0]?.goodType === goodBySlug(sim, 'provisions');
          })
        );
      },
    },
    {
      label: 'each of them ate one portion, which slows his hunger and fatigue',
      predicate: (sim) =>
        soldiers(sim).squad.every(
          (e) =>
            bagOf(sim, e)[0]?.unused === false &&
            systems.drainReliefPctAt(sim.world.get(e, SettlerNeeds), sim.tick) > 0,
        ),
    },
    {
      label: 'the walker ate the food in his bag on the road and reached his goal',
      predicate: (sim) => {
        const { walker } = soldiers(sim);
        return (
          walker !== undefined &&
          bagOf(sim, walker).length === 0 &&
          fx.toInt(sim.world.get(walker, Position).x) === TO_X &&
          systems.needLevel(sim.world.get(walker, SettlerNeeds), 'hunger', sim.tick) <
            systems.NEED_DRIVE_THRESHOLD
        );
      },
    },
  ],
};
