import { type ContentSet, MISSION_BEHAVIOUR, type PersonStage, parseContentSet } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import {
  Age,
  AiControl,
  addPerson,
  COMPUTER_BONUSES,
  Female,
  Health,
  Owner,
  Position,
  Residence,
  Settler,
  setCustomRules,
  setMissionBehaviour,
} from '../../../src/components/index.js';
import { CIVILIST_JOB } from '../../../src/core/content-index/jobs.js';
import type { Entity } from '../../../src/ecs/world.js';
import { exportSaveGame, fx, restoreSimulation, Simulation } from '../../../src/index.js';
import {
  ADULT_AGE_TICKS,
  CHILD_AGE_TICKS,
  growthSystem,
  HUMAN_HITPOINTS,
  stageOf,
} from '../../../src/systems/index.js';
import { stageAgeTicks } from '../../../src/systems/lifecycle/ageclass.js';
import { computerSeat } from '../../fixtures/computer-seat.js';
import { withLooks } from '../../fixtures/content/looks.js';
import { TEST_MANIFEST } from '../../fixtures/content.js';
import { nextTickCtxOf } from '../../fixtures/context.js';

/**
 * GrowthSystem - a settler born young ({@link Age}-bearing) matures baby → child → adult over
 * two measured stages ({@link CHILD_AGE_TICKS}, {@link ADULT_AGE_TICKS}), its profession and sex kept,
 * losing its Age component and its childhood home once grown. Adults never carry an Age, so the system
 * is a no-op for them (the goldens stay untouched).
 */

const VIKING = 1;
const CHILD_JOB = 4;
const COMPUTER = 1;
const PERSON = 2;
/** A childhood twice as long as the standard one, which the lobby offers. */
const DOUBLE_CHILDHOOD_PCT = 200;
/** A childhood three quarters as long, which the lobby offers. */
const THREE_QUARTER_CHILDHOOD_PCT = 75;
function growthContent(): ContentSet {
  return parseContentSet(
    withLooks({
      manifest: TEST_MANIFEST,
      goods: [{ typeId: 0, id: 'none' }],
      jobs: [
        { typeId: 0, id: 'idle' },
        { typeId: CHILD_JOB, id: 'child_male', plays: { profession: CIVILIST_JOB, stage: 'child' } },
        { typeId: CIVILIST_JOB, id: 'civilian', plays: { profession: CIVILIST_JOB } },
      ],
      buildings: [{ typeId: 2, id: 'home_small', kind: 'home', homeSize: 3 }],
      // The one `jobEnables` edge keeps the tribe playable rather than wildlife (`isAnimalTribe`), which
      // decides whether its settlers live a needs life under the full schedule.
      tribes: [
        {
          typeId: VIKING,
          id: 'viking',
          kind: 'civilization',
          jobEnables: [{ jobType: 0, kind: 'job', targetId: 0 }],
        },
      ],
    }),
  );
}

/** Add a civilian at `stage` and of the sex `female` says, aged `ticks`, on the pool a birth stamps. */
function bornSettler(sim: Simulation, stage: PersonStage, female: boolean, ticks: number): Entity {
  const e = sim.world.create();
  sim.world.add(e, Position, { x: fx.fromInt(0), y: fx.fromInt(0) });
  addPerson(sim.world, e, {
    tribe: VIKING,
    jobType: CIVILIST_JOB,
    hunger: fx.fromInt(0),
    fatigue: fx.fromInt(0),
    piety: fx.fromInt(0),
    enjoyment: fx.fromInt(0),
  });
  if (female) sim.world.add(e, Female, { female: true });
  sim.world.add(e, Age, { ticks, asOf: null, stage });
  sim.world.add(e, Health, { hitpoints: HUMAN_HITPOINTS, max: HUMAN_HITPOINTS });
  return e;
}

function run(sim: Simulation, n: number): void {
  for (let i = 0; i < n; i++) growthSystem(sim.world, nextTickCtxOf(sim));
}

/** Drop a settler to `hitpoints` - what a sword blow or a starvation bite leaves behind. */
function wound(sim: Simulation, e: Entity, hitpoints: number): void {
  sim.world.mut(e, Health).hitpoints = hitpoints;
}

