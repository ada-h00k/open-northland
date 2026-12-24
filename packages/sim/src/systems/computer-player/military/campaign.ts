import {
  Building,
  fightsPlayer,
  Health,
  isIndestructible,
  MAX_PLAYERS,
  ownerOf,
  Position,
} from '../../../components/index.js';
import { contentIndex } from '../../../core/content-index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { everySettlerOf } from '../../ai-shared/home-roster.js';
import type { SystemContext } from '../../context.js';
import { type BuildingCombatClass, buildingCombatClass } from '../../readviews/index.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { manhattan } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import { playerSeesEntity } from '../../vision/gates.js';
import { believedBuildings } from '../knowledge/intel/index.js';

/** The objective tiers, best first. The building order is the CombatSystem's own siege priority
 *  ({@link buildingCombatClass}), so a wave marches on what a warrior in the field would pick; a wall,
 *  which no warrior picks, is no objective. */
const SIEGE_TIERS: readonly BuildingCombatClass[] = ['hq', 'tower', 'other'];

/** What a wave marches on, as the seat believes it: the entity names the objective for a retarget and may
 *  no longer exist when it is a remembered building; `owner` is the one the seat last saw. */
export interface CampaignObjective {
  readonly entity: Entity;
  readonly owner: number;
  /** Where the wave walks: a seen building's interaction cell, a remembered one's anchor node, a
   *  person's node. */
  readonly node: NodeId;
}

/** Whether an objective is one the caller would march on. */
export type ObjectiveTest = (objective: CampaignObjective) => boolean;

const EVERY_OBJECTIVE: ObjectiveTest = () => true;

/** The enemies' buildings a seat could march on, read once for every question of a decision. */
export interface Campaign {
  /** The best objective ({@link campaignOf}) that `admits` lets through, or null. */
  objective(admits?: ObjectiveTest): CampaignObjective | null;
}

/** A candidate before its approach node is paid for: a seen entity is read live, a remembered building by
 *  its anchor. */
interface Candidate {
  readonly entity: Entity;
  readonly owner: number;
  readonly anchor: { readonly hx: number; readonly hy: number } | null;
}

/**
 * What the seat's army marches on: the nearest enemy headquarters to its muster point (authored), with
 * the lower {@link SIEGE_TIERS} behind it so a wave never stalls for want of an HQ. Distance is Manhattan
 * over half-cell nodes from `rally` to the candidate's approach node, the lowest id on a tie. A candidate
 * must belong to another player, stand on ground connected to the rally, and be able to fall: a seen one
 * holds a live `Health` pool, a remembered one is of a type with hitpoints, because a wave sent at a
 * hitpoint-less building could never resolve its objective. A construction site holds a pool from its
 * first hitpoint, so it is a candidate like any other building.
 *
 * The seat marches only on what it knows: the buildings it believes stand ({@link believedBuildings}, the
 * start layout included), else the enemy people it sees now. A remembered building that fell out of sight
 * stays the objective until the seat sees its spot. Nothing is read before the first question, and a tier's
 * doors and distances only once the tiers above it hold nothing the caller admits. Ask within the decision.
 */
export function campaignOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  rally: NodeId,
): Campaign {
  const home = terrain.componentOf(rally);
  const nearestFirst = (candidates: readonly Candidate[]): readonly CampaignObjective[] =>
    reachableFrom(world, ctx, terrain, rally, home, candidates);
  let byTier: ReadonlyMap<BuildingCombatClass, readonly Candidate[]> | undefined;
  const standing = new Map<BuildingCombatClass, readonly CampaignObjective[]>();
  let people: readonly CampaignObjective[] | undefined;
  return {
    objective(admits = EVERY_OBJECTIVE) {
      if (home < 0) return null; // an unwalkable rally connects to nothing - every label would mismatch
      byTier ??= enemyBuildingsByTier(world, ctx, player);
      let anyStands = false;
      for (const tier of SIEGE_TIERS) {
        let objectives = standing.get(tier);
        if (objectives === undefined) {
          objectives = nearestFirst(byTier.get(tier) ?? []);
          standing.set(tier, objectives);
        }
        if (objectives.length > 0) anyStands = true;
        const winner = objectives.find(admits);
        if (winner !== undefined) return winner;
      }
      // People are worth a march only where no building is left, not where every one is too dear.
      if (anyStands) return null;
      people ??= nearestFirst(enemyPeopleSeen(world, ctx, player));
      return people.find(admits) ?? null;
    },
  };
}

