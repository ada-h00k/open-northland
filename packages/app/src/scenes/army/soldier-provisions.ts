import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { BUILDING_HEADQUARTERS } from '@open-northland/content/catalog/ids/index';
import {
  cellAnchorNode,
  components,
  type Entity,
  type Fixed,
  fx,
  type Simulation,
  systems,
} from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * A soldier's food. With the Assistant's food and mead switches on, three soldiers fetch plain food and then
 * mead from the headquarters, which form provisions in each bag. Their Energy falls past the level mead is
 * drunk at, but a portion would not fit whole yet, so they keep the provisions whole. A hungry fourth soldier
 * does the same and eats one portion as soon as it forms, his Energy low enough for all of it. Two rested
 * soldiers carrying opened mead fetch food alone: mead with two sips left forms whole provisions, mead with one
 * forms provisions of one portion. A last soldier walks east with plain food in his bag and eats it on the
 * road when his hunger reaches the drive level.
 */

const MAP_W = 28;
const MAP_H = 18;
const HQ_AT = { x: 18, y: 6 } as const;
const SQUAD = [
  { x: 5, y: 2 },
  { x: 5, y: 4 },
  { x: 5, y: 6 },
] as const;
const HUNGRY_AT = { x: 5, y: 8 } as const;
/** Two soldiers with opened mead: two sips left, then one. */
const TWO_SIPS_LEFT_AT = { x: 5, y: 10 } as const;
const ONE_SIP_LEFT_AT = { x: 5, y: 12 } as const;
const TWO_SIPS_LEFT = 2;
const ONE_SIP_LEFT = 1;
const WALKER_ROW = 15;
const FROM_X = 3;
const TO_X = 22;
/** Percent of Energy the squad starts with: by the end of the run it has fallen past the mead level, short
 *  of the level a portion fits at. */
const SQUAD_ENERGY_PCT = 80;
/** Percent of Energy the hungry soldier starts with, low enough for a whole portion. */
const HUNGRY_ENERGY_PCT = 50;
/** Need reserve units short of the drive level the walker starts at, drained at one a tick: a few steps
 *  of walking first. */
const WALKER_UNITS_TO_DRIVE = 60;
const RUN_TICKS = 1500;
const INITIAL_ZOOM = 0.7;
const FULL_PCT = 100;
const UNUSED = fx.fromInt(0);
/** A unit with one of two portions left. */
const ONE_PORTION_LEFT = fx.div(fx.fromInt(1), fx.fromInt(2));

const { Equipment, Position, Settler, SettlerNeeds, setStockAmount } = components;

/** The deficit of a bar at `pct` percent. */
function deficitAt(pct: number): Fixed {
  return fx.div(fx.fromInt(FULL_PCT - pct), fx.fromInt(FULL_PCT));
}

/** Set `e`'s Energy to `energyPct` and his Stamina full. */
function setBars(sim: Simulation, e: Entity, energyPct: number): void {
  const needs = systems.mutNeeds(sim.world, e, sim.tick);
  needs.hunger = deficitAt(energyPct);
  needs.fatigue = UNUSED;
}

/** The percent of a bottle of mead drunk with `sipsLeft` of its sips left, rounded up so no more remain. */
function meadUsedPct(sim: Simulation, sipsLeft: number): number {
  const sips = sim.content.goods.find((good) => good.typeId === goodBySlug(sim, 'mead'))?.equip?.uses;
  if (sips === undefined) throw new Error('mead has no rated sips');
  return Math.ceil(((sips - sipsLeft) * FULL_PCT) / sips);
}

/** A soldier at `at` with opened mead of `sipsLeft` sips in his bag and full bars. */
function openedMeadSoldier(
  sim: Simulation,
  at: { readonly x: number; readonly y: number },
  sipsLeft: number,
) {
  const usedPct = meadUsedPct(sim, sipsLeft);
  const soldier = spawnSandboxSettlerDirect(sim, ARMED.shortSword, at.x, at.y, HUMAN_PLAYER, {
    equipment: {
      misc: [{ goodType: goodBySlug(sim, 'mead'), degreeOfUsePct: usedPct }, null, null, null],
    },
  });
  setBars(sim, soldier, FULL_PCT);
}

