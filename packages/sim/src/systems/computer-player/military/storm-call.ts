import { hexDistanceBetween } from '@open-northland/data';
import { diplomacyStance, Engagement, ownerOf, Sandstorm } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { HalfCellNode } from '../../../nav/halfcell.js';
import { isLiveFighter } from '../../ai-shared/military/points.js';
import { anchorNodeOf } from '../../ai-shared/node-geometry.js';
import { readySandstorm } from '../../conflict/sandstorm.js';
import { stormCentreAt } from '../../conflict/storm-hold.js';
import type { SystemContext } from '../../context.js';
import { ownedFighters } from '../../movement/collision/owned-fighters.js';
import { playerSeesEntity } from '../../vision/gates.js';

/** The enemy fighters in sight under the storm's full force that make a fight worth the whole charge
 *  (authored): twice the smallest wave, so a raid or a stray patrol never draws it. */
export const STORM_BATTLE_FOES = 10;

/** The seat's own fighters there (authored): fewer have no fight to draw out, and the charge takes some ten
 *  minutes to fill again. */
export const STORM_BATTLE_MEN = 5;

/** The most times the seat's men may outnumber those enemies (authored): past it the fight is won, and a
 *  storm would only draw it out. */
export const STORM_MOST_ODDS = 2;

/** The fighters whose places are weighed as a storm's centre (authored). Its full force covers a whole
 *  battle, so a few of them spread over the line find as good a spot as all would. */
const CENTRES_WEIGHED = 8;

/**
 * The storm `player`'s seat calls this decision out of a charged house, on the fight where it covers the most
 * enemies in sight. Owner ruling: the computer calls it in a battle, as its strong late game. It comes
 * down on a man of its own engaged with an enemy, so the caller's fighter always stands near enough, and never
 * over one still blowing there, since storms do not add up. Costs the map's fighters, and only while a charge is
 * ready.
 */
export function stormCallOrders(
  world: World,
  ctx: SystemContext,
  player: number,
  owned: readonly Entity[],
): readonly PlayerCommand[] {
  for (const building of owned) {
    const power = readySandstorm(world, ctx, building);
    if (power === undefined) continue;
    const at = bestCentre(world, ctx, player, power.coreRadius);
    return at === null ? [] : [{ kind: 'callSandstorm', building, x: at.hx, y: at.hy }];
  }
  return [];
}

/** The place of the seat's engaged man whose `reach` map points hold the most enemies in sight, the lowest id
 *  on a tie; null where no fight is worth a storm. */
function bestCentre(world: World, ctx: SystemContext, player: number, reach: number): HalfCellNode | null {
  const own: HalfCellNode[] = [];
  const engaged: HalfCellNode[] = [];
  const foes: HalfCellNode[] = [];
  for (const e of ownedFighters(world, ctx.content)) {
    if (!isLiveFighter(world, e)) continue;
    const at = anchorNodeOf(world, e);
    if (at === null) continue;
    const owner = ownerOf(world, e);
    if (owner === player) {
      own.push(at);
      if (world.has(e, Engagement)) engaged.push(at);
    } else if (
      owner !== undefined &&
      diplomacyStance(world, player, owner) === 'enemy' &&
      playerSeesEntity(world, ctx.fog, player, e)
    )
      foes.push(at);
  }
  if (foes.length < STORM_BATTLE_FOES) return null;
  const step = Math.max(1, Math.ceil(engaged.length / CENTRES_WEIGHED));
  let best: HalfCellNode | null = null;
  let most = STORM_BATTLE_FOES - 1;
  for (let i = 0; i < engaged.length; i += step) {
    const at = engaged[i] as HalfCellNode;
    const covered = within(foes, at, reach);
    if (covered <= most) continue;
    const men = within(own, at, reach);
    if (men < STORM_BATTLE_MEN || men > covered * STORM_MOST_ODDS || stormBlowsAt(world, ctx.tick, at))
      continue;
    best = at;
    most = covered;
  }
  return best;
}

function within(men: readonly HalfCellNode[], at: HalfCellNode, reach: number): number {
  let count = 0;
  for (const man of men) if (hexDistanceBetween(man.hx, man.hy, at.hx, at.hy) <= reach) count++;
  return count;
}

function stormBlowsAt(world: World, tick: number, at: HalfCellNode): boolean {
  for (const e of world.query(Sandstorm)) {
    const storm = world.get(e, Sandstorm);
    const centre = stormCentreAt(storm, tick);
    if (hexDistanceBetween(centre.hx, centre.hy, at.hx, at.hy) <= storm.radius) return true;
  }
  return false;
}
