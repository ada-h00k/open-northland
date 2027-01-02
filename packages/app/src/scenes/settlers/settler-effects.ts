import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { JOB_SMITH } from '@open-northland/content/catalog/jobs';
import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  cellAnchorNode,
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
  CIVILIAN,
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
 * no Religion left and a soldier held by lightning for the whole scene end the row. The stage's buttons chill and freeze the cold ones again once their frost
 * has melted. The second row holds what thrown goods, poison, fire, draughts and a sandstorm do, each
 * lasting the whole scene, the rest of the map's rules and a smith who served the school's practice course. The temple's blessing and a cloak's hiding have scenes of their own (`temple-priests`,
 * `desert-cloak`).
 */

const MAP_W = 30;
const MAP_H = 14;
const ROW_Y = 4;
const SECOND_ROW_Y = 8;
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
  shocked: 10,
} as const;
/** The second row's places, west to east. */
const SECOND_SLOT = {
  poisoned: 0,
  burning: 1,
  raging: 2,
  weakened: 3,
  agile: 4,
  mending: 5,
  merry: 6,
  gifted: 7,
  ageless: 8,
  blown: 9,
  cared: 10,
  practised: 11,
  ablaze: 12,
} as const;
const VIEW = {
  focus: { x: FIRST_X + STEP_X * (SECOND_SLOT.ablaze / 2), y: (ROW_Y + SECOND_ROW_Y) / 2 },
  zoom: 1,
} as const;
const RUN_TICKS = 60;
const HALF_FROST = components.FROST_FULL / 2;
/** Long enough to read a tooltip of a state that lasts seconds in play. */
const LASTING_SECONDS = 600;
const LASTING_TICKS = LASTING_SECONDS * TICKS_PER_SECOND;
/** Poison and fire weak enough for their men to live through the scene. */
const POISON_PER_SECOND = 2;
const BURN_PER_SECOND = 2;
const POISON_HEALING_PCT = 50;
const FIRE_DAMAGE = 100;
const MENDING_PER_SECOND = 2;
/** A sandstorm small enough to hold one man of the row. */
const STORM = {
  radius: 2,
  coreRadius: 2,
  walkPacePct: 50,
  attackPacePct: 50,
  shotLossPct: 50,
  kin: { walkPacePct: 75, attackPacePct: 60 },
  // It stays over him.
  wanderRadius: 0,
  wanderPace: 60,
} as const;
/** The share of a blow a body no longer raging takes: all of it. */
const FULL_DAMAGE_PCT = 100;
/** The hitpoints Divine Care leaves in the data pack's Byzantine record, in percent. */
const CARE_LEFT_PCT = 10;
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
const GIFTS = MISSION_BEHAVIOUR.WALKS_FAST | MISSION_BEHAVIOUR.SHOES_DO_NOT_WEAR;

const {
  Ablaze,
  addCurrentAtomic,
  Age,
  Agility,
  CurrentAtomic,
  DivineCare,
  GroundFire,
  Health,
  Mending,
  Poison,
  Rage,
  SandBlown,
  Sandstorm,
  SettlerNeeds,
  SettlerProgress,
  frostAt,
  isFrozen,
  setFrostBlows,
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
  readonly shocked: Entity;
  readonly second: SecondRow;
}

type SecondRow = Readonly<Record<keyof typeof SECOND_SLOT, Entity>>;

const casts = new WeakMap<Simulation, Cast>();

const columnOf = (slot: number): number => FIRST_X + STEP_X * slot;

