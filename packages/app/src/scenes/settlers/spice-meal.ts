import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BUILDING_HEADQUARTERS } from '@open-northland/content/catalog/ids/index';
import { JOB_COLLECTOR } from '@open-northland/content/catalog/jobs';
import { components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  dropSandboxGood,
  placeBuiltSandboxBuilding,
  spawnSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * Spices season a meal. Two hungry and tired settlers walk to the larder and eat: the north one carries
 * spices and uses one of its five pinches, so he leaves with more Energy and Stamina than the bare south
 * one. A row of spice heaps of one to five units shows every pile state.
 */

const MAP_W = 30;
const MAP_H = 20;
const LARDER = { x: 15, y: 8 } as const;
const LARDER_RATIONS = 20;
const ROWS = { spiced: 4, bare: 12 } as const;
const FROM_X = 5;
const MISC_SLOT = 0;
const PINCHES_USED = 1;
/** Need reserve units short of the critical level, drained at one a tick: a few seconds of walking first. */
const UNITS_TO_CRITICAL = 48;
/** Stamina starts this far down: below the level that sends a settler to sleep, so neither one rests during
 *  the run, and far enough that the pinch does not fill the bar to the top. */
const TIRED_LEVEL = fx.div(fx.fromInt(3), fx.fromInt(5));
/** Both settlers reach the larder and eat in about 400 ticks. */
const RUN_TICKS = 700;
const HEAP_ROW_Y = 17;
const FIRST_HEAP_X = 9;
const HEAP_STEP = 3;
const PILE_STATES = 5;
const INITIAL_ZOOM = 0.7;

const { Equipment, Settler, SettlerNeeds, Stockpile } = components;

function hungryAndTired(sim: Simulation, e: Entity): Entity {
  const needs = systems.mutNeeds(sim.world, e, sim.tick);
  needs.hunger = fx.sub(
    systems.NEED_CRITICAL_THRESHOLD,
    fx.div(fx.fromInt(UNITS_TO_CRITICAL), fx.fromInt(systems.NEED_RESERVE_UNITS)),
  );
  needs.fatigue = TIRED_LEVEL;
  return e;
}

function build(sim: Simulation): void {
  const larder = placeBuiltSandboxBuilding(sim, BUILDING_HEADQUARTERS, LARDER.x, LARDER.y, HUMAN_PLAYER);
  sim.world.mut(larder, Stockpile).amounts.set(goodBySlug(sim, 'food_simple'), LARDER_RATIONS);
  const spice = goodBySlug(sim, 'spice');
  const spiced = hungryAndTired(
    sim,
    spawnSettlerDirect(sim, JOB_COLLECTOR, FROM_X, ROWS.spiced, HUMAN_PLAYER),
  );
  sim.world.add(spiced, Equipment, {
    boots: null,
    tool: null,
    weapon: null,
    armor: null,
    misc: [{ goodType: spice, degreeOfUse: fx.fromInt(0) }, null, null, null],
  });
  hungryAndTired(sim, spawnSettlerDirect(sim, JOB_COLLECTOR, FROM_X, ROWS.bare, HUMAN_PLAYER));
  for (let i = 0; i < PILE_STATES; i++) {
    dropSandboxGood(sim, spice, FIRST_HEAP_X + i * HEAP_STEP, HEAP_ROW_Y, i + 1);
  }
}

/** The settler carrying spices, or the one carrying none; both end the run at the same larder. */
function eater(sim: Simulation, spiced: boolean): Entity | undefined {
  const spice = goodBySlug(sim, 'spice');
  for (const e of sim.world.query(Settler)) {
    if ((sim.world.tryGet(e, Equipment)?.misc[MISC_SLOT]?.goodType === spice) === spiced) return e;
  }
  return undefined;
}

function levelOf(sim: Simulation, e: Entity | undefined, need: 'hunger' | 'fatigue') {
  return e === undefined ? undefined : systems.needLevel(sim.world.get(e, SettlerNeeds), need, sim.tick);
}

function pinchesUsed(sim: Simulation): number | undefined {
  const e = eater(sim, true);
  const held = e === undefined ? undefined : sim.world.get(e, Equipment).misc[MISC_SLOT];
  const uses = sim.content.goods.find((good) => good.typeId === goodBySlug(sim, 'spice'))?.equip?.uses;
  if (held == null || uses === undefined) return undefined;
  return Math.round(fx.toFloat(held.degreeOfUse) * uses);
}

/** Both settlers ate, and the spiced one ends with the lower level of `need`. */
function spicedAhead(sim: Simulation, need: 'hunger' | 'fatigue'): boolean {
  const [spiced, bare] = [eater(sim, true), eater(sim, false)];
  const fed = (e: Entity | undefined) => {
    const hunger = levelOf(sim, e, 'hunger');
    return hunger !== undefined && hunger < systems.NEED_DRIVE_THRESHOLD;
  };
  const ahead = levelOf(sim, spiced, need);
  const behind = levelOf(sim, bare, need);
  return fed(spiced) && fed(bare) && ahead !== undefined && behind !== undefined && ahead < behind;
}

export const spiceMealScene: SceneDefinition = {
  id: 'spice-meal',
  seed: 11,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  needs: true,
  checks: [
    {
      label: 'the spiced settler used one pinch of his spices on his meal',
      predicate: (sim) => pinchesUsed(sim) === PINCHES_USED,
    },
    {
      label: 'both ate, and the spiced settler has more Energy than the bare one',
      predicate: (sim) => spicedAhead(sim, 'hunger'),
    },
    {
      label: 'the spiced settler has more Stamina than the bare one',
      predicate: (sim) => spicedAhead(sim, 'fatigue'),
    },
  ],
};
