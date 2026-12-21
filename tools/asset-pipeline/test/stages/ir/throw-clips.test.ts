import { describe, expect, it } from 'vitest';
import { withEngineThrowClips } from '../../../src/stages/ir/throw-clips.js';

const VIKING = 1;
const SOLDIER = 31;
const SPEARMAN = 33;
const SWORDSMAN = 34;
const ATTACK = 81;
const THROW = 83;
const ATTACK_FRAMES = 18;
const THROW_FRAMES = 27;
const FACINGS = 6;
const RELEASE_FRAME = 12;
const AXE_THROW = 96;
const AXE_RELEASE_FRAME = 14;
/** The stored facing block each of the eight facings draws, as the spear attack lays them out. */
const FACING_BLOCKS = [4, 5, 0, 1, 2, 3, 3, 5];

const body = (lib: string, withThrow: boolean, withAxeThrow = withThrow) => ({
  bobsFile: `${lib}.bobs`,
  imagelib: `data\\engine2d\\bin\\bobs\\${lib}.bmd`,
  sequences: [
    { name: 'human_man_Warrior_spear_attack', start: 0, length: ATTACK_FRAMES * FACINGS },
    ...(withThrow
      ? [{ name: 'human_man_Warrior_spear_throw', start: 500, length: THROW_FRAMES * FACINGS }]
      : []),
    ...(withAxeThrow
      ? [{ name: 'human_man_Warrior_axe_throw', start: 700, length: THROW_FRAMES * FACINGS }]
      : []),
  ],
});

function tables() {
  return {
    tribes: [
      {
        typeId: VIKING,
        id: 'viking',
        atomicBindings: [
          { jobType: SPEARMAN, atomicId: ATTACK, animation: 'spear_attack' },
          { jobType: SWORDSMAN, atomicId: ATTACK, animation: 'sword_attack' },
        ],
      },
    ],
    jobs: [
      { typeId: SOLDIER, plays: { profession: SOLDIER } },
      { typeId: SPEARMAN, baseJob: SOLDIER, plays: { profession: SOLDIER, armed: true as const } },
      { typeId: SWORDSMAN, baseJob: SOLDIER, plays: { profession: SOLDIER, armed: true as const } },
    ],
    jobGraphics: [
      { tribe: VIKING, job: SOLDIER, body: 'data/engine2d/bin/bobs/soldier.bmd' },
      { tribe: VIKING, job: SWORDSMAN, body: 'data/engine2d/bin/bobs/swordsman.bmd' },
    ],
    bobSequences: [body('soldier', true), body('swordsman', false)],
    gfxAtomics: [
      {
        tribe: VIKING,
        job: SPEARMAN,
        action: ATTACK,
        bodySeq: 'human_man_Warrior_spear_attack',
        dirFrames: FACING_BLOCKS.map((block) =>
          Array.from({ length: ATTACK_FRAMES }, (_, frame) => block * ATTACK_FRAMES + frame),
        ),
        mode: 0,
      },
    ],
    atomicAnimations: [
      {
        id: 'spear_attack',
        name: 'spear_attack',
        length: ATTACK_FRAMES,
        interruptible: false,
        events: [
          { at: 2, type: 1, value: -20, extended: false },
          { at: 16, type: 34, value: 67, extended: false },
          { at: 17, type: 25, extended: false },
        ],
      },
    ],
  };
}

