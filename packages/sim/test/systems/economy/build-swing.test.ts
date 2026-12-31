import { describe, expect, it } from 'vitest';
import { Simulation } from '../../../src/index.js';
import { swingWorthOf } from '../../../src/systems/economy/build-swing.js';
import { EXPERIENCE_MASTERY_XP } from '../../../src/systems/progression/index.js';
import { carryParchment, withParchment } from '../../fixtures/content/parchment.js';
import { testContent } from '../../fixtures/content.js';
import { ctxOf } from '../../fixtures/context.js';
import { setTrackXp } from '../../fixtures/skill.js';
import { sawmill } from './production/system/support.js';

const CARPENTER_GENERAL_TRACK = 3;

describe('swingWorthOf', () => {
  it('is worth a fifth more with a parchment at full experience', () => {
    const sim = new Simulation({ seed: 1, content: withParchment(testContent(), 100, 20) });
    const { worker } = sawmill(sim, []);
    if (worker === null) throw new Error('staffed sawmill should have a worker');
    setTrackXp(sim.world, worker, CARPENTER_GENERAL_TRACK, EXPERIENCE_MASTERY_XP);
    const worth = () => swingWorthOf(sim.world, ctxOf(sim), worker).hundredths;
    expect(worth()).toBe(200);
    carryParchment(sim, worker);
    expect(worth()).toBe(240);
  });
});
