import { diplomacyStance, MAX_PLAYERS, missionRecords } from '../../../../components/index.js';
import type { World } from '../../../../ecs/world.js';
import type { SystemContext } from '../../../context.js';
import type { MissionScript } from '../../../missions/script.js';
import { type HoldReward, seatMapIntentOf } from '../../knowledge/map-intent/index.js';

// How far the race for the area has run: the rewards of holding it the seat was paid itself, and those it
// knows went to its rivals. A map that pays one side arms the others against it, so a seat tells a rival's
// reward by its own reinforcements arriving, as a player does; it never reads whose reward it was.

/** The rewards of holding the area handed out so far, as one seat knows them. */
export interface HoldRace {
  readonly reward: HoldReward;
  /** The rewards paid to the seat itself. */
  readonly own: number;
  /** The rewards paid to rivals, all of them together: no rival has more. */
  readonly rivals: number;
}

/** The missions of a script one seat reads its race from, by mission index. */
interface RaceMissions {
  readonly reward: HoldReward;
  /** The seat's own reward; null for a seat the map pays none, which only denies it to the others. */
  readonly own: number | null;
  /** Per rival's reward, the missions it switches on that send the seat men. */
  readonly reinforcements: ReadonlyMap<number, readonly number[]>;
}

const raceMissions = new WeakMap<MissionScript, Map<number, RaceMissions | null>>();

/** The race for the area as `seat` knows it, or null where the map pays nobody for holding one. */
export function holdRaceOf(world: World, ctx: SystemContext, seat: number): HoldRace | null {
  const missions = raceMissionsOf(ctx, seat);
  if (missions === null) return null;
  const records = missionRecords(world);
  const fired = (mission: number): number => records[mission]?.fireCount ?? 0;
  const told = new Set<number>();
  for (const [rival, reinforcements] of missions.reinforcements) {
    if (diplomacyStance(world, seat, rival) !== 'enemy') continue;
    for (const mission of reinforcements) told.add(mission);
  }
  let rivals = 0;
  for (const mission of told) rivals += fired(mission);
  return { reward: missions.reward, own: missions.own === null ? 0 : fired(missions.own), rivals };
}

function raceMissionsOf(ctx: SystemContext, seat: number): RaceMissions | null {
  const script = ctx.missions;
  if (script === undefined) return null;
  let bySeat = raceMissions.get(script);
  if (bySeat === undefined) {
    bySeat = new Map();
    raceMissions.set(script, bySeat);
  }
  let held = bySeat.get(seat);
  if (held === undefined) {
    held = readRaceMissions(ctx, script, seat);
    bySeat.set(seat, held);
  }
  return held;
}

function readRaceMissions(ctx: SystemContext, script: MissionScript, seat: number): RaceMissions | null {
  const own = rewardOf(ctx, seat);
  let reward = own?.reward ?? null;
  const reinforcements = new Map<number, readonly number[]>();
  for (let rival = 0; rival < MAX_PLAYERS; rival++) {
    const rewarded = rival === seat ? null : rewardOf(ctx, rival);
    if (rewarded === null) continue;
    reward ??= rewarded.reward;
    const sent: number[] = [];
    for (const result of script.missions[rewarded.mission]?.results ?? []) {
      if (result.opcode === 'ActivateMission' && sendsMen(script, result.missionIndex, seat))
        sent.push(result.missionIndex);
    }
    reinforcements.set(rival, sent);
  }
  return reward === null ? null : { reward, own: own?.mission ?? null, reinforcements };
}

function rewardOf(ctx: SystemContext, seat: number): { mission: number; reward: HoldReward } | null {
  for (const { verdict, objective, mission } of seatMapIntentOf(ctx, seat, null).objectives) {
    if (verdict === 'win' && objective.kind === 'holdArea' && objective.player === seat && objective.reward)
      return { mission, reward: objective.reward };
  }
  return null;
}

function sendsMen(script: MissionScript, mission: number, seat: number): boolean {
  return (script.missions[mission]?.results ?? []).some(
    (r) => (r.opcode === 'SetHuman' || r.opcode === 'SetHumanX') && r.player === seat,
  );
}
