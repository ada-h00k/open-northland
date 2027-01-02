import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { components, type Entity, type Fixed, fx, type Simulation, systems } from '@open-northland/sim';
import { dropSandboxGood } from '@open-northland/world/game/sandbox/index';
import { goodBySlug } from './sandbox-queries.js';

// Set-up steps several scenes share, for a scene's `build`.

const {
  Armor,
  ensureEquipment,
  Health,
  setMissionBehaviour,
  Settler,
  SettlerProgress,
  Stance,
  writeEquipSlot,
} = components;

const FULL_PCT = 100;

/** Put an unused unit of each good into `e`'s misc slots, first slot first. */
export function carry(sim: Simulation, e: Entity, slugs: readonly string[]): void {
  ensureEquipment(sim.world, e);
  slugs.forEach((slug, slot) => {
    const unused = { goodType: goodBySlug(sim, slug), degreeOfUse: fx.fromInt(0) };
    writeEquipSlot(sim.world, e, 'misc', slot, unused);
  });
}

/** A unit a scene packs: its good, and the percent of it already used. */
export type PackedUnit = readonly [slug: string, usedPct?: number];

/** A bag place of provisions holding `units`. */
export function provisionsOf(sim: Simulation, units: readonly PackedUnit[]): components.EquipmentSlot {
  return {
    goodType: goodBySlug(sim, 'provisions'),
    degreeOfUse: fx.fromInt(0),
    holds: units.map(([slug, usedPct = 0]) => ({
      goodType: goodBySlug(sim, slug),
      degreeOfUse: fx.div(fx.fromInt(usedPct), fx.fromInt(FULL_PCT)),
    })),
  };
}

/** Dress `e` in an unused armor. */
export function wearArmor(sim: Simulation, e: Entity, slug: string): void {
  const goodType = goodBySlug(sim, slug);
  writeEquipSlot(sim.world, e, 'armor', 0, { goodType, degreeOfUse: fx.fromInt(0) });
  const worn = sim.content.armor.find((armor) => armor.goodType === goodType);
  if (worn !== undefined) sim.world.add(e, Armor, { armorClass: worn.materialType });
}

/** Give `e` a full pool of `hitpoints`, so it can outlast the blows of a run. */
export function toughen(sim: Simulation, e: Entity, hitpoints: number): void {
  const health = sim.world.mut(e, Health);
  health.hitpoints = hitpoints;
  health.max = hitpoints;
}

/** The hitpoints `e` is short of a full pool; 0 for one that is gone. */
export function lostHitpoints(sim: Simulation, e: Entity): number {
  const health = sim.world.tryGet(e, Health);
  return health === undefined ? 0 : health.max - health.hitpoints;
}

/** Give `e` fight experience of `points`, out of a hundred. */
export function practise(sim: Simulation, e: Entity, points: number): void {
  sim.world
    .mut(e, SettlerProgress)
    .experience.set(systems.FIGHT_EXPERIENCE_TYPE.PERSONAL, systems.fightUnitsOfPoints(points));
}

/** Give `e` the full experience of his trade on every track it has. */
export function masterTrade(sim: Simulation, e: Entity): void {
  const { jobType } = sim.world.get(e, Settler);
  const tracks = sim.content.jobExperience.filter((track) => track.jobType === jobType);
  const full = new Map(tracks.map((track) => [track.typeId, systems.EXPERIENCE_MASTERY_XP]));
  sim.world.mut(e, SettlerProgress).skill = full;
}

/** Make `e` a target: it stands where it is put, takes the blows and never strikes back. */
export function makeTarget(sim: Simulation, e: Entity): void {
  sim.world.mut(e, Stance).mode = systems.MILITARY_MODE.IGNORE;
  setMissionBehaviour(sim.world, e, MISSION_BEHAVIOUR.PASSIVE, true);
}

/** The need level of a bar `pct` percent full. */
export function needAtPct(pct: number): Fixed {
  return fx.div(fx.fromInt(FULL_PCT - pct), fx.fromInt(FULL_PCT));
}

/** The units of the largest ground pile, which has a look of its own for each unit up to it. */
const PILE_STATES = 5;
/** The units {@link dropPileRow} lays down in all. */
export const PILE_ROW_UNITS = (PILE_STATES * (PILE_STATES + 1)) / 2;

/** Drop a row of ground piles of the good, one unit to five, eastward from a cell, `step` cells apart. */
export function dropPileRow(
  sim: Simulation,
  slug: string,
  from: { readonly x: number; readonly y: number },
  step: number,
): void {
  const good = goodBySlug(sim, slug);
  for (let i = 0; i < PILE_STATES; i++) dropSandboxGood(sim, good, from.x + i * step, from.y, i + 1);
}
