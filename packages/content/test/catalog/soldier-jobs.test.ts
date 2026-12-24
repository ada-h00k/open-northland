import { describe, expect, it } from 'vitest';
import {
  HOMELESS_JOBS,
  isSoldierJob,
  JOB_ARCHER_LONG,
  JOB_DRYER,
  JOB_HERO_UNARMED,
  JOB_SOLDIER_CROSSBOW,
  JOB_SOLDIER_UNARMED,
} from '../../src/catalog/jobs.js';
import { professionDefForJob } from '../../src/catalog/professions.js';

describe('the soldier jobs', () => {
  it('take in the crossbowman past the band, but neither the dryer nor a hero beside him', () => {
    for (const job of [JOB_SOLDIER_UNARMED, JOB_ARCHER_LONG, JOB_SOLDIER_CROSSBOW]) {
      expect(isSoldierJob(job)).toBe(true);
      expect(professionDefForJob(job)?.key).toBe('soldier');
      expect(HOMELESS_JOBS.has(job)).toBe(true);
    }
    expect(isSoldierJob(JOB_HERO_UNARMED)).toBe(false);
    expect(isSoldierJob(JOB_DRYER)).toBe(false);
    expect(professionDefForJob(JOB_DRYER)?.key).toBe('dryer');
    expect(HOMELESS_JOBS.has(JOB_DRYER)).toBe(false);
  });
});
