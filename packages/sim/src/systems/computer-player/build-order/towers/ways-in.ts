import { hexDistanceBetween } from '@open-northland/data';
import type { World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../../nav/terrain/index.js';
import { holdAreaOf } from '../../../ai-shared/hold-ground.js';
import {
  DETOUR,
  dangerPct,
  detourOver,
  type EnemyRoad,
  enemyRoads,
} from '../../../ai-shared/military/approach/enemy-roads.js';
import {
  type MarchField,
  NODE_UNITS,
  stepOnto,
  UNREACHED,
} from '../../../ai-shared/military/approach/start-ground.js';
import type { SystemContext } from '../../../context.js';
import type { BuildReach } from '../ground/reach.js';

// Where an enemy army walks in on the seat's town, read off the ground as the map was laid. Every length of
// march from the base is a ring round it; the part of a ring an army crosses without much of a detour is a
// way in, wide in the open and narrow at a pass, a ford or a gap between two woods. The towers stand on the
// ring that the fewest of them close. Lengths are in nodes of open grass, `NODE_UNITS` each.

/** The rings looked at, by their march from the base: from the front's least depth, which keeps the towers
 *  off the town's heart, out to past what the build reach of a grown town touches, every other node
 *  (authored). */
const NEAREST_RING = 24 * NODE_UNITS;
const FARTHEST_RING = 120 * NODE_UNITS;
const RING_SPACING = 2 * NODE_UNITS;

/** Two stretches of one ring nearer each other than this, in hex nodes, are one passage (authored): a lone
 *  tree or a small clump splits no way in. */
const PASSAGE_GAP_NODES = 6;

/** How far past the town's edge its towers stand in the open, how much nearer a narrower ring may lie and
 *  how much farther out one is still looked for (authored; the first is the straight front line's own
 *  advance past the farthest building, `../ground/front.ts`). */
const TOWN_ADVANCE = 16 * NODE_UNITS;
const NARROWS_NEARER = 8 * NODE_UNITS;
const NARROWS_FARTHER = 32 * NODE_UNITS;

/** The share of the houses on a way that lie behind the town's edge there, in percent (authored): one stray
 *  building far out moves no tower. */
export const TOWN_EDGE_SHARE_PCT = 80;

/** The least a step adds to a march: the box a flood's near nodes lie in is this many units a node. */
const SHORTEST_STEP = 3;

/** A ring lies no farther than this share of the road to the enemy's start, in percent (owner ruling: towers
 *  stand forward but never in the rival's reach), as the straight front line's own cap. */
const RING_MAX_SHARE_PCT = 50;

/** The least danger an entry counts at, in percent of the likeliest one's (authored): a way round by a far
 *  enemy asks for no tower of its own. */
const LEAST_ENTRY_PCT = 25;

/** What a node of march away from the usual depth costs a ring, against a node of its width, in percent
 *  (authored): a gap two nodes narrower is not worth thirty nodes more. */
const DEPTH_COST_PCT = 50;

/** A tower spot on a ring, and how much longer than the shortest road the best road through its passage, or
 *  past the spot itself on the flank of a wide one, is. */
interface Spot {
  readonly node: HalfCellNode;
  readonly detour: number;
}

interface Ring {
  /** The march to it from the base. */
  readonly out: number;
  /** How many of its nodes lie on the way in. */
  readonly width: number;
  /** The tower spots that close it, least detour first. */
  readonly spots: readonly Spot[];
}

/** A place an army comes through, and how much of the seat's danger does, as a sum over its enemies of 100
 *  for the nearest one straight in and less the longer the road. */
export interface Entry {
  readonly node: HalfCellNode;
  readonly weight: number;
}

/** The ways enemies come in on a seat's town by land. */
export interface WaysIn {
  /** The places the towers cover, the likeliest first. */
  readonly entries: readonly Entry[];
  /** Whether a building at `(hx, hy)` stands on a way in, outside the ring its towers hold. */
  beyond(hx: number, hy: number): boolean;
  /** How far `(hx, hy)` lies from where the enemy comes in, a less likely entry counted farther off: the
   *  lower, the sooner it is attacked. */
  exposure(hx: number, hy: number): number;
}

function nodeAt(terrain: TerrainGraph, node: NodeId): HalfCellNode {
  return { hx: terrain.xOf(node), hy: terrain.yOf(node) };
}

function nearestOf(nodes: readonly HalfCellNode[], at: HalfCellNode): HalfCellNode {
  let best = nodes[0] ?? at;
  for (const node of nodes) if (hexDistance(node, at) < hexDistance(best, at)) best = node;
  return best;
}

/** The one of `nodes` nearest their mean, the first in map order on a tie. */
function middleOf(nodes: readonly HalfCellNode[]): HalfCellNode {
  let hx = 0;
  let hy = 0;
  for (const node of nodes) {
    hx += node.hx;
    hy += node.hy;
  }
  const n = Math.max(1, nodes.length);
  return nearestOf(nodes, { hx: Math.floor(hx / n), hy: Math.floor(hy / n) });
}

/** `nodes`, in map order, split wherever more than {@link PASSAGE_GAP_NODES} part them. */
function stretches(nodes: readonly HalfCellNode[]): HalfCellNode[][] {
  // Each node's stretch is named by its first node, found over links that only ever lead back.
  const link = nodes.map((_, i) => i);
  const firstOf = (i: number): number => {
    let at = i;
    for (let back = link[at] ?? at; back !== at; back = link[at] ?? at) at = back;
    link[i] = at;
    return at;
  };
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i] as HalfCellNode;
    let own = firstOf(i);
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j] as HalfCellNode;
      if (b.hy - a.hy > PASSAGE_GAP_NODES) break;
      if (hexDistance(a, b) > PASSAGE_GAP_NODES) continue;
      const other = firstOf(j);
      if (other === own) continue;
      link[Math.max(own, other)] = Math.min(own, other);
      own = Math.min(own, other);
    }
  }
  const byFirst = new Map<number, HalfCellNode[]>();
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i] as HalfCellNode;
    const held = byFirst.get(firstOf(i));
    if (held === undefined) byFirst.set(firstOf(i), [node]);
    else held.push(node);
  }
  return [...byFirst.values()];
}

