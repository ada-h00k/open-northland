import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_SMITH } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  components,
  type Entity,
  type Fixed,
  fx,
  ONE,
  type Simulation,
  systems,
  TICKS_PER_SECOND,
  type WorldSnapshot,
} from '@open-northland/sim';
import { HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  type SandboxPerson,
  spawnSandboxSettlerDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition, StageOrder } from '../types.js';

/**
 * The states a settler's panel shows beside his equipment. A row of soldiers stands with regeneration
 * prohibited, so none goes to eat or sleep on his own: one under a sip of mead, a tired swordsman, an
 * exhausted bowman, a starving soldier, a chilled one, a frozen one, one the map's rules hold, one under
 * six states at once, which the strip sets in two columns, and one stunned for the whole scene. A smith with
 * no Religion left ends the row. The stage's buttons chill and freeze the cold ones again once their frost
 * has melted. The temple's blessing has a scene of its own (`temple-aura`).
 */

const MAP_W = 24;
const MAP_H = 10;
const ROW_Y = 4;
const FIRST_X = 3;
const STEP_X = 2;
/** The row's places, west to east. */
const SLOT = {
  relieved: 0,
  tired: 1,
  spent: 2,
  starving: 3,
  chilled: 4,
  frozen: 5,
  ruled: 6,
  everything: 7,
  stunned: 8,
  faithless: 9,
} as const;
const VIEW = { focus: { x: FIRST_X + STEP_X * (SLOT.faithless / 2), y: ROW_Y }, zoom: 1.2 } as const;
const RUN_TICKS = 60;
const HALF_FROST = components.FROST_FULL / 2;
/** A stun long enough to read its tooltip, where a critical hit's own lasts three seconds. */
const LASTING_STUN_TICKS = 600 * TICKS_PER_SECOND;
/** A bar with no deficit: full. */
const FULL_BAR = fx.fromInt(0);
/** Stamina a little past the level tiredness starts at, so the swordsman stays tired. */
const TIRED_FATIGUE = fx.add(systems.NEED_DRIVE_THRESHOLD, fx.div(ONE, fx.fromInt(20)));
const MAP_RULES =
  MISSION_BEHAVIOUR.NEEDS_FROZEN |
  MISSION_BEHAVIOUR.INVULNERABLE |
  MISSION_BEHAVIOUR.WALKS_SLOWLY |
  MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE;

const CROWDING_RULES = MISSION_BEHAVIOUR.WALKS_SLOWLY | MISSION_BEHAVIOUR.NO_JOB_EXPERIENCE;

const {
  addCurrentAtomic,
  CurrentAtomic,
  Health,
  SettlerNeeds,
  frostAt,
  isFrozen,
  setMissionBehaviour,
  tirednessOf,
} = components;

interface Cast {
  readonly relieved: Entity;
  readonly tired: Entity;
  readonly spent: Entity;
  readonly starving: Entity;
  readonly chilled: Entity;
  readonly frozen: Entity;
  readonly ruled: Entity;
  readonly everything: Entity;
  readonly stunned: Entity;
  readonly faithless: Entity;
}

const casts = new WeakMap<Simulation, Cast>();

const columnOf = (slot: number): number => FIRST_X + STEP_X * slot;

