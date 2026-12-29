import { describe, expect, it } from 'vitest';
import { Sandstorm } from '../../../src/components/index.js';
import { Simulation } from '../../../src/index.js';
import {
  blownSpread,
  stormCentreAt,
  stormDriftEnd,
  stormLossAt,
} from '../../../src/systems/conflict/storm-hold.js';
import { testContent } from '../../fixtures/content.js';

const STORM = { radius: 10, coreRadius: 4, startedAt: 0, fullAt: 100 } as const;
const CENTRE = { hx: 40, hy: 40 };
const LONG_SHOT_NODES = 20;
const DRAWS = 400;
const ENDS = 1000;

const CALLER = 0;
const RIVAL = 1;

const at = (dx: number) => ({ hx: CENTRE.hx + dx, hy: CENTRE.hy });

/** A world with one storm called on {@link CENTRE}, drifting to `to`, that blows `shotLossPct` of the shots off
 *  in its core. */
function stormy(shotLossPct: number, to = CENTRE): Simulation {
  const sim = new Simulation({ seed: 3, content: testContent() });
  sim.world.add(sim.world.create(), Sandstorm, {
    player: CALLER,
    ...CENTRE,
    toHx: to.hx,
    toHy: to.hy,
    ...STORM,
    until: ENDS,
    walkPacePct: 50,
    attackPacePct: 50,
    shotLossPct,
    ownLossPct: 50,
  });
  return sim;
}

/** How many of {@link DRAWS} long shots `player` looses from `from` to `to` the storm blows off at `tick`. */
function blownOf(
  sim: Simulation,
  from: number,
  to: number,
  tick: number = STORM.fullAt,
  player = RIVAL,
): number {
  let blown = 0;
  for (let i = 0; i < DRAWS; i++)
    if (blownSpread(sim.world, { rng: sim.rng, tick }, player, at(from), at(to), LONG_SHOT_NODES) > 0)
      blown++;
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

describe("a storm's drift", () => {
  const HOUSE = { hx: 10, hy: 40 };
  const EDGE = 60;
  const onMap = (hx: number): boolean => hx < EDGE;

  it('leads straight away from the house, as far as the map reaches', () => {
    expect(stormDriftEnd(HOUSE, CENTRE, 12, onMap)).toEqual(at(12));
    expect(stormDriftEnd(CENTRE, HOUSE, 5, onMap)).toEqual({ hx: HOUSE.hx - 5, hy: HOUSE.hy });
    expect(stormDriftEnd(HOUSE, CENTRE, 60, onMap)).toEqual({ hx: EDGE - 1, hy: CENTRE.hy });
  });

  it('keeps its heading across even and odd rows, however near the house it is called', () => {
    const house = { hx: 150, hy: 151 };
    const anywhere = (): boolean => true;
    expect(stormDriftEnd(house, { hx: 151, hy: 150 }, 60, anywhere)).toEqual({ hx: 181, hy: 90 });
    expect(stormDriftEnd(house, { hx: 150, hy: 150 }, 60, anywhere)).toEqual({ hx: 120, hy: 90 });
  });

  it('carries its centre evenly along both axes once it blows in full', () => {
    const drifting = { hx: 40, hy: 40, toHx: 60, toHy: 20, fullAt: STORM.fullAt, until: ENDS };
    const centres = [0, STORM.fullAt, (STORM.fullAt + ENDS) / 2, ENDS].map((tick) =>
      stormCentreAt(drifting, tick),
    );
    expect(centres).toEqual([CENTRE, CENTRE, { hx: 50, hy: 30 }, { hx: 60, hy: 20 }]);
  });

  it('is none for a storm called on the house itself', () => {
    expect(stormDriftEnd(HOUSE, HOUSE, 12, onMap)).toEqual(HOUSE);
  });
});

describe('the shots a storm blows off', () => {
  it('are those that leave from it, aim into it or cross it', () => {
    const sim = stormy(100);
    expect(blownOf(sim, 0, 30)).toBe(DRAWS);
    expect(blownOf(sim, -30, 0)).toBe(DRAWS);
    expect(blownOf(sim, -12, 12)).toBe(DRAWS);
  });

  it('are those over where it has drifted to, not where it was called', () => {
    const sim = stormy(100, at(40));
    expect(blownOf(sim, 38, 42, ENDS)).toBe(DRAWS);
    expect(blownOf(sim, -2, 2, ENDS)).toBe(0);
  });

  it('are fewer of its caller', () => {
    const own = blownOf(stormy(100), 0, 30, STORM.fullAt, CALLER);
    expect(own).toBeGreaterThan(0);
    expect(own).toBeLessThan(DRAWS);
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
