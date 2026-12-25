import {
  AttackOrder,
  Engagement,
  type March,
  Owner,
  PathFollow,
  PathRoute,
  PlayerOrder,
  Position,
  pathLegTicks,
} from '../../../components/index.js';
import { stepCache } from '../../../ecs/step-caches.js';
import type { Entity, World } from '../../../ecs/world.js';
import { nodeHxOfPosition, nodeHyOfPosition } from '../../../nav/halfcell.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import type { BattleFront } from '../../conflict/battle-alert.js';
import { SIGHT_RADIUS_NODES } from '../../conflict/target-ranges.js';
import type { SystemContext } from '../../context.js';
import { hasBodyCollision } from '../collision/owned-fighters.js';
import { isHeldInPlace } from '../nav-state.js';
import {
  emptyWalkStepModifiers,
  FULL_STEP_PENALTY_PCT,
  MIN_STEP_TICKS,
  roughGroundTicks,
  walkStepModifiersOf,
  walkStepTicks,
} from '../walk-cost.js';
import { bandStepTicks } from './bands.js';
import { bandOf, isMarching, stepsAhead } from './marching.js';
import { pixelX, pixelY } from './strip.js';

/** The ticks between two men of one side over the same node: half a step over grass, so the one behind
 *  covers half the other at most. Authored. */
const HEADWAY_TICKS = 4;

/** How many steps before or behind the middle of his band a man is before his pace leans to close it, and
 *  by how much: a tick a step, too little to see on one man and enough to draw a band together. Authored. */
const ABREAST_STEPS = 3;
const LEAN_TICKS = 1;

const NONE = -1;

/** A band's men on the march, the steps left to them all and the pace of the slowest of them. */
interface BandCensus {
  men: number;
  steps: number;
  stepTicks: number;
  roughPct: number;
}

/** A man's step from one node to the next: how he heads, in pixels, and whom he belongs to. */
interface Passage {
  readonly walker: Entity;
  readonly from: NodeId;
  readonly to: NodeId;
  readonly headingX: number;
  readonly headingY: number;
  readonly player: number;
  readonly band: number;
}

/**
 * Who of the marching men passes which node when, for one movement pass. A man about to step asks how long
 * to take over it: the pace of his band, and longer where a mate goes over the same node just before, so that
 * lanes meeting at a narrow place slot into one another. The step grows to twice its length at most and is
 * never refused, so a crowd that finds no gap closes up instead of standing still. Authored.
 *
 * Taken from saved components anew by every pass, so a restored world answers the same.
 */
export class MarchTraffic {
  /** Per node, its latest passage where the stamp is current. Made on the first march. */
  private head = new Int32Array(0);
  private stamps = new Int32Array(0);
  private stamp = 0;
  /** Each passage with its node's next one, the ticks it keeps the node for, the length of the step and the
   *  length it would have without a wait or a lean, 0 where not yet asked. */
  private readonly passages: Passage[] = [];
  private readonly next: number[] = [];
  private readonly since: number[] = [];
  private readonly until: number[] = [];
  private readonly ticks: number[] = [];
  private readonly paces: number[] = [];
  private readonly bands = new Map<number, BandCensus>();
  /** Scratch for {@link paceOf}. */
  private readonly modifiers = emptyWalkStepModifiers();
  /** The marchers who start a step in this pass, in the order they give way to one another. */
  readonly starting = new Set<Entity>();

  constructor(readonly terrain: TerrainGraph) {}

  /** Take in every marching step under way, before anyone moves in this pass, and the men about to start
   *  one: the man nearest his place goes first, then the lowest id. */
  begin(world: World, ctx: SystemContext): void {
    if (this.bands.size > 0) this.bands.clear();
    if (this.starting.size > 0) this.starting.clear();
    this.passages.length = 0;
    this.stamp += 1;
    const about: Entity[] = [];
    for (const e of world.query(PlayerOrder, PathFollow)) this.takeIn(world, ctx, e, about);
    for (const e of world.query(AttackOrder, PathFollow))
      if (!world.has(e, PlayerOrder)) this.takeIn(world, ctx, e, about);
    if (about.length === 0) return;
    about.sort((a, b) => stepsAhead(world, a) - stepsAhead(world, b) || a - b);
    for (const e of about) this.starting.add(e);
  }

