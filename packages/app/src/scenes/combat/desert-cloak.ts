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
import { carry, makeTarget, toughen } from '../staging.js';
import type { SceneDefinition, StageOrder } from '../types.js';

const { Health, hiddenFrom, Stance } = components;
const CLOAK = 'desert_cloak';
const VIEW = { focus: { x: 11, y: 8 }, zoom: 1.2 };
const FOE_VIEW = { focus: { x: 11, y: 26 }, zoom: 1.2 };
/** The cloaked row, and beside it a man without one for the patrol to find. */
const CLOAKED = [
  { x: 6, y: 4 },
  { x: 6, y: 6 },
  { x: 6, y: 8 },
  { x: 6, y: 10 },
] as const;
const PLAIN = { x: 11, y: 13 };
/** The patrol sets off out of sight and stops a few cells short of the cloaked row. */
const PATROL = { fromX: 40, toX: 11, rows: [5, 7, 9] } as const;
/** Far below, two cloaked enemies and a man of the viewer's to walk up to them. */
const FOES = [
  { x: 8, y: 25 },
  { x: 8, y: 27 },
] as const;
const FINDER = { x: 15, y: 25 };
/** Hit points that outlast the patrol, so the plain man stays to be looked at. */
const ENDURANCE = 1_000_000;
/** Long enough for the patrol to arrive and to have struck the plain man. */
const RUN_TICKS = 600;

interface Cast {
  readonly cloaked: readonly Entity[];
  readonly plain: Entity;
  readonly foes: readonly Entity[];
  readonly finder: Entity;
}
const casts = new WeakMap<Simulation, Cast>();
/** The node beside a cloaked man, where a button sends the other side. */
function besideNode(at: { readonly x: number; readonly y: number }): HalfCellNode {
  const { hx, hy } = cellAnchorNode(at.x, at.y);
  return { hx: hx + 1, hy };
}

/** Send everyone of `player` without a cloak to the node beside `at`. */
const sendBeside =
  (at: { readonly x: number; readonly y: number }, player: number) =>
  (snapshot: WorldSnapshot): StageOrder[] => {
    const { hx: x, hy: y } = besideNode(at);
    return snapshot.entities
      .filter(({ components: of }) => of.Settler !== undefined && of.Hiding === undefined)
      .filter(({ components: of }) => (of.Owner as { player?: unknown } | undefined)?.player === player)
      .map(({ id }) => ({ by: 'admin', command: { kind: 'moveUnit', entity: id as Entity, x, y } }));
  };

function standing(
  sim: Simulation,
  at: { readonly x: number; readonly y: number },
  player = HUMAN_PLAYER,
): Entity {
  const e = spawnSettlerAtNode(sim, ARMED.longSword, cellAnchorNode(at.x, at.y), player);
  toughen(sim, e, ENDURANCE);
  makeTarget(sim, e);
  return e;
}

function build(sim: Simulation): void {
  const cloakedAt = (player: number) => (at: { readonly x: number; readonly y: number }) => {
    const e = standing(sim, at, player);
    carry(sim, e, [CLOAK]);
    return e;
  };
  const cloaked = CLOAKED.map(cloakedAt(HUMAN_PLAYER));
  const foes = FOES.map(cloakedAt(ENEMY_PLAYER));
  const finder = standing(sim, FINDER);
  const plain = standing(sim, PLAIN);
  for (const y of PATROL.rows) {
    const e = spawnSettlerAtNode(sim, ARMED.shortSword, cellAnchorNode(PATROL.fromX, y), ENEMY_PLAYER);
    sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
    const to = cellAnchorNode(PATROL.toX, y);
    sim.enqueueSetup({ kind: 'moveUnit', entity: e, x: to.hx, y: to.hy });
  }
  casts.set(sim, { cloaked, plain, foes, finder });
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
  terrain: grassTerrain(44, 32),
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
      label: 'the cloaked enemies are hidden from the viewer, whose man stands a few cells off',
      predicate: cast((sim, { foes, finder }) =>
        [...foes, finder].every((e) => hiddenFrom(sim.world, HUMAN_PLAYER, e) === (e !== finder)),
      ),
    },
    {
      label: 'the patrol strikes none of them',
      predicate: cast((sim, { cloaked }) =>
        cloaked.every((e) => sim.world.get(e, Health).hitpoints === ENDURANCE),
      ),
    },
    {
      label: 'the patrol goes for the man without a cloak',
      predicate: cast((sim, { plain }) => sim.world.get(plain, Health).hitpoints < ENDURANCE),
    },
  ],
};