describe('GrowthSystem - non-working settlers mature into workers', () => {
  it('a baby becomes a child at CHILD_AGE_TICKS, its profession and sex kept', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const she = bornSettler(sim, 'baby', true, 0);
    const he = bornSettler(sim, 'baby', false, 0);

    run(sim, CHILD_AGE_TICKS - 1); // one short of the boundary: still babies
    expect(stageOf(sim.world, she)).toBe('baby');
    expect(stageOf(sim.world, he)).toBe('baby');

    run(sim, 1); // crosses CHILD_AGE_TICKS: baby → child
    expect(stageOf(sim.world, she)).toBe('child');
    expect(stageOf(sim.world, he)).toBe('child');
    expect(sim.world.has(she, Female)).toBe(true);
    expect(sim.world.get(she, Settler).jobType).toBe(CIVILIST_JOB);
  });

  it('a child grows up at ADULT_AGE_TICKS, losing Age and its home, a civilian of its sex', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const she = bornSettler(sim, 'baby', true, 0);
    const he = bornSettler(sim, 'baby', false, 0);
    const home = 999 as Entity; // any id - graduation must drop the binding regardless
    sim.world.add(she, Residence, { home, since: 0 });
    sim.world.add(he, Residence, { home, since: 0 });

    run(sim, ADULT_AGE_TICKS - 1); // one short of adulthood: children
    expect(stageOf(sim.world, she)).toBe('child');
    expect(sim.world.has(she, Residence)).toBe(true); // a minor lives with its parents

    run(sim, 1); // crosses ADULT_AGE_TICKS: child → adult
    expect(sim.world.get(he, Settler).jobType).toBe(CIVILIST_JOB);
    expect(sim.world.get(she, Settler).jobType).toBe(CIVILIST_JOB);
    expect(sim.world.has(she, Female)).toBe(true); // a grown girl is a woman
    expect(sim.world.has(she, Age)).toBe(false); // grown - no age bookkeeping
    expect(sim.world.has(he, Age)).toBe(false);
    expect(sim.world.has(she, Residence)).toBe(false); // moved out - its family slot frees
    expect(sim.world.has(he, Residence)).toBe(false);
  });

  it.each([
    [THREE_QUARTER_CHILDHOOD_PCT, stageAgeTicks(CHILD_AGE_TICKS, THREE_QUARTER_CHILDHOOD_PCT)],
    [DOUBLE_CHILDHOOD_PCT, 2 * CHILD_AGE_TICKS],
  ])('moves both stage lines by the growing-up rule at %i percent', (pct, childLine) => {
    const adultLine = stageAgeTicks(ADULT_AGE_TICKS, pct);
    const sim = new Simulation({ seed: 1, content: growthContent() });
    setCustomRules(sim.world, { childGrowthPct: pct });
    const he = bornSettler(sim, 'baby', false, 0);

    run(sim, childLine - 1);
    expect(stageOf(sim.world, he)).toBe('baby');
    run(sim, 1);
    expect(stageOf(sim.world, he)).toBe('child');
    run(sim, adultLine - childLine - 1);
    expect(stageOf(sim.world, he)).toBe('child');
    run(sim, 1);
    expect(stageOf(sim.world, he)).toBeUndefined();
  });

  describe('in an extreme computer’s seat', () => {
    const { childhoodPct } = COMPUTER_BONUSES.extreme;
    const childLine = stageAgeTicks(CHILD_AGE_TICKS, childhoodPct);
    const adultLine = stageAgeTicks(ADULT_AGE_TICKS, childhoodPct);

    /** A baby of the extreme computer at {@link COMPUTER} and one of a person's at {@link PERSON}. */
    function nursery() {
      const sim = new Simulation({ seed: 1, content: growthContent() });
      const seat = computerSeat(sim, COMPUTER, 'extreme');
      const theirs = bornSettler(sim, 'baby', false, 0);
      const ours = bornSettler(sim, 'baby', false, 0);
      sim.world.add(theirs, Owner, { player: COMPUTER });
      sim.world.add(ours, Owner, { player: PERSON });
      return { sim, seat, theirs, ours };
    }

    it('shortens its own children’s childhood by its level, on top of the match rule', () => {
      const { sim, theirs, ours } = nursery();
      run(sim, childLine - 1);
      expect(stageOf(sim.world, theirs)).toBe('baby');
      run(sim, 1);
      expect(stageOf(sim.world, theirs)).toBe('child');
      expect(stageOf(sim.world, ours)).toBe('baby');
      run(sim, adultLine - childLine);
      expect(stageOf(sim.world, theirs)).toBeUndefined();
      run(sim, ADULT_AGE_TICKS - adultLine - 1);
      expect(stageOf(sim.world, ours)).toBe('child');

      const slowed = nursery();
      setCustomRules(slowed.sim.world, { childGrowthPct: DOUBLE_CHILDHOOD_PCT });
      run(slowed.sim, 2 * childLine - 1);
      expect(stageOf(slowed.sim.world, slowed.theirs)).toBe('baby');
      run(slowed.sim, 1);
      expect(stageOf(slowed.sim.world, slowed.theirs)).toBe('child');
    });

    it('goes by a person’s childhood from the tick a person takes the seat over', () => {
      const { sim, seat, theirs, ours } = nursery();
      run(sim, childLine);
      sim.world.remove(seat, AiControl);
      run(sim, ADULT_AGE_TICKS - childLine - 1);
      expect([theirs, ours].map((e) => stageOf(sim.world, e))).toEqual(['child', 'child']);
      expect(sim.world.verifyCaches()).toEqual([]);
      run(sim, 1);
      expect([theirs, ours].map((e) => stageOf(sim.world, e))).toEqual([undefined, undefined]);
    });

    it('counts a child for the seat that has it now, also one past the line it comes under', () => {
      const { sim, theirs, ours } = nursery();
      run(sim, childLine + 1);
      sim.world.add(ours, Owner, { player: COMPUTER });
      sim.world.add(theirs, Owner, { player: PERSON });
      run(sim, 1);
      expect(stageOf(sim.world, ours)).toBe('child');
      expect(sim.world.verifyCaches()).toEqual([]);
      run(sim, adultLine - childLine - 2);
      expect([theirs, ours].map((e) => stageOf(sim.world, e))).toEqual(['child', undefined]);
    });

    it('grows the same children on a loaded save', () => {
      const content = growthContent();
      const { sim, seat } = nursery();
      sim.run(childLine - 1);
      const loaded = restoreSimulation(exportSaveGame(sim), { content });
      for (const world of [sim, loaded]) {
        world.run(2);
        world.world.remove(seat, AiControl);
        world.run(adultLine);
      }
      expect(loaded.hashState()).toBe(sim.hashState());
    });
  });

  it('announces each graduation once, so the HUD can note a child reaching adulthood', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const she = bornSettler(sim, 'baby', true, 0);
    const he = bornSettler(sim, 'baby', false, 0);

    run(sim, ADULT_AGE_TICKS - 1);
    expect(sim.events.current().filter((ev) => ev.kind === 'settlerGrewUp')).toEqual([]);

    run(sim, 1);
    expect(sim.events.current().filter((ev) => ev.kind === 'settlerGrewUp')).toEqual([
      { kind: 'settlerGrewUp', entity: she },
      { kind: 'settlerGrewUp', entity: he },
    ]);

    run(sim, 1); // grown settlers carry no Age, so nothing repeats
    expect(sim.events.current().filter((ev) => ev.kind === 'settlerGrewUp')).toHaveLength(2);
  });

  it('keeps its health across growing up: every person carries the same pool', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const he = bornSettler(sim, 'baby', false, 0);
    wound(sim, he, HUMAN_HITPOINTS / 2);

    run(sim, ADULT_AGE_TICKS);
    expect(stageOf(sim.world, he)).toBeUndefined();
    expect(sim.world.get(he, Health)).toEqual({ hitpoints: HUMAN_HITPOINTS / 2, max: HUMAN_HITPOINTS });
  });

  it('holds an ageless child at its age, and resumes from there once the bit clears', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const boy = bornSettler(sim, 'child', false, CHILD_AGE_TICKS);
    setMissionBehaviour(sim.world, boy, MISSION_BEHAVIOUR.AGELESS, true);
    sim.run(ADULT_AGE_TICKS);
    expect(sim.world.get(boy, Age)).toEqual({ ticks: CHILD_AGE_TICKS, asOf: null, stage: 'child' });

    run(sim, 10);
    setMissionBehaviour(sim.world, boy, MISSION_BEHAVIOUR.AGELESS, false);
    sim.run(ADULT_AGE_TICKS - CHILD_AGE_TICKS - 1);
    expect(stageOf(sim.world, boy)).toBe('child');
    sim.run(1);
    expect(stageOf(sim.world, boy)).toBeUndefined();
  });

  it('stops an anchored age where the ageless bit finds it', () => {
    const sim = new Simulation({ seed: 1, content: growthContent() });
    const girl = bornSettler(sim, 'child', true, CHILD_AGE_TICKS);
    sim.run(100);
    setMissionBehaviour(sim.world, girl, MISSION_BEHAVIOUR.AGELESS, true);
    sim.run(ADULT_AGE_TICKS);
    expect(sim.world.get(girl, Age)).toEqual({ ticks: CHILD_AGE_TICKS + 100, asOf: null, stage: 'child' });
  });
});
