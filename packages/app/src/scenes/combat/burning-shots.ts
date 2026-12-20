import { grassTerrain, VIKING } from '@open-northland/content/catalog/buildings';
import { BYZANTINE } from '@open-northland/content/catalog/civilizations';
import { VEHICLE_CATAPULT } from '@open-northland/content/catalog/ids/index';
import {
  components,
  type Entity,
  fx,
  playerCommand,
  type Simulation,
  SUCCESSFUL_IF,
  systems,
} from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  dropSandboxGood,
  placeBuiltSandboxBuilding,
  spawnSettlerDirect,
  spawnVehicleDirect,
} from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from '../sandbox-queries.js';
import type { SceneDefinition } from '../types.js';

/**
 * Burning shots side by side: on the left a rank of bowmen carrying Greek fire looses burning arrows at
 * passive targets, two of them true and two novices whose strays burn out in the grass; on the right a
 * catapult throws plain stones at a hut with a picket standing in its yard, and on real content a
 * Byzantine catapult throws burning ones at a second hut. Watch the flame and embers on each arrow, the
 * fire round the Byzantine stone, the fireball where it lands and the fire that burns on the ground for a
 * few seconds after, wounding the picket once a second. Below lie Greek fire piles of one to five beside crockery and potions, and a Byzantine and a
 * Viking alchemist's hut, whose panels differ by the wood the Byzantine one takes for Greek fire.
 */

const MAP_W = 44;
const MAP_H = 34;
const TARGET_HITPOINTS = 100_000;
/** Outlasts every stone of the run, so the huts stand to the end. */
const HUT_HITPOINTS = 1_000_000;
/** Fight points past the scatter roll's reach: these bowmen always hit. */
const MARKSMAN_POINTS = 90;

const LANES = [
  { bow: ARMED.shortBow, archer: { x: 8, y: 5 }, target: { x: 12, y: 5 }, marksman: true },
  { bow: ARMED.longBow, archer: { x: 8, y: 9 }, target: { x: 15, y: 9 }, marksman: true },
  { bow: ARMED.longBow, archer: { x: 8, y: 13 }, target: { x: 15, y: 14 }, marksman: false },
  { bow: ARMED.shortBow, archer: { x: 8, y: 17 }, target: { x: 12, y: 19 }, marksman: false },
] as const;

const COMMANDER_CATAPULT_HITS = 30;
const ENEMY_HUT = 'home_level_00';
/** Commander two cells west of the catapult; the hut eighteen nodes east, inside the weapon band, so the
 *  first stone flies without a drive. */
const COMMANDER_DX = -2;
const HUT_DX = 9;
/** The picket in the hut's yard, where the stones come down, as offsets from the hut. */
const PICKET: readonly (readonly [number, number])[] = [
  [-1, 1],
  [1, 1],
  [0, 2],
  [2, -1],
];
const CATAPULT_AT = { x: 22, y: 11 } as const;
/** Only real content carries the Byzantine catapult; the sandbox catalog has none. */
const BYZANTINE_CATAPULT = 'catapult_byzantine';
const BYZANTINE_CATAPULT_AT = { x: 22, y: 18 } as const;
const GREEK_FIRE = 'greek_fire';
/** A short bow spends a jar in about half the run, so every bowman carries a bagful. */
const GREEK_FIRE_JARS = 4;
const PILE_GOODS = [GREEK_FIRE, 'crockery', 'potion_heal_small'] as const;
const PILE_ORIGIN = { x: 20, y: 23 } as const;
const PILE_STEP = { x: 3, y: 2 } as const;
const PILE_AMOUNTS = [1, 2, 3, 4, 5] as const;
const ALCHEMIST_HUT = 'work_druid_01';
const ALCHEMIST_HUTS = [
  { tribe: BYZANTINE, x: 6, y: 29 },
  { tribe: VIKING, x: 14, y: 29 },
] as const;
const ATTACK_ORDER_TICK = 40;
/** Claims a position no session transport hands out for that tick. */
const ORDER_SEQUENCE = 1_000_000;
const RUN_TICKS = 420;
/** Between the bowmen and the hut, so the browser opens on both. */
const CAMERA_AT = { hx: 38, hy: 23 } as const;

const {
  BurningShots,
  Equipment,
  GroundFire,
  Health,
  Owner,
  Settler,
  SettlerProgress,
  Stance,
  writeEquipSlot,
} = components;

function passive(sim: Simulation, x: number, y: number): Entity {
  const e = spawnSettlerDirect(sim, ARMED.shortSword, x, y, ENEMY_PLAYER);
  const health = sim.world.mut(e, Health);
  health.hitpoints = TARGET_HITPOINTS;
  health.max = TARGET_HITPOINTS;
  const stance = sim.world.mut(e, Stance);
  stance.mode = systems.MILITARY_MODE.IGNORE;
  stance.anchorCell = null;
  return e;
}

