import { describe, expect, it } from 'vitest';
import {
  Female,
  Health,
  type NeedLevels,
  Owner,
  PathFollow,
  PathRoute,
  playerHunger,
  setCustomRules,
  WalkFacing,
} from '../../../../src/components/index.js';
import { type Entity, type Fixed, fx, Simulation } from '../../../../src/index.js';
import { mutNeeds, startDrainRelief, walkTollRise } from '../../../../src/systems/lifecycle/needs/levels.js';
import {
  BAREFOOT_DRAIN_TENTHS_PER_MINUTE,
  WALK_DRAIN_TENTHS_PER_MINUTE,
} from '../../../../src/systems/lifecycle/needs/walk-toll.js';
import { testContent } from '../../../fixtures/content.js';
import { fixtureTick } from '../../../fixtures/context.js';
import { needsOf, settlerAt } from '../../../fixtures/settler.js';
import {
  grassMap,
  LAND_STEP_TICKS,
  LAND_STEP_TICKS_SHOD,
  routeAt,
  SHOES,
  ticksToArrive,
  WALK,
  WALK_STEPS,
  wearBoots,
} from './support.js';

// A walking man loses food for his step ticks on top of the time, more of it barefoot, paid at the walk's end and
// every few seconds on the way. A woman loses as much walking as standing.

const RELIEF_PCT = 40;
const RELIEF_TICKS = 200;
const FAST_RATE_PCT = 300;
const WALKER_JOB = 1;
const PLAYER = 0;
const LONG_WALK_NODES = 40;
/** Legs past one payment on the way, short of a second and of the walk's end. */
const LONG_WALK_LEGS = 25;
/** Legs short of a payment on the way. */
const UNPAID_LEGS = 8;
const LONG_WALK_PAYMENTS = Math.ceil(LONG_WALK_LEGS / (UNPAID_LEGS + 1));
const STANDARD_PCT = 100;
/** What `ticks` of walking over land take off the food bar on top of the time, the walk's own part at
 *  `ratePct` of the standard rate. */
const walkRise = (ticks: number, barefoot: boolean, ratePct = STANDARD_PCT): Fixed =>
  walkTollRise(
    ticks *
      (WALK_DRAIN_TENTHS_PER_MINUTE * ratePct +
        (barefoot ? BAREFOOT_DRAIN_TENTHS_PER_MINUTE.land.empty * STANDARD_PCT : 0)),
  );
/** What `legs` barefoot legs over land cost the food bar. */
const barefootLegs = (legs: number): Fixed => walkRise(legs * LAND_STEP_TICKS, true);
const longWalk = Array.from({ length: LONG_WALK_NODES }, (_, i) => ({ x: i / 2, y: 0 }));

interface Rules {
  readonly ratePct?: number;
  readonly reliefPct?: number;
  readonly needsOff?: boolean;
  readonly barefoot?: boolean;
  readonly woman?: boolean;
}

/** A settler's bars after walking the route, or after standing still for `ticks` ticks when given. Shod
 *  unless `barefoot`, so no barefoot step charges his food. */