function build(sim: Simulation): void {
  const soldier = (who: SandboxPerson, slot: number): Entity => {
    const e = spawnSandboxSettlerDirect(sim, who, columnOf(slot), ROW_Y, HUMAN_PLAYER);
    sim.enqueueSetup({ kind: 'setRegeneration', entity: e, enabled: false });
    return e;
  };
  const needs = (e: Entity, bars: { hunger: Fixed; fatigue: Fixed; relieved?: boolean }): void => {
    const s = systems.mutNeeds(sim.world, e, sim.tick);
    s.hunger = bars.hunger;
    s.fatigue = bars.fatigue;
    const relief = sim.content.goods.find((good) => good.typeId === goodBySlug(sim, 'mead'))?.equip
      ?.needDrainRelief;
    if (bars.relieved === true && relief !== undefined) {
      s.reliefPct = relief.pct;
      s.reliefUntil = sim.tick + relief.ticks;
    }
  };
  const chill = (target: Entity, points: number): void => {
    sim.enqueueSetup({ kind: 'debugChill', target, points });
  };

  const relieved = soldier(ARMED.shortSword, SLOT.relieved);
  needs(relieved, { fatigue: FULL_BAR, hunger: FULL_BAR, relieved: true });
  const tired = soldier(ARMED.shortSword, SLOT.tired);
  needs(tired, { fatigue: TIRED_FATIGUE, hunger: FULL_BAR });
  const spent = soldier(ARMED.shortBow, SLOT.spent);
  needs(spent, { fatigue: ONE, hunger: FULL_BAR });
  const starving = soldier(ARMED.shortSword, SLOT.starving);
  needs(starving, { fatigue: FULL_BAR, hunger: ONE });
  const chilled = soldier(ARMED.shortSword, SLOT.chilled);
  needs(chilled, { fatigue: FULL_BAR, hunger: FULL_BAR });
  chill(chilled, HALF_FROST);
  const frozen = soldier(ARMED.shortSword, SLOT.frozen);
  needs(frozen, { fatigue: FULL_BAR, hunger: FULL_BAR });
  chill(frozen, components.FROST_FULL);
  const ruled = soldier(ARMED.shortSword, SLOT.ruled);
  setMissionBehaviour(sim.world, ruled, MAP_RULES, true);
  const everything = soldier(ARMED.shortSword, SLOT.everything);
  needs(everything, { fatigue: ONE, hunger: ONE, relieved: true });
  chill(everything, HALF_FROST);
  setMissionBehaviour(sim.world, everything, CROWDING_RULES, true);
  const stunned = soldier(ARMED.shortSword, SLOT.stunned);
  needs(stunned, { fatigue: FULL_BAR, hunger: FULL_BAR });
  addCurrentAtomic(sim.world, stunned, {
    atomicId: systems.ATTACKED_ATOMIC_ID,
    duration: LASTING_STUN_TICKS,
    effect: { kind: 'stunned' },
    targetEntity: null,
    targetTile: null,
  });
  const faithless = spawnSandboxSettlerDirect(sim, JOB_SMITH, columnOf(SLOT.faithless), ROW_Y, HUMAN_PLAYER);
  needs(faithless, { fatigue: FULL_BAR, hunger: FULL_BAR });
  systems.mutNeeds(sim.world, faithless, sim.tick).piety = ONE;
  casts.set(sim, {
    relieved,
    tired,
    spent,
    starving,
    chilled,
    frozen,
    ruled,
    everything,
    stunned,
    faithless,
  });
}

/** `points` of frost on the row's soldiers standing in `slots`, as the snapshot holds them. */
function frostOrders(snapshot: WorldSnapshot, slots: readonly number[], points: number): StageOrder[] {
  const columns = new Set(slots.map(columnOf));
  return snapshot.entities
    .filter((entity) => {
      const at = entity.components.Position as { x?: unknown } | undefined;
      return (
        'Settler' in entity.components && typeof at?.x === 'number' && columns.has(fx.toInt(at.x as Fixed))
      );
    })
    .map((entity) => ({ by: 'admin', command: { kind: 'debugChill', target: entity.id as Entity, points } }));
}

export const settlerEffectsScene: SceneDefinition = {
  id: 'settler-effects',
  seed: 11,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  runTicks: RUN_TICKS,
  initialZoom: VIEW.zoom,
  needs: true,
  stages: [
    {
      id: 'row',
      focus: VIEW.focus,
      zoom: VIEW.zoom,
      actions: [
        {
          label: 'chill',
          kind: 'orders',
          orders: (snapshot) => frostOrders(snapshot, [SLOT.chilled, SLOT.everything], HALF_FROST),
        },
        {
          label: 'freeze',
          kind: 'orders',
          orders: (snapshot) => frostOrders(snapshot, [SLOT.frozen], components.FROST_FULL),
        },
      ],
    },
  ],
  checks: [
    {
      label: 'the soldier under a sip of mead drains slower',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return (
          cast !== undefined &&
          systems.drainReliefPctAt(sim.world.get(cast.relieved, SettlerNeeds), sim.tick) > 0
        );
      },
    },
    {
      label: 'the swordsman is tired and the bowman exhausted',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return (
          cast !== undefined &&
          tirednessOf(sim.world, cast.tired) === 'tired' &&
          tirednessOf(sim.world, cast.spent) === 'spent'
        );
      },
    },
    {
      label: 'the starving soldier loses health',
      predicate: (sim) => {
        const cast = casts.get(sim);
        if (cast === undefined) return false;
        const health = sim.world.get(cast.starving, Health);
        return health.hitpoints < health.max;
      },
    },
    {
      label: 'half a frost slows the chilled soldier and a full one holds the frozen one',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return (
          cast !== undefined &&
          frostAt(sim.world, cast.chilled, sim.tick) > 0 &&
          !isFrozen(sim.world, cast.chilled) &&
          isFrozen(sim.world, cast.frozen)
        );
      },
    },
    {
      label: 'the stunned soldier cannot act and the smith has no Religion left',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return (
          cast !== undefined &&
          sim.world.tryGet(cast.stunned, CurrentAtomic)?.effect.kind === 'stunned' &&
          sim.world.get(cast.faithless, SettlerNeeds).piety === ONE
        );
      },
    },
    {
      label: 'the needs of the soldier the map holds do not drain',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return cast !== undefined && sim.world.get(cast.ruled, SettlerNeeds).drain === 'none';
      },
    },
  ],
};
