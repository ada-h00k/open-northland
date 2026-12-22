import { describe, expect, it } from 'vitest';
import {
  addCurrentAtomic,
  Building,
  Carrying,
  Position,
  SettlerProgress,
  Stockpile,
} from '../../../../src/components/index.js';
import type { Entity } from '../../../../src/ecs/world.js';
import { fx, ONE, Simulation } from '../../../../src/index.js';
import {
  atomicSystem,
  CARRIED_UNIT_WORK_TICKS,
  type CompletedBatch,
  craftWorkShare,
  grantProductionExperience,
  STANDARD_WORK_TICKS,
  WHOLE_WORK,
  type WorkShare,
} from '../../../../src/systems/index.js';
import { standingHouse } from '../../../fixtures/buildings.js';
import { testContent } from '../../../fixtures/content.js';
import { nextTickCtxOf } from '../../../fixtures/context.js';
import {
  CARPENTER,
  CARPENTER_GENERAL_TRACK,
  CARRIER,
  CARRIER_TRACK,
  ctxOf,
  makeSettler,
  WOOD,
} from './support.js';

const PLANK = 2;

// The executor applies the typed effect; the atomic id only names the animation, so any id serves.
const ANY_ATOMIC = 24;

/** `count` finished batches of planks, which train no track of their own, each one standard work. */
function batches(count: number, share: WorkShare = WHOLE_WORK): CompletedBatch[] {
  return Array.from({ length: count }, () => ({ product: PLANK, share }));
}

describe('grantProductionExperience - one completed batch trains one operator', () => {
  it('accrues the job-general track for a product without a track of its own', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const op = makeSettler(sim, CARPENTER);
    grantProductionExperience(sim.world, ctxOf(sim), batches(1), { kind: 'staffed', operators: [op] });
    const xp = sim.world.get(op, SettlerProgress).experience;
    expect(xp.get(CARPENTER_GENERAL_TRACK)).toBe(100); // carpenter_general experienceFactor
    expect(xp.size).toBe(1);
  });

  it('counts a batch whole toward the unlocks and by its share of a standard work as skill', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const op = makeSettler(sim, CARPENTER);
    const share = craftWorkShare(STANDARD_WORK_TICKS * 2 - CARRIED_UNIT_WORK_TICKS, 1);
    grantProductionExperience(sim.world, ctxOf(sim), batches(1, share), { kind: 'staffed', operators: [op] });
    const progress = sim.world.get(op, SettlerProgress);
    expect(progress.experience.get(CARPENTER_GENERAL_TRACK)).toBe(100);
    expect(progress.skill?.get(CARPENTER_GENERAL_TRACK)).toBe(200);
  });

  it('never trains more operators than completed batches (canonical order)', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const a = makeSettler(sim, CARPENTER);
    const b = makeSettler(sim, CARPENTER);
    grantProductionExperience(sim.world, ctxOf(sim), batches(1), { kind: 'staffed', operators: [a, b] });
    expect(sim.world.get(a, SettlerProgress).experience.get(CARPENTER_GENERAL_TRACK)).toBe(100);
    expect(sim.world.get(b, SettlerProgress).experience.size).toBe(0); // only one batch finished
  });

  it('excludes a carrier operator (a carrier-run utility trains only on deliveries)', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const carrier = makeSettler(sim, CARRIER);
    grantProductionExperience(sim.world, ctxOf(sim), batches(1), { kind: 'staffed', operators: [carrier] });
    expect(sim.world.get(carrier, SettlerProgress).experience.size).toBe(0);
  });
});

describe('AtomicSystem grants carry XP on a completed pileup', () => {
  /** A built fixture headquarters (stores wood, capacity 150) holding `wood` units. */
  function headquarters(sim: Simulation, wood: number) {
    const hq = sim.world.create();
    sim.world.add(hq, Building, { ...standingHouse(sim.content, 1, 1), built: ONE, level: 0 });
    sim.world.add(hq, Position, { x: fx.fromInt(0), y: fx.fromInt(0) });
    sim.world.add(hq, Stockpile, { amounts: new Map([[WOOD, wood]]) });
    return hq;
  }

  function pileupAtomic(sim: Simulation, e: Entity, store: Entity): void {
    sim.world.add(e, Carrying, { goodType: WOOD, amount: 1 });
    addCurrentAtomic(sim.world, e, {
      atomicId: ANY_ATOMIC,
      duration: 1,
      effect: { kind: 'pileup', store },
      targetEntity: null,
      targetTile: null,
    });
  }

  it('a carrier delivering into a store accrues the carrier track', () => {
    const sim = new Simulation({ seed: 1, content: testContent() });
    const hq = headquarters(sim, 0);
    const e = makeSettler(sim, CARRIER);
    pileupAtomic(sim, e, hq);
    atomicSystem(sim.world, nextTickCtxOf(sim));
    expect(sim.world.get(hq, Stockpile).amounts.get(WOOD)).toBe(1); // the delivery landed
    expect(sim.world.get(e, SettlerProgress).experience.get(CARRIER_TRACK)).toBe(50);
  });
});
