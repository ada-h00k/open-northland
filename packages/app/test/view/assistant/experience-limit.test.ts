import type { PlayerCommand } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { assistantExperienceLimitSeam } from '../../../src/view/assistant/experience-limit.js';

const SEAT = 2;
const DEFAULT_LIMIT = 100;

describe('assistantExperienceLimitSeam', () => {
  it("reads the seat's limit and orders a new one, refused without a seat or a right to order", () => {
    const host = { assistantExperienceLimit: () => 55 };
    const sent: PlayerCommand[] = [];
    const seam = assistantExperienceLimitSeam(
      host,
      () => SEAT,
      (command) => sent.push(command),
    );
    expect(seam.read()).toBe(55);
    expect(seam.set(70)).toBe(true);
    expect(sent).toEqual([{ kind: 'setAssistantExperienceLimit', player: SEAT, percent: 70 }]);

    const nobody = assistantExperienceLimitSeam(
      host,
      () => null,
      (command) => sent.push(command),
    );
    expect(nobody.read()).toBe(DEFAULT_LIMIT);
    expect(nobody.set(70)).toBe(false);
    const watching = assistantExperienceLimitSeam(
      host,
      () => SEAT,
      (command) => sent.push(command),
      () => false,
    );
    expect(watching.set(70)).toBe(false);
    expect(sent).toHaveLength(1);
  });
});
