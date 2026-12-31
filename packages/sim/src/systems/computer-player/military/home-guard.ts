import { type MilitaryPlan, seatPeaceEndTick } from '../../../components/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import { rivalStarts } from '../../ai-shared/military/approach/enemy-roads.js';
import { isRangedFighter } from '../../ai-shared/military/census.js';
import { type EnemyGround, keepsMobileGarrison } from '../../ai-shared/military/defence/index.js';
import { builtTowers, garrisonSlots, postedMen } from '../../ai-shared/military/defence/posts.js';
import { towersOnTheWay } from '../../ai-shared/military/defence/tower-watch.js';
import { seatAwaitsScriptedAttack, seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import type { SystemContext } from '../../context.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { hexNodeDistance } from '../../spatial/metric.js';
import { entityNode } from '../../spatial/nodes.js';
import type { Share } from '../difficulty.js';
import { shareOf } from '../difficulty.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { armyOfAge, reckonedArmy } from './enemy-strength.js';
import { RAID_BAND_MEN } from './operations/raid-band.js';
import { waveBandAt } from './plan.js';

// The archers a seat keeps by its towers (owner ruling: archers go into the towers as an attack comes unless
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

/** How near the likeliest tower, in hex nodes (authored), another counts as manned by the archers who wait there:
 *  they are inside within some fifteen seconds. */
const SAME_LINE_NODES = 24;

/** The archers who stay at home while the others march, and the door of the tower they wait at. */
export interface HomeGuard {
  readonly men: ReadonlySet<Entity>;
  readonly stand: NodeId | null;
}

export const NO_HOME_GUARD: HomeGuard = { men: new Set(), stand: null };

/**
 * The archers among `men` a seat keeps by the tower likeliest to be attacked, those already posted counted.
 * While its wave goes against `target`'s owner, enough to answer his raids, or an attack by the strongest of the
 * seat's other living enemies as it believes them, up to its plan's {@link MOST_LEFT} of its archers. With no
 * `target` no wave needs them, and as many wait there as the towers of that line hold, wherever the army stands:
 * from an outmatched army's place at the base they came to the towers after the enemy (observed). Those nearest
 * the tower stay, so the same men do from one decision to the next. None without a tower out of the reach of
 * `enemyGround`'s houses, for a seat that plays for ground, whose men belong there, or under a scripted attack,
 * which the whole army awaits by the towers.
 */
export function homeGuardOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  player: number,
  target: number | null,
  men: readonly Entity[],
  enemyGround: EnemyGround,
): HomeGuard {
  if (!keepsMobileGarrison(world, player) || seatPlaysForGround(world, player)) return NO_HOME_GUARD;
  if (seatAwaitsScriptedAttack(world, player)) return NO_HOME_GUARD;
  const archers = men.filter((e) => isRangedFighter(world, ctx, e));
  if (archers.length === 0) return NO_HOME_GUARD;
  const towers = builtTowers(world, ctx, homeBuildings(world, ctx, player));
  const ranked = towersOnTheWay(world, ctx, terrain, player, towers).filter((tower) => {
    const { x, y } = terrain.coordsOf(interactionCell(world, ctx, terrain, tower));
    return !enemyGround.reaches(x, y);
  });
  const first = ranked[0];
  if (first === undefined) return NO_HOME_GUARD;
  const stand = interactionCell(world, ctx, terrain, first);
  let kept: number;
  if (target === null) {
    kept = 0;
    for (const tower of ranked) {
      if (hexNodeDistance(terrain, interactionCell(world, ctx, terrain, tower), stand) > SAME_LINE_NODES)
        continue;
      for (const count of garrisonSlots(world, ctx, tower).values()) kept += count;
      kept -= crewOf(world, ctx, tower);
    }
  } else {
    const posted = towers.reduce((sum, tower) => sum + crewOf(world, ctx, tower), 0);
    const plan = militaryOrdersOf(world, player).plan ?? 'balanced';
    const most = shareOf(archers.length + posted, MOST_LEFT[plan]);
    const attackers = Math.max(RAID_BAND_MEN, freeEnemyMen(world, ctx, player, target));
    kept = Math.min(most, Math.ceil(attackers / ATTACKERS_PER_ARCHER)) - posted;
  }
  if (kept <= 0) return NO_HOME_GUARD;
  const nearest = archers
    .map((e) => ({ e, away: hexNodeDistance(terrain, entityNode(world, terrain, e), stand) }))
    .sort((a, b) => a.away - b.away || a.e - b.e);
  return { men: new Set(nearest.slice(0, kept).map(({ e }) => e)), stand };
}

/** How many men hold `tower` or walk to it. */
function crewOf(world: World, ctx: SystemContext, tower: Entity): number {
  let crew = 0;
  for (const men of postedMen(world, ctx, tower).values()) crew += men.length;
  return crew;
}

/** The most men any of the seat's living enemies but `target` may send at it now: as many as it reckons with
 *  ({@link reckonedArmy}), or the least a computer rival's wave musters by now while it knows nothing of him. */
function freeEnemyMen(world: World, ctx: SystemContext, player: number, target: number): number {
  const unknown = waveBandAt(ctx.tick - seatPeaceEndTick(world, player)).min;
  const usual = armyOfAge(world, ctx, player);
  let most = 0;
  for (const rival of rivalStarts(world, ctx, player)) {
    if (rival.player === target) continue;
    most = Math.max(most, reckonedArmy(world, ctx, player, rival.player, usual)?.men ?? unknown);
  }
  return most;
}
