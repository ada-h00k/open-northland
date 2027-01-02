import type { PlayerBuildingsView } from '@open-northland/sim';
import { describe, expect, it, vi } from 'vitest';
import { createLiveBuildingsRead } from '../../../src/hud/statistics/buildings-read.js';

const viewAt = (tick: number): PlayerBuildingsView => ({ player: 0, tick, windows: [], buildings: [] });

describe('createLiveBuildingsRead', () => {
  it('drops the answer for the seat left behind and still owes the new one a read', async () => {
    const answers: ((view: PlayerBuildingsView) => void)[] = [];
    const seen: (PlayerBuildingsView | null)[] = [];
    const live = createLiveBuildingsRead(
      {
        tick: () => 0,
        buildingsReport: () => new Promise((resolve) => answers.push(resolve)),
      },
      (view) => seen.push(view),
    );
    expect(live.readIfDue()).toBe(true);
    live.forget();
    live.readIfDue();
    expect(answers).toHaveLength(1);

    answers[0]?.(viewAt(1));
    await vi.waitFor(() => expect(live.readIfDue()).toBe(true));
    expect(seen).toEqual([]);
    answers[1]?.(viewAt(2));
    await vi.waitFor(() => expect(seen).toEqual([viewAt(2)]));
    expect(live.readIfDue()).toBe(false);
  });
});
