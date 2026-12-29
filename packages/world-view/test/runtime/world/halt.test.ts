// @vitest-environment jsdom

import type { Problem } from '@open-northland/client-shell/diag/report/problem';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ webglAtStart: null as object | null, problems: [] as Problem[] }));
vi.mock('@open-northland/platform/hardware', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@open-northland/platform/hardware')>()),
  detectedWebglInfo: () => mocks.webglAtStart,
}));
vi.mock('@open-northland/client-shell/diag/report/problem', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@open-northland/client-shell/diag/report/problem')>()),
  reportProblem: (problem: Problem) => mocks.problems.push(problem),
}));

vi.resetModules();
const { haltOnMissingGraphics } = await import('../../../src/runtime/world/halt.js');

describe('haltOnMissingGraphics', () => {
  beforeEach(() => {
    mocks.problems = [];
    document.body.replaceChildren();
  });

  it('reports a context lost since the page started, and only tells a machine that never had one', () => {
    mocks.webglAtStart = null;
    haltOnMissingGraphics();
    expect(document.body.childElementCount).toBe(1);
    expect(mocks.problems).toEqual([]);

    mocks.webglAtStart = { vendor: null, renderer: 'ANGLE', webgl: 2 };
    haltOnMissingGraphics();
    expect(mocks.problems.map((problem) => problem.trigger)).toEqual(['context-lost']);
  });
});