/** The best objective of a seat asked about once: {@link campaignOf}. */
export function campaignObjective(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  rally: NodeId,
): CampaignObjective | null {
  return campaignOf(world, ctx, terrain, player, rally).objective();
}

/** The enemy buildings `player` believes stand and could bring down, by siege tier. Costs the enemies'
 *  buildings. */
function enemyBuildingsByTier(
  world: World,
  ctx: SystemContext,
  player: number,
): ReadonlyMap<BuildingCombatClass, readonly Candidate[]> {
  const byTier = new Map<BuildingCombatClass, Candidate[]>();
  const add = (tier: BuildingCombatClass, candidate: Candidate): void => {
    const bucket = byTier.get(tier);
    if (bucket === undefined) byTier.set(tier, [candidate]);
    else bucket.push(candidate);
  };
  const { seen, remembered } = believedBuildings(world, ctx, player);
  for (const e of seen) {
    const owner = liveEnemyOwner(world, e, player);
    if (owner !== null)
      add(buildingCombatClass(ctx, world.get(e, Building).buildingType), { entity: e, owner, anchor: null });
  }
  for (const b of remembered) {
    if (b.owner === player || !fightsPlayer(world, player, b.owner)) continue;
    if (!typeCanFall(ctx, b.buildingType) || isIndestructible(world, b.entity)) continue;
    add(buildingCombatClass(ctx, b.buildingType), { entity: b.entity, owner: b.owner, anchor: b });
  }
  return byTier;
}

/** The enemy people `player` sees now. The rosters hold Person entities alone: a claimed herd is loot, not a
 *  war aim. */
function enemyPeopleSeen(world: World, ctx: SystemContext, player: number): readonly Candidate[] {
  const people: Candidate[] = [];
  for (let owner = 0; owner < MAX_PLAYERS; owner++) {
    if (owner === player || !fightsPlayer(world, player, owner)) continue;
    for (const e of everySettlerOf(world, owner)) {
      if (standsToFall(world, e) && playerSeesEntity(world, ctx.fog, player, e))
        people.push({ entity: e, owner, anchor: null });
    }
  }
  return people;
}

/** Where a wave walks to reach a live objective: a building is measured and reached by its interaction
 *  cell (its own node is unwalkable), a person by the node he stands on. */
function objectiveNode(world: World, ctx: SystemContext, terrain: TerrainGraph, target: Entity): NodeId {
  return world.has(target, Building)
    ? interactionCell(world, ctx, terrain, target)
    : entityNode(world, terrain, target);
}

/** The `candidates` whose approach node lies on the `home` land, nearest `rally` first, the lower id on a
 *  tie. */
function reachableFrom(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  rally: NodeId,
  home: number,
  candidates: readonly Candidate[],
): readonly CampaignObjective[] {
  const reachable: { readonly objective: CampaignObjective; readonly distance: number }[] = [];
  for (const { entity, owner, anchor } of candidates) {
    const node =
      anchor === null
        ? objectiveNode(world, ctx, terrain, entity)
        : terrain.nodeAtClamped(anchor.hx, anchor.hy);
    if (terrain.componentOf(node) !== home) continue;
    reachable.push({ objective: { entity, owner, node }, distance: manhattan(terrain, node, rally) });
  }
  return reachable
    .sort((a, b) => a.distance - b.distance || a.objective.entity - b.objective.entity)
    .map(({ objective }) => objective);
}

/** The owner of `e` when this seat fights ({@link fightsPlayer}) and `e` can be struck at all - the
 *  same directed hostility `mayTarget` engages on, so a wave never marches on an objective the
 *  CombatSystem would refuse - else null. Reads `e` live, so only for an entity the seat sees. */
function liveEnemyOwner(world: World, e: Entity, player: number): number | null {
  const owner = ownerOf(world, e);
  if (owner === undefined || owner === player) return null;
  if (!fightsPlayer(world, player, owner)) return null;
  return standsToFall(world, e) && !isIndestructible(world, e) ? owner : null;
}

/** Whether `e` stands on the map with hitpoints left to strike. */
function standsToFall(world: World, e: Entity): boolean {
  if (!world.has(e, Position)) return false;
  const health = world.tryGet(e, Health);
  return health !== undefined && health.hitpoints > 0;
}

/** Whether a building of `buildingType` carries hitpoints, a static content fact a remembered building is
 *  judged by. */
function typeCanFall(ctx: SystemContext, buildingType: number): boolean {
  return contentIndex(ctx.content).looks.typesWithHitpoints.has(buildingType);
}