  private takeIn(world: World, ctx: SystemContext, e: Entity, about: Entity[]): void {
    if (!isMarching(world, e) || !hasBodyCollision(world, ctx.content, e)) return;
    const march = bandOf(world, e);
    if (march !== undefined) this.countIn(march, stepsAhead(world, e));
    const follow = world.get(e, PathFollow);
    if (follow.legCost === 0) {
      about.push(e);
      return;
    }
    if (isHeldInPlace(world, e, ctx.tick)) return;
    const { nodes } = world.get(e, PathRoute);
    const passage = this.passageOf(world, e, nodes[follow.index - 1], nodes[follow.index], march);
    if (passage === undefined) return;
    const now = ctx.tick - 1;
    this.pass(passage, now - pathLegTicks(follow, now), follow.legCost, 0);
  }

  /**
   * The ticks marcher `e` takes over the step from `from` to `to`, `own` at his own pace, after `turning`
   * ticks of turning on the spot.
   */
  stepTicks(
    world: World,
    ctx: SystemContext,
    front: BattleFront,
    e: Entity,
    from: NodeId,
    to: NodeId,
    own: number,
    turning: number,
  ): number {
    const march = bandOf(world, e);
    const passage = this.passageOf(world, e, from, to, march);
    if (passage === undefined) return own;
    let ticks = own;
    let pace = own;
    const census = march === undefined ? undefined : this.bands.get(march.band);
    if (census !== undefined && !hurries(world, front, e)) {
      pace = Math.max(own, bandStepTicks(census, this.terrain.resistanceAt(from)));
      ticks = abreast(census, stepsAhead(world, e), own, pace);
    }
    const start = ctx.tick - 1 + turning;
    const wait =
      this.waitFor(world, ctx, passage, start + ticks, ticks, pace) ||
      (this.crowds(passage, start + ticks, ticks) ? LEAN_TICKS : 0);
    this.pass(passage, start, ticks + wait, pace);
    return ticks + wait;
  }

  private passageOf(
    world: World,
    e: Entity,
    from: NodeId | undefined,
    to: NodeId | undefined,
    march: March | undefined,
  ): Passage | undefined {
    const player = world.tryGet(e, Owner)?.player;
    if (from === undefined || to === undefined || player === undefined) return undefined;
    const { terrain } = this;
    const fromY = terrain.yOf(from);
    const toY = terrain.yOf(to);
    return {
      walker: e,
      from,
      to,
      headingX: pixelX(terrain.xOf(to), toY) - pixelX(terrain.xOf(from), fromY),
      headingY: pixelY(toY) - pixelY(fromY),
      player,
      band: march?.band ?? NONE,
    };
  }

  private countIn(march: March, steps: number): void {
    const census = this.bands.get(march.band);
    const { stepTicks, roughPct } = march;
    if (census === undefined) this.bands.set(march.band, { men: 1, steps, stepTicks, roughPct });
    else {
      census.men += 1;
      census.steps += steps;
      census.stepTicks = Math.max(census.stepTicks, stepTicks);
      census.roughPct = Math.max(census.roughPct, roughPct);
    }
  }

  /** The least wait after which `passage`, planned to arrive at `at` at a steady `pace`, falls between the
   *  others over its node, or `most` when none does. */
  private waitFor(
    world: World,
    ctx: SystemContext,
    passage: Passage,
    at: number,
    most: number,
    pace: number,
  ): number {
    if (this.stamps[passage.to] !== this.stamp) return 0;
    let wait = 0;
    for (let moved = true; moved && wait < most; ) {
      moved = false;
      for (let i = this.head[passage.to] ?? NONE; i !== NONE; i = this.next[i] ?? NONE) {
        const other = this.passages[i] as Passage;
        if (other.player !== passage.player) continue;
        // A man coming the other way is passed, not waited for.
        if (other.headingX * passage.headingX + other.headingY * passage.headingY < 0) continue;
        // A slower man is passed too, a tired mate among them. One waiting his turn or coming off rougher
        // ground is not.
        const steady = pace + this.roughTicks(other.from) - this.roughTicks(passage.from);
        if ((this.ticks[i] ?? 0) > steady && this.paceOf(world, ctx, i) > steady) continue;
        const until = this.until[i] ?? 0;
        if (at + wait <= (this.since[i] ?? 0) || at + wait >= until) continue;
        wait = until - at;
        moved = true;
      }
    }
    return Math.min(wait, most);
  }

