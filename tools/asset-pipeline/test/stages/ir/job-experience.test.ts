import type { HumanJobExperienceType, TribeRecord } from '@open-northland/data';
import { describe, expect, it } from 'vitest';
import { assertJobExperienceConsistent } from '../../../src/stages/ir/job-experience.js';

const CARPENTER = 9;
const ARMORER = 10;
const COLLECTOR = 8;
const DRUID = 30;
const MUSHROOM = 14;
const IRON_TOOL = 32;
const POTION_SMALL = 44;
const POTION_BIG = 45;

const track = (
  typeId: number,
  jobType: number,
  goodTypes: number[] = [],
  name?: string,
): HumanJobExperienceType => ({
  typeId,
  id: name?.replace(/ /g, '_') ?? `track_${typeId}`,
  ...(name === undefined ? {} : { name }),
  jobType,
  goodTypes,
  experienceFactor: 100,
  baseRepeatCounter: 10,
});

const tribe = (jobEnables: TribeRecord['jobEnables']): TribeRecord => ({
  typeId: 1,
  id: 'test',
  atomicBindings: [],
  jobEnables,
  jobRequirements: [],
  houseSchoolSizes: {},
  practiceHouses: [],
});

const enables = (jobType: number, targetId: number) => ({ jobType, kind: 'good' as const, targetId });

/** The mod's real edges for the goods these cases touch. */
const PRODUCERS = tribe([
  enables(CARPENTER, IRON_TOOL),
  enables(COLLECTOR, MUSHROOM),
  enables(DRUID, POTION_SMALL),
  enables(DRUID, POTION_BIG),
]);

describe('assertJobExperienceConsistent', () => {
  it('accepts a two-good record whose profession enables both variants', () => {
    const tracks = [track(59, DRUID, [POTION_SMALL, POTION_BIG], 'druid potion food')];
    expect(() => assertJobExperienceConsistent(tracks, [PRODUCERS])).not.toThrow();
  });

  it('fails the build on a record whose profession does not enable its good', () => {
    const tracks = [track(80, ARMORER, [IRON_TOOL], 'armorer iron tool')];
    expect(() => assertJobExperienceConsistent(tracks, [PRODUCERS])).toThrow(
      /"armorer_iron_tool" \(type 80\) specializes job 10 on good 32, which only job 9 enables/,
    );
  });

  it('fails the build when two records specialize the same profession and good', () => {
    const tracks = [track(8, COLLECTOR, [MUSHROOM], 'collector mushroom'), track(81, COLLECTOR, [MUSHROOM])];
    expect(() => assertJobExperienceConsistent(tracks, [PRODUCERS])).toThrow(
      /repeats the job 8 \/ good 14 specialization type 8 already owns/,
    );
  });
});