function build(sim: Simulation): void {
  const greekFire = goodBySlug(sim, GREEK_FIRE);
  for (const lane of LANES) {
    const target = passive(sim, lane.target.x, lane.target.y);
    const archer = spawnSettlerDirect(sim, lane.bow, lane.archer.x, lane.archer.y, HUMAN_PLAYER);
    if (lane.marksman) {
      sim.world
        .mut(archer, SettlerProgress)
        .experience.set(systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, systems.fightUnitsOfPoints(MARKSMAN_POINTS));
    }
    for (let slot = 0; slot < GREEK_FIRE_JARS; slot++) {
      writeEquipSlot(sim.world, archer, 'misc', slot, { goodType: greekFire, degreeOfUse: fx.fromInt(0) });
    }
    sim.enqueueSetup({ kind: 'attackUnit', entity: archer, target });
  }

  const catapult = spawnVehicleDirect(sim, VEHICLE_CATAPULT, CATAPULT_AT.x, CATAPULT_AT.y);
  batterHut(sim, catapult, CATAPULT_AT, VIKING, ORDER_SEQUENCE);
  const byzantine = sim.content.vehicles.find((v) => v.id === BYZANTINE_CATAPULT);
  if (byzantine !== undefined) {
    const at = BYZANTINE_CATAPULT_AT;
    const vehicle = spawnVehicleDirect(sim, byzantine.typeId, at.x, at.y, { tribe: BYZANTINE });
    batterHut(sim, vehicle, at, BYZANTINE, ORDER_SEQUENCE + 1);
  }

  PILE_GOODS.forEach((slug, row) => {
    const good = goodBySlug(sim, slug);
    PILE_AMOUNTS.forEach((amount, column) => {
      const x = PILE_ORIGIN.x + column * PILE_STEP.x;
      dropSandboxGood(sim, good, x, PILE_ORIGIN.y + row * PILE_STEP.y, amount);
    });
  });
  for (const hut of ALCHEMIST_HUTS) {
    placeBuiltSandboxBuilding(sim, ALCHEMIST_HUT, hut.x, hut.y, HUMAN_PLAYER, { tribe: hut.tribe });
  }
}

/** A commander of `tribe` boards `catapult` and is ordered at an enemy hut east of it with a picket in
 *  its yard; `sequence` keeps two orders on one tick apart. */
function batterHut(
  sim: Simulation,
  catapult: Entity,
  at: { readonly x: number; readonly y: number },
  tribe: number,
  sequence: number,
): void {
  const commander = spawnSettlerDirect(sim, ARMED.shortSword, at.x + COMMANDER_DX, at.y, HUMAN_PLAYER, tribe);
  sim.world
    .mut(commander, SettlerProgress)
    .experience.set(systems.FIGHT_EXPERIENCE_TYPE.CATAPULT, COMMANDER_CATAPULT_HITS);
  sim.enqueue(playerCommand(HUMAN_PLAYER, { kind: 'attachToVehicle', entity: commander, vehicle: catapult }));
  const hutX = at.x + HUT_DX;
  const hut = placeBuiltSandboxBuilding(sim, ENEMY_HUT, hutX, at.y, ENEMY_PLAYER);
  const hutHealth = sim.world.mut(hut, Health);
  hutHealth.hitpoints = HUT_HITPOINTS;
  hutHealth.max = HUT_HITPOINTS;
  for (const [dx, dy] of PICKET) passive(sim, hutX + dx, at.y + dy);
  sim.enqueueAt(
    playerCommand(HUMAN_PLAYER, {
      kind: 'attackWithVehicle',
      vehicle: catapult,
      target: { kind: 'entity', entity: hut },
    }),
    ATTACK_ORDER_TICK,
    sequence,
  );
}

function hasByzantineCatapult(sim: Simulation): boolean {
  return sim.content.vehicles.some((v) => v.id === BYZANTINE_CATAPULT);
}

function enemies(sim: Simulation): Entity[] {
  return [...sim.world.query(Settler, Owner, Health)].filter(
    (e) => sim.world.get(e, Owner).player === ENEMY_PLAYER,
  );
}

export const burningShotsScene: SceneDefinition = {
  id: 'burning-shots',
  seed: 47,
  terrain: grassTerrain(MAP_W, MAP_H),
  build,
  missions: {
    missions: [
      {
        active: true,
        visible: false,
        successfullIf: SUCCESSFUL_IF.all,
        goals: [],
        results: [{ opcode: 'SetCameraPosition', point: CAMERA_AT }],
      },
    ],
  },
  runTicks: RUN_TICKS,
  initialZoom: 0.8,
  graphicTribes: [VIKING, BYZANTINE],
  checks: [
    {
      label: 'every bowman still carries Greek fire and only the Byzantine catapult shoots alight',
      predicate: (sim) => {
        const greekFire = goodBySlug(sim, GREEK_FIRE);
        const carriers = [...sim.world.query(Equipment)].filter((e) =>
          sim.world.get(e, Equipment).misc.some((held) => held?.goodType === greekFire),
        );
        return (
          carriers.length === LANES.length &&
          [...sim.world.query(BurningShots)].length === (hasByzantineCatapult(sim) ? 1 : 0)
        );
      },
    },
    {
      label: 'the burning arrows wounded the targets of the two marksmen',
      predicate: (sim) => {
        const wounded = enemies(sim).filter((e) => sim.world.get(e, Health).hitpoints < TARGET_HITPOINTS);
        return wounded.length >= 2;
      },
    },
    {
      label: 'a burning stone left a fire on the ground where the content has the Byzantine catapult',
      predicate: (sim) => !hasByzantineCatapult(sim) || [...sim.world.query(GroundFire)].length > 0,
    },
  ],
};
