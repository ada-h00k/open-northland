import { mapBriefOf } from '../../../components/index.js';
import type { PlayerCommand } from '../../../core/commands/index.js';
import type { Entity, World } from '../../../ecs/world.js';
import type { NodeId, TerrainGraph } from '../../../nav/terrain/index.js';
import { moduleBeatDue } from '../../ai-shared/cadence.js';
import { homeBuildings } from '../../ai-shared/home-roster.js';
import type { EnemyGround } from '../../ai-shared/military/defence/index.js';
import { planSettlementDefence, seatPlaysForGround } from '../../ai-shared/military/settlement-defence.js';
import { stanceOrder } from '../../ai-shared/military/stance.js';
import type { SystemContext } from '../../context.js';
import { MILITARY_MODE } from '../../readviews/index.js';
import { interactionCell } from '../../settlers/targets/index.js';
import { seatBarracksOf, seatBaseOf } from '../base.js';
import { computerProfileOf } from '../difficulty.js';
import type { ComputerModule } from '../index.js';
import { militaryOrdersOf } from '../strategy/military.js';
import { coinDrillOrders, coinPriorityOrders } from './coin-drill.js';
import { armourWaiters, isFitSoldier, NO_ARMOUR_WAIT } from './fit.js';
import { marchingWave } from './march/index.js';
import { armyDoorOf, armyStandOf, recallStands, runOffensive } from './offensive.js';
import { lastCall } from './operations/hold.js';
import { runOperations } from './operations/index.js';
import { armourFetchOrders, barracksPriorityOrders, outfitGrantOrders, towerFireOrders } from './outfit.js';
import { rallyOrders } from './rally-stand.js';
import { tooHungry } from './rations.js';
import { riteOrders } from './rites.js';
import { siegeCrewOrders } from './siege-crew.js';
import { stormCallOrders } from './storm-call.js';
import { strayRecallOrders, straysOf } from './strays.js';
import { givesUp, SURRENDER_LOOK_EVERY_DECISIONS } from './surrender.js';
import { catapultAimOrders } from './tactics/catapult-aim.js';
import { fallBack } from './tactics/index.js';
import { standGroundOf } from './temple-station.js';

export { takeCensus } from '../../ai-shared/military/census.js';
export {
  enemyFire,
  MAP_AI_PEACE_ARCHERS_PER_POST,
  TOWER_GARRISON_ARCHERS,
  threatWatchNodes,
} from '../../ai-shared/military/defence/index.js';
export { campaignObjective } from './campaign.js';
export {
  ARCHERS_FOLLOW_TICKS,
  GATHER_MARCH_TIMEOUT_TICKS,
  GATHER_STANDOFF_NODES,
  GATHER_TOWN_CLEARANCE_HEX,
  GATHER_WAIT_TICKS,
  SIEGE_MARCH_MIN_CATAPULTS,
  SIEGE_TIMEOUT_TICKS,
} from './march/index.js';
export {
  ASSAULT_RING_RADIUS_NODES,
  RALLY_HOLD_RADIUS_NODES,
  rallyAt,
  WAVE_MIN_SOLDIERS,
} from './muster.js';
export {
  RAID_BAND_MEN,
  RAID_LOOK_EVERY_DECISIONS,
} from './operations/raid-band.js';
export { SOLDIER_OUTFIT_GOOD_IDS } from './outfit.js';
export {
  ARMY_CAP_SOLDIERS,
  OPENING_WAVE,
  WAVE_GATHER_TICKS,
  waveBandAt,
} from './plan.js';
export { crewedCatapults, PARK_RING_MAX_NODES } from './siege-crew.js';

/** Autonomous campaign and siege crews consume only the force left after authored assignments and
 * settlement defence. The shared defence system owns the home orders. Owner's ruling: the assistant arms
 * and dresses the army through the counters and grants the seat publishes, where the original's computer
 * player drafts and outfits its soldiers itself, matching its weapons and armour to its enemies' gear and
 * dressing armed men later. The seat still sends its armed men at home for the armour made after their
 * weapon ({@link armourFetchOrders}), which the assistant's arming never revisits, keeps every man not yet
 * fit to fight ({@link isFitSoldier}) out of its raids and waves, and marks its barracks'
 * gear as store priority ({@link barracksPriorityOrders}) so the barracks porters fetch it. The men left
 * at home drill for the barracks' coins (`coin-drill.ts`). The rites of its temples are called here too, since
 * a battle and a golden age draw on one store of grace (`rites.ts`). */
