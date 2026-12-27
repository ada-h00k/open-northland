import { MISSION_BEHAVIOUR } from '@open-northland/data';
import {
  type MissionResultOp,
  type MissionScript,
  readsLive,
  SUCCESSFUL_IF,
} from '../../../missions/script.js';
import type { IntentArea } from './objectives.js';
import type { MissionTiming } from './triggers.js';

/** What a boost is worth to an army: `march` gets its people somewhere faster, `stand` keeps them where they
 *  fight, since a man whose needs a script froze answers none. */
export type BoostUse = 'march' | 'stand';

/** A one-off boost the script hands whole seats when the chest it watches opens, and takes back after a
 *  while: only the people alive at that moment get it. */
export interface ChestBoost {
  /** The mission that fires once the chest is open. */
  readonly mission: number;
  /** Where the script looks for the closed chest. */
  readonly watch: IntentArea;
  /** The seats whose people get it, ascending. */
  readonly players: readonly number[];
  readonly use: BoostUse;
  readonly lastsTicks: number;
}

/** The behaviour bits an army has a use for. One mask with both is used on the march: it is out first. */
const BOOST_USES: readonly (readonly [bit: number, use: BoostUse])[] = [
  [MISSION_BEHAVIOUR.WALKS_FAST, 'march'],
  [MISSION_BEHAVIOUR.NEEDS_FROZEN, 'stand'],
];

type BehaviourResult = Extract<MissionResultOp, { opcode: 'SetPlayerBehaviourFlag' }>;

/** The people-behaviour lines among `results` that name their seat and mask in the script itself. */
function behavioursOf(results: readonly MissionResultOp[], flag: boolean): BehaviourResult[] {
  return results.filter(
    (r): r is BehaviourResult => r.opcode === 'SetPlayerBehaviourFlag' && r.flag === flag && !readsLive(r),
  );
}

/**
 * The boosts a script ties to a chest: a mission whose only condition is that no closed chest is left in an
 * area, handing seats a behaviour of {@link BOOST_USES} that a mission it switches on takes back after a
 * wait. A behaviour nothing takes back is no boost to save for a moment, so it is left out.
 */
export function chestBoosts(script: MissionScript, timing: MissionTiming): ChestBoost[] {
  const boosts: ChestBoost[] = [];
  script.missions.forEach((def, mission) => {
    const [goal, ...more] = def.goals;
    if (def.successfullIf !== SUCCESSFUL_IF.none || more.length > 0) return;
    if (goal?.opcode !== 'ChestNearPos' || readsLive(goal) || goal.range < 0) return;
    const results = timing.resultsOf(mission);
    const given = behavioursOf(results, true);
    for (const [bit, use] of BOOST_USES) {
      const players = given.filter((r) => (r.amount & bit) !== 0).map((r) => r.player);
      const lastsTicks = takenBackAfter(results, timing, players[0], bit);
      if (lastsTicks === null) continue;
      boosts.push({
        mission,
        watch: { point: goal.point, range: goal.range },
        players: [...new Set(players)].sort((a, b) => a - b),
        use,
        lastsTicks,
      });
      return;
    }
  });
  return boosts;
}

/** The wait before a mission `results` switch on takes `bit` back from `player`, null when none does. */
function takenBackAfter(
  results: readonly MissionResultOp[],
  timing: MissionTiming,
  player: number | undefined,
  bit: number,
): number | null {
  for (const r of results) {
    if (r.opcode !== 'ActivateMission') continue;
    const wait = timing.ownWaitTicks(r.missionIndex);
    if (wait === null || wait <= 0) continue;
    const ended = behavioursOf(timing.resultsOf(r.missionIndex), false);
    if (ended.some((e) => e.player === player && (e.amount & bit) !== 0)) return wait;
  }
  return null;
}
