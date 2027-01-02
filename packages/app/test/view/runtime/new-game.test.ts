import type { SaveGame } from '@open-northland/sim';
import { FRESH_WORLD_MAX_TICK } from '@open-northland/world/game/world/map-world';
import { describe, expect, it, vi } from 'vitest';
import { createAssistantRecall, startsNewGame } from '../../../src/view/runtime/new-game.js';

describe('startsNewGame', () => {
  const PARENT = {} as SaveGame;
  const PLAYED_TICK = FRESH_WORLD_MAX_TICK + 1;

  it('holds for a world nothing was staged for, and for the fresh world of a sub-mission', () => {
    expect(startsNewGame({ save: null, resume: false, replay: null }, FRESH_WORLD_MAX_TICK)).toBe(true);
    expect(
      startsNewGame({ save: { parent: PARENT }, resume: true, replay: null }, FRESH_WORLD_MAX_TICK),
    ).toBe(true);
  });

  it('holds for no save the player made, however early, nor for a replay', () => {
    const replay = { document: {}, text: '' } as never;
    expect(startsNewGame({ save: null, resume: false, replay }, FRESH_WORLD_MAX_TICK)).toBe(false);
    // A page reloading for an update resumes the save it took.
    expect(startsNewGame({ save: {}, resume: true, replay: null }, FRESH_WORLD_MAX_TICK)).toBe(false);
    expect(
      startsNewGame({ save: { parent: PARENT }, resume: false, replay: null }, FRESH_WORLD_MAX_TICK),
    ).toBe(false);
    expect(startsNewGame({ save: { parent: PARENT }, resume: true, replay: null }, PLAYED_TICK)).toBe(false);
  });
});

describe('the recall of the assistant settings', () => {
  const START_TICK = 2;
  const recallOf = (game: { newGame?: boolean; sharedClock?: boolean; ordersWait?: () => boolean }) => {
    const recall = vi.fn();
    const gate = createAssistantRecall({
      newGame: game.newGame,
      startTick: START_TICK,
      sharedClock: game.sharedClock === true,
      ordersWait: game.ordersWait,
      recall,
    });
    return { gate, recall };
  };

  it('runs once, in the first frame of a local game, still at its first tick', () => {
    const { gate, recall } = recallOf({ newGame: true });
    expect(gate.ready()).toBe(false);
    gate.frame(START_TICK);
    gate.frame(START_TICK + 1);
    expect(recall).toHaveBeenCalledOnce();
    expect(gate.ready()).toBe(true);
  });

  it("waits for a room's clock, and for a duel to take orders", () => {
    let waits = true;
    const { gate, recall } = recallOf({ newGame: true, sharedClock: true, ordersWait: () => waits });
    gate.frame(START_TICK);
    gate.frame(START_TICK + 1);
    expect(recall).not.toHaveBeenCalled();
    expect(gate.ready()).toBe(false);
    waits = false;
    gate.frame(START_TICK);
    expect(recall).not.toHaveBeenCalled();
    gate.frame(START_TICK + 1);
    expect(recall).toHaveBeenCalledOnce();
  });

  it('never runs in a game that goes on, whose settings stay to remember, nor in a scene', () => {
    const goesOn = recallOf({ newGame: false });
    goesOn.gate.frame(START_TICK + 1);
    expect(goesOn.recall).not.toHaveBeenCalled();
    expect(goesOn.gate.ready()).toBe(true);
    const scene = recallOf({});
    scene.gate.frame(START_TICK + 1);
    expect(scene.recall).not.toHaveBeenCalled();
    expect(scene.gate.ready()).toBe(false);
  });
});
