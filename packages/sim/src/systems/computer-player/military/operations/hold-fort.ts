import type { BuildingType } from '@open-northland/data';
import {
  aiControlEntity,
  ComputerOperations,
  type Paper,
  playerPaperSlots,
  playerPlacementTribes,
} from '../../../../components/index.js';
import type { PlayerCommand } from '../../../../core/commands/index.js';
import type { Entity, World } from '../../../../ecs/world.js';
import { type HalfCellNode, hexDistance } from '../../../../nav/halfcell.js';
import { buildingTypeByContentId } from '../../../ai-shared/content-lookup.js';
import {
  HOLD_FORT_MARGIN_POINTS,
  holdAreaOf,
  holdForts,
  onFortGround,
} from '../../../ai-shared/hold-ground.js';
import { TOWER_POST_STRENGTH } from '../../../ai-shared/military/census.js';
import { towerPostOrders } from '../../../ai-shared/military/defence/posts.js';
import { seatPlaysForGround } from '../../../ai-shared/military/settlement-defence.js';
import { anchorNodeOf, firstRingNode } from '../../../ai-shared/node-geometry.js';
import { isBuilt } from '../../../ai-shared/seat-roster.js';
import { seatPlacementProbe } from '../../../conflict/contested-ground.js';
import { isManningPost } from '../../../conflict/tower-post.js';
import type { SystemContext } from '../../../context.js';
import { placementProbe } from '../../../footprint/index.js';
import { buildingEnabled } from '../../../progression/availability.js';
import { placingHouse } from '../../../readviews/index.js';
import { assignedWorkers } from '../../../stores/assigned-workers.js';
import { TOWER_CONTENT_IDS } from '../../build-order/ground/front.js';
import { siteCommand } from '../../build-order/ground/placement.js';
import { homeStockOf } from '../../home-stock.js';
import type { IntentArea } from '../../knowledge/map-intent/index.js';
import { seatBillsOf } from '../../seat-bills.js';
import { unitPoints } from '../points.js';
import type { OperationEnv } from './lifecycle.js';

// The towers a hold raises on the ground it keeps (owner ruling: defensive buildings in the centre are
// welcome): from a paper that lets the seat put any building down finished while it has one, else an
// ordinary site its builders walk out to (`../../workforce/fort-builders.ts`). The hold's own archers man
// them.

/** The most towers a seat raises on the ground it holds (authored): the three together cover the area from
 *  every side. */
export const HOLD_FORT_TOWERS = 3;

/** The papers that place any building the seat keeps for its hold while its towers there are fewer
 *  (authored): the one left of a start's three goes on the dearest house. */
const HOLD_FORT_PAPERS = 2;

/** How far apart, in map points, two towers of a hold stand at least, and a tower from the node the band
 *  gathers around (authored): room for the men to walk and stand between them. */
const FORT_APART_POINTS = 9;
const FORT_OFF_POST_POINTS = 5;

/** How far a Manhattan ring walk fans to reach every node within a hex radius: rows cost a step each and
 *  let half as many columns past them. */
const HEX_MANHATTAN_SPAN_PCT = 150;

const PERCENT = 100;

/** How many of `player`'s papers for any building wait for towers on the ground it wins by holding. */
export function papersKeptForHold(world: World, ctx: SystemContext, player: number): number {
  if (!seatPlaysForGround(world, player) || holdAreaOf(world, ctx, player) === null) return 0;
  return Math.max(0, Math.min(HOLD_FORT_PAPERS, HOLD_FORT_TOWERS - holdForts(world, ctx, player).length));
}

/** The points of the men who man the seat's towers on the ground it holds, weighed as a tower's men are. */
export function fortPoints({ world, ctx, seat }: OperationEnv): number {
  let points = 0;
  for (const tower of holdForts(world, ctx, seat)) {
    for (const e of assignedWorkers(world, tower))
      if (isManningPost(world, ctx, e)) points += unitPoints(world, ctx, e) * TOWER_POST_STRENGTH;
  }
  return points;
}

