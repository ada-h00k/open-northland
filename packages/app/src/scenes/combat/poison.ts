import { grassTerrain } from '@open-northland/content/catalog/buildings';
import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SandboxPerson, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';
import type { SceneDefinition } from '../types.js';

const { Armor, Equipment, Health, POISON_STEP_PER_MILLE, Stance, writeEquipSlot } = components;
const POISON = 'poison';
const UNUSED = fx.fromInt(0);
const VIEW = { focus: { x: 19, y: 8 }, zoom: 0.9 };
const BODIES_VIEW = { focus: { x: 17, y: 38 }, zoom: 1.6 };
const RUN_TICKS = 240;
/** The ladder: one body per mark of poison strength, none first, on a pool the poison cannot empty. */
const LADDER = { x: 12, y: 38, step: 2, strengths: [0, 1, 2, 3, 4, 5] } as const;
const ENDURANCE = 1_000_000;
/** Long enough for the ladder's poison to outlast any look at it. */
const LADDER_SECONDS = 3600;
const PER_MILLE = 1000;

interface Skirmish {
  readonly x: number;
  readonly y: number;
  readonly gap: number;
  readonly person: SandboxPerson;
  readonly armor: string;
  readonly count: number;
  /** What the side without poison carries in its place. */
  readonly answer?: string;
}

const SKIRMISHES: readonly Skirmish[] = [
  { x: 10, y: 4, gap: 5, person: ARMED.longSword, armor: 'armor_plate', count: 5 },
  {
    x: 23,
    y: 4,
    gap: 5,
    person: ARMED.shortSword,
    armor: 'armor_chain',
    count: 5,
    answer: 'potion_heal_big',
  },
  { x: 14, y: 13, gap: 10, person: ARMED.longBow, armor: 'armor_leather', count: 5 },
];

function goodType(sim: Simulation, slug: string): number | undefined {
  return sim.content.goods.find((good) => good.id === slug)?.typeId;
}

function equip(sim: Simulation, entity: Entity, armor: string, carried: string | undefined): void {
  const armorGood = goodType(sim, armor);
  if (armorGood !== undefined) {
    writeEquipSlot(sim.world, entity, 'armor', 0, { goodType: armorGood, degreeOfUse: UNUSED });
    const worn = sim.content.armor.find((a) => a.goodType === armorGood);
    if (worn !== undefined) sim.world.add(entity, Armor, { armorClass: worn.materialType });
  }
  const misc = carried === undefined ? undefined : goodType(sim, carried);
  if (misc !== undefined)
    writeEquipSlot(sim.world, entity, 'misc', 0, { goodType: misc, degreeOfUse: UNUSED });
}

interface Cast {
  readonly poisoners: readonly Entity[];
  readonly ladder: readonly Entity[];
}
const casts = new WeakMap<Simulation, Cast>();

function build(sim: Simulation): void {
  const poisoners: Entity[] = [];
  for (const skirmish of SKIRMISHES) {
    for (let i = 0; i < skirmish.count; i++) {
      const left = spawnSettlerAtNode(
        sim,
        skirmish.person,
        cellAnchorNode(skirmish.x, skirmish.y + i),
        HUMAN_PLAYER,
      );
      equip(sim, left, skirmish.armor, POISON);
      poisoners.push(left);
      const right = spawnSettlerAtNode(
        sim,
        skirmish.person,
        cellAnchorNode(skirmish.x + skirmish.gap, skirmish.y + i),
        ENEMY_PLAYER,
      );
      equip(sim, right, skirmish.armor, skirmish.answer);
      for (const fighter of [left, right]) sim.world.mut(fighter, Stance).mode = systems.MILITARY_MODE.ATTACK;
    }
  }
  const ladder = LADDER.strengths.map((strength, i) => {
    const body = spawnSettlerAtNode(
      sim,
      ARMED.shortSword,
      cellAnchorNode(LADDER.x + i * LADDER.step, LADDER.y),
      HUMAN_PLAYER,
    );
    sim.world.add(body, Health, { hitpoints: ENDURANCE, max: ENDURANCE });
    // The poison that takes exactly `strength` marks a second for the whole of the ladder's time.
    const perSecond = (strength * ENDURANCE * POISON_STEP_PER_MILLE) / PER_MILLE;
    systems.poison(sim.world, body, perSecond * LADDER_SECONDS, LADDER_SECONDS, null, null);
    return body;
  });
  casts.set(sim, { poisoners, ladder });
}

function lostHitpoints(sim: Simulation, body: Entity | undefined): number {
  const health = body === undefined ? undefined : sim.world.tryGet(body, Health);
  return health === undefined ? 0 : health.max - health.hitpoints;
}

export const poisonScene: SceneDefinition = {
  id: 'poison',
  seed: 31,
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
      label: 'stronger poison takes more hitpoints, and a body without poison loses none',
      predicate: (sim) => {
        const ladder = casts.get(sim)?.ladder ?? [];
        const lost = ladder.map((body) => lostHitpoints(sim, body));
        return (
          lost.length > 1 && lost[0] === 0 && lost.every((value, i) => i === 0 || value > (lost[i - 1] ?? 0))
        );
      },
    },
    {
      label: 'the fighters carrying poison spend uses of their vials',
      predicate: (sim) =>
        (casts.get(sim)?.poisoners ?? []).some((fighter) => {
          const vial = sim.world.tryGet(fighter, Equipment)?.misc[0];
          return sim.world.isAlive(fighter) && (vial == null || vial.degreeOfUse > UNUSED);
        }),
    },
  ],
};
