import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { CIVILIZATIONS } from '@open-northland/content/catalog/civilizations';
import { cellAnchorNode, components, type Entity, type Simulation } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SandboxPerson, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { goodBySlug, yardGood } from '../sandbox-queries.js';
import { carry, dropPileRow, makeTarget, PILE_ROW_UNITS, practise, toughen } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Health } = components;

const SHOOTER_X = 3;
/** Eight cells are sixteen map points, inside both bows' reach. */
const STANDING_TARGET_X = SHOOTER_X + 8;
/** Three cells are six map points, just past the nearest a crossbow shoots, so the walker stays in reach
 *  for the longest. */
const WALKER_X = SHOOTER_X + 3;
const FAR_X = 36;
/** The lanes of one nation's row, in cells below its first. */
const LANE = { crossbow: 0, fire: 2, longBow: 4, chase: 6 } as const;
const FIRST_ROW_Y = 4;
const ROW_STEP = 10;
/** The nations' rows, top to bottom, as the view's stages name them. */
const ROW_NAMES = ['viking', 'frank', 'byzantine', 'saracen', 'egypt'];
/** Between the shooters and their targets, on a row's middle lane. Off zoom 1, so the view opens on the middle
 *  of the people. */
const VIEW = { x: 8, lane: 3, zoom: 1.4 };
const ENDURANCE = 1_000_000;
const PILES = { x: 6, y: 1, step: 2 };
const BAG_OF_GREEK_FIRE = new Array<string>(components.MISC_EQUIP_SLOTS).fill('greek_fire');
/** The shooters' fight experience: veterans, whose shots mostly strike. */
const SHOOTER_POINTS = 100;
const RUN_TICKS = 300;

/** One nation's row. */
export interface CrossbowRow {
  /** The standing men the crossbowman, the one with Greek fire and the long bowman shoot. */
  readonly boltTarget: Entity;
  readonly fireTarget: Entity;
  readonly arrowTarget: Entity;
  /** The man walking past under another crossbowman's bolts. */
  readonly walker: Entity;
}
const rows = new WeakMap<Simulation, readonly CrossbowRow[]>();

/** The scene's rows, one per nation, once it is built. */
export function crossbowRowsOf(sim: Simulation): readonly CrossbowRow[] {
  return rows.get(sim) ?? [];
}

function build(sim: Simulation): void {
  rows.set(
    sim,
    CIVILIZATIONS.map((tribe, row): CrossbowRow => {
      const man = (who: SandboxPerson, x: number, lane: number, owner: number): Entity =>
        spawnSettlerAtNode(sim, who, cellAnchorNode(x, FIRST_ROW_Y + row * ROW_STEP + lane), owner, tribe);
      const target = (x: number, lane: number): Entity => {
        const e = man(ARMED.shortSword, x, lane, ENEMY_PLAYER);
        toughen(sim, e, ENDURANCE);
        makeTarget(sim, e);
        return e;
      };
      const shoot = (who: SandboxPerson, lane: number, at: Entity, bag: readonly string[] = []): void => {
        const entity = man(who, SHOOTER_X, lane, HUMAN_PLAYER);
        practise(sim, entity, SHOOTER_POINTS);
        if (bag.length > 0) carry(sim, entity, bag);
        sim.enqueueSetup({ kind: 'attackUnit', entity, target: at });
      };
      const boltTarget = target(STANDING_TARGET_X, LANE.crossbow);
      const fireTarget = target(STANDING_TARGET_X, LANE.fire);
      const arrowTarget = target(STANDING_TARGET_X, LANE.longBow);
      const walker = target(WALKER_X, LANE.chase);
      const far = cellAnchorNode(FAR_X, FIRST_ROW_Y + row * ROW_STEP + LANE.chase);
      sim.enqueueSetup({ kind: 'moveUnit', entity: walker, x: far.hx, y: far.hy });
      shoot(ARMED.crossbow, LANE.crossbow, boltTarget);
      shoot(ARMED.crossbow, LANE.fire, fireTarget, BAG_OF_GREEK_FIRE);
      shoot(ARMED.longBow, LANE.longBow, arrowTarget);
      shoot(ARMED.crossbow, LANE.chase, walker);
      return { boltTarget, fireTarget, arrowTarget, walker };
    }),
  );
  dropPileRow(sim, 'crossbow', PILES, PILES.step);
}

function everyRow(sim: Simulation, holds: (row: CrossbowRow) => boolean): boolean {
  const all = crossbowRowsOf(sim);
  return all.length > 0 && all.every(holds);
}

/**
 * A row for each nation: a crossbowman, one with Greek fire in his bag and a long bowman shoot at men who
 * stand their ground, and below them a third crossbowman shoots at a man walking past.
 */
export const crossbowScene: SceneDefinition = {
  id: 'crossbow',
  seed: 44,
  terrain: grassTerrain(40, FIRST_ROW_Y + CIVILIZATIONS.length * ROW_STEP),
  graphicTribes: CIVILIZATIONS,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  build,
  stages: ROW_NAMES.map((id, row) => ({
    id,
    focus: { x: VIEW.x, y: FIRST_ROW_Y + row * ROW_STEP + VIEW.lane },
    zoom: VIEW.zoom,
    actions: [],
  })),
  checks: [
    {
      label: 'every bolt and arrow target is wounded',
      predicate: (sim) =>
        everyRow(sim, (row) =>
          [row.boltTarget, row.fireTarget, row.arrowTarget, row.walker].every(
            (e) => sim.world.get(e, Health).hitpoints < ENDURANCE,
          ),
        ),
    },
    {
      label: 'the burning bolts wound more than the plain ones',
      predicate: (sim) =>
        everyRow(
          sim,
          ({ boltTarget, fireTarget }) =>
            sim.world.get(fireTarget, Health).hitpoints < sim.world.get(boltTarget, Health).hitpoints,
        ),
    },
    {
      label: 'crossbows lie on the ground in piles of one to five',
      predicate: (sim) => yardGood(sim, goodBySlug(sim, 'crossbow')) === PILE_ROW_UNITS,
    },
  ],
};
