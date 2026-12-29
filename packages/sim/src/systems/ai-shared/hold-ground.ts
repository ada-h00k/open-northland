import {
  Building,
  computerControllerRuns,
  MAX_PLAYERS,
  mapBriefOf,
  matchOutcome,
} from '../../components/index.js';
import type { Entity, World } from '../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../nav/halfcell.js';
import { holdsAboveAll } from '../computer-player/ground-play.js';
import {
  type IntentArea,
  type Objective,
  seatMapIntentOf,
} from '../computer-player/knowledge/map-intent/index.js';
import type { SystemContext } from '../context.js';
import type { MissionScript } from '../missions/script.js';
import { buildingCombatClass } from '../readviews/index.js';
import { anchorNodeOf } from './node-geometry.js';
import { ownedBuildings } from './seat-roster.js';

// The ground a map pays a seat for standing on, and the buildings the seat raises there. They are an
// outpost, not its settlement: nothing is built, stocked, staffed or defended around them as at home, and
// the seat's hold runs them (`computer-player/military/operations/hold-fort.ts`).

/** How far past an area's range, in map points, a seat's building still counts as raised for the area
 *  (authored): on diamentowa_dolina a tower of most nations fits the ground from 14 points off the centre,
 *  against a range of 13, and its bows still cover the whole area from ten points more. */
export const HOLD_FORT_MARGIN_POINTS = 10;

type HoldObjective = Extract<Objective, { kind: 'holdArea' }>;

/** The area `seat` plays for: its first win objective, in mission order, that asks its own men to stand in
 *  an area, else the first another seat still in the match is paid for again and again, which it must not
 *  leave to him; null on a map that asks nobody. A computer seat knows the whole script (owner ruling). A
 *  seat below hard, which does not play such an area above all, leaves another's to him and misses an area
 *  whose stay must be unbroken. */
export function holdAreaOf(world: World, ctx: SystemContext, seat: number): IntentArea | null {
  const own = wonByHolding(ctx, seat);
  if (!holdsAboveAll(world, seat)) return own?.reward?.unbroken === true ? null : (own?.area ?? null);
  if (own !== null) return own.area;
  for (const [other, { area, reward }] of holdObjectives(ctx)) {
    if (reward !== null && playsOn(world, other)) return area;
  }
  return null;
}

/** Whether `seat` started on the map and has not lost. */
function playsOn(world: World, seat: number): boolean {
  const started = mapBriefOf(world)?.seats.some(({ player }) => player === seat) === true;
  return started && matchOutcome(world, seat) !== 'defeat';
}

/** What `seat` itself wins by holding, null for a seat the map asks no such thing. */
export function wonByHolding(ctx: SystemContext, seat: number): HoldObjective | null {
  return holdObjectives(ctx).get(seat) ?? null;
}

const NO_OBJECTIVES: ReadonlyMap<number, HoldObjective> = new Map();

/** What each seat wins by holding, by seat ascending: read once per script, since every read of a seat's
 *  buildings at home asks for it. */
const objectivesByScript = new WeakMap<MissionScript, ReadonlyMap<number, HoldObjective>>();

function holdObjectives(ctx: SystemContext): ReadonlyMap<number, HoldObjective> {
  if (ctx.missions === undefined) return NO_OBJECTIVES;
  let held = objectivesByScript.get(ctx.missions);
  if (held === undefined) {
    const found = new Map<number, HoldObjective>();
    for (let seat = 0; seat < MAX_PLAYERS; seat++) {
      for (const { verdict, objective } of seatMapIntentOf(ctx, seat, null).objectives) {
        if (verdict !== 'win' || objective.kind !== 'holdArea' || objective.player !== seat) continue;
        found.set(seat, objective);
        break;
      }
    }
    held = found;
    objectivesByScript.set(ctx.missions, held);
  }
  return held;
}

/** Whether `at` lies on the ground a building raised for `area` may stand on. */
export function onFortGround(area: IntentArea, at: HalfCellNode): boolean {
  return hexDistance(at, area.point) <= area.range + HOLD_FORT_MARGIN_POINTS;
}

/** The part of a seat's roster that is its settlement, ascending id. */
interface HoldSplit {
  readonly area: IntentArea | null;
  readonly roster: readonly Entity[];
  readonly settlement: readonly Entity[];
}

const NOTHING: readonly Entity[] = [];

/** One split per world and seat, kept while the area and the roster list stand: a building never moves.
 *  Derived read-state, never hashed. */
const splits = new WeakMap<World, Map<number, HoldSplit>>();

function splitOf(world: World, ctx: SystemContext, seat: number, roster: readonly Entity[]): HoldSplit {
  let bySeat = splits.get(world);
  if (bySeat === undefined) {
    bySeat = new Map();
    splits.set(world, bySeat);
  }
  const area = fortAreaOf(world, ctx, seat);
  const held = bySeat.get(seat);
  if (held !== undefined && held.roster === roster && held.area === area) return held;
  const settlement = area === null ? roster : roster.filter((e) => !isFort(world, ctx, area, e));
  const split = { area, roster, settlement: settlement.length === roster.length ? roster : settlement };
  bySeat.set(seat, split);
  return split;
}

/** Whether `e` is a tower raised for `area`: any other house there is the settlement's, which staffs it. */
function isFort(world: World, ctx: SystemContext, area: IntentArea, e: Entity): boolean {
  const at = anchorNodeOf(world, e);
  if (at === null || !onFortGround(area, at)) return false;
  return buildingCombatClass(ctx, world.get(e, Building).buildingType) === 'tower';
}

/** The area whose ground a computer seat raises forts on; null for a seat no computer player runs, one below
 *  hard, which raises none, and one that starts there, whose buildings on it are its settlement. */
function fortAreaOf(world: World, ctx: SystemContext, seat: number): IntentArea | null {
  if (!computerControllerRuns(world, seat) || !holdsAboveAll(world, seat)) return null;
  const area = holdAreaOf(world, ctx, seat);
  const start = mapBriefOf(world)?.seats.find((s) => s.player === seat);
  return area === null || (start !== undefined && onFortGround(area, start)) ? null : area;
}

/** `roster`, buildings of `seat`'s, less the ones on the ground it wins by holding. */
export function withoutForts(
  world: World,
  ctx: SystemContext,
  seat: number,
  roster: readonly Entity[],
): readonly Entity[] {
  return splitOf(world, ctx, seat, roster).settlement;
}

/** The towers `seat` owns on the ground it wins by holding, in any construction state, ascending id. */
export function holdForts(world: World, ctx: SystemContext, seat: number): readonly Entity[] {
  const area = fortAreaOf(world, ctx, seat);
  return area === null ? NOTHING : ownedBuildings(world, seat).filter((e) => isFort(world, ctx, area, e));
}
