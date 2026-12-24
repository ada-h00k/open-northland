import { describe, expect, it } from 'vitest';
import {
  Health,
  type NeedLevels,
  NoRegeneration,
  Owner,
  PathFollow,
  PathRoute,
  playerHunger,
  SettlerNeeds,
  STANDARD_RULE_PCT,
  setCustomRules,
  WalkFacing,
} from '../../../../src/components/index.js';
import { type Entity, fx, ONE, Simulation } from '../../../../src/index.js';
import { walkLegRise } from '../../../../src/systems/lifecycle/needs/index.js';
import { mutNeeds, startDrainRelief } from '../../../../src/systems/lifecycle/needs/levels.js';
import { NEED_RESERVE_UNITS, needBar } from '../../../../src/systems/lifecycle/needs/scale.js';
import { withNationTraits } from '../../../fixtures/content/nation.js';
import { testContent } from '../../../fixtures/content.js';
import { fixtureTick } from '../../../fixtures/context.js';
import { needsOf, settlerAt } from '../../../fixtures/settler.js';
import {
  grassMap,
  LAND_STEP_TICKS_SHOD,
  routeAt,
  SHOES,
  ticksToArrive,
  WALK,
  WALK_STEPS,
  wearBoots,
} from './support.js';

// Every leg a walker departs on drains hunger and fatigue for its step ticks, on top of the drain over
// time, paid at the walk's end and every ten seconds on the way; a twin standing still for as long pays only
// the time.

const RELIEF_PCT = 40;
const RELIEF_TICKS = 200;
const FAST_RATE_PCT = 300;
const VIKING = 1;
const WALKER_JOB = 1;
const SOLDIER_JOB = 31;
const HALF_WALK_DRAIN_PCT = 50;
const RAISED_WALK_DRAIN_PCT = 150;
const PLAYER = 0;
const LONG_WALK_NODES = 40;
/** Shod legs past one payment on the way, short of a second and of the walk's end. */
const LONG_WALK_LEGS = 30;
/** Shod legs short of a payment on the way. */
const UNPAID_LEGS = 8;
const LONG_WALK_TICKS = LONG_WALK_LEGS * LAND_STEP_TICKS_SHOD;
/** Food that runs out on the way of {@link longWalk} at the usual walk drain and at half of it. */
const NEARLY_EMPTY_UNITS = 100;
const NEARLY_EMPTY_WALK_TICKS = 220;
const longWalk = Array.from({ length: LONG_WALK_NODES }, (_, i) => ({ x: i / 2, y: 0 }));

interface Rules {
  readonly ratePct?: number;
  readonly reliefPct?: number;
  readonly needsOff?: boolean;
  readonly soldier?: boolean;
  readonly soldierWalkDrainPct?: number;
  readonly barefoot?: boolean;
}

/** A settler's bars after walking the route, or after standing still for `ticks` ticks when given. Shod
 *  unless `barefoot`, so no barefoot step charges his food. */
