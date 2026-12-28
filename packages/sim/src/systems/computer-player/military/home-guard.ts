import { type MilitaryPlan, seatPeaceEndTick } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { rivalStarts } from '../../ai-shared/military/approach/enemy-roads.js';
import { isRangedFighter } from '../../ai-shared/military/census.js';
import { keepsMobileGarrison } from '../../ai-shared/military/defence/index.js';
import { garrisonSlots, postedMen } from '../../ai-shared/military/defence/posts.js';
import { towersOnTheWay } from '../../ai-shared/military/defence/tower-watch.js';
import { isBuilt } from '../../ai-shared/seat-roster.js';
import type { SystemContext } from '../../context.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { hexNodeDistance } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import type { Share } from '../difficulty.js';
import { shareOf } from '../difficulty.js';
import { believedFighterStrength } from '../knowledge/intel/index.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { RAID_BAND_MEN } from './operations/raid-band.js';
import { waveBandAt } from './plan.js';

// The archers a hard seat's wave leaves behind (owner ruling: archers go into the towers as an attack comes unless
// an attack of their own needs them; a wave that marches leaves the home what the threat there asks for).

/** How many attackers one archer on a tower answers (authored): he is worth two on the ground. */
const ATTACKERS_PER_ARCHER = 2;

/** The most of its archers a seat of each plan leaves behind (authored): one that lives by attacking needs them
 *  with it. */
const MOST_LEFT: Readonly<Record<MilitaryPlan, Share>> = {
  defensive: { num: 1, den: 2 },
  balanced: { num: 1, den: 3 },
  harasser: { num: 1, den: 4 },
  aggressive: { num: 1, den: 4 },
};

/** The archers who stay at home while the others march, and the door of the tower they wait at. */
export interface HomeGuard {
  readonly men: ReadonlySet<Entity>;
  readonly stand: NodeId | null;
}

export const NO_HOME_GUARD: HomeGuard = { men: new Set(), stand: null };

/**
 * The archers among `men` a hard seat keeps by the tower likeliest to be attacked while its wave goes against
 * `target`'s owner: with the crews already posted, enough to answer his raids, or an attack by the strongest
 * of the seat's other living enemies as it believes them, up to its plan's {@link MOST_LEFT} of its archers.
 * Those nearest the tower stay, so the same men do from one decision to the next. None without a tower.
 */
export function homeGuardOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  target: number,
  men: readonly Entity[],
): HomeGuard {
  if (!keepsMobileGarrison(world, player)) return NO_HOME_GUARD;
  const archers = men.filter((e) => isRangedFighter(world, ctx, e));
  if (archers.length === 0) return NO_HOME_GUARD;
  const towers = homeBuildings(world, ctx, player).filter(
    (e) => isBuilt(world, e) && garrisonSlots(world, ctx, e).size > 0,
  );
  const first = towersOnTheWay(world, ctx, terrain, player, towers)[0];
  if (first === undefined) return NO_HOME_GUARD;
  let posted = 0;
  for (const tower of towers) for (const crew of postedMen(world, ctx, tower).values()) posted += crew.length;
  const most = shareOf(
    archers.length + posted,
    MOST_LEFT[militaryOrdersOf(world, player).plan ?? 'balanced'],
  );
  const attackers = Math.max(RAID_BAND_MEN, freeEnemyMen(world, ctx, player, target));
  const kept = Math.min(most, Math.ceil(attackers / ATTACKERS_PER_ARCHER)) - posted;
  if (kept <= 0) return NO_HOME_GUARD;
  const stand = interactionCell(world, ctx, terrain, first);
  const nearest = archers
    .map((e) => ({ e, away: hexNodeDistance(terrain, entityNode(world, terrain, e), stand) }))
    .sort((a, b) => a.away - b.away || a.e - b.e);
  return { men: new Set(nearest.slice(0, kept).map(({ e }) => e)), stand };
}

/** The most men any of the seat's living enemies but `target` may send at it now: as many as it remembers of him,
 *  or the least a computer rival's wave musters by now while it knows nothing of him. */
function freeEnemyMen(world: World, ctx: SystemContext, player: number, target: number): number {
  const unknown = waveBandAt(ctx.tick - seatPeaceEndTick(world, player)).min;
  let most = 0;
  for (const rival of rivalStarts(world, ctx, player)) {
    if (rival.player === target) continue;
    most = Math.max(most, believedFighterStrength(world, player, rival.player, ctx.tick) ?? unknown);
  }
  return most;
}
