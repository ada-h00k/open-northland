import { Simulation, TICKS_PER_SECOND } from '@open-northland/sim';
import { sandboxContent } from '@open-northland/world/game/sandbox/index';
import { inlineSessionHost } from '@open-northland/world/session/inline-host';
import { expect, it, vi } from 'vitest';
import { createHostAnswers } from '../../../src/view/runtime/host-answers.js';

const VIKING = 1;
const HUNTER = 7;
const MASON = 9;

it('asks the trades open to a whole selection at once, and again only after a game second', async () => {
  const sim = new Simulation({ seed: 1, content: sandboxContent() });
  const read = vi.spyOn(sim, 'jobsOpenTo').mockImplementation(() => [[], [HUNTER, MASON]]);
  const answers = createHostAnswers(inlineSessionHost(sim), () => VIKING);
  const members = [1, 2];
  try {
    expect(answers.jobsOpenTo(members).size).toBe(0);
    await answers.settled();
    const landed = answers.jobsOpenTo(members);
    expect([...landed]).toEqual([
      [1, new Set()],
      [2, new Set([HUNTER, MASON])],
    ]);
    const version = answers.versions.jobChoices();
    for (let tick = 0; tick < TICKS_PER_SECOND; tick++) {
      sim.step();
      answers.jobsOpenTo([...members]);
      await answers.settled();
    }
    expect(read).toHaveBeenCalledTimes(2);
    // An unchanged answer redraws no list.
    expect(answers.jobsOpenTo(members)).toBe(landed);
    expect(answers.versions.jobChoices()).toBe(version);
  } finally {
    answers.dispose();
    read.mockRestore();
  }
});

it('leaves those who stay selected their trades when one drops out, until the new answer lands', async () => {
  const sim = new Simulation({ seed: 1, content: sandboxContent() });
  const read = vi.spyOn(sim, 'jobsOpenTo').mockImplementation((members) => members.map(() => [HUNTER]));
  const answers = createHostAnswers(inlineSessionHost(sim), () => VIKING);
  try {
    answers.jobsOpenTo([1, 2, 3]);
    await answers.settled();
    answers.jobsOpenTo([1, 2, 3]);
    const left = answers.jobsOpenTo([1, 3]);
    expect([left.get(1), left.get(3)]).toEqual([new Set([HUNTER]), new Set([HUNTER])]);
    expect(answers.jobsOpenTo([4]).get(4)).toBeUndefined();
    await answers.settled();
    expect(answers.jobsOpenTo([1, 3])).toEqual(
      new Map([
        [1, new Set([HUNTER])],
        [3, new Set([HUNTER])],
      ]),
    );
  } finally {
    answers.dispose();
    read.mockRestore();
  }
});

it('asks for a selection opened while the last one is still being answered', async () => {
  const sim = new Simulation({ seed: 1, content: sandboxContent() });
  const read = vi.spyOn(sim, 'jobsOpenTo').mockImplementation((members) => members.map(() => [HUNTER]));
  const answers = createHostAnswers(inlineSessionHost(sim), () => VIKING);
  try {
    answers.jobsOpenTo([1]);
    answers.jobsOpenTo([2]);
    await answers.settled();
    expect(answers.jobsOpenTo([2])).toEqual(new Map([[2, new Set([HUNTER])]]));
  } finally {
    answers.dispose();
    read.mockRestore();
  }
});
