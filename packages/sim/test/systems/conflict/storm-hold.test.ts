import { describe, expect, it } from 'vitest';
import { Sandstorm } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import { blownSpread, stormCentreAt, stormLossAt } from '../../../src/systems/conflict/storm-hold.js';
import { testContent } from '../../fixtures/content.js';

const STORM = { radius: 10, coreRadius: 4, startedAt: 0, fullAt: 100 } as const;
const CENTRE = { hx: 40, hy: 40 };
const LONG_SHOT_NODES = 20;
const DRAWS = 400;
const ENDS = 1000;
const CALLERS_NATION = 1;
const OTHER_NATION = 2;

const at = (dx: number) => ({ hx: CENTRE.hx + dx, hy: CENTRE.hy });

/** A world with one storm called on {@link CENTRE}, on its way to `to`, that blows `shotLossPct` of the shots
 *  off in its core, and half of its caller's nation. */
function stormy(shotLossPct: number, to = CENTRE): Simulation {
  const sim = new Simulation({ seed: 3, content: testContent() });
  sim.world.add(sim.world.create(), Sandstorm, {
    player: 0,
    tribe: CALLERS_NATION,
    ...CENTRE,
    fromHx: CENTRE.hx,
    fromHy: CENTRE.hy,
    toHx: to.hx,
    toHy: to.hy,
    legFrom: STORM.fullAt,
    legUntil: ENDS,
    wanderRadius: 40,
    wanderPace: 60,
    ...STORM,
    until: ENDS,
    walkPacePct: 50,
    attackPacePct: 50,
    shotLossPct,
    kin: { walkPacePct: 50, attackPacePct: 50, shotLossPct: shotLossPct / 2 },
  });
  return sim;
}

/** How many of {@link DRAWS} long shots of a man of `tribe` from `from` to `to` the storm blows off at `tick`. */
function blownOf(
  sim: Simulation,
  from: number,
  to: number,
  tick: number = STORM.fullAt,
  tribe = OTHER_NATION,
): number {
  let blown = 0;
  for (let i = 0; i < DRAWS; i++)
    if (blownSpread(sim.world, { rng: sim.rng, tick }, tribe, at(from), at(to), LONG_SHOT_NODES) > 0) blown++;
  return blown;
}

describe("a storm's hold", () => {
  it('is whole in the core and falls to nothing one point past the radius', () => {
    const losses = Array.from({ length: STORM.radius + 2 }, (_, distance) =>
      stormLossAt(STORM, 50, distance, STORM.fullAt),
    );
    expect(new Set(losses.slice(0, STORM.coreRadius + 1))).toEqual(new Set([50]));
    expect(losses).toEqual([...losses].sort((a, b) => b - a));
    expect(losses[STORM.radius]).toBeGreaterThan(0);
    expect(losses[STORM.radius + 1]).toBe(0);
  });

  it('grows slowly at first while the storm gathers, and is whole from then on', () => {
    const loss = (tick: number): number => stormLossAt(STORM, 100, 0, tick);
    expect([0, 10, 50, 90, 100, 500].map(loss)).toEqual([0, 1, 25, 81, 100, 100]);
  });
});

describe("a storm's way", () => {
  it('leads its centre evenly along both axes of the leg it is on', () => {
    const leg = { fromHx: 40, fromHy: 40, toHx: 60, toHy: 20, legFrom: 100, legUntil: 300 };
    expect([0, 100, 200, 300, 400].map((tick) => stormCentreAt(leg, tick))).toEqual([
      { hx: 40, hy: 40 },
      { hx: 40, hy: 40 },
      { hx: 50, hy: 30 },
      { hx: 60, hy: 20 },
      { hx: 60, hy: 20 },
    ]);
  });
});

describe('the shots a storm blows off', () => {
  it('are those that leave from it, aim into it or cross it', () => {
    const sim = stormy(100);
    expect(blownOf(sim, 0, 30)).toBe(DRAWS);
    expect(blownOf(sim, -30, 0)).toBe(DRAWS);
    expect(blownOf(sim, -12, 12)).toBe(DRAWS);
  });

  it('are those over where it has wandered to, not where it was called', () => {
    const sim = stormy(100, at(40));
    expect(blownOf(sim, 38, 42, ENDS)).toBe(DRAWS);
    expect(blownOf(sim, -2, 2, ENDS)).toBe(0);
  });

  it("are fewer of the caller's nation", () => {
    const kin = blownOf(stormy(100), 0, 30, STORM.fullAt, CALLERS_NATION);
    expect(kin).toBeGreaterThan(0);
    expect(kin).toBeLessThan(DRAWS);
  });

  it('are fewer the farther from its core they fly', () => {
    const sim = stormy(50);
    const [core, edge] = [blownOf(sim, 0, 30), blownOf(sim, STORM.radius, 30)];
    expect(core).toBeGreaterThan(DRAWS / 3);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(core / 2);
  });

  it('leave a shot that keeps clear of it alone, its random stream too', () => {
    const sim = stormy(100);
    const state = sim.rng.getState();
    expect(blownOf(sim, STORM.radius + 1, 30)).toBe(0);
    expect(blownOf(sim, 0, 30, STORM.startedAt)).toBe(0);
    expect(sim.rng.getState()).toEqual(state);
  });
});
