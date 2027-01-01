import { cellAnchorNode, components, type Entity, fx, type Simulation, systems } from '@open-northland/sim';
import { ENEMY_PLAYER, HUMAN_PLAYER } from '@open-northland/world/game/rules';
import { ARMED, type SandboxPerson, spawnSettlerAtNode } from '@open-northland/world/game/sandbox/index';

const { Armor, Stance, writeEquipSlot } = components;

interface SquadMemberSpec {
  readonly person: SandboxPerson;
  readonly armor?: string;
  readonly rightAmulet?: string;
  readonly dx: number;
  readonly dy: number;
}

interface SkirmishSpec {
  readonly x: number;
  readonly y: number;
  readonly gap: number;
  readonly rightAmulet: string;
  readonly members: readonly SquadMemberSpec[];
}

/** What the left side's amulet meets on the right, line against line of the same arms. */
const SKIRMISHES: readonly SkirmishSpec[] = [
  // Long swords in chain
  {
    x: 28,
    y: 8,
    gap: 5,
    rightAmulet: 'amulet_strength',
    members: [
      { person: ARMED.longSword, armor: 'armor_chain', dx: 0, dy: 0 },
      { person: ARMED.longSword, armor: 'armor_chain', dx: 0, dy: 1 },
      { person: ARMED.longSword, armor: 'armor_chain', dx: 0, dy: 2 },
      { person: ARMED.longSword, armor: 'armor_chain', dx: 0, dy: 3 },
      { person: ARMED.longSword, armor: 'armor_chain', dx: 0, dy: 4 },
    ],
  },
  // Long swords in plate
  {
    x: 54,
    y: 8,
    gap: 5,
    rightAmulet: 'amulet_defense',
    members: [
      { person: ARMED.longSword, armor: 'armor_plate', dx: 0, dy: 0 },
      { person: ARMED.longSword, armor: 'armor_plate', dx: 0, dy: 1 },
      { person: ARMED.longSword, armor: 'armor_plate', dx: 0, dy: 2 },
      { person: ARMED.longSword, armor: 'armor_plate', dx: 0, dy: 3 },
      { person: ARMED.longSword, armor: 'armor_plate', dx: 0, dy: 4 },
    ],
  },
  // Iron spears in chain
  {
    x: 28,
    y: 28,
    gap: 5,
    rightAmulet: 'amulet_crithit',
    members: [
      { person: ARMED.ironSpear, armor: 'armor_chain', dx: 0, dy: 0 },
      { person: ARMED.ironSpear, armor: 'armor_chain', dx: 0, dy: 1 },
      { person: ARMED.ironSpear, armor: 'armor_chain', dx: 0, dy: 2 },
      { person: ARMED.ironSpear, armor: 'armor_chain', dx: 0, dy: 3 },
      { person: ARMED.ironSpear, armor: 'armor_chain', dx: 0, dy: 4 },
    ],
  },
  // Swordsmen before archers
  {
    x: 54,
    y: 28,
    gap: 6,
    rightAmulet: 'amulet_strength',
    members: [
      { person: ARMED.shortSword, armor: 'armor_chain', rightAmulet: 'amulet_defense', dx: 1, dy: 0 },
      { person: ARMED.shortSword, armor: 'armor_chain', rightAmulet: 'amulet_defense', dx: 1, dy: 2 },
      { person: ARMED.shortSword, armor: 'armor_chain', rightAmulet: 'amulet_defense', dx: 1, dy: 4 },
      { person: ARMED.longBow, armor: 'armor_leather', rightAmulet: 'amulet_strength', dx: 0, dy: 0 },
      { person: ARMED.longBow, armor: 'armor_leather', rightAmulet: 'amulet_strength', dx: 0, dy: 2 },
      { person: ARMED.longBow, armor: 'armor_leather', rightAmulet: 'amulet_strength', dx: 0, dy: 4 },
    ],
  },
];

/** Dress `entity` in an armour and an amulet, each by its good's slug, or in neither. */
export function equipFighter(
  sim: Simulation,
  entity: Entity,
  armorSlug: string | undefined,
  amuletSlug: string | undefined,
): void {
  if (armorSlug !== undefined) {
    const armorGood = sim.content.goods.find((g) => g.id === armorSlug);
    if (armorGood !== undefined) {
      writeEquipSlot(sim.world, entity, 'armor', 0, {
        goodType: armorGood.typeId,
        degreeOfUse: fx.fromInt(0),
      });
      const armorDef = sim.content.armor.find((a) => a.goodType === armorGood.typeId);
      if (armorDef !== undefined) sim.world.add(entity, Armor, { armorClass: armorDef.materialType });
    }
  }
  if (amuletSlug !== undefined) {
    const amulet = sim.content.goods.find((g) => g.id === amuletSlug);
    if (amulet !== undefined) {
      writeEquipSlot(sim.world, entity, 'misc', 0, { goodType: amulet.typeId, degreeOfUse: fx.fromInt(0) });
    }
  }
}

/** Four skirmishes, `leftAmulet` on the left side of each against the other combat amulets. */
export function spawnAmuletSkirmishes(sim: Simulation, leftAmulet: string): void {
  for (const skirmish of SKIRMISHES) {
    for (const member of skirmish.members) {
      const left = spawnSettlerAtNode(
        sim,
        member.person,
        cellAnchorNode(skirmish.x + member.dx, skirmish.y + member.dy),
        HUMAN_PLAYER,
      );
      equipFighter(sim, left, member.armor, leftAmulet);
      sim.world.mut(left, Stance).mode = systems.MILITARY_MODE.ATTACK;

      const right = spawnSettlerAtNode(
        sim,
        member.person,
        cellAnchorNode(skirmish.x + skirmish.gap - member.dx, skirmish.y + member.dy),
        ENEMY_PLAYER,
      );
      equipFighter(sim, right, member.armor, member.rightAmulet ?? skirmish.rightAmulet);
      sim.world.mut(right, Stance).mode = systems.MILITARY_MODE.ATTACK;
    }
  }
}