/** The tower spots that close the stretch `nodes`, each covering `cover` nodes round it: its middle alone
 *  when that holds the whole stretch, else where the shortest road crosses it (the middle of `straight`) and
 *  then outward, each at the edge of what the ones before it cover. */
function closing(nodes: readonly HalfCellNode[], straight: readonly HalfCellNode[], cover: number) {
  const middle = middleOf(nodes);
  if (nodes.every((node) => hexDistance(node, middle) <= cover)) return [middle];
  const road = middleOf(straight);
  const spots = [road];
  let open = nodes.filter((node) => hexDistance(node, road) > cover);
  while (open.length > 0) {
    const next = nearestOf(open, road);
    spots.push(next);
    open = open.filter((node) => hexDistance(node, next) > cover);
  }
  return spots;
}

const nodesByField = new WeakMap<MarchField, readonly NodeId[]>();

/** The nodes a march from `field`'s seed reaches within the rings' depth, in map order: read off once per
 *  base, since each enemy's road picks its way in out of them. */
function nodesAround(terrain: TerrainGraph, field: MarchField): readonly NodeId[] {
  const held = nodesByField.get(field);
  if (held !== undefined) return held;
  const nodes: NodeId[] = [];
  const { x, y } = terrain.coordsOf(field.seed);
  const span = Math.ceil(FARTHEST_RING / SHORTEST_STEP);
  for (let hy = Math.max(0, y - span); hy <= Math.min(terrain.height - 1, y + span); hy++) {
    for (let hx = Math.max(0, x - span); hx <= Math.min(terrain.width - 1, x + span); hx++) {
      const node = terrain.nodeAt(hx, hy);
      const out = field.lengthAt(node);
      if (out !== UNREACHED && out >= NEAREST_RING && out - stepOnto(terrain, node) <= FARTHEST_RING)
        nodes.push(node);
    }
  }
  nodesByField.set(field, nodes);
  return nodes;
}

/** The rings of `road` out to half its way, nearest first, for towers that cover `cover` nodes. */
function ringsOn(terrain: TerrainGraph, road: EnemyRoad, cover: number): readonly Ring[] {
  const { length, fromBase } = road;
  const detourAt = (at: HalfCellNode): number => detourOver(road, terrain.nodeAt(at.hx, at.hy)) ?? DETOUR;
  const farthest = Math.min(FARTHEST_RING, Math.floor((length * RING_MAX_SHARE_PCT) / 100));
  const byRing: NodeId[][] = [];
  for (let out = NEAREST_RING; out <= farthest; out += RING_SPACING) byRing.push([]);
  for (const node of nodesAround(terrain, fromBase)) {
    if (!onWay(road, node)) continue;
    // The step onto the node crosses every ring between the two lengths.
    const past = fromBase.lengthAt(node) - NEAREST_RING;
    const before = past - stepOnto(terrain, node);
    for (let ring = Math.max(0, Math.floor(before / RING_SPACING) + 1); ring * RING_SPACING <= past; ring++)
      byRing[ring]?.push(node);
  }
  return byRing.map((ids, ring): Ring => {
    const spots = stretches(ids.map((id) => nodeAt(terrain, id))).flatMap((nodes): Spot[] => {
      const detours = nodes.map(detourAt);
      const least = Math.min(...detours);
      const straight = nodes.filter((_, i) => detours[i] === least);
      return closing(nodes, straight, cover).map((node, i) => ({
        node,
        detour: i === 0 ? least : detourAt(node),
      }));
    });
    spots.sort((a, b) => a.detour - b.detour);
    return { out: NEAREST_RING + ring * RING_SPACING, width: ids.length, spots };
  });
}

/** The rings worked out so far, by the road's two ends and the cover: a pure function of the terrain. */
const ringsByTerrain = new WeakMap<TerrainGraph, Map<string, readonly Ring[]>>();

