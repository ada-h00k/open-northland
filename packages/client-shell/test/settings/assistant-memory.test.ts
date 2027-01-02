import { describe, expect, it } from 'vitest';
import {
  ASSISTANT_MEMORY_VERSION,
  NO_ASSISTANT_MEMORY,
  parseAssistantMemory,
} from '../../src/settings/assistant-memory.js';

describe('parseAssistantMemory', () => {
  it('reads another version, or none, as nothing remembered', () => {
    expect(parseAssistantMemory(undefined)).toEqual(NO_ASSISTANT_MEMORY);
    expect(
      parseAssistantMemory({
        ...NO_ASSISTANT_MEMORY,
        version: ASSISTANT_MEMORY_VERSION + 1,
        endless: ['extraMen'],
      }),
    ).toEqual(NO_ASSISTANT_MEMORY);
  });

  it('drops what this build does not know and keeps the rest', () => {
    expect(
      parseAssistantMemory({
        version: ASSISTANT_MEMORY_VERSION,
        gives: {
          giveMead: { groups: ['workers', 'ghosts'], pair: 1 },
          giveGold: { groups: null, pair: false },
        },
        switches: { moveFlags: true, postGraduates: 'yes' },
        lines: {
          'weapons:trainBow': {
            order: ['bow_long', 'bow_long', 7, 'bow_short'],
            off: ['bow_short', 'sword_long'],
          },
          'weapons:trainAxe': { order: ['axe'], off: [] },
        },
        experienceLimit: 1000,
        endless: ['extraWomen', 'trainBow'],
      }),
    ).toEqual({
      version: ASSISTANT_MEMORY_VERSION,
      gives: { giveMead: { groups: ['workers'], pair: false } },
      switches: { moveFlags: true },
      lines: { 'weapons:trainBow': { order: ['bow_long', 'bow_short'], off: ['bow_short'] } },
      experienceLimit: null,
      endless: ['trainBow'],
    });
  });
});
