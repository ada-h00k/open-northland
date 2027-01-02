import {
  aiControlEntity,
  ComputerIntel,
  type ComputerIntelState,
  diplomacyStance,
  type IntelBuilding,
  MAX_PLAYERS,
  Position,
} from '../../components/index.js';
import { isPlayerDead } from '../../components/match.js';
import type { DeepReadonly, Entity, World } from '../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../nav/halfcell.js';
import type { SystemContext } from '../context.js';
import { fogHides, playerSeesNode } from '../vision/gates.js';
import { everyBuildingOf } from './home-roster.js';

/** The buildings a seat believes stand, split by what it may read of them. */
export interface BelievedBuildings {
  /** The ones whose spot it sees now, read live, ascending id; with nothing hidden, every one asked for. */
  readonly seen: readonly Entity[];
  /** The remembered ones whose spot it does not see, as last seen, ascending id. One may since have fallen
   *  or changed hands: it stays a place to go and look, so read only its record, never its entity. */
  readonly remembered: readonly DeepReadonly<IntelBuilding>[];
}

const NOTHING_REMEMBERED: readonly DeepReadonly<IntelBuilding>[] = [];
const NO_BUILDINGS: readonly Entity[] = [];

/** What `seat` remembers of the other seats; undefined for a seat that keeps no memory. */
export function intelOf(world: World, seat: number): DeepReadonly<ComputerIntelState> | undefined {
  const carrier = aiControlEntity(world, seat);
  return carrier === null ? undefined : world.tryGet(carrier, ComputerIntel);
}

/** Every building `seat` remembers, of any owner, ascending entity id. */
export function rememberedBuildings(world: World, seat: number): readonly DeepReadonly<IntelBuilding>[] {
  return intelOf(world, seat)?.buildings ?? NOTHING_REMEMBERED;
}

/**
 * The buildings `seat` believes stand, of `owner`, or of every living owner it holds an `enemy` stance toward
 * now when null: what a beaten player leaves standing is no enemy's any more. A remembered building leaves the
 * belief only when the seat sees its spot again (then it is read live, or forgotten if gone). The live state of
 * a seen building is the caller's to read.
 */
export function believedBuildings(
  world: World,
  ctx: SystemContext,
  seat: number,
  owner: number | null = null,
): BelievedBuildings {
  const owns = (other: number): boolean => (owner === null ? isEnemy(world, seat, other) : other === owner);
  const live = owner === null ? enemyBuildings(world, seat) : everyBuildingOf(world, owner);
  const fog = ctx.fog;
  if (!fogHides(fog)) return { seen: live, remembered: NOTHING_REMEMBERED };
  const seen: Entity[] = [];
  for (let i = 0; i < live.length; i++) {
    const e = live[i] as Entity;
    const p = world.tryGet(e, Position);
    if (p === undefined) continue;
    if (playerSeesNode(fog, seat, nodeHxOfPosition(p.x, p.y), nodeHyOfPosition(p.x, p.y))) seen.push(e);
  }
  const remembered = rememberedBuildings(world, seat).filter(
    (b) => owns(b.owner) && !playerSeesNode(fog, seat, b.hx, b.hy),
  );
  return { seen, remembered };
}

function isEnemy(world: World, seat: number, other: number): boolean {
  return other !== seat && diplomacyStance(world, seat, other) === 'enemy' && !isPlayerDead(world, other);
}

/** The buildings of every living owner `seat` holds an `enemy` stance toward, ascending id. */
function enemyBuildings(world: World, seat: number): readonly Entity[] {
  let only: readonly Entity[] | null = null;
  let merged: Entity[] | null = null;
  for (let other = 0; other < MAX_PLAYERS; other++) {
    if (!isEnemy(world, seat, other)) continue;
    const roster = everyBuildingOf(world, other);
    if (roster.length === 0) continue;
    if (only === null) only = roster;
    else {
      merged ??= [...only];
      for (const e of roster) merged.push(e);
    }
  }
  return merged === null ? (only ?? NO_BUILDINGS) : merged.sort((a, b) => a - b);
}
