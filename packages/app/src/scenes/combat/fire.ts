import { ANIMAL_TRIBE_CATTLE, ANIMAL_TRIBE_STAGS } from '@open-northland/content/catalog/animal-tribes';
import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { cellAnchorNode, components, type Entity, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import {
  ARMED,
  type SandboxPerson,
  spawnAnimalHerdDirect,
  spawnSettlerAtNode,
} from '@open-northland/world/game/sandbox/index';
import { carry, toughen, wearArmor } from '../staging.js';
import type { SceneDefinition } from '../types.js';

const { Ablaze, Health, Stance, WOUND_STEP_PER_MILLE } = components;
const FIRE_AMULET = 'amulet_fire';
const STRENGTH_AMULET = 'amulet_strength';
const VIEW = { focus: { x: 20, y: 9 }, zoom: 0.85 };
const BODIES_VIEW = { focus: { x: 17, y: 39 }, zoom: 1.6 };
const RUN_TICKS = 120;
/** The ladder: one body per mark of a fire's strength, none first, on a pool the fire cannot empty. */
const LADDER = { x: 12, y: 38, step: 2, strengths: [0, 1, 2, 3, 4, 5] } as const;
/** Beasts alight beside the ladder, whose fire spreads along their longer bodies. */
const BEASTS = {
  y: 42,
  strength: 4,
  herds: [
    { tribe: ANIMAL_TRIBE_CATTLE, x: 14 },
    { tribe: ANIMAL_TRIBE_STAGS, x: 19 },
  ],
} as const;
const ENDURANCE = 1_000_000;
/** Long enough for the ladder's fire to outlast any look at it. */
const LADDER_SECONDS = 3600;
const PER_MILLE = 1000;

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
}
const casts = new WeakMap<Simulation, Cast>();

/** Set `body` on a fire that takes exactly `strength` marks a second for the whole of the ladder's time. */
function setLastingFire(sim: Simulation, body: Entity, strength: number): void {
  toughen(sim, body, ENDURANCE);
  const perSecond = (strength * ENDURANCE * WOUND_STEP_PER_MILLE) / PER_MILLE;
  systems.setAblaze(sim.world, body, perSecond * LADDER_SECONDS, LADDER_SECONDS, null, null);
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
  const ladder = LADDER.strengths.map((strength, i) => {
    const at = cellAnchorNode(LADDER.x + i * LADDER.step, LADDER.y);
    const body = spawnSettlerAtNode(sim, ARMED.shortSword, at, HUMAN_PLAYER);
    setLastingFire(sim, body, strength);
    return body;
  });
  for (const { tribe, x } of BEASTS.herds)
    for (const beast of spawnAnimalHerdDirect(sim, tribe, x, BEASTS.y, { count: 1 }))
      setLastingFire(sim, beast, BEASTS.strength);
  casts.set(sim, { struck, ladder });
}

function lostHitpoints(sim: Simulation, body: Entity): number {
  const health = sim.world.tryGet(body, Health);
  return health === undefined ? 0 : health.max - health.hitpoints;
}

export const fireScene: SceneDefinition = {
  id: 'fire',
  seed: 37,
  terrain: grassTerrain(40, 46),
  build,
  initialZoom: VIEW.zoom,
  runTicks: RUN_TICKS,
  stages: [
    { id: 'skirmishes', focus: VIEW.focus, zoom: VIEW.zoom, actions: [] },
    { id: 'bodies', focus: BODIES_VIEW.focus, zoom: BODIES_VIEW.zoom, actions: [] },
  ],
  checks: [
    {
      label: 'a stronger fire takes more hitpoints, and a body not alight loses none',
      predicate: (sim) => {
        const lost = (casts.get(sim)?.ladder ?? []).map((body) => lostHitpoints(sim, body));
        return (
          lost.length > 1 && lost[0] === 0 && lost.every((value, i) => i === 0 || value > (lost[i - 1] ?? 0))
        );
      },
    },
    {
      label: 'the side struck by fiery blows burns',
      predicate: (sim) => (casts.get(sim)?.struck ?? []).some((e) => sim.world.has(e, Ablaze)),
    },
  ],
};
