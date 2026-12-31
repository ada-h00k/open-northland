import { describe, expect, it } from 'vitest';
import {
  type MissionDefinition,
  type MissionResultOp,
  SUCCESSFUL_IF,
} from '../../../src/systems/missions/index.js';
import { eventsUntil, LOAD_PASS, missionSim, PASS_TICKS, POINT, roundTrip, spawn } from './support.js';

/** Two players on one ground: each rule pays its player a plank in his own corner while he stands there. */
const PLANK = 2;
const NEED = 3;
const SCORE_TEXT = 90;
const GROUND = { point: POINT, range: 3 };
const AWAY = { hx: 40, hy: 40 };
const CORNERS = [
  { hx: 4, hy: 4 },
  { hx: 4, hy: 40 },
] as const;

/** The three rules of `player`: the presence that starts his clock (or pays), the pay, and the win. */
function rulesOf(player: 0 | 1, payIndex: number): MissionDefinition[] {
  const corner = { point: CORNERS[player], range: 2 };
  const all = { successfullIf: SUCCESSFUL_IF.all, visible: false };
  const pay: MissionResultOp[] = [
    { opcode: 'AddGoodsToMapArea', good: PLANK, amount: 1, ...corner, flag: false, player },
    {
      opcode: 'InfoCountGoodsInArea',
      player,
      index: 0,
      stringId: SCORE_TEXT,
      good: PLANK,
      ...corner,
      extra: 0,
    },
  ];
  return [
    {
      ...all,
      active: true,
      goals: [{ opcode: 'FindPosByPlayersMapMoveable', player, ...GROUND }],
      results: [{ opcode: 'ActivateMission', missionIndex: payIndex }],
    },
    { ...all, active: false, goals: [{ opcode: 'TimeGone', seconds: 3 }], results: pay },
    {
      ...all,
      active: true,
      goals: [{ opcode: 'NumberOfGoodsInArea', player, good: PLANK, amount: NEED, ...corner }],
      results: [{ opcode: 'MissionWon', player }],
    },
  ];
}

const contest = [...rulesOf(0, 1), ...rulesOf(1, 4)];

describe('the contest a script sets', () => {
  it('tells every player what each has, from the start, and since when he holds the ground', () => {
    const sim = missionSim(contest);
    spawn(sim, { player: 0, at: AWAY });
    spawn(sim, { player: 1 });
    sim.run(LOAD_PASS + PASS_TICKS);
    const [idle, holder] = sim.contestStandings();
    expect(idle).toEqual({ player: 0, stringId: SCORE_TEXT, extra: 0, points: 0, need: NEED, ground: true });
    expect(holder).toMatchObject({ player: 1, points: 0, need: NEED });
    const since = holder?.heldSinceTick;
    expect(since).toBeGreaterThan(0);

    sim.run(PASS_TICKS);
    expect(sim.contestStandings()[1]?.heldSinceTick).toBe(since);
    expect(roundTrip(sim).contestStandings()).toEqual(sim.contestStandings());
  });

  it('tells of a point as it falls, and of nobody who gained none', () => {
    const sim = missionSim(contest);
    spawn(sim, { player: 0, at: AWAY });
    spawn(sim, { player: 1 });
    const told = eventsUntil(sim, LOAD_PASS + 4 * PASS_TICKS, ['contestPoints']).map(({ event }) => event);
    expect(told).toEqual([
      { kind: 'contestPoints', standings: [expect.objectContaining({ player: 1, points: 1 })] },
    ]);
  });

  it('leaves a score one player alone has to the map’s own line', () => {
    const sim = missionSim(rulesOf(0, 1));
    spawn(sim, { player: 0 });
    sim.run(LOAD_PASS + PASS_TICKS);
    expect(sim.contestStandings()).toEqual([]);
  });
});