function barsAfter(rules: Rules, ticks?: number): { bars: NeedLevels; ticks: number } {
  const content =
    rules.soldierWalkDrainPct === undefined
      ? testContent()
      : withNationTraits(testContent(), VIKING, { soldierWalkDrainPct: rules.soldierWalkDrainPct });
  const sim = new Simulation({ seed: 1, content, map: grassMap(8, 1) });
  if (rules.ratePct !== undefined) setCustomRules(sim.world, { needsRatePct: rules.ratePct });
  if (rules.needsOff === true) sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  const jobType = rules.soldier === true ? SOLDIER_JOB : WALKER_JOB;
  const e = settlerAt(sim, { jobType, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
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
  it.each<[string, Rules]>([
    ['the standard rate', {}],
    ['a mead relief', { reliefPct: RELIEF_PCT }],
    ['a faster needs rate', { ratePct: FAST_RATE_PCT }],
  ])('drains both bars for each leg walked under %s, as it does the drain over time', (_, rules) => {
    const walked = barsAfter(rules);
    const stood = barsAfter(rules, walked.ticks).bars;
    const legs = walkLegRise(
      rules.ratePct ?? STANDARD_RULE_PCT,
      rules.reliefPct ?? 0,
      LAND_STEP_TICKS_SHOD * WALK_STEPS,
    );
    expect(fx.sub(walked.bars.hunger, stood.hunger)).toBe(legs);
    expect(fx.sub(walked.bars.fatigue, stood.fatigue)).toBe(legs);
  });

  it('drains a long walk on the way, and one that ends in death in full', () => {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(LONG_WALK_NODES, 1) });
    const { world } = sim;
    const e = settlerAt(sim, { jobType: WALKER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
    world.add(e, Owner, { player: PLAYER });
    wearBoots(sim, e, SHOES);
    world.add(e, WalkFacing, { direction: 0, target: 0 });
    world.add(e, PathRoute, routeAt(sim, longWalk));
    world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
    const walked = (): number => playerHunger(world, PLAYER).lost.walking;

    // Into the last leg and not to its end, so the step that reaps departs on no further one.
    const ticks = LONG_WALK_LEGS * LAND_STEP_TICKS_SHOD;
    sim.run(ticks - LAND_STEP_TICKS_SHOD / 2);

    const whole = walkLegRise(STANDARD_RULE_PCT, 0, ticks);
    expect(world.has(e, PathFollow)).toBe(true);
    expect(walked()).toBeGreaterThan(whole / 2);
    expect(walked()).toBeLessThan(whole);

    world.add(e, Health, { hitpoints: 0, max: 1 });
    sim.step();

    expect(world.isAlive(e)).toBe(false);
    expect(Math.abs(walked() - whole)).toBeLessThanOrEqual(1);
  });

  /** A shod walker well into his first toll, and what the legs so far owe each bar. */
  function midWalk(): { sim: Simulation; e: Entity; owed: number } {
    const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(LONG_WALK_NODES, 1) });
    const e = settlerAt(sim, { jobType: WALKER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
    sim.world.add(e, Owner, { player: PLAYER });
    wearBoots(sim, e, SHOES);
    sim.world.add(e, WalkFacing, { direction: 0, target: 0 });
    sim.world.add(e, PathRoute, routeAt(sim, longWalk));
    sim.world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
    sim.run(UNPAID_LEGS * LAND_STEP_TICKS_SHOD - LAND_STEP_TICKS_SHOD / 2);
    expect(playerHunger(sim.world, PLAYER).lost.walking).toBe(0);
    return { sim, e, owed: walkLegRise(STANDARD_RULE_PCT, 0, UNPAID_LEGS * LAND_STEP_TICKS_SHOD) };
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

  /** The bars and causes a soldier ends with after `ticks` on a long walk, his food `left` units off empty at
   *  its start, and the tick his food ran out. */
  function soldierWalk(soldierWalkDrainPct: number, left: number, ticks: number) {
    const content = withNationTraits(testContent(), VIKING, { soldierWalkDrainPct });
    const sim = new Simulation({ seed: 1, content, map: grassMap(LONG_WALK_NODES, 1) });
    const e = settlerAt(sim, { jobType: SOLDIER_JOB, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
    sim.world.add(e, Owner, { player: PLAYER });
    wearBoots(sim, e, SHOES);
    // Without it a hungry man stops for a meal.
    sim.world.add(e, NoRegeneration, { prohibited: true });
    sim.world.mut(e, SettlerNeeds).hunger = fx.sub(ONE, needBar(left));
    sim.world.add(e, WalkFacing, { direction: 0, target: 0 });
    sim.world.add(e, PathRoute, routeAt(sim, longWalk));
    sim.world.add(e, PathFollow, { index: 1, legElapsed: 0, legCost: 0 });
    let emptyAt = Number.POSITIVE_INFINITY;
    for (let tick = 1; tick <= ticks; tick++) {
      sim.step();
      if (needsOf(sim, e).hunger === ONE) emptyAt = Math.min(emptyAt, tick);
    }
    mutNeeds(sim.world, e, sim.tick);
    return { emptyAt, lost: playerHunger(sim.world, PLAYER).lost };
  }

  it('empties the food of a soldier who loses half as much no sooner than his losses add up to it', () => {
    const { lost } = soldierWalk(HALF_WALK_DRAIN_PCT, NEED_RESERVE_UNITS, LONG_WALK_TICKS);
    const perTick = (lost.fighterTime + lost.fighterWalking) / LONG_WALK_TICKS;
    const { emptyAt } = soldierWalk(HALF_WALK_DRAIN_PCT, NEARLY_EMPTY_UNITS, NEARLY_EMPTY_WALK_TICKS);
    expect(Math.abs(emptyAt - needBar(NEARLY_EMPTY_UNITS) / perTick)).toBeLessThanOrEqual(
      2 * LAND_STEP_TICKS_SHOD,
    );
  });

  it('leaves the drain over time alone under a walk drain above the usual', () => {
    const usual = soldierWalk(STANDARD_RULE_PCT, NEED_RESERVE_UNITS, LONG_WALK_TICKS).lost;
    const raised = soldierWalk(RAISED_WALK_DRAIN_PCT, NEED_RESERVE_UNITS, LONG_WALK_TICKS).lost;
    expect(raised.fighterTime).toBe(usual.fighterTime);
    expect(raised.fighterWalking).toBeGreaterThan(usual.fighterWalking);
  });

  it('forgives the steps before needs were switched off and those walked meanwhile', () => {
    const { sim, e } = midWalk();
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
    sim.run(LAND_STEP_TICKS_SHOD);
    expect(needsOf(sim, e).hunger).toBe(0);
    sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: true });
    sim.step();
    mutNeeds(sim.world, e, sim.tick);
    expect(needsOf(sim, e).hunger).toBeLessThanOrEqual(
      walkLegRise(STANDARD_RULE_PCT, 0, LAND_STEP_TICKS_SHOD),
    );
  });

  it('drains nothing with needs off', () => {
    const walked = barsAfter({ needsOff: true });
    expect(walked.bars).toEqual(barsAfter({ needsOff: true }, walked.ticks).bars);
  });

  it.each([
    ['shod', false],
    ['barefoot', true],
  ])("halves a %s soldier's walking hunger and fatigue under his nation's walk drain", (_, barefoot) => {
    const usual = barsAfter({ soldier: true, barefoot }).bars;
    const halved = barsAfter({ soldier: true, barefoot, soldierWalkDrainPct: HALF_WALK_DRAIN_PCT }).bars;
    // Each leg truncates its charge and its give-back, and each barefoot step its units.
    const tolerance = 2 * WALK_STEPS + (barefoot ? 2 * WALK_STEPS * needBar(1) : 0);
    for (const bar of ['hunger', 'fatigue'] as const) {
      expect(usual[bar]).toBeGreaterThan(0);
      expect(Math.abs(2 * halved[bar] - usual[bar])).toBeLessThanOrEqual(tolerance);
    }
  });
});
