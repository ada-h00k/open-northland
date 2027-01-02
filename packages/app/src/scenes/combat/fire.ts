import { ANIMAL_TRIBE_CATTLE, ANIMAL_TRIBE_STAGS } from '@open-northland/content/catalog/animal-tribes';
import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { VEHICLE_CATAPULT } from '@open-northland/content/catalog/ids/index';
import type { BlazeSize } from '@open-northland/data';
import { cellAnchorNode, components, type Entity, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  placeBuiltSandboxBuilding,
  type SandboxPerson,
  spawnAnimalHerdDirect,
  spawnSettlerAtNode,
  spawnVehicleDirect,
} from '@open-northland/world/game/sandbox/index';
import { carry, lostHitpoints, toughen, wearArmor } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Ablaze, Stance } = components;
const FIRE_AMULET = 'amulet_fire';
const STRENGTH_AMULET = 'amulet_strength';
const VIEW = { focus: { x: 20, y: 9 }, zoom: 0.85 };
const BODIES_VIEW = { focus: { x: 17, y: 39 }, zoom: 1.6 };
const RUN_TICKS = 120;
/** The bodies that burn for show, on a pool the fire cannot empty: one without fire, then the small fire and
 *  the big one. */
const LADDER = {
  x: 12,
  y: 38,
  step: 2,
  fires: [null, 'small', 'small', 'small', 'big', 'big', 'big'],
} as const;
/** Beasts alight beside the ladder, whose fire spreads along their longer bodies. */
const BEASTS = {
  y: 42,
  herds: [
    { tribe: ANIMAL_TRIBE_STAGS, x: 15, fire: 'small' },
    { tribe: ANIMAL_TRIBE_CATTLE, x: 20, fire: 'big' },
  ],
} as const;
/** A house and a catapult on each size of fire, and one of each without. */
const STRUCTURES_VIEW = { focus: { x: 20, y: 54 }, zoom: 1.1 };
const STRUCTURES = {
  house: 'home_level_01',
  houseY: 52,
  vehicleY: 58,
  x: 14,
  step: 6,
  fires: [null, 'small', 'big'],
} as const;
const ENDURANCE = 1_000_000;
/** Long enough for the ladder's fire to outlast any look at it. */
const LADDER_SECONDS = 3600;
const BURNS_PER_SECOND: Readonly<Record<BlazeSize, number>> = { small: 40, big: 250 };

interface Skirmish {
  readonly x: number;
  readonly y: number;
  readonly gap: number;
  readonly person: SandboxPerson;
  /** Absent for fighters without armor. */
  readonly armor?: string;
  readonly count: number;
}

const SKIRMISHES: readonly Skirmish[] = [
  { x: 11, y: 4, gap: 4, person: ARMED.longSword, count: 5 },
  { x: 19, y: 4, gap: 4, person: ARMED.longSword, armor: 'armor_leather', count: 5 },
  { x: 27, y: 4, gap: 4, person: ARMED.longSword, armor: 'armor_plate', count: 5 },
  { x: 14, y: 13, gap: 10, person: ARMED.longBow, armor: 'armor_wool', count: 5 },
];

interface Cast {
  readonly struck: readonly Entity[];
  readonly ladder: readonly Entity[];
  readonly structures: readonly {
    readonly fire: BlazeSize | null;
    readonly house: Entity;
    readonly catapult: Entity;
  }[];
}
const casts = new WeakMap<Simulation, Cast>();

/** Set `body` on a fire that lasts for the whole of the ladder's time, or on none. */
function setLastingFire(sim: Simulation, body: Entity, size: BlazeSize | null): void {
  toughen(sim, body, ENDURANCE);
  if (size === null) return;
  const hitpoints = BURNS_PER_SECOND[size] * LADDER_SECONDS;
  systems.setAblaze(sim.world, body, { size, hitpoints, seconds: LADDER_SECONDS }, null, null);
}

function build(sim: Simulation): void {
  const struck: Entity[] = [];
  const fighter = (skirmish: Skirmish, x: number, row: number, player: number, amulet: string): Entity => {
    const e = spawnSettlerAtNode(sim, skirmish.person, cellAnchorNode(x, skirmish.y + row), player);
    if (skirmish.armor !== undefined) wearArmor(sim, e, skirmish.armor);
    carry(sim, e, [amulet]);
    sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.ATTACK;
    return e;
  };
  for (const skirmish of SKIRMISHES) {
    for (let row = 0; row < skirmish.count; row++) {
      fighter(skirmish, skirmish.x, row, HUMAN_PLAYER, FIRE_AMULET);
      struck.push(fighter(skirmish, skirmish.x + skirmish.gap, row, ENEMY_PLAYER, STRENGTH_AMULET));
    }
  }
  const ladder = LADDER.fires.map((fire, i) => {
    const at = cellAnchorNode(LADDER.x + i * LADDER.step, LADDER.y);
    const body = spawnSettlerAtNode(sim, ARMED.shortSword, at, HUMAN_PLAYER);
    setLastingFire(sim, body, fire);
    return body;
  });
  for (const { tribe, x, fire } of BEASTS.herds)
    for (const beast of spawnAnimalHerdDirect(sim, tribe, x, BEASTS.y, { count: 1 }))
      setLastingFire(sim, beast, fire);
  const structures = STRUCTURES.fires.flatMap((fire, i) => {
    const x = STRUCTURES.x + i * STRUCTURES.step;
    const house = placeBuiltSandboxBuilding(sim, STRUCTURES.house, x, STRUCTURES.houseY, ENEMY_PLAYER);
    const catapult = spawnVehicleDirect(sim, VEHICLE_CATAPULT, x, STRUCTURES.vehicleY);
    for (const structure of [house, catapult]) setLastingFire(sim, structure, fire);
    return [{ fire, house, catapult }];
  });
  casts.set(sim, { struck, ladder, structures });
}

export const fireScene: SceneDefinition = {
  id: 'fire',
  seed: 38,
  terrain: grassTerrain(40, 64),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [
    { id: 'skirmishes', focus: VIEW.focus, zoom: VIEW.zoom, actions: [] },
    { id: 'bodies', focus: BODIES_VIEW.focus, zoom: BODIES_VIEW.zoom, actions: [] },
    { id: 'structures', focus: STRUCTURES_VIEW.focus, zoom: STRUCTURES_VIEW.zoom, actions: [] },
  ],
  checks: [
    {
      label: 'the big fire takes more hitpoints than the small one, and a body not alight loses none',
      predicate: (sim) => {
        const ladder = casts.get(sim)?.ladder ?? [];
        const lostIn = (fire: BlazeSize | null): number[] =>
          ladder.filter((_, i) => LADDER.fires[i] === fire).map((body) => lostHitpoints(sim, body));
        const small = lostIn('small');
        return (
          lostIn(null).every((lost) => lost === 0) &&
          small.every((lost) => lost > 0) &&
          Math.min(...lostIn('big')) > Math.max(...small)
        );
      },
    },
    {
      label: 'a house and a catapult burn with the fire set on them, and only with one',
      predicate: (sim) =>
        (casts.get(sim)?.structures ?? []).every(({ fire, house, catapult }) =>
          [house, catapult].every((e) => (sim.world.tryGet(e, Ablaze)?.size ?? null) === fire),
        ),
    },
    {
      label: 'the side struck by fiery blows burns',
      predicate: (sim) => (casts.get(sim)?.struck ?? []).some((e) => sim.world.has(e, Ablaze)),
    },
  ],
};
