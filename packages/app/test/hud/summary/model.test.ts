import {
  JOB_BABY_FEMALE,
  JOB_BABY_MALE,
  JOB_BUILDER,
  JOB_CHILD_FEMALE,
  JOB_CHILD_MALE,
  JOB_CIVILIST,
  JOB_HERO_SWORD,
  JOB_HEROINE_BOW,
  JOB_IDLE,
  JOB_SOLDIER_SWORD,
  JOB_WOMAN,
} from '@open-northland/content/catalog/jobs';
import type { HudModel, JobCount } from '@open-northland/render';
import { IDLE_JOB, TICKS_PER_SECOND } from '@open-northland/sim';
import { describe, expect, it } from 'vitest';
import { formatPeaceLeft, summaryPopulation } from '../../../src/hud/summary/model.js';

const WOODCUTTER = 8;
const LOCAL = 0;

function model(jobs: readonly JobCount[]): HudModel {
  return {
    tick: 0,
    player: LOCAL,
    population: jobs.reduce((sum, job) => sum + job.count, 0),
    jobs,
    stocks: [],
  };
}

describe('summaryPopulation', () => {
  it('splits adults by the Female tally, men by the army band, trade and builders, and children by sex', () => {
    const out = summaryPopulation(
      model([
        { jobType: JOB_BABY_FEMALE, count: 1, female: 1 },
        { jobType: JOB_BABY_MALE, count: 1, female: 0 },
        { jobType: JOB_CHILD_FEMALE, count: 2, female: 2 },
        { jobType: JOB_CHILD_MALE, count: 1, female: 0 },
        { jobType: JOB_WOMAN, count: 3, female: 3 },
        { jobType: IDLE_JOB, count: 1, female: 0 }, // an unassigned man is a civilian
        { jobType: JOB_IDLE, count: 1, female: 0 }, // and so is one on the `none` job
        { jobType: JOB_CIVILIST, count: 2, female: 0 },
        { jobType: WOODCUTTER, count: 4, female: 1 }, // a woman in a trade stays a woman
        { jobType: JOB_BUILDER, count: 3, female: 1 }, // the men among the builders are workers
        { jobType: JOB_SOLDIER_SWORD, count: 2, female: 0 },
        { jobType: JOB_HERO_SWORD, count: 1, female: 0 },
        { jobType: JOB_HEROINE_BOW, count: 1, female: 1 }, // a heroine counts as a soldier, not a woman
      ]),
    );
    expect(out).toEqual({
      women: 5,
      men: 13,
      soldiers: 4,
      civilians: 4,
      workers: 5,
      builders: 2,
      children: 5,
      girls: 3,
      boys: 2,
      total: 23,
    });
  });
});

describe('formatPeaceLeft', () => {
  const END = TICKS_PER_SECOND * 3600;

  it('counts a started second, so it never reads 0:00 while the peace holds', () => {
    expect(formatPeaceLeft(END, END - 1)).toBe('0:01');
    expect(formatPeaceLeft(END, END - TICKS_PER_SECOND - 1)).toBe('0:02');
  });
});
