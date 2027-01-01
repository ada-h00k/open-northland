import { grassTerrain } from '@open-northland/content/catalog/buildings';
import {
  cellAnchorNode,
  components,
  type Entity,
  type HalfCellNode,
  type Simulation,
  systems,
  type WorldSnapshot,
} from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import { carry, dropPileRow } from '../staging.js';
import type { SceneDefinition, StageOrder } from '../types.js';

const { Health, hiddenFrom, Stance } = components;
const CLOAK = 'desert_cloak';
const VIEW = { focus: { x: 11, y: 8 }, zoom: 1.2 };
const FOE_VIEW = { focus: { x: 19, y: 49 }, zoom: 0.9 };
/** The cloaked row, and beside it a man without one for the patrol to find. */
const CLOAKED = [
  { x: 6, y: 4 },
  { x: 6, y: 6 },
  { x: 6, y: 8 },
  { x: 6, y: 10 },
] as const;
const PLAIN = { x: 11, y: 13 };
/** The cloak's piles of one to five, above them all. */
const PILES = { from: { x: 8, y: 3 }, step: 2 } as const;
/** The patrol sets off out of sight and stops a few cells short of the cloaked row. */
const PATROL = { fromX: 40, toX: 11, rows: [5, 7, 9] } as const;
/** Far below, two cloaked enemies and, too far off to see them before they hide, the viewer's men to find
 *  them. */
const FOES = [
  { x: 8, y: 49 },
  { x: 8, y: 51 },
] as const;
/** The viewer's man who stands near enough to them to notice the light waver, and no nearer. */
const LOOKOUT = { x: 12, y: 50 };
const FINDERS = [
  { x: 30, y: 48 },
  { x: 30, y: 50 },
  { x: 30, y: 52 },
] as const;
/** Long enough for the patrol to arrive and to have struck the plain man. */
const RUN_TICKS = 600;

interface Cast {
  readonly cloaked: readonly Entity[];
  readonly plain: Entity;
  readonly foes: readonly Entity[];
  readonly finders: readonly Entity[];
}
const casts = new WeakMap<Simulation, Cast>();
/** The node beside a cloaked man, where a button sends the other side. */
function besideNode(at: { readonly x: number; readonly y: number }): HalfCellNode {
  const { hx, hy } = cellAnchorNode(at.x, at.y);
  return { hx: hx + 1, hy };
}

/** Send everyone of `player` without a cloak to fight his way to the node beside `at`. */
const sendBeside =
  (at: { readonly x: number; readonly y: number }, player: number) =>
  (snapshot: WorldSnapshot): StageOrder[] => {
    const { hx: x, hy: y } = besideNode(at);
    return snapshot.entities
      .filter(({ components: of }) => of.Settler !== undefined && of.Hiding === undefined)
      .filter(({ components: of }) => (of.Owner as { player?: unknown } | undefined)?.player === player)
      .map(({ id }) => ({ by: 'admin', command: { kind: 'attackMoveUnit', entity: id as Entity, x, y } }));
  };

/** A swordsman who stays where he is put and strikes whoever comes within his reach. */
function standing(
  sim: Simulation,
  at: { readonly x: number; readonly y: number },
  player = HUMAN_PLAYER,
): Entity {
  const e = spawnSettlerAtNode(sim, ARMED.longSword, cellAnchorNode(at.x, at.y), player);
  sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.IGNORE;
  return e;
}

function build(sim: Simulation): void {
  dropPileRow(sim, CLOAK, PILES.from, PILES.step);
  const cloakedAt = (player: number) => (at: { readonly x: number; readonly y: number }) => {
    const e = standing(sim, at, player);
    carry(sim, e, [CLOAK]);
    return e;
  };
  const cloaked = CLOAKED.map(cloakedAt(HUMAN_PLAYER));
  const foes = FOES.map(cloakedAt(ENEMY_PLAYER));
  const finders = FINDERS.map(({ x, y }) =>
    spawnSettlerAtNode(sim, ARMED.longSword, cellAnchorNode(x, y), HUMAN_PLAYER),
  );
  standing(sim, LOOKOUT);
  const plain = standing(sim, PLAIN);
  for (const y of PATROL.rows) {
    const e = spawnSettlerAtNode(sim, ARMED.shortSword, cellAnchorNode(PATROL.fromX, y), ENEMY_PLAYER);
    sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
    const to = cellAnchorNode(PATROL.toX, y);
    sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: to.hx, y: to.hy });
  }
  casts.set(sim, { cloaked, plain, foes, finders });
}

function isUnhurt(sim: Simulation, e: Entity): boolean {
  const health = sim.world.tryGet(e, Health);
  return health !== undefined && health.hitpoints === health.max;
}

/** Whether `holds` of the run's cast. */
const cast =
  (holds: (sim: Simulation, cast: Cast) => boolean) =>
  (sim: Simulation): boolean => {
    const of = casts.get(sim);
    return of !== undefined && holds(sim, of);
  };

export const desertCloakScene: SceneDefinition = {
  id: 'desert-cloak',
  seed: 37,
  terrain: grassTerrain(44, 60),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [
    {
      id: 'hide',
      focus: VIEW.focus,
      zoom: VIEW.zoom,
      actions: [
        {
          label: 'approach',
          kind: 'orders',
          orders: sendBeside(CLOAKED[0], ENEMY_PLAYER),
        },
      ],
    },
    {
      id: 'foes',
      focus: FOE_VIEW.focus,
      zoom: FOE_VIEW.zoom,
      actions: [{ label: 'find', kind: 'orders', orders: sendBeside(FOES[0], HUMAN_PLAYER) }],
    },
  ],
  checks: [
    {
      label: 'the men who keep still in their cloaks are hidden from the enemy and not from their own side',
      predicate: cast((sim, { cloaked }) =>
        cloaked.every(
          (e) => hiddenFrom(sim.world, ENEMY_PLAYER, e) && !hiddenFrom(sim.world, HUMAN_PLAYER, e),
        ),
      ),
    },
    {
      label: 'the cloaked enemies are hidden from the viewer, whose men have not come upon them',
      predicate: cast(
        (sim, { foes, finders }) =>
          foes.every((e) => hiddenFrom(sim.world, HUMAN_PLAYER, e)) &&
          finders.every((e) => sim.world.isAlive(e)),
      ),
    },
    {
      label: 'the patrol strikes none of them',
      predicate: cast((sim, { cloaked }) => cloaked.every((e) => isUnhurt(sim, e))),
    },
    {
      label: 'the patrol goes for the man without a cloak',
      predicate: cast((sim, { plain }) => !isUnhurt(sim, plain)),
    },
  ],
};
