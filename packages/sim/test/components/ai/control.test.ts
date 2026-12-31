import { describe, expect, it } from 'vitest';
import {
  COMPUTER_BONUSES,
  COMPUTER_DIFFICULTIES,
  type ComputerDifficulty,
  seatBonusOf,
} from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { AI_PROFILES } from '../../../src/systems/computer-player/difficulty.js';
import { testContent } from '../../fixtures/content.js';

const PLAYER = 1;
const NO_BONUS = { outputPct: 0, childhoodPct: 100 };

describe('the bonus of a computer level', () => {
  function seat(difficulty: ComputerDifficulty, computerEnabled = true): Simulation {
    const sim = new Simulation({ seed: 1, content: testContent() });
    sim.enqueueSetup({ kind: 'setAiControl', player: PLAYER, enabled: true, computerEnabled, difficulty });
    sim.step();
    return sim;
  }

  it('is the extreme computer’s alone, who plays the hard strategy', () => {
    const given = COMPUTER_DIFFICULTIES.map((level) => [level, seatBonusOf(seat(level).world, PLAYER)]);
    const { extreme } = COMPUTER_BONUSES;
    expect(given).toEqual([
      ['easy', NO_BONUS],
      ['medium', NO_BONUS],
      ['hard', NO_BONUS],
      ['extreme', extreme],
    ]);
    expect(extreme.outputPct).toBeGreaterThan(0);
    expect(extreme.childhoodPct).toBeLessThan(NO_BONUS.childhoodPct);
    expect(AI_PROFILES.extreme).toEqual({ ...AI_PROFILES.hard, difficulty: 'extreme' });
  });

  it('is gone once a person takes the seat over, and never a map script’s or another seat’s', () => {
    const sim = seat('extreme');
    expect(seatBonusOf(sim.world, PLAYER + 1)).toEqual(NO_BONUS);
    expect(seatBonusOf(sim.world, undefined)).toEqual(NO_BONUS);
    sim.enqueueSetup({ kind: 'setAiControl', player: PLAYER, enabled: false });
    sim.step();
    expect(seatBonusOf(sim.world, PLAYER)).toEqual(NO_BONUS);
    expect(seatBonusOf(seat('extreme', false).world, PLAYER)).toEqual(NO_BONUS);
  });
});
