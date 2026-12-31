import { describe, expect, it } from 'vitest';
import { AiControl, aiControlEntity } from '../../../../src/components/index.js';
import { Simulation } from '../../../../src/index.js';
import {
  AI_PROFILES,
  type BuildOrder,
  type BuildOrderEntry,
  type ComputerProfile,
  DEFAULT_BUILD_ORDER,
  orderSteps,
  profileBuildOrder,
  type Share,
} from '../../../../src/systems/computer-player/index.js';
import { aiContent } from '../../../fixtures/ai-content.js';
import { SEAT } from '../support.js';

/** The most any entry of `order` asks for of `building`. */
function mostOf(order: BuildOrder, building: string): number {
  let most = 0;
  for (const entry of orderSteps(order)) {
    if (
      (entry.kind === 'place' || entry.kind === 'upgrade' || entry.kind === 'housing') &&
      entry.building === building
    ) {
      most = Math.max(most, entry.count);
    }
  }
  return most;
}

const catapultJoinery = (entry: BuildOrderEntry): boolean =>
  entry.kind === 'place' && entry.role === 'catapult';

describe('AI difficulty profiles', () => {
  it('stops the lower difficulties earlier and drops what they go without', () => {
    const medium = profileBuildOrder(DEFAULT_BUILD_ORDER, AI_PROFILES.medium);
    expect(mostOf(medium, 'work_smithy_01')).toBe(AI_PROFILES.medium.buildingCaps.work_smithy_01);
    expect(mostOf(medium, 'home_level_00')).toBe(AI_PROFILES.medium.buildingCaps.home_level_00);
    expect(orderSteps(medium).some(catapultJoinery)).toBe(true);

    const easy = profileBuildOrder(DEFAULT_BUILD_ORDER, AI_PROFILES.easy);
    for (const [building, cap] of Object.entries(AI_PROFILES.easy.buildingCaps)) {
      expect(mostOf(easy, building)).toBeLessThanOrEqual(cap);
    }
    expect(mostOf(easy, 'work_coin_mint')).toBe(1);
    expect(mostOf(easy, 'work_druid_01')).toBe(1);
    expect(mostOf(easy, 'work_pottery_02')).toBe(1);
    expect(orderSteps(easy).some(catapultJoinery)).toBe(false);
    // The same order object every decision, so the caches keyed on it hold.
    expect(profileBuildOrder(DEFAULT_BUILD_ORDER, AI_PROFILES.easy)).toBe(easy);
  });

  it('gives no lower level more of anything than the one above it', () => {
    const part = ({ num, den }: Share) => num / den;
    /** Every figure by which a level is stronger, the slower or later one as a negative. */
    const strength = ({
      builders,
      catapults,
      fisherCap,
      freeSitePauseTicks,
      army,
      watch,
    }: ComputerProfile) => ({
      builders: builders.late,
      catapults: catapults.cap,
      fisherCap,
      pause: -freeSitePauseTicks,
      cap: army.cap ?? Number.POSITIVE_INFINITY,
      kept: part(army.keptShare),
      firstWave: -army.firstWaveFromTick,
      ground: -army.groundDelayTicks,
      strike: part(army.strikeShare),
      orders: -army.ordersEveryDecisions,
      lookouts: watch.lookouts,
      memory: watch.memoryTicks,
      unseen: part(watch.unseenShare),
    });
    const [easy, medium, hard] = [AI_PROFILES.easy, AI_PROFILES.medium, AI_PROFILES.hard].map(strength);
    for (const [dial, most] of Object.entries(hard ?? {})) {
      const [low, mid] = [easy, medium].map((level) => level?.[dial as keyof typeof level] ?? Number.NaN);
      expect(low, dial).toBeLessThanOrEqual(mid ?? Number.NaN);
      expect(mid, dial).toBeLessThanOrEqual(most);
      expect(low, dial).toBeLessThan(most);
    }
  });

  it('sets the difficulty through setAiControl and keeps it when a later command omits it', () => {
    const sim = new Simulation({ seed: 1, content: aiContent() });
    const difficulty = (): string | undefined => {
      const carrier = aiControlEntity(sim.world, SEAT);
      return carrier === null ? undefined : sim.world.get(carrier, AiControl).difficulty;
    };
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
    sim.step();
    expect(difficulty()).toBe('hard');
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true, difficulty: 'easy' });
    sim.step();
    expect(difficulty()).toBe('easy');
    sim.enqueueSetup({ kind: 'setAiControl', player: SEAT, enabled: true });
    sim.step();
    expect(difficulty()).toBe('easy');
  });
});
