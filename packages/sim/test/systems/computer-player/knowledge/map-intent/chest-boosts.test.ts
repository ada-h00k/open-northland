import { MISSION_BEHAVIOUR } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { TICKS_PER_SECOND } from '../../../../../src/core/loop.js';
import {
  chestBoosts,
  MissionTiming,
} from '../../../../../src/systems/computer-player/knowledge/map-intent/index.js';
import {
  type MissionDefinition,
  type MissionResultOp,
  SUCCESSFUL_IF,
} from '../../../../../src/systems/missions/index.js';

const SEAT = 0;
const FRIEND = 1;
const CHEST = { point: { hx: 76, hy: 53 }, range: 1 };
const BOOST_SECONDS = 600;

const behaviour = (player: number, amount: number, flag: boolean): MissionResultOp => ({
  opcode: 'SetPlayerBehaviourFlag',
  player,
  amount,
  flag,
});

/** Mission 0 fires once the chest is open and switches on mission 1, which waits and fires `ending`. */
function boostsOf(opening: readonly MissionResultOp[], ending: readonly MissionResultOp[]) {
  const mission = (over: Partial<MissionDefinition>): MissionDefinition => ({
    successfullIf: SUCCESSFUL_IF.all,
    active: false,
    visible: false,
    goals: [],
    results: [],
    ...over,
  });
  const script = {
    missions: [
      mission({
        successfullIf: SUCCESSFUL_IF.none,
        goals: [{ opcode: 'ChestNearPos', ...CHEST }],
        results: [...opening, { opcode: 'ActivateMission', missionIndex: 1 }],
      }),
      mission({ goals: [{ opcode: 'TimeGone', seconds: BOOST_SECONDS }], results: ending }),
    ],
  };
  return chestBoosts(script, new MissionTiming(script));
}

describe('chests that boost whole seats', () => {
  it('names the seats, the use and how long it lasts', () => {
    const fast = MISSION_BEHAVIOUR.WALKS_FAST;
    const boosts = boostsOf(
      [behaviour(FRIEND, fast, true), behaviour(SEAT, fast, true)],
      [behaviour(SEAT, fast, false), behaviour(FRIEND, fast, false)],
    );
    expect(boosts).toEqual([
      {
        mission: 0,
        watch: CHEST,
        players: [SEAT, FRIEND],
        use: 'march',
        lastsTicks: BOOST_SECONDS * TICKS_PER_SECOND,
      },
    ]);
  });

  it('leaves out a behaviour the script never takes back', () => {
    expect(boostsOf([behaviour(SEAT, MISSION_BEHAVIOUR.NEEDS_FROZEN, true)], [])).toEqual([]);
  });
});
