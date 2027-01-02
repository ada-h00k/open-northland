import { describe, expect, it } from 'vitest';
import type { Entity } from '../../../src/ecs/world.js';
import { Simulation } from '../../../src/index.js';
import {
  handsUnitsOf,
  PAIR_UNITS,
  settleTrip,
  takeExtraUnits,
} from '../../../src/systems/progression/index.js';
import { withNationTraits } from '../../fixtures/content/nation.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { FULL_TRADE_XP } from '../../fixtures/pair-lift.js';
import { settlerAt } from '../../fixtures/settler.js';
import { setTrackXp } from '../../fixtures/skill.js';

const VIKING = 1;
const OTHER_TRIBE = 2;
const CARRIER = 24;
const CARRIER_TRACK = 6;
const CARPENTER = 2;
const CARPENTER_TRACK = 3;
/** The raw XP that reads 50 percent on the trade curve. */
const HALF_XP = 3_820;
const TRIPS = 40;

function worker(jobType: number, track: number, xp: number): { sim: Simulation; e: Entity } {
  const sim = new Simulation({ seed: 1, content: testContent() });
  const e = settlerAt(sim, { jobType });
  setTrackXp(sim.world, e, track, xp);
  return { sim, e };
}

/** The units `e`'s hands may take on each of `trips` trips; a trip finds as much as they take while `finds`. */
function tripsOf(sim: Simulation, e: Entity, trips: number, finds: (trip: number) => boolean): number[] {
  return Array.from({ length: trips }, (_, trip) => {
    const hands = handsUnitsOf(sim.world, sim.content, e);
    settleTrip(sim.world, ctxOf(sim), e, finds(trip) ? hands : 1);
    return hands;
  });
}

const always = (): boolean => true;
const pairs = (hands: readonly number[]): number => hands.filter((units) => units === PAIR_UNITS).length;

describe('a practised pair of hands', () => {
  it.each([
    ['no trip of a novice', 0, 0],
    ['every other trip at half the experience', HALF_XP, TRIPS / 2 - 1],
    ['every trip but the first at full experience', FULL_TRADE_XP, TRIPS - 1],
  ])('takes two units on %s', (_, xp, expected) => {
    const { sim, e } = worker(CARRIER, CARRIER_TRACK, xp);
    expect(pairs(tripsOf(sim, e, TRIPS, always))).toBe(expected);
  });

  it('keeps one pair waiting while no second unit is found, and no more', () => {
    const { sim, e } = worker(CARRIER, CARRIER_TRACK, HALF_XP);
    tripsOf(sim, e, TRIPS, () => false);
    // The waiting pair and the next, almost earned; from there on every other trip again.
    expect(tripsOf(sim, e, 6, always)).toEqual([PAIR_UNITS, PAIR_UNITS, 1, PAIR_UNITS, 1, PAIR_UNITS]);
  });

  it('is a carrier’s and a trader’s alone', () => {
    const { sim, e } = worker(CARPENTER, CARPENTER_TRACK, FULL_TRADE_XP);
    expect(pairs(tripsOf(sim, e, TRIPS, always))).toBe(0);
  });

  it('is every man’s of a job his nation names in `carryPairs`, a novice’s too, on every trip', () => {
    const content = withNationTraits(testContent(), VIKING, { carryPairs: [CARPENTER] });
    const sim = new Simulation({ seed: 1, content });
    const handsOf = (tribe: number, jobType: number): number =>
      pairs(tripsOf(sim, settlerAt(sim, { jobType, tribe }), TRIPS, always));
    expect(handsOf(VIKING, CARPENTER)).toBe(TRIPS);
    expect(handsOf(VIKING, CARRIER)).toBe(0);
    expect(handsOf(OTHER_TRIBE, CARPENTER)).toBe(0);
  });
});

describe('takeExtraUnits', () => {
  it('gives as many units in a hundred works as the percent, evenly', () => {
    const { sim, e } = worker(CARRIER, CARRIER_TRACK, 0);
    const given = Array.from({ length: 100 }, () => takeExtraUnits(sim.world, e, 25));
    expect(given.reduce((sum, units) => sum + units, 0)).toBe(25);
    expect(given.slice(0, 8)).toEqual([0, 0, 0, 1, 0, 0, 0, 1]);
  });

  it('gives a second unit at once past a hundred percent', () => {
    const { sim, e } = worker(CARRIER, CARRIER_TRACK, 0);
    expect([takeExtraUnits(sim.world, e, 160), takeExtraUnits(sim.world, e, 160)]).toEqual([1, 2]);
  });
});