/** Whether a band of the seat's stands on the ground it holds. */
export function standsOnHoldGround(world: World, seat: number): boolean {
  const carrier = aiControlEntity(world, seat);
  const operations = carrier === null ? undefined : world.tryGet(carrier, ComputerOperations)?.operations;
  return operations?.some((op) => op.kind === 'hold' && op.state === 'acting') === true;
}

/** The order raising the next tower of the hold on `area` around `post`, or null: a paper for any building
 *  in hand, or its bill in store and no other site open there; fewer than {@link HOLD_FORT_TOWERS} standing;
 *  and a legal spot, the nearest to the middle, so its men stand in the area where the ground lets them. */
export function fortTower(env: OperationEnv, area: IntentArea, post: HalfCellNode): PlayerCommand | null {
  const { world, ctx, terrain, seat } = env;
  const paper = anyPaper(world, seat);
  const tribe = playerPlacementTribes(world, seat)?.[0];
  if (tribe === undefined) return null;
  const type = fortType(ctx, (tier) => paper !== null || buildingEnabled(world, ctx, seat, tribe, tier));
  if (type === undefined) return null;
  const standing = holdForts(world, ctx, seat);
  if (standing.length >= HOLD_FORT_TOWERS) return null;
  if (paper === null && (standing.some((e) => !isBuilt(world, e)) || !billInStore(env, type))) return null;
  const forts = standing.flatMap((e) => anchorNodeOf(world, e) ?? []);
  const probe = seatPlacementProbe(
    world,
    ctx.content,
    ctx.fog,
    placementProbe(world, ctx.content, terrain, placingHouse(ctx.content, type.typeId, tribe)),
    { player: seat },
  );
  const { hx, hy } = area.point;
  const reach = Math.ceil(((area.range + HOLD_FORT_MARGIN_POINTS) * HEX_MANHATTAN_SPAN_PCT) / PERCENT);
  const spot = firstRingNode(hx, hy, reach, (x, y) => {
    const at = { hx: x, hy: y };
    if (!terrain.inBounds(x, y) || !onFortGround(area, at)) return false;
    if (hexDistance(at, post) < FORT_OFF_POST_POINTS) return false;
    if (forts.some((fort) => hexDistance(at, fort) < FORT_APART_POINTS)) return false;
    return probe.canPlace(x, y);
  });
  if (spot === null) return null;
  const site = siteCommand(ctx, type, spot, tribe, seat);
  return paper === null ? site : { ...site, paper };
}

/** Whether the seat's stores hold every good `type` takes, so its builders never wait out there for one. */
function billInStore({ world, ctx, seat }: OperationEnv, type: BuildingType): boolean {
  const bill = seatBillsOf(world, ctx, seat).get(type.typeId) ?? [];
  const stock = homeStockOf(world, ctx, seat);
  return bill.length > 0 && bill.every(({ goodType, amount }) => stock.units(goodType) >= amount);
}

/** The posting orders that fill the towers of the hold from `men`, its men free to be posted. */
export function fortCrew(
  { world, ctx, terrain, seat }: OperationEnv,
  men: readonly Entity[],
): { readonly commands: readonly PlayerCommand[]; readonly claimed: ReadonlySet<Entity> } {
  const forts = holdForts(world, ctx, seat);
  if (forts.length === 0) return { commands: [], claimed: new Set() };
  return towerPostOrders(world, ctx, terrain, forts, men, 'computer-player', 'every post', () => []);
}

function anyPaper(world: World, seat: number): Paper | null {
  return playerPaperSlots(world, seat).find((slot) => slot?.kind === 'placeAny') ?? null;
}

/** The highest tower tier of the content the seat `may` raise: a paper raises any, as cheaply as the lowest. */
function fortType(ctx: SystemContext, may: (tier: number) => boolean): BuildingType | undefined {
  for (let i = TOWER_CONTENT_IDS.length - 1; i >= 0; i--) {
    const type = buildingTypeByContentId(ctx.content, TOWER_CONTENT_IDS[i] as string);
    if (type !== undefined && may(type.typeId)) return type;
  }
  return undefined;
}
