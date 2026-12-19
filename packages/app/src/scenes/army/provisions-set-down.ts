import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { components, type Entity, fx, nodeOfPosition, type Simulation } from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSandboxSettlerDirect } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * Provisions never leave a bag whole. Two soldiers carry provisions, one whole and one with a portion
 * eaten, and both are ordered to take them off: the whole provisions fall apart into food at the soldier's
 * feet and mead beside it, and the part-eaten ones are lost.
 */

const MAP_W = 16;
const MAP_H = 10;
const WHOLE_AT = { x: 5, y: 3 } as const;
const EATEN_AT = { x: 9, y: 6 } as const;
/** Provisions with one portion of two eaten. */
const HALF_EATEN_PCT = 50;
const RUN_TICKS = 240;
const INITIAL_ZOOM = 1.2;

const { Equipment, Position, Settler, Stockpile } = components;

function build(sim: Simulation): void {
  const carrying = (at: { readonly x: number; readonly y: number }, degreeOfUsePct: number): Entity =>
    spawnSandboxSettlerDirect(sim, ARMED.shortSword, at.x, at.y, HUMAN_PLAYER, {
      equipment: { misc: [{ goodType: goodBySlug(sim, 'provisions'), degreeOfUsePct }, null, null, null] },
    });
  for (const entity of [carrying(WHOLE_AT, 0), carrying(EATEN_AT, HALF_EATEN_PCT)]) {
    sim.enqueueSetup({ kind: 'unequipGood', entity, group: 'misc', slot: 0 });
  }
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

/** Every ground pile, as the node it lies on and its goods. */
function piles(sim: Simulation): { node: string; goods: [number, number][] }[] {
  return [...sim.world.query(Stockpile, Position)].map((pile) => {
    const p = sim.world.get(pile, Position);
    const node = nodeOfPosition(p.x, p.y);
    return { node: `${node.hx},${node.hy}`, goods: [...sim.world.get(pile, Stockpile).amounts] };
  });
}

/** The node the soldier at cell (x, y) stands on, as {@link piles} names it. */
function nodeOf(sim: Simulation, at: { readonly x: number; readonly y: number }): string | undefined {
  const e = soldierAt(sim, at);
  if (e === undefined) return undefined;
  const p = sim.world.get(e, Position);
  const node = nodeOfPosition(p.x, p.y);
  return `${node.hx},${node.hy}`;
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
      predicate: (sim) => {
        const whole = soldierAt(sim, WHOLE_AT);
        const eaten = soldierAt(sim, EATEN_AT);
        return (
          whole !== undefined &&
          eaten !== undefined &&
          bagOf(sim, whole).length + bagOf(sim, eaten).length === 0
        );
      },
    },
    {
      label: 'the whole provisions lie as food at the feet and mead beside it, the part-eaten ones are lost',
      predicate: (sim) => {
        const feet = nodeOf(sim, WHOLE_AT);
        const ground = piles(sim);
        const food = ground.find((pile) => pile.goods[0]?.[0] === goodBySlug(sim, 'food_simple'));
        const mead = ground.find((pile) => pile.goods[0]?.[0] === goodBySlug(sim, 'mead'));
        return (
          ground.length === 2 &&
          ground.every((pile) => pile.goods.length === 1 && pile.goods[0]?.[1] === 1) &&
          food?.node === feet &&
          mead !== undefined &&
          mead.node !== feet
        );
      },
    },
  ],
};