  /** What the ground of `node` adds to the step of a man who pays all of it. */
  private roughTicks(node: NodeId): number {
    return roughGroundTicks(this.terrain.resistanceAt(node), FULL_STEP_PENALTY_PCT);
  }

  /** The ticks the man of passage `i` takes over such a step when nobody is in his way. */
  private paceOf(world: World, ctx: SystemContext, i: number): number {
    const known = this.paces[i] ?? 0;
    const passage = this.passages[i];
    if (known !== 0 || passage === undefined) return known;
    const roughness = this.terrain.resistanceAt(passage.from);
    const own = walkStepTicks(
      roughness,
      walkStepModifiersOf(world, passage.walker, ctx.content, this.modifiers),
    );
    const census = this.bands.get(passage.band);
    const pace = census === undefined ? own : Math.max(own, bandStepTicks(census, roughness));
    this.paces[i] = pace;
    return pace;
  }

  /** Whether `passage`, planned to arrive at `at`, comes closer than a step of `ticks` behind a mate of its
   *  band: a column drawn together at a narrow place opens again while it walks. */
  private crowds(passage: Passage, at: number, ticks: number): boolean {
    if (passage.band === NONE || this.stamps[passage.to] !== this.stamp) return false;
    for (let i = this.head[passage.to] ?? NONE; i !== NONE; i = this.next[i] ?? NONE) {
      const gap = at - (this.since[i] ?? 0) - HEADWAY_TICKS;
      if (this.passages[i]?.band === passage.band && gap > 0 && gap < ticks) return true;
    }
    return false;
  }

  /** Note a step: its end is kept a headway either side of the arrival, its start until the man is halfway. */
  private pass(passage: Passage, start: number, ticks: number, pace: number): void {
    const arrival = start + ticks;
    this.keep(passage.to, passage, arrival - HEADWAY_TICKS, arrival + HEADWAY_TICKS, ticks, pace);
    this.keep(passage.from, passage, start - HEADWAY_TICKS, start + (ticks >> 1), ticks, pace);
  }

  private keep(
    node: NodeId,
    passage: Passage,
    since: number,
    until: number,
    ticks: number,
    pace: number,
  ): void {
    if (this.head.length === 0) {
      this.head = new Int32Array(this.terrain.nodeCount);
      this.stamps = new Int32Array(this.terrain.nodeCount);
    }
    const i = this.passages.length;
    this.passages.push(passage);
    this.since[i] = since;
    this.until[i] = until;
    this.ticks[i] = ticks;
    this.paces[i] = pace;
    this.next[i] = this.stamps[node] === this.stamp ? (this.head[node] ?? NONE) : NONE;
    this.stamps[node] = this.stamp;
    this.head[node] = i;
  }
}

/** The step ticks that keep a man with `left` steps to go abreast of his band: `own` at his own pace, `steady`
 *  at the band's. */
function abreast(census: Readonly<BandCensus>, left: number, own: number, steady: number): number {
  const behind = left * census.men - census.steps;
  const slack = ABREAST_STEPS * census.men;
  if (behind > slack) return Math.min(own, Math.max(MIN_STEP_TICKS, steady - LEAN_TICKS));
  return behind < -slack ? steady + LEAN_TICKS : steady;
}

/** Whether marcher `e` leaves his band's pace for his own: a fight is on within his sight. One ordered at a
 *  target far off counts as fighting it, as all his mates do, and keeps the pace until he comes in sight. */
function hurries(world: World, front: BattleFront, e: Entity): boolean {
  if (world.has(e, Engagement)) return false;
  const p = world.get(e, Position);
  return front.fightNear(nodeHxOfPosition(p.x, p.y), nodeHyOfPosition(p.x, p.y), SIGHT_RADIUS_NODES);
}

const trafficByWorld = stepCache<World, MarchTraffic>();

export function marchTrafficOf(world: World, terrain: TerrainGraph): MarchTraffic {
  let traffic = trafficByWorld.get(world);
  if (traffic === undefined || traffic.terrain !== terrain) {
    traffic = new MarchTraffic(terrain);
    trafficByWorld.set(world, traffic);
  }
  return traffic;
}
