import { type BandPlace, FULL_PACE_PCT, Position } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeOfPosition } from '../../../nav/halfcell.js';
import { DEFAULT_NODE_ROUGHNESS, type NodeId, type TerrainGraph } from '../../../nav/terrain/index.js';
import type { SystemContext } from '../../context.js';
import { hasBodyCollision } from '../collision/owned-fighters.js';
import {
  emptyWalkStepModifiers,
  MIN_STEP_TICKS,
  roughGroundTicks,
  unflooredStepTicks,
  walkStepModifiersOf,
} from '../walk-cost.js';

/** Men whose starts lie in the same or in neighbouring squares of this many nodes set out as one band.
 *  Authored: wide enough for a village's guard, narrow enough that two armies under one order keep apart. */
export const START_SQUARE_NODES = 24;

/** More bands than one tick can name, so that a tick and a count make one number. */
const BANDS_PER_TICK = 2 ** 24;

/** The bands named so far in one tick. Every tick starts its own count, so it is no state of the world. */
interface BandCount {
  tick: number;
  named: number;
}

const bandCounts = new WeakMap<World, BandCount>();

/** A name for a band that no other order has, of this tick or an earlier one. */
function nextBand(world: World, tick: number): number {
  let count = bandCounts.get(world);
  if (count?.tick !== tick) {
    count = { tick, named: 0 };
    bandCounts.set(world, count);
  }
  count.named += 1;
  return tick * BANDS_PER_TICK + count.named;
}

/**
 * The bands the fighters among `members` set out in under one order, by man: those who stand near one
 * another. Authored.
 */
export function marchBands(
  world: World,
  ctx: SystemContext,
  members: readonly Entity[],
): ReadonlyMap<Entity, BandPlace> {
  const bands = new Map<Entity, BandPlace>();
  const { terrain } = ctx;
  if (terrain === undefined || members.length < 2) return bands;
  const men: Entity[] = [];
  const starts: NodeId[] = [];
  for (const e of new Set(members)) {
    const p = world.isAlive(e) ? world.tryGet(e, Position) : undefined;
    if (p === undefined || !hasBodyCollision(world, ctx.content, e)) continue;
    const { hx, hy } = nodeOfPosition(p.x, p.y);
    men.push(e);
    starts.push(terrain.nodeAtClamped(hx, hy));
  }
  for (const together of nearGroups(terrain, starts, START_SQUARE_NODES)) {
    if (together.length < 2) continue;
    const band = together.map((i) => men[i] as Entity);
    const name = nextBand(world, ctx.tick);
    for (const e of band) bands.set(e, { band: name, ...restedPace(world, ctx, e) });
  }
  return bands;
}

/** What a band keeps pace by: the longest step of its men over plain ground, and the largest share any of them
 *  pays of what rougher ground adds. */
export type BandPace = Pick<BandPlace, 'stepTicks' | 'roughPct'>;

const NO_PACE: BandPace = { stepTicks: 0, roughPct: 0 };

/** The pace `e` asks of his band, but for what wears off on the way, his load, frost and draughts: none when he
 *  is tired or slowed by a script. */
function restedPace(world: World, ctx: SystemContext, e: Entity): BandPace {
  const modifiers = emptyWalkStepModifiers();
  walkStepModifiersOf(world, e, ctx.content, modifiers);
  if (modifiers.tired || modifiers.walksSlowly) return NO_PACE;
  modifiers.pacePct = FULL_PACE_PCT;
  modifiers.carrying = false;
  return {
    stepTicks: unflooredStepTicks(DEFAULT_NODE_ROUGHNESS, modifiers),
    roughPct: modifiers.stepPenaltyPct,
  };
}

/** The ticks a band takes over a step off ground of `roughness`, 0 for one that keeps no pace. */
export function bandStepTicks({ stepTicks, roughPct }: BandPace, roughness: number): number {
  if (stepTicks === 0) return 0;
  const rougher = roughGroundTicks(roughness, roughPct) - roughGroundTicks(DEFAULT_NODE_ROUGHNESS, roughPct);
  return Math.max(MIN_STEP_TICKS, stepTicks + rougher);
}

/** Indexes of `nodes` grouped by lying in the same or in neighbouring squares of `edge` nodes, each group in
 *  index order and the groups by their lowest index. */
export function nearGroups(terrain: TerrainGraph, nodes: readonly NodeId[], edge: number): number[][] {
  // A free square all round the map, so a neighbour's number never wraps into another row.
  const columns = Math.trunc(terrain.width / edge) + 3;
  const squareOf = (node: NodeId): number =>
    (Math.trunc(terrain.yOf(node) / edge) + 1) * columns + Math.trunc(terrain.xOf(node) / edge) + 1;
  const squares = new Map<number, number[]>();
  nodes.forEach((node, i) => {
    const square = squareOf(node);
    const held = squares.get(square);
    if (held === undefined) squares.set(square, [i]);
    else held.push(i);
  });
  const groups: number[][] = [];
  const seen = new Set<number>();
  for (const first of squares.keys()) {
    if (seen.has(first)) continue;
    seen.add(first);
    const group: number[] = [];
    const open = [first];
    for (let square = open.pop(); square !== undefined; square = open.pop()) {
      group.push(...(squares.get(square) ?? []));
      for (const row of [-columns, 0, columns]) {
        for (const column of [-1, 0, 1]) {
          const beside = square + row + column;
          if (seen.has(beside) || !squares.has(beside)) continue;
          seen.add(beside);
          open.push(beside);
        }
      }
    }
    groups.push(group.sort((a, b) => a - b));
  }
  return groups;
}
