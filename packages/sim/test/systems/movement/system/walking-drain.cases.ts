import { describe, expect, it } from 'vitest';
import {
  type NeedLevels,
  PathFollow,
  PathRoute,
  STANDARD_RULE_PCT,
  setCustomRules,
  WalkFacing,
} from '../../../../src/components/index.js';
import { fx, Simulation } from '../../../../src/index.js';
import { walkLegRise } from '../../../../src/systems/lifecycle/needs/index.js';
import { startDrainRelief } from '../../../../src/systems/lifecycle/needs/levels.js';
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
// time; a twin standing still for as long pays only the time.

const RELIEF_PCT = 40;
const RELIEF_TICKS = 200;
const FAST_RATE_PCT = 300;

interface Rules {
  readonly ratePct?: number;
  readonly reliefPct?: number;
  readonly needsOff?: boolean;
}

/** A shod settler's bars after `ticks` ticks of walking the route, or of standing still when `ticks` is
 *  given. Shod, so no barefoot step charges his food. */
function barsAfter(rules: Rules, ticks?: number): { bars: NeedLevels; ticks: number } {
  const sim = new Simulation({ seed: 1, content: testContent(), map: grassMap(8, 1) });
  if (rules.ratePct !== undefined) setCustomRules(sim.world, { needsRatePct: rules.ratePct });
  if (rules.needsOff === true) sim.enqueueSetup({ kind: 'setNeedsEnabled', enabled: false });
  const e = settlerAt(sim, { jobType: 1, position: { x: fx.fromInt(0), y: fx.fromInt(0) } });
  wearBoots(sim, e, SHOES);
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
    const legs = fx.mulInt(
      walkLegRise(rules.ratePct ?? STANDARD_RULE_PCT, rules.reliefPct ?? 0, LAND_STEP_TICKS_SHOD),
      WALK_STEPS,
    );
    expect(fx.sub(walked.bars.hunger, stood.hunger)).toBe(legs);
    expect(fx.sub(walked.bars.fatigue, stood.fatigue)).toBe(legs);
  });

  it('drains nothing with needs off', () => {
    const walked = barsAfter({ needsOff: true });
    expect(walked.bars).toEqual(barsAfter({ needsOff: true }, walked.ticks).bars);
  });
});
