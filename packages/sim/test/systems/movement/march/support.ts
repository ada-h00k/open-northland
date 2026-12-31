import type { ContentSet } from '@open-northland/data';
import {
  addPerson,
  Equipment,
  ensureEquipment,
  Owner,
  Position,
  WALK_DIRECTION,
  WalkFacing,
  writeEquipSlot,
} from '../../../../src/components/index.js';
import { ZERO } from '../../../../src/core/fixed.js';
import type { Entity } from '../../../../src/ecs/world.js';
import {
  DEFAULT_NODE_ROUGHNESS,
  fx,
  type GroupDestination,
  nodeOfPosition,
  playerCommand,
  positionOfNode,
  Simulation,
  type TerrainMap,
} from '../../../../src/index.js';
import { testContent } from '../../../fixtures/content.js';

export const P0 = 0;
export const P1 = 1;
const VIKING = 1;
export const SOLDIER = 31;
const GRASS = 0;
const WATER = 1;

/** Half-cell ground, water where `blocked` says so and as rough as `roughness` says. */
export function field(
  width: number,
  height: number,
  blocked: (x: number, y: number) => boolean = () => false,
  roughness: (x: number, y: number) => number = () => DEFAULT_NODE_ROUGHNESS,
  content: ContentSet = testContent(),
): Simulation {
  const everyNode = <T>(of: (x: number, y: number) => T): T[] =>
    Array.from({ length: width * height }, (_, i) => of(i % width, Math.floor(i / width)));
  const map: TerrainMap = {
    resolution: 'half-cell',
    width,
    height,
    typeIds: everyNode((x, y) => (blocked(x, y) ? WATER : GRASS)),
    roughness: everyNode(roughness),
  };
  const sim = new Simulation({ seed: 7, content, map });
  sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  sim.enqueueSetup({ kind: 'setSignpostNavigation', enabled: false });
  return sim;
}

export function soldierAt(sim: Simulation, x: number, y: number, owner = P0): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, positionOfNode(x, y));
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: SOLDIER,
    hunger: fx.fromInt(0),
    fatigue: fx.fromInt(0),
    piety: fx.fromInt(0),
    enjoyment: fx.fromInt(0),
  });
  sim.world.add(e, Owner, { player: owner });
  sim.world.add(e, WalkFacing, { direction: WALK_DIRECTION.E, target: WALK_DIRECTION.E });
  return e;
}

const BOOTS_GOOD = 30;
const AMULET_SPEED = 28;

export function giveBoots(sim: Simulation, men: readonly Entity[]): void {
  for (const e of men) {
    ensureEquipment(sim.world, e);
    writeEquipSlot(sim.world, e, 'boots', 0, { goodType: BOOTS_GOOD, degreeOfUse: ZERO });
  }
}

/** Boots and a speed amulet: half the step of a barefoot man over grass. */
export function makeSwift(sim: Simulation, men: readonly Entity[]): void {
  giveBoots(sim, men);
  for (const e of men)
    sim.world.mut(e, Equipment).misc = [{ goodType: AMULET_SPEED, degreeOfUse: ZERO }, null, null, null];
}

/** A block of `count` soldiers `columns` wide, a node apart in a row and two rows between ranks. */
export function blockOf(
  sim: Simulation,
  count: number,
  columns: number,
  x: number,
  y: number,
  owner = P0,
): Entity[] {
  return Array.from({ length: count }, (_, i) =>
    soldierAt(sim, x + (i % columns), y + 2 * Math.floor(i / columns), owner),
  );
}

export function nodeOf(sim: Simulation, e: Entity): { hx: number; hy: number } {
  const p = sim.world.get(e, Position);
  return nodeOfPosition(p.x, p.y);
}

/** Order `army` off as one group, every man to the node `dx`, `dy` from where he stands. */
export function orderShift(sim: Simulation, army: readonly Entity[], dx: number, dy = 0): GroupDestination[] {
  const members = army.map((entity) => {
    const { hx, hy } = nodeOf(sim, entity);
    return { entity, x: hx + dx, y: hy + dy };
  });
  sim.enqueue(playerCommand(P0, { kind: 'moveUnitGroup', members }));
  return members;
}

export function terrainOf(sim: Simulation) {
  const { terrain } = sim;
  if (terrain === undefined) throw new Error('mapped sim expected');
  return terrain;
}