describe('withEngineThrowClips', () => {
  it('binds the throw for a job whose body draws it, in the spear attack facing order', () => {
    const out = withEngineThrowClips(tables());
    expect(out.tribes[0]?.atomicBindings.filter((b) => b.atomicId === THROW)).toEqual([
      { jobType: SPEARMAN, atomicId: THROW, animation: 'viking_soldier_throw' },
      { jobType: SWORDSMAN, atomicId: THROW, animation: 'viking_soldier_throw' },
    ]);
    const record = out.gfxAtomics.find((g) => g.action === THROW);
    expect(record?.lookJob).toBeUndefined();
    expect(record).toMatchObject({ tribe: VIKING, job: SPEARMAN, bodySeq: 'human_man_Warrior_spear_throw' });
    expect(record?.dirFrames.map((frames) => [frames[0], frames.length])).toEqual(
      FACING_BLOCKS.map((block) => [block * THROW_FRAMES, THROW_FRAMES]),
    );
  });

  it('has a soldier of another weapon class throw as the spearman, whose body holds the spear', () => {
    const out = withEngineThrowClips(tables());
    expect(out.gfxAtomics.find((g) => g.action === THROW && g.job === SWORDSMAN)).toMatchObject({
      bodySeq: 'human_man_Warrior_spear_throw',
      lookJob: SPEARMAN,
    });
  });

  it('has a soldier of another weapon class whose own body draws the throw throw in that body', () => {
    const source = tables();
    source.bobSequences = [body('soldier', true), body('swordsman', true)];
    const out = withEngineThrowClips(source);
    for (const action of [THROW, AXE_THROW]) {
      const record = out.gfxAtomics.find((g) => g.action === action && g.job === SWORDSMAN);
      expect(record).toBeDefined();
      expect(record?.lookJob).toBeUndefined();
    }
  });

  it('has an unarmed soldier throw as the spearman even when his own body lists the throw', () => {
    const source = tables();
    source.tribes[0]?.atomicBindings.push({ jobType: SOLDIER, atomicId: ATTACK, animation: 'fist_attack' });
    const out = withEngineThrowClips(source);
    expect(out.gfxAtomics.find((g) => g.action === THROW && g.job === SOLDIER)?.lookJob).toBe(SPEARMAN);
  });

  it('times the throw off the spear attack, releasing as the spear leaves the hand', () => {
    const clip = withEngineThrowClips(tables()).atomicAnimations.find(
      (a) => a.name === 'viking_soldier_throw',
    );
    expect(clip).toMatchObject({ length: THROW_FRAMES, interruptible: false });
    expect(clip?.events).toEqual([
      { at: 2, type: 1, value: -20, extended: false },
      { at: RELEASE_FRAME - 1, type: 34, value: 67, extended: false },
      { at: RELEASE_FRAME, type: 25, extended: false },
    ]);
  });

  it('binds the axe throw in its own slot, releasing as the hatchet leaves the hand', () => {
    const out = withEngineThrowClips(tables());
    expect(out.tribes[0]?.atomicBindings.filter((b) => b.atomicId === AXE_THROW)).toEqual([
      { jobType: SPEARMAN, atomicId: AXE_THROW, animation: 'viking_soldier_axe_throw' },
      { jobType: SWORDSMAN, atomicId: AXE_THROW, animation: 'viking_soldier_axe_throw' },
    ]);
    expect(out.gfxAtomics.find((g) => g.action === AXE_THROW && g.job === SWORDSMAN)).toMatchObject({
      bodySeq: 'human_man_Warrior_axe_throw',
      lookJob: SPEARMAN,
    });
    const clip = out.atomicAnimations.find((a) => a.name === 'viking_soldier_axe_throw');
    expect(clip?.events).toEqual([
      { at: 2, type: 1, value: -20, extended: false },
      { at: AXE_RELEASE_FRAME - 1, type: 34, value: 67, extended: false },
      { at: AXE_RELEASE_FRAME, type: 25, extended: false },
    ]);
  });

  it('binds no axe throw for a body that does not draw it, the spear throw still bound', () => {
    const source = tables();
    source.bobSequences = [body('soldier', true, false), body('swordsman', false)];
    const out = withEngineThrowClips(source);
    expect(out.tribes[0]?.atomicBindings.some((b) => b.atomicId === AXE_THROW)).toBe(false);
    expect(out.tribes[0]?.atomicBindings.filter((b) => b.atomicId === THROW)).toHaveLength(2);
  });

  it('leaves a pack that binds its own throw alone', () => {
    const source = tables();
    const own = [THROW, AXE_THROW].flatMap((atomicId) =>
      [SPEARMAN, SWORDSMAN].map((jobType) => ({ jobType, atomicId, animation: 'pack_throw' })),
    );
    source.tribes[0]?.atomicBindings.push(...own);
    const out = withEngineThrowClips(source);
    expect(
      out.tribes[0]?.atomicBindings.filter((b) => b.atomicId === THROW || b.atomicId === AXE_THROW),
    ).toEqual(own);
    expect(out.atomicAnimations).toHaveLength(1);
  });
});