/** The second row, each man rested and fed so his state stands alone. */
function buildSecondRow(sim: Simulation): SecondRow {
  const { world, tick } = sim;
  const until = tick + LASTING_TICKS;
  const man = (who: SandboxPerson | number, slot: keyof typeof SECOND_SLOT): Entity => {
    const e = spawnSandboxSettlerDirect(sim, who, columnOf(SECOND_SLOT[slot]), SECOND_ROW_Y, HUMAN_PLAYER);
    sim.enqueueSetup({ kind: 'setRegeneration', entity: e, enabled: false });
    const needs = systems.mutNeeds(world, e, tick);
    needs.hunger = FULL_BAR;
    needs.fatigue = FULL_BAR;
    return e;
  };
  const equipOf = (slug: string) => sim.content.goods.find((good) => good.id === slug)?.equip;

  const poisoned = man(ARMED.shortSword, 'poisoned');
  const dose = { seconds: LASTING_SECONDS, healingPct: POISON_HEALING_PCT };
  systems.poison(world, poisoned, POISON_PER_SECOND * LASTING_SECONDS, dose, null, null);
  const ablaze = man(ARMED.shortSword, 'ablaze');
  const fire = {
    size: 'small',
    hitpoints: BURN_PER_SECOND * LASTING_SECONDS,
    seconds: LASTING_SECONDS,
  } as const;
  systems.setAblaze(world, ablaze, fire, null, null);
  const burning = man(ARMED.shortSword, 'burning');
  const at = cellAnchorNode(columnOf(SECOND_SLOT.burning), SECOND_ROW_Y);
  world.add(world.create(), GroundFire, {
    hx: at.hx,
    hy: at.hy,
    litTick: tick,
    outTick: until,
    source: burning,
    player: null,
    munitionType: 0,
    damage: { 0: FIRE_DAMAGE },
  });
  const raging = man(ARMED.shortSword, 'raging');
  const weakened = man(ARMED.shortSword, 'weakened');
  const brew = sim.content.goods.find((good) => good.id === 'potion_berserker');
  const rage = brew?.equip?.rage;
  if (brew !== undefined && rage !== undefined) {
    const { attackPacePct, walkPacePct, damageTakenPct } = rage;
    const goodType = brew.typeId;
    world.add(raging, Rage, {
      phase: 'raging',
      until,
      goodType,
      attackPacePct,
      walkPacePct,
      damageTakenPct,
    });
    world.add(weakened, Rage, {
      phase: 'spent',
      until,
      goodType,
      attackPacePct: rage.spentAttackPacePct,
      walkPacePct: rage.spentWalkPacePct,
      damageTakenPct: FULL_DAMAGE_PCT,
    });
  }
  const agile = man(ARMED.shortSword, 'agile');
  const agility = equipOf('potion_agility')?.agility;
  if (agility !== undefined) {
    const { dodgeChancePct, walkPacePct } = agility;
    world.add(agile, Agility, { until, dodgeChancePct, hasteUntil: until, walkPacePct });
  }
  const mending = man(ARMED.shortSword, 'mending');
  const health = world.mut(mending, Health);
  health.hitpoints = Math.trunc(health.max / 2);
  const use = { hitpoints: MENDING_PER_SECOND * LASTING_SECONDS, startedAt: tick, until };
  world.add(mending, Mending, { potion: use, balm: { ...use } });
  const merry = man(JOB_SMITH, 'merry');
  systems.mutNeeds(world, merry, tick).companyHeldThrough = until;
  const gifted = man(ARMED.shortSword, 'gifted');
  setFrostBlows(world, gifted, true);
  setMissionBehaviour(world, gifted, GIFTS, true);
  const ageless = man(CIVILIAN.boy, 'ageless');
  world.mut(ageless, Age).ticks = systems.CHILD_AGE_TICKS;
  setMissionBehaviour(world, ageless, MISSION_BEHAVIOUR.AGELESS, true);
  const blown = man(ARMED.shortSword, 'blown');
  const eye = cellAnchorNode(columnOf(SECOND_SLOT.blown), SECOND_ROW_Y);
  world.add(world.create(), Sandstorm, {
    player: HUMAN_PLAYER,
    hx: eye.hx,
    hy: eye.hy,
    tribe: undefined,
    fromHx: eye.hx,
    fromHy: eye.hy,
    toHx: eye.hx,
    toHy: eye.hy,
    legFrom: tick,
    legUntil: until,
    startedAt: tick,
    fullAt: tick,
    until,
    ...STORM,
  });
  const cared = man(ARMED.shortSword, 'cared');
  world.add(cared, DivineCare, { until, leftPct: CARE_LEFT_PCT });
  const practised = man(JOB_SMITH, 'practised');
  world.mut(practised, SettlerProgress).practised = [JOB_SMITH];
  return {
    poisoned,
    ablaze,
    burning,
    raging,
    weakened,
    agile,
    mending,
    merry,
    gifted,
    ageless,
    blown,
    cared,
    practised,
  };
}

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
  const held = (slot: number, kind: 'stunned' | 'shocked'): Entity => {
    const e = soldier(ARMED.shortSword, slot);
    needs(e, { fatigue: FULL_BAR, hunger: FULL_BAR });
    addCurrentAtomic(sim.world, e, {
      atomicId: systems.ATTACKED_ATOMIC_ID,
      duration: LASTING_TICKS,
      effect: { kind },
      targetEntity: null,
      targetTile: null,
    });
    return e;
  };
  const stunned = held(SLOT.stunned, 'stunned');
  const faithless = spawnSandboxSettlerDirect(sim, JOB_SMITH, columnOf(SLOT.faithless), ROW_Y, HUMAN_PLAYER);
  needs(faithless, { fatigue: FULL_BAR, hunger: FULL_BAR });
  systems.mutNeeds(sim.world, faithless, sim.tick).piety = ONE;
  const shocked = held(SLOT.shocked, 'shocked');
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
    shocked,
    second: buildSecondRow(sim),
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
      label: 'the stunned and the shocked soldier cannot act and the smith has no Religion left',
      predicate: (sim) => {
        const cast = casts.get(sim);
        return (
          cast !== undefined &&
          sim.world.tryGet(cast.stunned, CurrentAtomic)?.effect.kind === 'stunned' &&
          sim.world.tryGet(cast.shocked, CurrentAtomic)?.effect.kind === 'shocked' &&
          sim.world.get(cast.faithless, SettlerNeeds).piety === ONE
        );
      },
    },
    {
      label: 'the second row keeps its wounds and draughts at work',
      predicate: (sim) => {
        const row = casts.get(sim)?.second;
        if (row === undefined) return false;
        const { world } = sim;
        return (
          world.has(row.poisoned, Poison) &&
          world.has(row.ablaze, Ablaze) &&
          world.get(row.burning, Health).hitpoints < world.get(row.burning, Health).max &&
          world.tryGet(row.raging, Rage)?.phase === 'raging' &&
          world.tryGet(row.weakened, Rage)?.phase === 'spent' &&
          world.has(row.agile, Agility) &&
          world.has(row.mending, Mending) &&
          world.has(row.blown, SandBlown) &&
          !world.has(row.ageless, SandBlown) &&
          (world.get(row.merry, SettlerNeeds).companyHeldThrough ?? 0) > sim.tick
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