function barsAfter(rules: Rules, ticks?: number): { bars: NeedLevels; ticks: number } {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
  if (rules.ratePct !== undefined) setCustomRules(sim.world, { needsRatePct: rules.ratePct });
  if (rules.needsOff === true) sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  const e = settlerAt(sim, { jobType: WALKER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
  if (rules.woman === true) sim.world.add(e, Female, { female: true });
  if (rules.barefoot !== true) wearBoots(sim, e, SHOES);
  if (rules.reliefPct !== undefined) {
    startDrainRelief(sim.world, e, fixtureTick(sim), { pct: rules.reliefPct, ticks: RELIEF_TICKS });
  }
  if (ticks !== undefined) {
    sim.run(ticks);
    return { bars: needsOf(sim, e), ticks };
  }
  sim.world.add(e, WalkFacing, { direction: 0, target: 0 });
  sim.world.add(e, PathRoute, routeAt(sim, WALK));
  sim.world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
  const walked = ticksToArrive(sim, e);
  return { bars: needsOf(sim, e), ticks: walked };
}

describe('movementSystem - walking drain', () => {
  it.each<[string, Rules, number]>([
    ['the standard rate', {}, STANDARD_PCT],
    ['a mead relief', { reliefPct: RELIEF_PCT }, STANDARD_PCT - RELIEF_PCT],
    ['a faster needs rate', { ratePct: FAST_RATE_PCT }, FAST_RATE_PCT],
  ])('takes food for the walk at %s, more of it barefoot, and no rest', (_, rules, pct) => {
    for (const barefoot of [false, true]) {
      const walked = barsAfter({ ...rules, barefoot });
      const stood = barsAfter(rules, walked.ticks).bars;
      const ticks = WALK_STEPS * (barefoot ? LAND_STEP_TICKS : LAND_STEP_TICKS_SHOD);
      const cost = fx.sub(walked.bars.hunger, stood.hunger);
      // A walk paid for in two parts truncates twice.
      expect(Math.abs(cost - walkRise(ticks, barefoot, pct))).toBeLessThanOrEqual(1);
      expect(walked.bars.fatigue).toBe(stood.fatigue);
    }
  });

  it('drains a walking woman as one standing still, though she wears no shoes', () => {
    const walked = barsAfter({ woman: true, barefoot: true });
    expect(walked.bars).toEqual(barsAfter({ woman: true }, walked.ticks).bars);
  });

  it('drains a long walk on the way, and one that ends in death in full', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(LONG_WALK_NODES, 1) });
    const { world } = sim;
    const e = settlerAt(sim, { jobType: WALKER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
    world.add(e, Owner, { player: PLAYER });
    world.add(e, WalkFacing, { direction: 0, target: 0 });
    world.add(e, PathRoute, routeAt(sim, longWalk));
    world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
    const walked = (): number => playerHunger(world, PLAYER).lost.walking;

    // Into the last leg and not to its end, so the step that reaps departs on no further one.
    sim.run(LONG_WALK_LEGS * LAND_STEP_TICKS - LAND_STEP_TICKS / 2);

    const whole = barefootLegs(LONG_WALK_LEGS);
    expect(world.has(e, PathFollow)).toBe(true);
    expect(walked()).toBeGreaterThan(whole / 2);
    expect(walked()).toBeLessThan(whole);

    world.add(e, Health, { hitpoints: 0, max: 1 });
    sim.step();

    expect(world.isAlive(e)).toBe(false);
    // Each payment truncates once.
    expect(Math.abs(walked() - whole)).toBeLessThan(LONG_WALK_PAYMENTS);
  });

  /** A barefoot walker well into his first toll, and what the legs so far owe his food. */
  function midWalk(): { sim: Simulation; e: Entity; owed: number } {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(LONG_WALK_NODES, 1) });
    const e = settlerAt(sim, { jobType: WALKER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
    sim.world.add(e, Owner, { player: PLAYER });
    sim.world.add(e, WalkFacing, { direction: 0, target: 0 });
    sim.world.add(e, PathRoute, routeAt(sim, longWalk));
    sim.world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
    sim.run(UNPAID_LEGS * LAND_STEP_TICKS - LAND_STEP_TICKS / 2);
    expect(playerHunger(sim.world, PLAYER).lost.walking).toBe(0);
    return { sim, e, owed: barefootLegs(UNPAID_LEGS) };
  }

  it('leaves the steps of a walk dropped on the way to the next write of the bars', () => {
    const { sim, e, owed } = midWalk();
    sim.world.remove(e, PathRoute);
    sim.world.remove(e, PathFollow);
    sim.step();
    expect(playerHunger(sim.world, PLAYER).lost.walking).toBe(0);
    mutNeeds(sim.world, e, sim.tick);
    mutNeeds(sim.world, e, sim.tick);
    expect(playerHunger(sim.world, PLAYER).lost.walking).toBe(owed);
  });

  it('charges the steps before a relief in full', () => {
    const { sim, e, owed } = midWalk();
    startDrainRelief(sim.world, e, sim.tick, { pct: RELIEF_PCT, ticks: RELIEF_TICKS });
    expect(playerHunger(sim.world, PLAYER).lost.walking).toBe(owed);
  });

  it('forgives the steps before needs were switched off and those walked meanwhile', () => {
    const { sim, e } = midWalk();
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    sim.run(LAND_STEP_TICKS);
    expect(needsOf(sim, e).hunger).toBe(0);
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: true });
    sim.step();
    mutNeeds(sim.world, e, sim.tick);
    expect(needsOf(sim, e).hunger).toBeLessThanOrEqual(barefootLegs(1));
  });

  it('drains nothing with needs off', () => {
    const walked = barsAfter({ needsOff: true });
    expect(walked.bars).toEqual(barsAfter({ needsOff: true }, walked.ticks).bars);
  });
});