function build(sim: Simulation): void {
  const hq = placeBuiltSandboxBuilding(sim, BUILDING_HEADQUARTERS, HQ_AT.x, HQ_AT.y);
  const fetchers = SQUAD.length + 1;
  setStockAmount(sim.world, hq, goodBySlug(sim, 'food_simple'), fetchers + 2);
  setStockAmount(sim.world, hq, goodBySlug(sim, 'mead'), fetchers);
  for (const { x, y } of SQUAD) {
    setBars(sim, spawnSandboxSettlerDirect(sim, ARMED.shortSword, x, y, HUMAN_PLAYER), SQUAD_ENERGY_PCT);
  }
  const hungry = spawnSandboxSettlerDirect(sim, ARMED.shortSword, HUNGRY_AT.x, HUNGRY_AT.y, HUMAN_PLAYER);
  setBars(sim, hungry, HUNGRY_ENERGY_PCT);
  openedMeadSoldier(sim, TWO_SIPS_LEFT_AT, TWO_SIPS_LEFT);
  openedMeadSoldier(sim, ONE_SIP_LEFT_AT, ONE_SIP_LEFT);
  for (const slug of ['food_simple', 'mead']) {
    sim.enqueueSetup({
      kind: 'setAssistantGrant',
      player: HUMAN_PLAYER,
      goodType: goodBySlug(sim, slug),
      enabled: true,
    });
  }

  const walker = spawnSandboxSettlerDirect(sim, ARMED.shortSword, FROM_X, WALKER_ROW, HUMAN_PLAYER, {
    equipment: { misc: [{ goodType: goodBySlug(sim, 'food_simple') }, null, null, null] },
  });
  systems.mutNeeds(sim.world, walker, sim.tick).hunger = fx.div(
    fx.fromInt(systems.NEED_RESERVE_UNITS - systems.NEED_DRIVE_UNITS - WALKER_UNITS_TO_DRIVE),
    fx.fromInt(systems.NEED_RESERVE_UNITS),
  );
  const goal = cellAnchorNode(TO_X, WALKER_ROW);
  sim.enqueueSetup({ kind: 'moveUnit', entity: walker, x: goal.hx, y: goal.hy });
}

interface Soldiers {
  readonly squad: Entity[];
  readonly hungry: Entity | undefined;
  readonly twoSipsLeft: Entity | undefined;
  readonly oneSipLeft: Entity | undefined;
  readonly walker: Entity | undefined;
}

/** The soldiers by the row they stand on: the walker keeps to his, the rest come back to theirs. */
function soldiers(sim: Simulation): Soldiers {
  const squad: Entity[] = [];
  const byRow = new Map<number, Entity>();
  for (const e of sim.world.query(Settler, Position)) {
    const row = fx.toInt(sim.world.get(e, Position).y);
    if (SQUAD.some((at) => at.y === row)) squad.push(e);
    else byRow.set(row, e);
  }
  return {
    squad,
    hungry: byRow.get(HUNGRY_AT.y),
    twoSipsLeft: byRow.get(TWO_SIPS_LEFT_AT.y),
    oneSipLeft: byRow.get(ONE_SIP_LEFT_AT.y),
    walker: byRow.get(WALKER_ROW),
  };
}

/** The goods in `e`'s bag, low places first. */
function bagOf(sim: Simulation, e: Entity): { goodType: number; degreeOfUse: Fixed }[] {
  return (sim.world.tryGet(e, Equipment)?.misc ?? []).flatMap((held) =>
    held === null ? [] : [{ goodType: held.goodType, degreeOfUse: held.degreeOfUse }],
  );
}

/** Whether `e` holds provisions alone, `degreeOfUse` spent of them, and a relief runs exactly when `relieved`. */
function holdsProvisions(
  sim: Simulation,
  e: Entity | undefined,
  degreeOfUse: Fixed,
  relieved: boolean,
): boolean {
  if (e === undefined) return false;
  const bag = bagOf(sim, e);
  return (
    bag.length === 1 &&
    bag[0]?.goodType === goodBySlug(sim, 'provisions') &&
    bag[0]?.degreeOfUse === degreeOfUse &&
    systems.drainReliefPctAt(sim.world.get(e, SettlerNeeds), sim.tick) > 0 === relieved
  );
}

/** `e`'s Energy in percent of a full bar. */
function energyPct(sim: Simulation, e: Entity): number {
  const deficit = systems.needLevel(sim.world.get(e, SettlerNeeds), 'hunger', sim.tick);
  return FULL_PCT - fx.toFloat(deficit) * FULL_PCT;
}

/** The percent of Energy at or below which a portion of provisions is eaten for its relief. */
function portionFitsPct(sim: Simulation): number {
  const equip = sim.content.goods.find((good) => good.typeId === goodBySlug(sim, 'provisions'))?.equip;
  return equip === undefined ? 0 : systems.reliefDrinkPct(equip, 'hunger');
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
      label:
        'every soldier of the squad keeps whole provisions past the mead level, Energy short of room for a portion',
      predicate: (sim) => {
        const { squad } = soldiers(sim);
        const meadPct = (systems.DRAIN_RELIEF_DRINK_UNITS * FULL_PCT) / systems.NEED_RESERVE_UNITS;
        return (
          squad.length === SQUAD.length &&
          squad.every(
            (e) =>
              holdsProvisions(sim, e, UNUSED, false) &&
              energyPct(sim, e) < meadPct &&
              energyPct(sim, e) > portionFitsPct(sim),
          )
        );
      },
    },
    {
      label: 'the hungry soldier ate one portion as soon as his provisions formed, which slows his needs',
      predicate: (sim) => holdsProvisions(sim, soldiers(sim).hungry, ONE_PORTION_LEFT, true),
    },
    {
      label:
        'opened mead fetched food alone: with two sips left it formed whole provisions, with one one portion',
      predicate: (sim) => {
        const { twoSipsLeft, oneSipLeft } = soldiers(sim);
        return (
          holdsProvisions(sim, twoSipsLeft, UNUSED, false) &&
          holdsProvisions(sim, oneSipLeft, ONE_PORTION_LEFT, false)
        );
      },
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
