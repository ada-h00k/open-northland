import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { components, type Entity, fx, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSandboxSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import { type PackedUnit, provisionsOf } from '../staging.js';
import type { SceneDefinition } from '../types.js';

/**
 * Provisions come apart when they are put down. One soldier sets down whole provisions: two pieces of food,
 * mead and spices lie by themselves at his feet. Another sets down a piece of food with opened mead, which
 * keeps its wear on the ground.
 */

const MAP_W = 16;
const MAP_H = 10;
const WHOLE_AT = { x: 5, y: 3 } as const;
const OPENED_AT = { x: 9, y: 6 } as const;
const HALF_DRUNK_PCT = 50;
const RUN_TICKS = 240;
const INITIAL_ZOOM = 1.2;
/** What the two soldiers put down between them. */
const SET_DOWN: readonly (readonly [slug: string, units: number])[] = [
  ['food_simple', 3],
  ['mead', 2],
  ['spice', 1],
];

const { Equipment, OpenedStock, Position, Settler, Stockpile, writeEquipSlot } = components;

function build(sim: Simulation): void {
  const carrying = (at: { readonly x: number; readonly y: number }, units: readonly PackedUnit[]): Entity => {
    const e = spawnSandboxSettlerDirect(sim, ARMED.shortSword, at.x, at.y, HUMAN_PLAYER);
    writeEquipSlot(sim.world, e, 'misc', 0, provisionsOf(sim, units));
    return e;
  };
  const soldiers = [
    carrying(WHOLE_AT, [['food_simple'], ['food_simple'], ['spice'], ['mead']]),
    carrying(OPENED_AT, [['food_simple'], ['mead', HALF_DRUNK_PCT]]),
  ];
  for (const entity of soldiers) sim.enqueueSetup({ kind: 'unequipGood', entity, group: 'misc', slot: 0 });
}

/** The soldier standing at cell (x, y). */
function soldierAt(sim: Simulation, at: { readonly x: number; readonly y: number }): Entity | undefined {
  for (const e of sim.world.query(Settler, Position)) {
    const p = sim.world.get(e, Position);
    if (fx.toInt(p.x) === at.x && fx.toInt(p.y) === at.y) return e;
  }
  return undefined;
}

/** The good types in `e`'s bag. */
function bagOf(sim: Simulation, e: Entity | undefined): number[] {
  if (e === undefined) return [];
  return (sim.world.tryGet(e, Equipment)?.misc ?? []).flatMap((held) =>
    held === null ? [] : [held.goodType],
  );
}

/** The units of each good on the ground. */
function onGround(sim: Simulation): Map<number, number> {
  const units = new Map<number, number>();
  for (const pile of sim.world.query(Stockpile)) {
    for (const [good, amount] of sim.world.get(pile, Stockpile).amounts) {
      units.set(good, (units.get(good) ?? 0) + amount);
    }
  }
  return units;
}

export const provisionsSetDownScene: SceneDefinition = {
  id: 'provisions-set-down',
  seed: 13,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: INITIAL_ZOOM,
  checks: [
    {
      label: 'both soldiers took their provisions off',
      predicate: (sim) =>
        [WHOLE_AT, OPENED_AT].every((at) => {
          const soldier = soldierAt(sim, at);
          return soldier !== undefined && bagOf(sim, soldier).length === 0;
        }),
    },
    {
      label: 'every piece of food, mead and spices lies on the ground by itself',
      predicate: (sim) => {
        const ground = onGround(sim);
        return (
          ground.size === SET_DOWN.length &&
          SET_DOWN.every(([slug, units]) => ground.get(goodBySlug(sim, slug)) === units)
        );
      },
    },
    {
      label: 'the opened mead stays opened',
      predicate: (sim) => {
        const opened = [...sim.world.query(OpenedStock)].flatMap((e) => [
          ...sim.world.get(e, OpenedStock).degrees.keys(),
        ]);
        return opened.length === 1 && opened[0] === goodBySlug(sim, 'mead');
      },
    },
  ],
};