function runMilitary(world: World, ctx: SystemContext, player: number): readonly PlayerCommand[] {
  const terrain = ctx.terrain;
  if (terrain === undefined) return []; // mapless sim: no ground to march over
  if (moduleBeatDue(ctx.tick, player, SURRENDER_LOOK_EVERY_DECISIONS) && givesUp(world, ctx, player))
    return [{ kind: 'surrender', player }];
  if (!moduleBeatDue(ctx.tick, player, computerProfileOf(world, player).army.ordersEveryDecisions)) return [];
  const owned = homeBuildings(world, ctx, player);
  const {
    army,
    available: unspent,
    raid,
    enemyGround,
    armies,
    toTowers,
  } = planSettlementDefence(world, ctx, terrain, player, true);
  const barracks = seatBarracksOf(world, ctx, player);
  const home = homeNodeOf(world, ctx, terrain, player, barracks, owned, enemyGround);
  const keepsStand = seatPlaysForGround(world, player);
  const ground = standGroundOf(world, ctx, terrain, player, enemyGround);
  const battle = fallBack(world, ctx, terrain, player, owned, armies, home, ground, toTowers);
  // A seat without a barracks calls nobody home: its last men fight where they are, and on a map that opens
  // with a duel of lone men (oasis_o_plenty) no seat's settlers arrive until they have fought it out.
  const strays =
    home === null || barracks === null || battle !== null
      ? []
      : straysOf(world, ctx, terrain, player, owned, enemyGround, keepsStand).filter((e) => !toTowers.has(e));
  const taken = new Set([...strays, ...(battle?.men ?? [])]);
  const available = taken.size === 0 ? unspent : unspent.filter((e) => !taken.has(e));
  const wave = marchingWave(world, ctx, player);
  const siege = siegeCrewOrders(
    world,
    ctx,
    terrain,
    player,
    owned,
    available,
    wave?.catapults ?? NONE_MARCHING,
    raid,
  );
  const env =
    home === null
      ? null
      : { world, ctx, terrain, seat: player, home, orders: militaryOrdersOf(world, player) };
  // Only fit soldiers go out; the rest wait at the door to be armed and dressed (`fit.ts`), or to eat.
  const waiting = env !== null && lastCall(env) ? NO_ARMOUR_WAIT : armourWaiters(world, ctx, player);
  const fit: Entity[] = [];
  const unfit: Entity[] = [];
  for (let i = 0; i < available.length; i++) {
    const e = available[i] as Entity;
    if (siege.drafted.has(e)) continue;
    (isFitSoldier(world, ctx, e, waiting) && !tooHungry(world, ctx, e) ? fit : unfit).push(e);
  }
  // A raid takes its band before the muster sorts the rest, so no man is the muster's and a raid's.
  const raids = env === null ? null : runOperations(env, 'beforeCampaign', fit);
  const field = raids === null ? fit : fit.filter((e) => !raids.members.has(e));
  // Read again: a raid may have taken its band from the wave.
  const marching = marchingWave(world, ctx, player)?.men ?? NONE_MARCHING;
  const campaign = runOffensive(
    world,
    ctx,
    terrain,
    player,
    {
      army: field,
      awaitingWeapon: [...army.awaitingWeapon, ...unfit],
      wave: army.ready.filter((e) => marching.has(e)),
    },
    waiting,
    ground,
  );
  const assault = env === null ? null : runOperations(env, 'afterCampaign', []);
  // The men the campaign leaves standing at home this decision may go for armour, the rest to drill.
  const sent = orderedMen([...campaign.commands, ...(assault?.commands ?? [])]);
  const idle = [...unfit, ...field].filter((e) => !sent.has(e));
  // The men waiting for armour first, so the pieces go to the men held back for them.
  const armour = armourFetchOrders(world, ctx, player, idle);
  const dressing = orderedMen(armour);
  const commands = [
    ...riteOrders(world, ctx, player),
    ...stormCallOrders(world, ctx, player, owned),
    ...(home === null || barracks === null || strays.length === 0
      ? []
      : keepsStand
        ? [
            ...strays.flatMap((e) => stanceOrder(world, e, MILITARY_MODE.IGNORE)),
            ...strayRecallOrders(world, terrain, strays, [
              armyStandOf(world, ctx, terrain, player, barracks, home, ground),
            ]),
          ]
        : strayRecallOrders(world, terrain, strays, recallStands(world, terrain, player, barracks, home))),
    ...siege.commands,
    ...(battle?.commands ?? []),
    ...(raids?.commands ?? []),
    ...campaign.commands,
    ...(assault?.commands ?? []),
    ...outfitGrantOrders(world, ctx, player),
    ...barracksPriorityOrders(world, ctx, owned),
    ...coinPriorityOrders(world, ctx, player, owned),
    ...rallyOrders(world, ctx, terrain, player, owned, ground),
    ...armour,
    ...(raid === null ? towerFireOrders(world, ctx, player, owned) : []),
    // An army called in for a wave drills no further: a term keeps its man from forming up.
    ...(campaign.musters
      ? []
      : coinDrillOrders(
          world,
          ctx,
          terrain,
          owned,
          idle.filter((e) => !dressing.has(e)),
        )),
  ];
  return [...commands, ...catapultAimOrders(world, ctx, terrain, player, commands)];
}

/** Where the seat's men come home to: the door its army gathers at ({@link armyDoorOf}), else its base's, else
 *  that of whatever of `owned` still stands, else its start anchor in the map brief, so a band out when the
 *  barracks falls still comes back; null with none of them. */
function homeNodeOf(
  world: World,
  ctx: SystemContext,
  terrain: TerrainGraph,
  seat: number,
  barracks: Entity | null,
  owned: readonly Entity[],
  enemyGround: EnemyGround,
): NodeId | null {
  if (barracks !== null) return armyDoorOf(world, ctx, terrain, seat, barracks, enemyGround);
  const house = seatBaseOf(world, ctx, seat) ?? owned[0];
  if (house !== undefined) return interactionCell(world, ctx, terrain, house);
  const start = mapBriefOf(world)?.seats.find((s) => s.player === seat);
  return start === undefined ? null : terrain.nodeAtClamped(start.hx, start.hy);
}

const NONE_MARCHING: ReadonlySet<Entity> = new Set();

/** The men `commands` move or put to work; a stance change alone leaves a man where he stands. */
function orderedMen(commands: readonly PlayerCommand[]): ReadonlySet<Entity> {
  const men = new Set<Entity>();
  for (const command of commands) {
    if (command.kind !== 'setStance' && 'entity' in command) men.add(command.entity);
  }
  return men;
}

export const militaryModule: ComputerModule = {
  id: 'military',
  run: runMilitary,
};