function ringsOf(terrain: TerrainGraph, road: EnemyRoad, cover: number): readonly Ring[] {
  let held = ringsByTerrain.get(terrain);
  if (held === undefined) {
    held = new Map();
    ringsByTerrain.set(terrain, held);
  }
  const key = `${road.fromBase.seed}:${road.fromEnemy.seed}:${cover}`;
  let rings = held.get(key);
  if (rings === undefined) {
    rings = ringsOn(terrain, road, cover);
    held.set(key, rings);
  }
  return rings;
}

/** Whether an army on `road` may cross `node`. */
function onWay(road: EnemyRoad, node: NodeId): boolean {
  const detour = detourOver(road, node);
  return detour !== null && detour <= DETOUR;
}

/** How long the march from the base to the edge of the town is on `road`: `sharePct` percent of the `houses` on the
 *  way lie nearer. 0 with none on it. */
export function townEdgeOn(
  terrain: TerrainGraph,
  road: EnemyRoad,
  houses: readonly HalfCellNode[],
  sharePct: number,
): number {
  const depths: number[] = [];
  for (const house of houses) {
    const node = terrain.nodeAtClamped(house.hx, house.hy);
    if (onWay(road, node)) depths.push(road.fromBase.lengthAt(node));
  }
  depths.sort((a, b) => a - b);
  return depths[Math.floor(((depths.length - 1) * sharePct) / 100)] ?? 0;
}

/** Where the towers for `road` stand: the ring the fewest towers of `cover` close, the narrower then, near
 *  {@link TOWN_ADVANCE} past the town's edge on that road and within the seat's build reach. */
function ringOf(
  terrain: TerrainGraph,
  road: EnemyRoad,
  houses: readonly HalfCellNode[],
  cover: number,
  reach: BuildReach,
): Ring | null {
  const usual = Math.max(NEAREST_RING, townEdgeOn(terrain, road, houses, TOWN_EDGE_SHARE_PCT) + TOWN_ADVANCE);
  const rings = ringsOf(terrain, road, cover);
  let best: Ring | null = null;
  let bestTowers = 0;
  let bestCost = 0;
  for (const ring of rings) {
    if (ring.out < usual - NARROWS_NEARER || ring.out > usual + NARROWS_FARTHER) continue;
    const first = ring.spots[0]?.node;
    if (first === undefined || !reach.meets(first, Math.floor(cover / 2))) continue;
    const towers = ring.spots.length;
    const cost = ring.width + Math.floor((Math.abs(ring.out - usual) * DEPTH_COST_PCT) / (100 * NODE_UNITS));
    if (best !== null && (towers > bestTowers || (towers === bestTowers && cost >= bestCost))) continue;
    best = ring;
    bestTowers = towers;
    bestCost = cost;
  }
  // A town grown past half the road, or every ring out of reach: the farthest one it may hold.
  return best ?? rings.filter((ring) => ring.spots.length > 0).at(-1) ?? null;
}

/**
 * The ways `player`'s enemies come in on its town by land, or null when none does: for each living enemy the
 * road from its start to `base` over the ground as the map was laid, and on that road the ring the fewest
 * towers of `cover` nodes close. Entries of several enemies within one tower's cover are one, so a neck
 * they share comes first. The seat knows every start and the static map, so nothing here reads the fog.
 * The roads are kept for the match; a call costs the seat's houses and its enemies' rings.
 */
export function waysIn(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  base: HalfCellNode,
  houses: readonly HalfCellNode[],
  cover: number,
  reach: BuildReach,
): WaysIn | null {
  // An area the map rewards for holding is where the enemies' armies stand.
  const held = holdAreaOf(world, ctx, player);
  const roads = enemyRoads(world, ctx, terrain, player, base, held === null ? [] : [held.point]);
  // One too short for a ring, as from an area about the base itself, is no way in.
  const fronts = roads.flatMap((road) => {
    const ring = ringOf(terrain, road, houses, cover, reach);
    return ring === null ? [] : [{ road, ring }];
  });
  const nearest = fronts[0]?.road.length;
  if (nearest === undefined) return null;
  const entries: { node: HalfCellNode; weight: number }[] = [];
  for (const { road, ring } of fronts) {
    for (const { node, detour } of ring.spots) {
      const weight = dangerPct(road, detour, nearest);
      const near = entries.find((entry) => hexDistance(entry.node, node) <= cover);
      if (near === undefined) entries.push({ node, weight });
      else near.weight += weight;
    }
  }
  entries.sort((a, b) => b.weight - a.weight);
  const likeliest = Math.max(1, entries[0]?.weight ?? 0);
  const kept = entries.filter(({ weight }) => weight * 100 >= likeliest * LEAST_ENTRY_PCT);
  return {
    entries: kept,
    beyond(hx, hy) {
      const node = terrain.nodeAtClamped(hx, hy);
      return fronts.some(({ road, ring }) => onWay(road, node) && road.fromBase.lengthAt(node) > ring.out);
    },
    exposure(hx, hy) {
      let least = Number.POSITIVE_INFINITY;
      for (const { node, weight } of kept) {
        const away = Math.floor(
          (hexDistanceBetween(node.hx, node.hy, hx, hy) * likeliest) / Math.max(1, weight),
        );
        if (away < least) least = away;
      }
      return least;
    },
  };
}
