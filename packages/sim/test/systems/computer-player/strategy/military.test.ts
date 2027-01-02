import { describe, expect, it } from 'vitest';
import {
  AiControl,
  aiControlEntity,
  type ComputerDifficulty,
  ComputerStrategy,
  MILITARY_PLANS,
  type MilitaryPlan,
  type MilitaryPosture,
  markPlayerDead,
  setMatchParticipants,
} from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import { COMPUTER_DECISION_INTERVAL_TICKS } from '../../../../src/systems/ai-shared/cadence.js';
import { shareOf } from '../../../../src/systems/computer-player/difficulty.js';
import {
  drawMilitaryPlan,
  ordersFor,
  POSTURE_REVIEW_EVERY_DECISIONS,
  type PostureInputs,
  PREPARE_LEAD_TICKS,
  selectPosture,
} from '../../../../src/systems/computer-player/index.js';
import { ARMY_CAP_SOLDIERS } from '../../../../src/systems/computer-player/military/plan.js';
import {
  militaryOrdersOf,
  postureInputsOf,
} from '../../../../src/systems/computer-player/strategy/military.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { placing } from '../../../fixtures/buildings.js';
import { grassNodeMap } from '../../../fixtures/terrain.js';
import { ctxOf, HQ_TYPE, makeAiSeat, placeHq, SEAT, VIKING } from '../support.js';

const TARGET = 1;
/** The target owner's believed points the ratio cases weigh against. */
const ENEMY_POINTS = 100;

/** A seat with an army of `own` points, a target owner of {@link ENEMY_POINTS}, and nothing else. */
function inputs(own: number, overrides: Partial<PostureInputs> = {}): PostureInputs {
  return {
    ownPoints: own,
    ownMen: 0,
    fullArmy: ARMY_CAP_SOLDIERS,
    targetOwner: TARGET,
    targetOverSea: false,
    targetPoints: ENEMY_POINTS,
    strongestPoints: ENEMY_POINTS,
    threatInTicks: null,
    underAttack: false,
    raidTargetKnown: false,
    holdAimed: false,
    bides: false,
    ...overrides,
  };
}

describe('military plan', () => {
  it('is drawn once at the first strategy step and kept through every review and a save', () => {
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(64, 32) });
    makeAiSeat(sim, SEAT);
    placeHq(sim);
    sim.step();
    const carrier = aiControlEntity(sim.world, SEAT);
    if (carrier === null) throw new Error('setup: no carrier');
    const first = sim.world.tryGet(carrier, ComputerStrategy)?.military;
    expect(MILITARY_PLANS).toContain(first?.plan);
    // Another plan than the draw, so a redraw would show.
    const other = MILITARY_PLANS.find((plan) => plan !== first?.plan) ?? 'balanced';
    sim.world.mut(carrier, ComputerStrategy).military.plan = other;
    for (let i = 0; i < 2 * POSTURE_REVIEW_EVERY_DECISIONS * COMPUTER_DECISION_INTERVAL_TICKS; i++)
      sim.step();
    expect(sim.world.tryGet(carrier, ComputerStrategy)?.military.plan).toBe(other);
  });

  it('keeps the army of a nation of the late game at home while it bides, but for an attack on its town', () => {
    const strong = 3 * ENEMY_POINTS;
    for (const plan of MILITARY_PLANS) {
      expect(selectPosture(plan, inputs(strong, { bides: true }), null).posture).toBe('prepare');
    }
    expect(selectPosture('balanced', inputs(strong, { bides: true, underAttack: true }), null).posture).toBe(
      'defend',
    );
    expect(selectPosture('balanced', inputs(strong), null).posture).toBe('attack');
  });

  it('leans on the nation yet bars no plan: Vikings attack more often than they sit back', () => {
    const DRAWS = 300;
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(64, 32) });
    makeAiSeat(sim, SEAT);
    sim.enqueueSetup({ kind: 'setPlayerPlacementTribes', player: SEAT, tribes: [VIKING] });
    sim.step();
    const ctx = ctxOf(sim);
    const drawn = new Map(MILITARY_PLANS.map((plan) => [plan, 0]));
    for (let i = 0; i < DRAWS; i++) {
      const plan = drawMilitaryPlan(sim.world, ctx, SEAT);
      drawn.set(plan, (drawn.get(plan) ?? 0) + 1);
    }
    expect(Math.min(...drawn.values())).toBeGreaterThan(0);
    expect(drawn.get('aggressive')).toBeGreaterThan(drawn.get('defensive') ?? 0);
  });
});

