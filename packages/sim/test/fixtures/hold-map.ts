import {
  type MissionDefinition,
  type MissionScript,
  SUCCESSFUL_IF,
} from '../../src/systems/missions/index.js';

const VIKING = 1;
const SPEARMAN = 32;
const DIAMOND = 50;
/** The seats the map pays for holding its centre. */
const SEAT = 2;
const RIVAL = 3;
/** The area to hold, on a map at least 100 nodes wide. */
export const CENTRE = { hx: 90, hy: 50 };
export const RANGE = 8;
const CORNER = { hx: 10, hy: 80 };
const REWARD_SECONDS = 300;
/** The diamonds that win the map. */
export const CHECKS = 10;

const TIMER = 0;
/** The mission {@link SEAT} wins the map by. */
export const SEAT_WIN = 3;
const RIVAL_REWARD = 4;
export const REINFORCEMENT = 5;

/** The mission that pays `player` one diamond at the corner while his men stand in the centre, and switches
 *  the missions `alsoOn` on. */
function reward(player: number, ...alsoOn: number[]): MissionDefinition {
  return {
    successfullIf: SUCCESSFUL_IF.all,
    active: false,
    visible: false,
    goals: [{ opcode: 'FindPosByPlayersMapMoveable', player, point: CENTRE, range: RANGE }],
    results: [
      { opcode: 'AddGoodsToMapArea', good: DIAMOND, amount: 1, point: CORNER, range: 5, flag: false, player },
      ...alsoOn.map((missionIndex) => ({ opcode: 'ActivateMission' as const, missionIndex })),
    ],
  };
}

function wonByDiamonds(player: number): MissionDefinition {
  return {
    successfullIf: SUCCESSFUL_IF.all,
    active: true,
    visible: false,
    goals: [
      { opcode: 'NumberOfGoodsInArea', player, good: DIAMOND, amount: CHECKS, point: CORNER, range: 5 },
    ],
    results: [{ opcode: 'MissionWon', player }],
  };
}

/**
 * A map that pays {@link SEAT}, and its rival {@link RIVAL}, one diamond at the corner for every timer check
 * their men stand in the centre, and is won at ten: the repeating presence pattern the map intent reads as a
 * hold. A rival's diamond sends the seat a man.
 */
export const HOLD_SCRIPT: MissionScript = {
  missions: [
    {
      successfullIf: SUCCESSFUL_IF.all,
      active: true,
      visible: false,
      goals: [{ opcode: 'TimeGone', seconds: REWARD_SECONDS }],
      results: [1, 2, RIVAL_REWARD].map((missionIndex) => ({ opcode: 'ActivateMission', missionIndex })),
    },
    reward(SEAT),
    {
      successfullIf: SUCCESSFUL_IF.all,
      active: false,
      visible: false,
      goals: [{ opcode: 'True' }],
      results: [{ opcode: 'ActivateMission', missionIndex: TIMER }],
    },
    wonByDiamonds(SEAT),
    reward(RIVAL, REINFORCEMENT),
    {
      successfullIf: SUCCESSFUL_IF.all,
      active: false,
      visible: false,
      goals: [{ opcode: 'True' }],
      results: [
        {
          opcode: 'SetHuman',
          player: SEAT,
          tribe: VIKING,
          job: SPEARMAN,
          point: CORNER,
          humanId: 1,
          behaviour: 0,
        },
      ],
    },
    wonByDiamonds(RIVAL),
  ],
};
