import { describe, expect, it } from 'vitest';
import { Owner } from '../../../../src/components/index.js';
import { fx, Simulation } from '../../../../src/index.js';
import {
  AI_HANDLER_ROUND_TICKS,
  AI_NEED_REFILL_TURNS,
  NEED_CRITICAL_THRESHOLD,
  NEED_RESERVE_UNITS,
  needBar,
} from '../../../../src/systems/index.js';
import { testContent } from '../../../fixtures/content.js';
import { needsOf, setNeeds } from '../../../fixtures/settler.js';
import { settlerWithHunger } from './support.js';

const SCRIPTED_SEAT = 2;
const HUMAN_SEAT = 0;
const COMPUTER_SEAT = 3;
const IDLE_SEAT = 4;
/** A soldier job id (jobtypes.ini soldiers 31..41): the men the handler's refill reaches. */
const SOLDIER_JOB = 31;
const REFILL_TICKS = AI_NEED_REFILL_TURNS * AI_HANDLER_ROUND_TICKS;
/** The deficit of a bar one reserve unit past the critical mark, the level the original's refill answers. */
const PAST_CRITICAL = needBar(NEED_RESERVE_UNITS - 999);
/** The deficit of a bar that stays short of the critical mark through a minute of draining. */
const SHY_OF_CRITICAL = needBar(NEED_RESERVE_UNITS - 2000);

describe('needsSystem - the map-scripted seat refill', () => {
  it('writes a full bar over a scripted soldier’s critical hunger and fatigue on the seat’s minute turn', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = settlerWithHunger(sim, fx.fromInt(0), { jobType: SOLDIER_JOB });
    sim.world.add(e, Owner, { player: SCRIPTED_SEAT });
    sim.enqueueSetup({ kind: 'setAiControl', player: SCRIPTED_SEAT, enabled: true, computerEnabled: false });
    sim.step();
    setNeeds(sim, e, {
      hunger: PAST_CRITICAL,
      fatigue: PAST_CRITICAL,
      piety: PAST_CRITICAL,
      enjoyment: PAST_CRITICAL,
    });
    // Seat 2's turn is tick 6 of the minute: nothing moves before it, and the refill lands on it.
    while (sim.tick + 1 !== 3 * SCRIPTED_SEAT) {
      sim.step();
      expect(needsOf(sim, e).hunger).toBeGreaterThan(NEED_CRITICAL_THRESHOLD);
    }
    sim.step();
    const after = needsOf(sim, e);
    expect(after.hunger).toBeLessThan(needBar(10));
    expect(after.fatigue).toBeLessThan(needBar(10));
    expect(after.piety).toBeGreaterThan(NEED_CRITICAL_THRESHOLD);
    expect(after.enjoyment).toBeGreaterThan(NEED_CRITICAL_THRESHOLD);
    expect(sim.checkInvariants()).toEqual([]);
  });

  it('leaves a bar above the critical mark alone, and never touches a human seat’s soldier', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const scripted = settlerWithHunger(sim, fx.fromInt(0), { jobType: SOLDIER_JOB });
    sim.world.add(scripted, Owner, { player: SCRIPTED_SEAT });
    const human = settlerWithHunger(sim, fx.fromInt(0), { jobType: SOLDIER_JOB });
    sim.world.add(human, Owner, { player: HUMAN_SEAT });
    sim.enqueueSetup({ kind: 'setAiControl', player: SCRIPTED_SEAT, enabled: true, computerEnabled: false });
    sim.step();
    setNeeds(sim, scripted, { hunger: SHY_OF_CRITICAL });
    setNeeds(sim, human, { hunger: PAST_CRITICAL });
    for (let i = 0; i <= REFILL_TICKS; i++) sim.step();
    expect(needsOf(sim, scripted).hunger).toBeGreaterThan(SHY_OF_CRITICAL);
    expect(needsOf(sim, human).hunger).toBeGreaterThan(PAST_CRITICAL);
  });

  it('leaves a scripted seat’s civilian to its own seeking', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const civilian = settlerWithHunger(sim, fx.fromInt(0));
    sim.world.add(civilian, Owner, { player: SCRIPTED_SEAT });
    sim.enqueueSetup({ kind: 'setAiControl', player: SCRIPTED_SEAT, enabled: true, computerEnabled: false });
    sim.step();
    setNeeds(sim, civilian, { hunger: PAST_CRITICAL });
    for (let i = 0; i <= REFILL_TICKS; i++) sim.step();
    expect(needsOf(sim, civilian).hunger).toBeGreaterThan(PAST_CRITICAL);
  });

  it('skips a seat whose mapAiEnabled handler the map switched off', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = settlerWithHunger(sim, fx.fromInt(0), { jobType: SOLDIER_JOB });
    sim.world.add(e, Owner, { player: IDLE_SEAT });
    sim.enqueueSetup({
      kind: 'setAiControl',
      player: IDLE_SEAT,
      enabled: true,
      computerEnabled: false,
      mapAiEnabled: false,
    });
    sim.step();
    setNeeds(sim, e, { hunger: PAST_CRITICAL });
    for (let i = 0; i <= REFILL_TICKS; i++) sim.step();
    expect(needsOf(sim, e).hunger).toBeGreaterThan(PAST_CRITICAL);
  });

  it('leaves the soldier of a seat whose economy the computer player runs to eat like a human’s', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const e = settlerWithHunger(sim, fx.fromInt(0), { jobType: SOLDIER_JOB });
    sim.world.add(e, Owner, { player: COMPUTER_SEAT });
    sim.enqueueSetup({ kind: 'setAiControl', player: COMPUTER_SEAT, enabled: true });
    sim.step();
    setNeeds(sim, e, { hunger: PAST_CRITICAL, fatigue: PAST_CRITICAL });
    for (let i = 0; i <= REFILL_TICKS; i++) sim.step();
    expect(needsOf(sim, e).hunger).toBeGreaterThan(PAST_CRITICAL);
    expect(needsOf(sim, e).fatigue).toBeGreaterThan(PAST_CRITICAL);
  });
});