describe('plans and levels', () => {
  /** The orders of a seat of `difficulty` drawn to `plan`, in `posture`. */
  function orders(difficulty: ComputerDifficulty, plan: MilitaryPlan, posture: MilitaryPosture = 'attack') {
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(64, 32) });
    makeAiSeat(sim, SEAT);
    placeHq(sim);
    sim.run(COMPUTER_DECISION_INTERVAL_TICKS);
    const seat = aiControlEntity(sim.world, SEAT);
    if (seat === null) throw new Error('setup: no computer seat');
    sim.world.mut(seat, AiControl).difficulty = difficulty;
    Object.assign(sim.world.mut(seat, ComputerStrategy).military, { plan, posture, evidence: [] });
    return militaryOrdersOf(sim.world, SEAT);
  }
  const cadence = (difficulty: ComputerDifficulty, plan: MilitaryPlan) =>
    orders(difficulty, plan).raidCadence;

  it('sends a hard harasser out again and again, and no other plan or level as often', () => {
    const harasser = cadence('hard', 'harasser');
    expect(harasser.delayMaxTicks).toBeLessThan(cadence('hard', 'aggressive').delayMinTicks);
    expect(cadence('hard', 'aggressive').delayMaxTicks).toBeLessThan(
      cadence('hard', 'defensive').delayMaxTicks,
    );
    const medium = cadence('medium', 'harasser');
    expect(medium.seatChancePct).toBe(harasser.seatChancePct);
    expect(medium.delayMinTicks).toBeGreaterThan(harasser.delayMaxTicks);
  });

  it('raids of its own accord on the hard level, on medium only while it harasses, on easy never', () => {
    const raids = (difficulty: ComputerDifficulty, posture: MilitaryPosture) =>
      orders(difficulty, 'balanced', posture).raidsAllowed;
    expect(raids('hard', 'attack')).toBe(true);
    expect(raids('medium', 'attack')).toBe(false);
    expect(raids('medium', 'harass')).toBe(true);
    expect(raids('easy', 'harass')).toBe(false);
  });

  it('sends an aggressive seat out early on dearer assaults and a defensive one late and heavy', () => {
    const price = (plan: MilitaryPlan) => shareOf(100, ordersFor(plan, 'attack').assaultPrice);
    const men = (plan: MilitaryPlan) => ordersFor(plan, 'attack').waveMen;
    expect(price('aggressive')).toBeGreaterThan(price('balanced'));
    expect(men('aggressive')).toBeLessThan(men('balanced'));
    expect(men('balanced')).toBeLessThan(men('defensive'));
  });
});

describe('military posture', () => {
  it('prepares inside the lead time of a forecast attack and not outside it', () => {
    const strong = 2 * ENEMY_POINTS;
    const inside = selectPosture('balanced', inputs(strong, { threatInTicks: PREPARE_LEAD_TICKS }), null);
    expect(inside.posture).toBe('prepare');
    expect(inside.evidence).toContain('forecastThreat');
    const outside = selectPosture(
      'balanced',
      inputs(strong, { threatInTicks: PREPARE_LEAD_TICKS + 1 }),
      null,
    );
    expect(outside.posture).toBe('attack');
    expect(outside.evidence).not.toContain('forecastThreat');
    // A stronger enemy far off does not hide the forecast; a raid on the settlement does.
    const weak = { threatInTicks: 0, strongestPoints: 2 * strong };
    expect(selectPosture('balanced', inputs(strong, weak), null).posture).toBe('prepare');
    expect(selectPosture('balanced', inputs(strong, { ...weak, underAttack: true }), null).posture).toBe(
      'defend',
    );
  });

  it('defends under a raid and against a clearly stronger enemy', () => {
    expect(selectPosture('aggressive', inputs(2 * ENEMY_POINTS, { underAttack: true }), null).posture).toBe(
      'defend',
    );
    expect(selectPosture('aggressive', inputs(ENEMY_POINTS / 2), null).posture).toBe('defend');
  });

  it('plays for an area to hold although an enemy is far the stronger', () => {
    const outmatched = { strongestPoints: 10 * ENEMY_POINTS };
    const { posture, evidence } = selectPosture(
      'balanced',
      inputs(ENEMY_POINTS, { ...outmatched, holdAimed: true }),
      null,
    );
    expect(posture).toBe('prepare');
    expect(ordersFor('balanced', posture, evidence).hold).not.toBeNull();
  });

  it('attacks from parity once the army is too big to keep at home, whatever edge its plan wants', () => {
    const even = (ownMen: number) =>
      selectPosture('defensive', inputs(ENEMY_POINTS, { ownMen, fullArmy: ARMY_CAP_SOLDIERS }), null);
    expect(even(ARMY_CAP_SOLDIERS - 1).posture).toBe('prepare');
    const grown = even(ARMY_CAP_SOLDIERS);
    expect(grown.posture).toBe('attack');
    expect(ordersFor('defensive', grown.posture, grown.evidence).launchRatio).toEqual({ num: 1, den: 1 });
  });

  it('sends no wave and holds the army home while it defends or prepares', () => {
    for (const plan of MILITARY_PLANS) {
      for (const posture of ['defend', 'prepare'] as const) {
        expect(ordersFor(plan, posture)).toEqual(expect.objectContaining({ launchRatio: null }));
      }
    }
  });

  it('knows no raid target in the town a beaten player leaves standing', () => {
    const RIVAL = SEAT + 1;
    const sim = new Simulation({ seed: 1, content: aiContent(), map: grassNodeMap(64, 32) });
    makeAiSeat(sim, SEAT);
    placeHq(sim);
    sim.enqueueSetup({
      kind: 'placeBuilding',
      ...placing(sim.content, HQ_TYPE, VIKING),
      x: 50,
      y: 16,
      owner: RIVAL,
    });
    sim.run(COMPUTER_DECISION_INTERVAL_TICKS);
    const targetKnown = () =>
      postureInputsOf(sim.world, { ...ctxOf(sim), content: sim.content }, SEAT).raidTargetKnown;
    expect(targetKnown()).toBe(true);
    setMatchParticipants(sim.world, [SEAT, RIVAL]);
    markPlayerDead(sim.world, RIVAL);
    expect(targetKnown()).toBe(false);
  });

  it('never attacks with no army, even against a target taken at parity', () => {
    // An enemy the seat knows nothing of is believed as strong as the seat: zero against zero.
    const blind = inputs(0, { targetPoints: 0, strongestPoints: null });
    expect(selectPosture('aggressive', blind, null).posture).toBe('prepare');
    expect(selectPosture('balanced', blind, 'attack').posture).toBe('prepare');
  });
});
